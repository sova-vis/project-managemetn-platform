// The web server. The team and its clients use the same app; what each may see and do is decided here.
import http from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, statSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Language, LanguageError } from './language.js';
import { STAGES } from './store.js';
import { createMeetings } from './meetings.js';
import { createWork } from './work.js';
import { createPeople } from './people.js';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const SOUND = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac', 'audio/amr': 'amr' };
const MAX_AUDIO = 15e6, MAX_TEXT = 4000;
const CSP = "default-src 'self'; media-src 'self' blob:; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

class Problem extends Error { constructor(message, code = 400) { super(message); this.code = code; } }
const fresh = () => randomBytes(24).toString('base64url');
const line = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function createApp({ store, makeLanguage, password = process.env.TEAM_PASSWORD || '', dailyLimit = Number(process.env.DAILY_LIMIT) || 3000, ipHeader = process.env.TRUST_PROXY === '1' ? 'x-forwarded-for' : '', log = console.error, fetchFile, translatePause, ideasPause }) {
  let language = makeLanguage(store.keys);
  const team = new Set(), clients = new Map(), hits = new Map(), queue = [];
  let running = 0, closed = false;

  /* ---------- who may do what ---------- */
  const limit = (key, most, ms) => {                       // counts recent uses of one key
    const now = Date.now(), list = (hits.get(key) ?? []).filter(t => now - t < ms);
    if (list.length >= most) throw new Problem('Too many tries. Wait a little and try again.', 429);
    list.push(now); hits.set(key, list);
    if (hits.size > 5000) for (const [k, l] of hits) if (now - l.at(-1) > 36e5) hits.delete(k);
  };
  const ip = req => (ipHeader && String(req.headers[ipHeader] ?? '').split(',').at(-1).trim()) || req.socket.remoteAddress;      // behind a proxy, the address it passes on
  const people = createPeople({
    store, Problem, limit, ip, line, password, hosted: !!ipHeader, json: req => json(req), joined: () => tellAll({ chats: true }), changed: () => tellAll({ chats: true, refresh: true }),
    signOut: (who, keep) => { for (const r of who.member ? team : clients.get(who.chat) ?? []) if (r.who !== undefined && (who.chat || r.member === who.member) && r.who !== keep) { push(r, { out: true }); r.end(); } }
  });
  const me = people.client, signedIn = req => !!people.member(req);

  /* ---------- what each side sees ---------- */
  const forTeam = m => ({ id: m.id, chat: m.chat, ts: m.ts, who: m.who, kind: m.kind, body: m.body, lang: m.lang, english: m.english || m.given.en || '', french: m.given.fr || '', doubts: m.doubts, seconds: m.seconds, state: m.state, error: m.error, added: !!m.added, ...(m.author && { author: m.author, name: store.chat(m.author)?.name ?? '' }), ...(m.by && { by: m.by }) });
  // Clients get every message with translations of what was really sent. What the team wrote in English before sending French stays with the team.
  // In a group, "other" is another client, shown with their name.
  const forClient = (m, person) => {
    const other = m.author && m.author !== person;
    return { id: m.id, chat: m.chat, ts: m.ts, who: other ? 'other' : m.who, kind: m.kind, body: m.body, lang: m.lang, english: (m.who === 'client' && m.english) || m.given.en || '', french: m.given.fr || '', seconds: m.seconds, state: m.state, ...(other ? { name: store.chat(m.author)?.name ?? '' } : m.by && { name: m.by }) };
  };
  // The messages of a chat that one client may read: nothing the team added from elsewhere, and in a group nothing from before they joined.
  const sees = (person, m) => { if (!m || m.added) return false; if (m.chat === person) return true; const in_ = store.member(m.chat, person); return !!in_ && m.id > in_.since; };
  const seenBy = (person, chat) => { const since = chat === person ? 0 : store.member(chat, person)?.since ?? Infinity; return store.messages(chat).filter(m => !m.added && m.id > since); };
  const chatList = () => store.chats().map(c => ({ ...c, last: c.last && forTeam(c.last) }));
  const ownerName = () => people.owner()?.name ?? '';      // everyone has a private chat with the owner of the app
  const otherOf = (g, id) => store.chat(g.pair.split('|').find(x => x !== id));
  const chatsOf = c => [{ ...c, name: ownerName() }, ...store.groupsOf(c.id)].flatMap(g => {
    const list = seenBy(c.id, g.id), last = list.at(-1), to = store.readTo(c.id, g.id), mine = !!g.holder && g.holder === c.id; if (g.pair && !last && g.holder && !mine) return [];       // opened by the other one, and nothing was written yet
    return { id: g.id, name: g.pair ? otherOf(g, c.id)?.name ?? '' : g.name, ...(mine && !g.pair && { mine, invite: g.invite }), kind: g.pair ? 'pair' : g.kind, ...(g.pair && otherOf(g, c.id)?.closed && { closed: true }), created: g.created, last: last ? forClient(last, c.id) : null, unread: list.filter(m => m.id > to && m.who !== 'system' && (m.who === 'team' || m.author !== c.id) && !(g.id === c.id && m.who === 'client')).length, ...(g.kind === 'group' && !g.pair && { people: store.members(g.id).map(p => ({ id: p.id, name: p.name })) }) };
  });
  const push = (res, data) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(data)}\n\n`); };       // someone just signed out has nothing more to hear
  const tell = m => {
    if (!m) return;                                        // its group was deleted meanwhile
    if (!store.chat(m.chat)?.pair) for (const r of team) push(r, { message: forTeam(m) }); if (m.added) return;
    for (const id of store.chat(m.chat)?.kind === 'group' ? store.members(m.chat).map(p => p.id) : [m.chat]) if (sees(id, m)) for (const r of clients.get(id) ?? []) push(r, { message: forClient(m, id) });
  };
  const tellTeam = data => { for (const r of team) push(r, data); };
  const tellAll = data => { tellTeam(data); tellPeople([...clients.keys()]); };       // who has an account matters to everyone: anyone can be added to a project
  const tellPeople = ids => { for (const id of ids) for (const r of clients.get(id) ?? []) push(r, { chats: true }); };       // their list of chats changed
  const event = (chat, kind, person) => tell(store.addMessage({ chat, nonce: fresh(), who: 'system', kind, body: person.name, state: 'done' }));
  // This is a tool for one business, so everyone with an account can find everyone else, write to them and add them to a project.
  const contacts = id => people.accounts().filter(p => p.email && p.id !== id).sort((a, b) => a.name.localeCompare(b.name));
  const lookUp = (me, b) => {
    if (!b.email) return contacts(me.id).find(p => p.id === b.person) ?? (() => { throw new Problem('Choose a person.'); })(); limit('find ' + me.id, 40, 36e5);
    const x = people.find(b.email); if (!x) throw new Problem('Nobody has an account with that email yet.'); if (x.chat?.id === me.id) throw new Problem('That is your own email.'); return x.member ? { manager: true } : { id: x.chat.id, name: x.chat.name };
  };
  const newLink = () => randomBytes(18).toString('base64url'), newId = () => randomBytes(9).toString('base64url');
  const groupChanged = (id, also = []) => { tellTeam({ chats: true }); tellPeople([...also, ...store.members(id).map(p => p.id)]); };
  // Coming in and going out, the same for every group. A new link each time someone is taken out, or they could walk straight back in.
  const rooms = {
    open: (name, project) => store.addGroup(newId(), name, newLink(), { project }).id,
    add: (chat, id, quiet) => { if (store.member(chat, id)) return; store.addMember(chat, id); if (!quiet) event(chat, 'joined', store.chat(id)); groupChanged(chat); },
    drop: (chat, id) => { store.removeMember(chat, id); store.editChat(chat, { invite: newLink() }); event(chat, 'left', store.chat(id)); groupChanged(chat, [id]); },
    changed: groupChanged
  };
  const listen = (req, res, set, done = () => {}) => {
    res.who = people.sessionKey(req, set === team ? 'team' : 'client'); if (set === team) res.member = people.member(req).id;
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }); res.write('retry: 1500\n\n'); set.add(res);
    const beat = setInterval(() => res.write(': still here\n\n'), 25000);
    res.on('close', () => { clearInterval(beat); set.delete(res); done(); });
  };

  /* ---------- listening and translating ---------- */
  const spend = () => {                                    // a ceiling, because the client page is public and each message costs money
    const day = new Date().toISOString().slice(0, 10), used = store.get('used', {}), n = used.day === day ? used.n : 0;
    if (n >= dailyLimit) throw new LanguageError(`Today’s limit of ${dailyLimit} translations has been reached.`);
    store.set('used', { day, n: n + 1 });
  };
  // What a client sends can steer the translator, so it is only given messages that client can read.
  const earlier = (chat, id, person) => person ? seenBy(person, chat).filter(m => m.body && m.who !== 'system' && m.id < (id ?? Infinity)).slice(-10).map(m => ({ who: m.author ? store.chat(m.author)?.name ?? 'client' : m.who, body: m.body })) : store.before(chat, id, 10);
  async function understand({ chat, id = null, from, person = null, text, audio, mime }) {
    const settings = store.settings; let unclear = [];
    if (audio) { const heard = await language.transcribe(audio, mime, { words: settings.words, expect: person ? store.get('lang:' + person, 'fr') : from === 'client' ? 'fr' : 'en' }); text = heard.text; unclear = heard.unclear; }
    if (!text) return { language: 'none', text: '', english: '', french: '', doubts: [] };
    return language.translate({ text, spoken: !!audio, unclear, from, history: earlier(chat, id, person), settings });
  }
  const writerOf = m => m.who === 'client' && !m.added ? m.author ?? m.chat : null;
  const takeIn = (m, out) => ({ body: out.text, lang: out.language, english: m.english || out.english, given: { ...m.given, ...(out.french && { fr: out.french }), ...(out.english && m.who === 'team' && { en: out.english }) }, doubts: out.doubts, state: 'done', error: null });
  const listenTo = m => understand({ chat: m.chat, id: m.id, from: m.who === 'team' ? 'team' : 'client', person: writerOf(m), ...(m.kind === 'voice' && !m.body ? { audio: readFileSync(join(store.audio, m.file)), mime: m.mime } : { text: m.body }) });
  async function work(id) {
    const m = store.message(id); if (!m || m.state !== 'working') return;
    let done;
    try { spend(); done = takeIn(m, await listenTo(m)); }
    catch (e) { if (!(e instanceof LanguageError)) log(e); done = { state: 'failed', error: e instanceof LanguageError ? e.message : 'Something went wrong while translating.' }; }
    if (!closed) tell(store.patch(id, done));
  }
  // A message that was sent as it is gets its text or its translation when someone presses the button. Two people pressing at once share one request.
  const asking = new Map(), lacks = m => m.state === 'raw' || m.state === 'failed' || (m.kind === 'voice' && !m.body && m.lang !== 'none') || !m.lang || (m.lang !== 'none' && (m.lang !== 'en' && !(m.who === 'client' ? m.english : m.given.en) || m.lang !== 'fr' && !m.given.fr));
  function reveal(m) {
    if (m.state === 'working' || !lacks(m)) return m;
    if (!asking.has(m.id)) asking.set(m.id, (async () => { spend(); const out = await listenTo(m), now = store.message(m.id); if (closed || !now) return m; const done = store.patch(m.id, m.body && m.lang ? { ...takeIn(now, out), body: now.body } : takeIn(now, out)); tell(done); return done; })().finally(() => asking.delete(m.id)));
    return asking.get(m.id);
  }
  // A recording listened to while writing is not stored. Its text is remembered for a while, so sending the recording itself does not listen twice.
  const heard = new Map(), listenOnce = async (v, where) => { const k = createHash('sha256').update(v.audio).digest('hex'); if (heard.has(k)) return heard.get(k); spend(); const out = await understand({ ...where, ...v }); if (heard.size > 40) heard.delete(heard.keys().next().value); heard.set(k, out); return out; };
  const knownSound = v => heard.get(createHash('sha256').update(v.audio).digest('hex'));
  const pump = () => { while (running < 4 && queue.length) { running++; work(queue.shift()).catch(log).finally(() => { running--; if (!closed) pump(); }); } };
  const enqueue = id => { queue.push(id); pump(); };
  const again = id => { tell(store.patch(id, { state: 'working', error: null })); enqueue(id); };
  for (const id of store.inState('working')) enqueue(id);    // finish what a restart interrupted

  /* ---------- requests ---------- */
  async function raw(req, max) {
    const parts = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > max) throw new Problem('That is too large to send.', 413); parts.push(c); }
    return Buffer.concat(parts);
  }
  async function json(req) { try { return JSON.parse((await raw(req, 100e3)).toString('utf8') || '{}') ?? {}; } catch (e) { throw e instanceof Problem ? e : new Problem('That request could not be read.'); } }
  async function voice(req) {
    const mime = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (!SOUND[mime]) throw new Problem('This kind of audio is not supported.');
    const audio = await raw(req, MAX_AUDIO); if (audio.length < 200) throw new Problem('The recording is empty.');
    return { audio, mime, seconds: Math.min(3600, Math.max(0, Number(req.headers['x-seconds']) || 0)) };
  }
  const words = v => { const t = String(v ?? '').replace(/\r/g, '').trim(); if (!t) throw new Problem('Write a message first.'); if (t.length > MAX_TEXT) throw new Problem(`Messages can be up to ${MAX_TEXT} characters.`); return t; };
  const nonce = v => /^[\w-]{8,64}$/.test(v ?? '') ? v : fresh();
  const theGroup = id => { const g = theChat(id); if (g.kind !== 'group') throw new Problem('That is not a group.'); return g; };
  const thePeople = list => [...new Set(Array.isArray(list) ? list.map(String) : [])].slice(0, 100).map(theChat).filter(c => c.kind === 'direct' && !c.member && !c.closed);
  // Where a client may write: their own chat, or a group they belong to.
  const place = (me, id) => { if (!id || id === me.id) return { chat: me.id }; if (!store.member(String(id), me.id)) throw new Problem('You are not in this group.', 403); return { chat: String(id), author: me.id }; };
  const writeIn = (me, id) => { const to = place(me, id), g = store.chat(to.chat), other = g.pair && otherOf(g, me.id); if (other?.member) throw new Problem('This person is the owner of the app now. Write to them in your private chat with the owner.'); if (other?.closed) throw new Problem('This person no longer has an account.'); return to; };
  const day = v => { if (!v) return null; const d = new Date(v + 'T00:00:00Z'); if (!/^\d{4}-\d\d-\d\d$/.test(v) || Number.isNaN(+d) || d.toISOString().slice(0, 10) !== v) throw new Problem('That is not a date.'); return v; };
  const ticketFields = b => {                              // checks only the fields that were sent
    const p = {};
    if ('title' in b) { p.title = line(b.title, 200); if (!p.title) throw new Problem('Give the ticket a title.'); }
    if ('details' in b) p.details = String(b.details ?? '').replace(/\r/g, '').trim().slice(0, 8000);
    if ('status' in b) { if (!STAGES.includes(b.status)) throw new Problem('Unknown stage.'); p.status = b.status; }
    if ('priority' in b) { if (![1, 2, 3, 4].includes(b.priority)) throw new Problem('Unknown priority.'); p.priority = b.priority; }
    if ('due' in b) p.due = day(b.due);
    if ('owner' in b) { p.owner = line(b.owner, 40); const people = store.settings.people; if (p.owner && !people.includes(p.owner) && !store.isClient(p.owner)) { store.saveSettings({ people: [...people, p.owner] }); tellTeam({ chats: true }); } }
    if ('chat' in b) { p.chat = b.chat ? theChat(b.chat).id : null; const m = store.message(Number(b.message) || 0); p.message = m && !store.chat(m.chat)?.pair ? m.id : null; }
    return p;
  };
  const someoneThere = c => { if (c.member) throw new Problem(`${c.name} is the owner of the app now and no longer reads this chat.`); if (c.closed) throw new Problem('This person no longer has an account.'); return c; };
  const theChat = id => { const c = store.chat(String(id ?? '')); if (!c || c.pair) throw new Problem('That chat no longer exists.', 404); return c; };

  const personOf = member => store.q("SELECT id FROM chats WHERE member = ? AND kind = 'direct'").get(member)?.id ?? null;      // who a manager was before they were one
  const meetings = createMeetings({ store, language: () => language, spend, limit, Problem, log, raw, json, tellTeam, tellClient: (id, data) => { for (const r of clients.get(id) ?? []) push(r, data); }, work: () => work_, own: req => { const m = people.member(req); return m && personOf(m.id); }, ideasPause, ...(fetchFile && { fetchFile }) });

  const work_ = createWork({ store, language: () => language, spend, limit, Problem, tellTeam, tellClient: (id, data) => { for (const r of clients.get(id) ?? []) push(r, data); }, signedIn, colleague: people.member, rooms, lookUp, person: me, log, json, ticketFields, theChat, ...(translatePause !== undefined && { pause: translatePause }) });
  const open = {
    'GET client/state': req => {
      const c = me(req), use = Language.using(store.keys), business = store.settings.businessName; if (!c) return { business, me: null };
      return { business, me: { id: c.id, name: c.name, email: c.email ?? '', password: !!c.pass }, settings: { businessName: business, people: store.settings.people }, using: { voice: !!use.voice, text: !!use.text }, chats: chatsOf(c), contacts: contacts(c.id), owner: ownerName() };
    },
    'GET client/invite': (req, res, q) => { const g = store.groupByInvite(q.get('g') ?? ''), c = me(req); if (!g) throw new Problem('This invitation no longer works.', 404); return { name: g.name, joined: !!c && !!store.member(g.id, c.id) }; },
    'GET client/project/invite': (req, res, q) => work_.invitation(q.get('p') ?? '', me(req), signedIn(req)),
    'POST client/project/join': async req => { const b = await json(req), c = me(req); if (!c) throw new Problem('Sign in first.', 401); return work_.comeIn(c, b.p); },
    'POST client/join': async (req, res) => {
      const b = await json(req), g = store.groupByInvite(String(b.g ?? '')); if (!g) throw new Problem('This invitation no longer works.', 404);
      const c = me(req); if (!c) throw new Problem('Sign in first.', 401); if (store.member(g.id, c.id)) return { chat: g.id };
      if (store.members(g.id).length >= 200) throw new Problem('This group is full.');
      const p = work_.ofChat(g.id); if (p) work_.letIn(c.id, p); else rooms.add(g.id, c.id); return { chat: g.id };
    },
    'GET team/state': req => {
      const m = people.member(req); if (!m) return { signedIn: false };
      const k = store.keys, end = x => x && '••••' + x.slice(-4), s = store.settings;
      return {
        signedIn: true, me: { id: m.id, name: m.name, email: m.email, full: !!m.full, password: true, chat: personOf(m.id) }, settings: s,
        keys: { elevenlabs: end(k.elevenlabs), claude: end(k.claude), groq: end(k.groq) }, accounts: people.accounts(), colleagues: people.colleagues(),
        using: { ...Language.using(k), voiceSpent: !!(k.elevenlabs && language.spent), textBackup: !k.claude && !!language.groq?.onBackup }, chats: chatList()
      };
    }
  };
  // A recording that goes out as it is. If it was already listened to while writing, its text comes along.
  const keepVoice = (m, v, state) => { const file = fresh() + '.' + SOUND[v.mime], known = knownSound(v); writeFileSync(join(store.audio, file), v.audio); return store.addMessage({ ...m, kind: 'voice', file, mime: v.mime, seconds: v.seconds, state, ...(known && takeIn({ given: {}, who: m.who, english: '' }, known)) }); };
  /* groups, for both sides. The people in a project's chat are the people in the project, so those are looked after there */
  const loose = g => { if (work_.ofChat(g.id)) throw new Problem('This is the chat of a project. Change it in the project.'); return g; };
  const inGroup = (me, id) => { const g = theGroup(id); if (!store.member(g.id, me.id)) throw new Problem('You are not in this group.', 403); return g; };
  const ownGroup = (me, id) => { const g = inGroup(me, id); if (g.holder !== me.id) throw new Problem('Only whoever started this group can do that.', 403); return g; };
  const known = (me, list) => { const all = contacts(me.id); return (Array.isArray(list) ? list : []).map(id => all.find(p => p.id === id)).filter(Boolean); };
  const groupName = v => { const name = line(v, 60); if (!name) throw new Problem('Give the group a name.'); return name; };
  function startGroup(b, people, holder = null) { const g = store.addGroup(newId(), groupName(b.name), newLink(), { holder }); for (const p of people) store.addMember(g.id, p.id); groupChanged(g.id); return { chat: g.id }; }
  function saveGroup(g, b, add) {                          // a new name, more people, or a new invitation link
    loose(g); if ('name' in b) store.editChat(g.id, { name: groupName(b.name) }); if (b.link) store.editChat(g.id, { invite: newLink() }); for (const p of add) rooms.add(g.id, p.id); groupChanged(g.id); return {};
  }
  function leaveGroup(g, id) { loose(g); if (store.member(g.id, id)) rooms.drop(g.id, id); return {}; }
  function endGroup(g) {
    loose(g); const people = store.members(g.id).map(p => p.id); work_.chatGone(g.id);
    for (const f of store.removeGroup(g.id)) rmSync(join(store.audio, f), { force: true }); tellTeam({ chats: true, refresh: true }); tellPeople(people); return {};
  }
  const asClient = {
    'GET client/events': (req, res, chat) => { const set = clients.get(chat.id) ?? new Set(); clients.set(chat.id, set); listen(req, res, set, () => { if (!set.size && clients.get(chat.id) === set) clients.delete(chat.id); }); },
    'GET client/messages': (req, res, chat, q) => { const to = place(chat, q.get('chat')); return seenBy(chat.id, to.chat).map(m => forClient(m, chat.id)); },
    'POST client/read': async (req, res, chat) => { store.readBy(chat.id, place(chat, (await json(req)).chat).chat); return {}; },
    'POST client/save': async (req, res, chat) => { const name = line((await json(req)).name, 60); if (!name) throw new Problem('Enter your name.'); limit('name ' + chat.id, 20, 36e5); store.q('UPDATE chats SET name = ? WHERE id = ?').run(name, chat.id); tellAll({ chats: true, refresh: true }); return { name }; },
    // Each of these costs a translation, so one person can only ask for so many.
    'POST client/translate': async (req, res, chat) => { const b = await json(req), to = place(chat, b.chat), text = words(b.text); limit('ask ' + chat.id, 60, 6e5); spend(); return { ...await understand({ chat: to.chat, from: 'client', person: chat.id, text }), doubts: [] }; },
    'POST client/hear': async (req, res, chat, q) => { const to = place(chat, q.get('chat')), v = await voice(req); limit('ask ' + chat.id, 60, 6e5); const out = await listenOnce(v, { chat: to.chat, from: 'client', person: chat.id }); if (!out.text) throw new Problem('No words were heard in that recording.'); return { ...out, doubts: [] }; },
    'POST client/show': async (req, res, chat) => { const m = store.message(Number((await json(req)).id) || 0); if (!sees(chat.id, m)) throw new Problem('That message no longer exists.', 404); if (lacks(m) && m.state !== 'working') limit('ask ' + chat.id, 60, 6e5); return forClient(await reveal(m), chat.id); },
    'POST client/retry': async (req, res, chat) => { const m = store.message(Number((await json(req)).id) || 0); if (sees(chat.id, m) && m.state === 'failed') { limit('ask ' + chat.id, 60, 6e5); again(m.id); } return {}; },
    'POST client/send': async (req, res, chat) => {
      const b = await json(req), to = writeIn(chat, b.chat), body = words(b.body ?? b.text), n = (to.author ?? '') + nonce(b.nonce), old = store.byNonce(to.chat, n); if (old) return forClient(old, chat.id);
      limit('say ' + chat.id, 20, 6e4);
      const m = store.addMessage({ ...to, nonce: n, who: 'client', kind: 'text', body, state: 'working' }); store.readBy(chat.id, to.chat); tell(m); enqueue(m.id); return forClient(m, chat.id);
    },
    'POST client/voice': async (req, res, chat, q) => {
      const to = writeIn(chat, q.get('chat')), v = await voice(req), n = (to.author ?? '') + nonce(req.headers['x-nonce']), old = store.byNonce(to.chat, n); if (old) return forClient(old, chat.id);
      limit('say ' + chat.id, 20, 6e4); const m = keepVoice({ ...to, nonce: n, who: 'client' }, v, 'working'); store.readBy(chat.id, to.chat); tell(m); if (m.state === 'working') enqueue(m.id); return forClient(m, chat.id);
    }
  };
  // Writing to one person, or starting a group of your own.
  Object.assign(asClient, {
    'POST client/direct': async (req, res, me) => {
      const p = lookUp(me, await json(req)); if (p.manager) return { chat: me.id }; const old = store.pairOf(me.id, p.id);
      if (old) { if (old.holder !== me.id) store.q('UPDATE chats SET holder = NULL WHERE id = ?').run(old.id); return { chat: old.id }; }
      const g = store.addGroup(newId(), '', null, { pair: [me.id, p.id].sort().join('|'), holder: me.id }); for (const id of [me.id, p.id]) store.addMember(g.id, id); tellPeople([me.id]); return { chat: g.id };
    },
    'POST client/group': async (req, res, me) => { const b = await json(req); limit('group ' + me.id, 20, 36e5); return startGroup(b, [me, ...known(me, b.people)], me.id); },
    'POST client/group/save': async (req, res, me) => { const b = await json(req); return saveGroup(ownGroup(me, b.chat), b, known(me, b.add)); },
    'POST client/group/remove': async (req, res, me) => { const b = await json(req), id = String(b.person ?? me.id); return leaveGroup(id === me.id ? inGroup(me, b.chat) : ownGroup(me, b.chat), id); },
    'POST client/group/delete': async (req, res, me) => endGroup(ownGroup(me, (await json(req)).chat))
  });
  asClient['POST client/message'] = asClient['POST client/send'];
  const byWhom = (req, chat) => chat.kind === 'group' ? people.member(req).name : null, forUs = m => m && !store.chat(m.chat)?.pair ? m : null;
  const asTeam = {
    'GET team/events': (req, res) => listen(req, res, team),
    'GET team/messages': (req, res, q) => store.messages(theChat(q.get('chat')).id).map(forTeam),
    'POST team/read': async req => { store.read(theChat((await json(req)).chat).id); return {}; },
    'POST team/translate': async req => { const b = await json(req), chat = theChat(b.chat), text = words(b.text); spend(); return understand({ chat: chat.id, from: 'team', text }); },
    // Listening to a recording before it is sent. Nothing is kept until you press Send.
    'POST team/hear': async (req, res, q) => { const chat = theChat(q.get('chat')), v = await voice(req), out = await listenOnce(v, { chat: chat.id, from: 'team' }); if (!out.text) throw new Problem('No words were heard in that recording.'); return out; },
    'POST team/voice': async (req, res, q) => {
      const chat = someoneThere(theChat(q.get('chat'))), v = await voice(req), n = nonce(req.headers['x-nonce']), old = store.byNonce(chat.id, n); if (old) return forTeam(old);
      const m = keepVoice({ chat: chat.id, nonce: n, who: 'team', by: byWhom(req, chat) }, v, 'raw'); store.read(chat.id); tell(m); return forTeam(m);
    },
    'POST team/show': async req => { const m = forUs(store.message(Number((await json(req)).id) || 0)); if (!m) throw new Problem('That message no longer exists.', 404); return forTeam(await reveal(m)); },
    // Something the client sent elsewhere, such as a WhatsApp voice note. It is translated like any message, but only the team sees it.
    'POST team/add': async (req, res, q) => {
      const chat = theChat(q.get('chat')), typed = String(req.headers['content-type']).startsWith('application/json'), b = typed ? await json(req) : null, body = typed ? words(b.text) : '', v = typed ? null : await voice(req);
      const n = nonce(typed ? b.nonce : req.headers['x-nonce']), old = store.byNonce(chat.id, n); if (old) return forTeam(old);
      const author = chat.kind === 'group' ? q.get('from') ?? '' : null; if (author !== null && !store.member(chat.id, author)) throw new Problem('Choose who it is from.');
      let file; if (v) { file = fresh() + '.' + SOUND[v.mime]; writeFileSync(join(store.audio, file), v.audio); }
      const m = store.addMessage({ chat: chat.id, author, nonce: n, who: 'client', kind: v ? 'voice' : 'text', body, file, mime: v?.mime, seconds: v?.seconds, state: 'working', added: true }); store.read(chat.id); tell(m); enqueue(m.id); return forTeam(m);
    },
    'POST team/send': async req => {
      const b = await json(req), chat = someoneThere(theChat(b.chat)), body = words(b.body), n = nonce(b.nonce), old = store.byNonce(chat.id, n); if (old) return forTeam(old);
      // English goes along with French for the team alone. French goes along with English for the client too, because it says what was sent.
      const lang = ['en', 'fr', 'none'].includes(b.lang) ? b.lang : null, other = k => String(b[k] ?? '').trim().slice(0, 8000), english = lang === 'fr' ? other('english') : '', french = lang === 'en' ? other('french') : '';
      const ready = lang === 'en' || lang === 'none' || !!english;
      const m = store.addMessage({ chat: chat.id, nonce: n, who: 'team', by: byWhom(req, chat), kind: 'text', body, lang, english, ...(french && { given: { fr: french } }), state: ready ? 'done' : 'working' }); store.read(chat.id); tell(m); if (!ready) enqueue(m.id); return forTeam(m);
    },
    'POST team/retry': async req => { const m = forUs(store.message(Number((await json(req)).id) || 0)); if (m?.state === 'failed') again(m.id); return {}; },

    /* groups */
    'POST team/group': async req => { const b = await json(req); return startGroup(b, thePeople(b.people)); },
    'POST team/group/save': async req => { const b = await json(req); return saveGroup(theGroup(b.chat), b, thePeople(b.add)); },
    'POST team/group/remove': async req => { const b = await json(req); return leaveGroup(theGroup(b.chat), theChat(b.person).id); },
    // Only the owner of the app. It can't be undone.
    'POST team/account/delete': async req => {
      const b = await json(req), m = people.member(req); if (!m) throw new Problem('Sign in first.', 401); const c = people.leaving(m, b), groups = store.q('SELECT chat FROM members WHERE person = ?').all(c.id).map(r => store.chat(r.chat)).filter(g => g && !g.project && !work_.ofChat(g.id));
      work_.release(c.id); meetings.forget(c.id); store.q('UPDATE chats SET holder = NULL WHERE holder = ? AND pair IS NULL').run(c.id);
      for (const g of groups) if (g.pair) { store.removeMember(g.id, c.id); tellPeople(store.members(g.id).map(p => p.id)); } else rooms.drop(g.id, c.id);
      people.close(c.id); return { name: c.name };
    },
    'POST team/group/delete': async req => endGroup(theGroup((await json(req)).chat)),

    // What runs the app itself. Members and team members never reach this side.
    'POST team/settings': async req => {
      const b = await json(req);
      const list = [...new Set((Array.isArray(b.words) ? b.words : []).map(w => line(String(w).replace(/[<>{}[\]\\]/g, ''), 49).split(' ').slice(0, 5).join(' ')).filter(Boolean))].slice(0, 100);   // the limits ElevenLabs sets
      return store.saveSettings({ businessName: line(b.businessName, 80), about: String(b.about ?? '').trim().slice(0, 1000), words: list, ...(Array.isArray(b.people) && { people: [...new Set([...people.names(), ...b.people.map(p => line(p, 40))].filter(Boolean))].slice(0, 60) }) });
    },
    'POST team/key': async req => {
      const b = await json(req), which = ['claude', 'groq'].includes(b.which) ? b.which : 'elevenlabs', key = String(b.key ?? '').trim();
      if (!key || /\s/.test(key)) throw new Problem('Paste the key first.');
      const is = key.startsWith('sk-ant-') ? 'claude' : key.startsWith('gsk_') ? 'groq' : null, name = { claude: 'Claude', groq: 'Groq' };
      if (is && is !== which) throw new Problem(`That is a ${name[is]} key. Paste it in the ${name[is]} box.`);
      const next = makeLanguage({ ...store.keys, [which]: key }); await { claude: () => next.checkClaude(), groq: () => next.checkGroq(), elevenlabs: () => next.checkScribe() }[which]();
      store.saveKeys({ [which]: key }); language = makeLanguage(store.keys); for (const id of store.inState('failed')) again(id); meetings.forgetKeys(); work_.forgetKeys(); return {};
    }
  };
  Object.assign(open, people.open); Object.assign(asClient, people.asClient); Object.assign(asTeam, people.asTeam);
  Object.assign(asClient, meetings.asClient); Object.assign(asTeam, meetings.asTeam); Object.assign(asClient, work_.asClient); Object.assign(asTeam, work_.asTeam);
  // Whoever was still a project manager is a team member from now on, in the projects that were theirs.
  for (const m of people.managers()) { const theirs = store.q('SELECT * FROM projects WHERE owner = ? AND gone = 0').all(m.id), id = people.demote(m); for (const p of theirs) work_.letIn(id, p); }
  function sound(req, res, id) {
    const m = store.message(Number(id) || 0); if (!m?.file || !((signedIn(req) && !store.chat(m.chat)?.pair) || (me(req) && sees(me(req).id, m)))) return res.writeHead(404).end();
    const path = join(store.audio, m.file), size = statSync(path).size, r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');       // iPhones only play audio that can be asked for in parts
    let from = 0, to = size - 1;
    if (r && (r[1] || r[2])) { if (r[1]) { from = Number(r[1]); if (r[2]) to = Math.min(to, Number(r[2])); } else from = Math.max(0, size - Number(r[2])); if (from > to) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end(); }
    res.writeHead(r ? 206 : 200, { 'Content-Type': m.mime, 'Content-Length': to - from + 1, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=86400', ...(r && { 'Content-Range': `bytes ${from}-${to}/${size}` }) });
    createReadStream(path, { start: from, end: to }).on('error', () => res.destroy()).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    const send = (code, body) => { if (res.headersSent) return; res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin'); res.setHeader('Content-Security-Policy', CSP);
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname === '/health') { store.q('SELECT 1').get(); return send(200, { ok: true }); }       // the host asks this to see whether the app is well
      if (url.pathname.startsWith('/api/')) {
        const path = url.pathname.slice(5), key = `${req.method} ${path}`;
        if (req.method === 'GET' && path.startsWith('audio/')) return sound(req, res, path.slice(6));
        if (req.method === 'GET' && path.startsWith('file/')) return work_.serve(req, res, path.slice(5), url.searchParams);
        if (path.startsWith('in/')) return send(200, await meetings.receive(req, path.slice(3)));       // Zapier and other tools: the secret in the address is the key
        if (req.method === 'POST' && req.headers['x-chat'] !== '1') throw new Problem('Not allowed.', 403);       // other websites cannot add this header
        let fn = open[key], arg = url.searchParams;
        if (!fn && asClient[key]) { fn = asClient[key]; arg = me(req); if (!arg) throw new Problem('Start the chat first.', 401); }
        if (!fn && asTeam[key]) { fn = asTeam[key]; arg = url.searchParams; if (!signedIn(req)) throw new Problem('Sign in first.', 401); }
        if (!fn) throw new Problem('Not found.', 404);
        const out = await fn(req, res, arg, url.searchParams); if (out !== undefined) send(200, out); return;
      }
      if (['/team', '/signup', '/team-signup'].includes(url.pathname) && req.method === 'GET') return res.writeHead(302, { Location: '/' }).end();       // addresses from before there was one page for everyone
      const name = url.pathname === '/' ? 'app.html' : url.pathname.slice(1);
      if (req.method !== 'GET' || !/^[\w-]+\.(html|css|js|svg|woff2)$/.test(name)) return res.writeHead(404).end('Not found');
      if (name === 'app.html') { const page = (await readFile(join(PUBLIC, name), 'utf8')).replaceAll('{side}', signedIn(req) ? 'team' : 'client'); res.writeHead(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' }); return res.end(page); }
      const file = await readFile(join(PUBLIC, name)); res.writeHead(200, { 'Content-Type': TYPES[extname(name)], 'Cache-Control': name.endsWith('.woff2') ? 'public, max-age=31536000' : 'no-cache' }); res.end(file);
    } catch (e) {
      if (e?.code === 'ENOENT') return res.headersSent ? res.end() : res.writeHead(404).end('Not found');
      if (e instanceof Problem) return send(e.code, { error: e.message });
      if (e instanceof LanguageError) return send(502, { error: e.message });
      log(e); send(500, { error: 'Something went wrong. Try again.' });
    }
  });
  server.keepAliveTimeout = 75000; server.headersTimeout = 80000;       // longer than the 60 seconds a host keeps its own side open, or requests now and then fail
  // Before a restart: no new requests, the running ones may end. Open pages connect again by themselves.
  server.finish = ms => new Promise(done => { closed = true; const t = setTimeout(() => { server.closeAllConnections(); done(); }, ms); server.close(() => { clearTimeout(t); done(); }); for (const r of [...team, ...[...clients.values()].flatMap(s => [...s])]) r.end(); meetings.stop(); work_.stop(); server.closeIdleConnections(); });
  server.stop = () => { closed = true; meetings.stop(); work_.stop(); server.closeAllConnections(); return new Promise(r => server.close(r)); };
  return server;
}
