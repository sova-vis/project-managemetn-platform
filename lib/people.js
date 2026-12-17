// Who is who. The owner makes the accounts, and everyone signs in on the same page. Only the first account of a new app is made there.
// What an account can reach depends on what others gave it:
//   member           has an account, and a private chat with us. Can start projects, and then owns them
//   team member      was added to a project, and works in it and in its group chat
//   project manager  was given access by a project owner who has it too: every project and group, and the app settings with the keys
//   owner            the one who runs the app. Also decides who keeps that access
// Members and team members are rows in chats, the other two are rows in team (full = 1 is the owner).
import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

const hash = t => createHash('sha256').update(String(t)).digest('hex'), fresh = () => randomBytes(24).toString('base64url');
const seal = (password, salt = randomBytes(16).toString('hex')) => ({ salt, hash: scryptSync(password, salt, 32).toString('hex') });
const opens = (password, s) => timingSafeEqual(Buffer.from(seal(password, s.salt).hash, 'hex'), Buffer.from(s.hash, 'hex'));
const NOBODY = seal(fresh()), MONTH = 30 * 864e5, YEAR = 365 * 864e5, WEEK = 7 * 864e5;

export function createPeople({ store, Problem, json, line, limit, ip, password, hosted, changed, joined, signOut }) {
  const q = sql => store.q(sql), low = s => s.toLocaleLowerCase('fr');
  const cookie = (req, name) => String(req.headers.cookie ?? '').split(';').map(c => c.trim()).find(c => c.startsWith(name + '='))?.slice(name.length + 1) ?? '';
  const bake = (req, name, value, age) => `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`;
  const atThisComputer = req => !hosted && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '') && !req.headers['x-forwarded-for'];

  const members = () => q('SELECT * FROM team ORDER BY id').all(), memberById = id => q('SELECT * FROM team WHERE id = ?').get(Number(id) || 0);
  q('DELETE FROM team WHERE pass IS NULL AND linked = 0').run();       // names that were listed before there were accounts. They can still be given tickets
  const byEmail = email => { const m = q('SELECT * FROM team WHERE email = ?').get(email); if (m) return { member: m, pass: m.pass }; const c = q('SELECT * FROM chats WHERE email = ?').get(email); return c ? { chat: c, pass: c.pass } : null; };
  const key = (req, name) => { const t = cookie(req, name); return t ? hash(t) : ''; };

  /* ---------- who is asking ---------- */
  const member = req => { const k = key(req, 'team'), s = k && store.session(k), m = s && s.member && memberById(s.member); return m?.pass ? m : null; };
  const client = req => { const k = key(req, 'chat'); if (!k) return null; const s = store.session(k); return (s?.chat ? store.chat(s.chat) : store.chatByToken(k)) ?? null; };
  // Until the app has an owner, whoever uses it on its own computer can say it is theirs. A hosted copy asks for the password it was started with.
  const owned = () => members().some(m => m.pass);
  const ownable = req => owned() ? null : atThisComputer(req) ? 'yes' : password ? 'password' : null;

  /* ---------- checks ---------- */
  const emailOf = v => { const e = String(v ?? '').trim().toLowerCase(); if (e.length > 120 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(e)) throw new Problem('Enter a valid email.'); return e; };
  const passOf = v => { const p = String(v ?? ''); if (p.length < 8) throw new Problem('Use at least 8 characters for the password.'); if (p.length > 200) throw new Problem('That password is too long.'); return p; };
  const free = (email, self = {}, taken = 'That email already has an account. Sign in with it.') => { const x = byEmail(email); if (x && !(x.member && x.member.id === self.member) && !(x.chat && x.chat.id === self.chat)) throw new Problem(taken); };
  const freeName = (name, id = 0) => { if (members().some(m => m.id !== id && low(m.name) === low(name))) throw new Problem('A project manager already has that name.'); };

  /* ---------- signing in ---------- */
  function enter(req, res, { member = null, chat = null }) {
    const t = fresh(), client = !!chat, age = client ? YEAR : MONTH; for (const n of ['team', 'chat']) { const k = key(req, n); if (k) store.endSession(k); }       // one browser is one person
    store.addSession(hash(t), Date.now() + age, member, chat);
    res.setHeader('Set-Cookie', [bake(req, client ? 'chat' : 'team', t, age / 1000), bake(req, client ? 'team' : 'chat', '', 0)]); return { side: client ? 'client' : 'team' };
  }
  const setPass = ({ member, chat }, email, pass) => {
    if (member) q('UPDATE team SET email = ?, pass = COALESCE(?, pass) WHERE id = ?').run(email, pass && JSON.stringify(seal(pass)), member); else q('UPDATE chats SET email = ?, pass = COALESCE(?, pass) WHERE id = ?').run(email, pass && JSON.stringify(seal(pass)), chat);
  };
  // After a new password, every other browser has to sign in again.
  const endOthers = (who, keep = '') => { q('DELETE FROM sessions WHERE token <> ? AND (member = ? OR chat = ?)').run(keep, who.member ?? -1, who.chat ?? ''); if (who.chat) q('UPDATE chats SET token = ? WHERE id = ?').run('none:' + fresh(), who.chat); signOut(who, keep); };
  const listName = name => { const s = store.settings; if (!s.people.includes(name)) store.saveSettings({ people: [...s.people, name] }); };

  const linkFor = who => { q('DELETE FROM links WHERE until < ? OR member = ? OR chat = ?').run(Date.now(), who.member ?? -1, who.chat ?? ''); const code = fresh(); q('INSERT INTO links(code, member, chat, until) VALUES(?, ?, ?, ?)').run(hash(code), who.member ?? null, who.chat ?? null, Date.now() + WEEK); return code; };
  const theLink = code => { const l = q('SELECT * FROM links WHERE code = ? AND until > ?').get(hash(code ?? ''), Date.now()), m = l?.member && memberById(l.member), c = l?.chat && store.chat(l.chat); if (!m && !c) throw new Problem('This link no longer works.', 404); return { member: m || null, chat: c || null, name: (m || c).name, email: (m || c).email ?? '' }; };

  const short = v => String(v ?? '').slice(0, 200);
  const rename = (m, name) => store.all(() => { q('UPDATE team SET name = ? WHERE id = ?').run(name, m.id); q('UPDATE tickets SET owner = ? WHERE owner = ?').run(name, m.name); const p = store.settings.people; store.saveSettings({ people: [...new Set([...p.map(x => x === m.name ? name : x), name])] }); });      // their tickets keep following them

  /* ---------- giving access, and taking it back ---------- */
  // Their email and password stay the same. Someone who never chose those gets a personal link instead.
  function promote(chat, { full = false, given = null } = {}) {
    const c = store.chat(chat), name = line(c.name, 40); freeName(name); const taken = members().map(m => m.name), listed = [low(name), low(name).split(' ')[0]].map(n => store.settings.people.find(p => low(p) === n && !taken.includes(p))).find(Boolean);
    const id = store.addColleague(name, full, true); q('UPDATE team SET given = ? WHERE id = ?').run(given, id); if (listed) rename({ id, name: listed }, name); listName(name);       // tickets given to their name before are theirs now
    store.all(() => { q('UPDATE chats SET email = NULL, pass = NULL, member = ? WHERE id = ?').run(id, c.id); q('DELETE FROM links WHERE chat = ?').run(c.id); if (c.pass) q('UPDATE team SET email = ?, pass = ? WHERE id = ?').run(c.email, c.pass, id); q('UPDATE projects SET owner = ?, holder = NULL WHERE holder = ?').run(id, c.id); }); endOthers({ chat: c.id }); changed();
    return { id, name, ...(!c.pass && { code: linkFor({ member: id }) }) };
  }
  // Back to the projects they were added to. The projects they own go to the owner of the app.
  function demote(m, me) {
    const c = q('SELECT * FROM chats WHERE member = ?').get(m.id) ?? store.addChat(randomBytes(9).toString('base64url'), 'none:' + fresh(), m.name), boss = me.full ? me : members().find(x => x.full) ?? me;
    store.all(() => {
      q('DELETE FROM team WHERE id = ?').run(m.id); q('DELETE FROM links WHERE member = ?').run(m.id); q('UPDATE chats SET member = NULL, name = ?, email = ?, pass = ? WHERE id = ?').run(m.name, m.email, m.pass, c.id);
      q('UPDATE projects SET owner = ? WHERE owner = ?').run(boss.id, m.id); store.saveSettings({ people: store.settings.people.filter(p => p !== m.name) });
    });
    endOthers({ member: m.id }); changed(); return c.id;
  }

  /* ---------- deleting an account ---------- */
  // Who could be deleted: everyone except the owners of the app.
  const accounts = () => q("SELECT id, name, email FROM chats WHERE kind = 'direct' AND member IS NULL AND closed = 0 ORDER BY name COLLATE NOCASE").all().map(c => ({ id: c.id, name: c.name, email: c.email ?? '' }));
  function leaving(me, b) {
    if (!me.full) throw new Problem('Only the owner of this app can do that.', 403);
    const m = b.member ? memberById(b.member) : null, c = b.member ? null : store.chat(String(b.chat ?? '')); if (b.member ? !m : c?.kind !== 'direct' || c.closed || c.member) throw new Problem('That account no longer exists.', 404);
    if (m?.full) throw new Problem('An owner of the app can’t be deleted.', 403); if (!m) return c;
    return store.chat(demote(m, me));      // a project manager becomes a member first
  }
  // The row stays with nothing but the name, so what they wrote still says who wrote it. Their email is free again.
  function close(id) {
    store.all(() => { q('UPDATE chats SET email = NULL, pass = NULL, closed = ? WHERE id = ?').run(Date.now(), id); q('DELETE FROM links WHERE chat = ?').run(id); q('DELETE FROM seen WHERE reader = ?').run(id); q('DELETE FROM kv WHERE key = ?').run('lang:' + id); });
    endOthers({ chat: id }); changed();
  }

  function make(b, nameless) {
    const name = line(b.name, 60); if (!name) throw new Problem(nameless); const email = emailOf(b.email), pass = passOf(b.password); free(email, {}, 'Someone already has an account with that email.');
    const c = store.addChat(randomBytes(9).toString('base64url'), 'none:' + fresh(), name); setPass({ chat: c.id }, email, pass); joined(); return { id: c.id, name, email };
  }

  const open = {
    'GET enter': req => { const m = member(req), c = !m && client(req), own = c?.pass && ownable(req); return { in: m ? 'team' : c ? 'client' : null, business: store.settings.businessName, ...(own && { own, name: c.name }), ...(!m && !c && !owned() && { first: true }) }; },
    'POST enter': async (req, res) => {
      limit('login ' + ip(req), 10, 9e5); const b = await json(req), mail = short(b.email).trim().toLowerCase(); limit('login ' + mail, 30, 9e5); const x = byEmail(mail), right = opens(short(b.password), x?.pass ? JSON.parse(x.pass) : NOBODY);
      if (x?.pass && right) return enter(req, res, { member: x.member?.id, chat: x.chat?.id }); throw new Problem('That email or password is not right.', 401);
    },
    'POST enter/own': async (req, res) => {                  // the first one in charge
      limit('login ' + ip(req), 10, 9e5); const b = await json(req), c = client(req), how = ownable(req); if (member(req) || !c?.pass) throw new Problem('Sign in first.', 401);
      if (!how) throw new Problem('Only the owner of this app can do that.', 403); if (how === 'password' && hash(short(b.password)) !== hash(password)) throw new Problem('That password is not right.', 403);
      const { id } = promote(c.id, { full: true }); q('UPDATE projects SET owner = ? WHERE owner IS NULL AND holder IS NULL').run(id); return enter(req, res, { member: id });
    },
    'POST enter/new': async (req, res) => {                  // only until the app has an owner, who makes the other accounts
      const b = await json(req); if (owned()) throw new Problem('Ask the owner of this app to create an account for you.', 403); limit('start ' + ip(req), 10, 36e5); return enter(req, res, { chat: make(b, 'Enter your name.').id });
    },
    'GET enter/link': (req, res, p) => { const l = theLink(p.get('k')); return { name: l.name, email: l.email, team: !!l.member }; },
    'POST enter/link': async (req, res) => {
      limit('link ' + ip(req), 20, 9e5); const b = await json(req), l = theLink(b.k), who = { member: l.member?.id, chat: l.chat?.id }, email = emailOf(b.email), pass = passOf(b.password); free(email, who);
      setPass(who, email, pass); q('DELETE FROM links WHERE code = ?').run(hash(b.k)); endOthers(who); changed(); return enter(req, res, who);
    },
    'POST leave': (req, res) => { for (const n of ['team', 'chat']) { const k = key(req, n); if (k) store.endSession(k); } res.setHeader('Set-Cookie', [bake(req, 'team', '', 0), bake(req, 'chat', '', 0)]); return {}; }
  };

  // Your own email and password.
  const signin = side => async req => {
    const row = side === 'team' ? member(req) : client(req), who = side === 'team' ? { member: row.id } : { chat: row.id }, b = await json(req), email = emailOf(b.email); free(email, who);
    if (row.pass) { limit(`pass ${side} ${row.id}`, 10, 9e5); if (!opens(String(b.current ?? '').slice(0, 200), JSON.parse(row.pass))) throw new Problem('Your current password is not right.'); }
    const pass = row.pass && !b.password ? null : passOf(b.password), keep = key(req, side === 'team' ? 'team' : 'chat');
    setPass(who, email, pass); if (pass) { if (side === 'client' && !store.session(keep)) store.addSession(keep, Date.now() + YEAR, null, row.id); endOthers(who, keep); } changed(); return {};
  };
  const asClient = { 'POST client/signin': signin('client') };
  const asTeam = {
    'POST team/signin': signin('team'),
    'POST team/me': async req => {
      const m = member(req), name = line((await json(req)).name, 40); if (!name) throw new Problem('Enter your name.'); if (name === m.name) return {}; freeName(name, m.id); rename(m, name); changed(); return {};
    }
  };
  // Access is taken back by whoever gave it, or by the owner of the app. Nobody changes their own, so there is always an owner.
  const mayChange = (me, m) => m.id !== me.id && (!!me.full || (!m.full && m.given === me.id));
  const other = (req, id) => { const m = memberById(id); if (!m) throw new Problem('That person is no longer a project manager.', 404); if (!mayChange(member(req), m)) throw new Problem(m.id === member(req).id ? 'You can’t change your own access.' : 'Only the owner of the app, or whoever gave them access, can change this.', 403); return m; };
  Object.assign(asTeam, {
    'POST team/account': async req => { const b = await json(req); if (!member(req)?.full) throw new Problem('Only the owner of this app can do that.', 403); return make(b, 'Enter their name.'); },
    'POST team/person/save': async req => { const b = await json(req); if (!member(req).full) throw new Problem('Only the owner of this app can do that.', 403); const m = other(req, b.id); q('UPDATE team SET full = ? WHERE id = ?').run(b.full ? 1 : 0, m.id); changed(); return {}; },
    'POST team/person/remove': async req => { const m = other(req, (await json(req)).id); demote(m, member(req)); return {}; },
    'POST team/link': async req => { const b = await json(req); if (b.member) return { code: linkFor({ member: other(req, b.member).id }) }; const c = store.chat(String(b.chat ?? '')); if (c?.kind !== 'direct' || c.member || c.closed) throw new Problem('Choose a person.'); return { code: linkFor({ chat: c.id }) }; }
  });
  const list = me => members().map(m => ({ id: m.id, name: m.name, email: m.email ?? '', full: !!m.full, ready: !!m.pass, you: m.id === me.id, mine: mayChange(me, m) }));
  const find = email => byEmail(String(email ?? '').trim().toLowerCase().slice(0, 120));
  return { promote, find, accounts, leaving, close, memberById, member, client, open, asClient, asTeam, list, names: () => members().map(m => m.name), colleagues: () => members().map(m => ({ id: m.id, name: m.name })), sessionKey: (req, side) => key(req, side === 'team' ? 'team' : 'chat') };
}
