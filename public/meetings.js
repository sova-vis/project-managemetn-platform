// Meetings recorded with Plaud: the list, the reading page, and the window that connects a client's Plaud. Clients see their own.
import { h, fill, api, avatar, clock, ICON } from './shared.js';
import { app, toast, failed, run, dialog, shutButton, copy } from './ui.js';
import { side, team, lang, locale, L, t as T, tongue as tongueOf } from './lang.js';
import { newTicket, swatch } from './ticket.js';
import { share, shareChanged } from './sharing.js';
import { panel, many, SUGGESTIONS } from './ideas.js';
import { call, menu } from './talk.js';

let box = null, all = [], el = null, pid = null, openId = null, full = null, tab = 'summary', original = !team && lang === 'fr', q = '', asked = 0;
const at = m => m.held ?? m.ts, MEETING = L('Meeting', 'Réunion'), name = m => (lang === 'en' && m.titleEn) || m.title || MEETING;
const day = ts => { const d = new Date(ts), t = new Date(), y = new Date(); y.setDate(y.getDate() - 1); return d.toDateString() === t.toDateString() ? T.today : d.toDateString() === y.toDateString() ? T.yesterday : d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== t.getFullYear() && { year: 'numeric' }) }); };
const place = { Plaud: L('From Plaud', 'Depuis Plaud'), Zapier: L('From Zapier', 'Depuis Zapier'), Upload: team ? 'Uploaded by hand' : L('Uploaded by you', 'Envoyée à la main'), Link: L('Sent automatically', 'Envoyée automatiquement') }, CONNECT = L('Connect Plaud', 'Connecter Plaud');

// A meeting belongs to a person. It shows in every project they are in, until someone files it under one of them.
const homes = m => app.projects.has(m.project) ? [m.project] : team ? [...app.projects.values()].filter(p => p.people.some(x => x.id === m.chat) || (m.chat === app.S.me.chat && p.owner?.id === app.S.me.id)).map(p => p.id) : [...app.projects.keys()];
const within = (m, p) => { const h = homes(m); return p === 'none' ? !h.length : h.includes(p); }, here = () => all.filter(m => within(m, pid));
export const unseen = p => all.filter(m => !m.seen && within(m, p)).length;
export const loose = () => all.some(m => !homes(m).length);
// Where a meeting is found: in the project that is open when it is there, otherwise in the first one that has it.
export const path = (id, part) => { const m = all.find(x => x.id === Number(id)), h = m ? homes(m) : []; const last = app.start().split('/')[1], p = !m ? app.here() ?? last : h.includes(app.here()) ? app.here() : h[0]; return `projects/${p ?? 'none'}/meetings${id ? '/' + id : ''}${part ? '/' + part : ''}`; };
const base = () => `projects/${pid}/meetings`;
// The suggestions of a meeting are ready: say so, wherever you are.
const found = (old, m) => { if (old?.ideasState === 'working' && m.ideasState === 'done' && m.ideas && !(openId === m.id && tab === 'ideas')) toast(L(`${many(m.ideas)} from “${name(m)}”`, `${many(m.ideas)} tirées de « ${name(m)} »`), () => app.go(path(m.id, 'ideas')), L('See', 'Voir')); };
export const touched = () => { if (full?.ideas?.some(i => i.waits)) fetchFull(openId).catch(() => {}); };       // a translation came in
export async function reload() { const was = new Map(all.map(m => [m.id, m])); all = await api(side + '/meetings'); if (!team) for (const m of all) found(was.get(m.id), m); shareChanged(); list(); app.meetingsChanged?.(); if (openId) await fetchFull(openId).catch(() => {}); else if (el && !full) blank(); }
export function arrive(m) {
  const old = all.find(x => x.id === m.id); all = all.filter(x => x.id !== m.id);
  if (!m.gone) { all.push(m); all.sort((a, b) => at(b) - at(a) || b.id - a.id); if (!old && !m.seen) toast(`New meeting from ${m.name}`, () => app.go(path(m.id)), 'Open'); else found(old, m); }
  list(); app.meetingsChanged?.(); if (m.id === openId && !m.gone) fetchFull(m.id).catch(() => {}); else if (el && !openId) blank();
}

/* ---------- the list ---------- */
export function view(id, part, project) {
  const moved = pid !== project; pid = project; if (el && !moved) el.classList.toggle('one', !!id); else el = h('div.inbox.meetings' + (id ? '.one' : ''), {}, h('section.side', { 'aria-label': T.meetings },
    h('header.bar', {}, h('h1', {}, T.meetings), h('button.ic', { type: 'button', 'aria-label': CONNECT, title: CONNECT, onclick: () => connect() }, ICON.link())),
    h('div.find', {}, ICON.search(), h('input', { type: 'search', placeholder: L('Search meetings', 'Chercher une réunion'), 'aria-label': L('Search meetings', 'Chercher une réunion'), value: q, oninput: e => { q = e.target.value.trim().toLowerCase(); list(); } })), h('div.mlist')), h('section.thread', { 'aria-label': MEETING }));
  if (id && Number(id) === openId && full) { if (part === 'ideas') { tab = 'ideas'; draw(false); } return el; } openId = null; full = null; list(); if (id) open(Number(id), part); else blank(); return el;
}
export const leave = () => { el = null; pid = null; box = null; openId = null; full = null; };
function list() {
  const box = el?.querySelector('.mlist'); if (!box) return; let last = '';
  const top = box.scrollTop, hits = here().filter(m => !q || [m.title, m.titleEn, m.name, m.peek].join(' ').toLowerCase().includes(q));
  box.replaceChildren(...(hits.length ? hits.flatMap(m => {
    const d = day(at(m)), doing = team && m.state === 'summary' ? ' · Translating…' : team && m.state === 'files' ? ' · Fetching the file…' : m.ideas ? ' · ' + many(m.ideas) : '';
    const row = h('button.c' + (m.seen ? '' : '.new'), { type: 'button', 'aria-current': m.id === openId && 'true', onclick: () => app.go(base() + '/' + m.id) }, team ? avatar(m.name) : h('span.av.file', {}, ICON.note()),
      h('span', {}, h('span.a', {}, h('b', { dir: 'auto' }, name(m)), h('time', {}, clock(at(m)))), h('span.p', {}, h('span', { dir: 'auto' }, (team ? m.name : place[m.source] ?? m.source) + doing), !m.seen && h('i.newdot', { 'aria-label': T.fresh }))));
    if (d === last) return [row]; last = d; return [h('p.when', {}, d), row];
  }) : [h('p.none', {}, q ? L('No meeting matches that.', 'Aucune réunion trouvée.') : team ? 'Meetings appear here as soon as someone’s Plaud sends them.' : L('Your meetings appear here as soon as Plaud sends them.', 'Vos réunions apparaissent ici dès que Plaud les envoie.'))])); box.scrollTop = top;
}
function blank() {
  el.querySelector('.thread').replaceChildren(h('div.blank', {}, ICON.meet(), here().length ? [h('h2', {}, L('Choose a meeting', 'Choisissez une réunion')), h('p', {}, team ? 'Read the summary in English, then the whole conversation.' : L('Read the summary, then the whole conversation.', 'Lisez le résumé, puis toute la conversation.'))]
    : [h('h2', {}, L('No meetings yet', 'Aucune réunion')), h('p', {}, team ? 'Connect a Plaud once. After that, every meeting it records arrives here by itself, with its summary and suggested tickets.' : L('Connect Plaud once. After that, every meeting you record is shared with us by itself, with its summary.', 'Connectez Plaud une seule fois. Ensuite, chaque réunion enregistrée nous parvient toute seule, avec son résumé.')), h('button.btn.pri', { type: 'button', onclick: () => connect() }, ICON.link(), CONNECT)]));
}

/* ---------- one meeting ---------- */
async function open(id, part) {
  openId = id; original = !team && lang === 'fr'; const n = ++asked; list();
  try {
    const m = await call('meeting?id=' + id); if (n !== asked || openId !== id) return; if (m.gone) return app.go(base());
    full = m; tab = part === 'ideas' ? 'ideas' : m.hasSummary || !m.hasTranscript ? 'summary' : 'transcript'; draw(); if (team && !m.seen) await api('team/meeting/seen', { id });
  } catch (e) { if (e.status === 404) app.go(base()); else failed(e); }
}
async function fetchFull(id) { const m = await call('meeting?id=' + id); if (openId === id && el) { full = m; draw(); } }

function draw(keepPlace = true) {
  const m = full, shown = el.querySelector('.ideas'); if (tab === 'ideas' && keepPlace && shown && shown === box && box.of === m.id) { box.update(m); const n = el.querySelector('[data-f=ideas] .badge'); n.hidden = !m.ideas.some(i => i.state === 'new'); n.textContent = m.ideas.filter(i => i.state === 'new').length; return; }       // someone may be typing there
  const news = m.ideas.filter(i => i.state === 'new').length, foreign = !['en', 'none'].includes(m.lang), away = foreign && !original, top = keepPlace ? el.querySelector('.read')?.scrollTop ?? 0 : 0, focus = document.activeElement?.dataset?.f;
  const part = (key, label) => h('button', { type: 'button', 'data-f': key, 'aria-pressed': String(tab === key), onclick: () => { tab = key; draw(false); } }, label);
  const tongue = (v, label) => h('button', { type: 'button', 'data-f': 'lang' + v, 'aria-pressed': String(original === v), onclick: () => { original = v; draw(); } }, label);
  const remove = run(async () => { await api('team/meeting/delete', { id: m.id }); app.go(base()); toast('Meeting deleted.', run(() => api('team/meeting/delete', { id: m.id, undo: true })), 'Undo'); });
  const makeTicket = () => newTicket({ title: name(m).slice(0, 200), chat: m.chat, project: typeof pid === 'number' ? pid : null, details: `${L(`From the meeting “${name(m)}”`, `D’après la réunion « ${name(m)} »`)}, ${new Date(at(m)).toLocaleDateString(locale, { day: 'numeric', month: 'long' })}.` });
  fill(el.querySelector('.thread'),
    h('header.bar', {}, h('button.ic.back', { type: 'button', 'aria-label': L('Back', 'Retour'), onclick: () => app.go(base()) }, ICON.back()),
      team ? h('button.who', { type: 'button', title: 'Open the chat', onclick: () => app.go('chat/' + m.chat) }, avatar(m.name), h('div', {}, h('h2', {}, m.name), h('small', {}, place[m.source] ?? m.source))) : h('div.who', {}, h('span.av.file', {}, ICON.note()), h('div', {}, h('h2', {}, MEETING), h('small', {}, place[m.source] ?? m.source))),
      h('button.btn', { type: 'button', onclick: makeTicket, 'aria-label': T.newTicket }, ICON.ticket(), h('span.word', {}, T.newTicket)),
      team && h('button.ic', { type: 'button', 'aria-label': 'Delete meeting', title: 'Delete meeting', onclick: remove }, ICON.trash())),
    h('div.read', { tabindex: 0 }, h('article', {}, h('p.meta', {}, `${day(at(m))}, ${clock(at(m))}`, app.projects.size > 1 && filed(m)), h('h1', { dir: 'auto' }, away ? m.titleEn || m.title || MEETING : m.title || MEETING),
      h('div.choose', {}, h('div.seg', { role: 'group', 'aria-label': L('Part', 'Partie') }, (m.hasSummary || !m.hasTranscript) && part('summary', L('Summary', 'Résumé')), m.hasTranscript && part('transcript', L('Transcript', 'Transcription')), (m.hasSummary || m.hasTranscript) && part('ideas', [SUGGESTIONS, h('i.badge', { hidden: !news }, news)])), h('span.gap'),
        foreign && tab !== 'ideas' && (m.hasSummary || m.hasTranscript) && h('div.seg', { role: 'group', 'aria-label': L('Language', 'Langue') }, ...[tongue(false, tongueOf('en')), tongue(true, tongueOf(m.lang))][lang === 'fr' ? 'reverse' : 'slice']())),
      team && m.state === 'failed' && h('p.trouble', {}, m.error + ' ', h('button.link', { type: 'button', onclick: again }, 'Try again')), tab === 'ideas' ? box = panel(m) : tab === 'summary' ? summary(m, away) : transcript(m, away),
      tab !== 'ideas' && m.rest?.length > 0 && h('details.rest', {}, h('summary', {}, 'Other details that came with it'), h('dl', {}, m.rest.map(([k, v]) => [h('dt', {}, k.replaceAll('_', ' ')), h('dd', { dir: 'auto' }, v)]))))));
  el.querySelector('.read').scrollTop = top; if (focus) el.querySelector(`[data-f="${focus}"]`)?.focus({ preventScroll: true });
}
// Files the meeting under one project, so the others it could belong to no longer show it.
function filed(m) {
  const p = app.projects.get(m.project), title = L('Which project is this meeting about?', 'De quel projet parle cette réunion ?');
  const set = project => run(async () => { await api(side + '/meeting/project', { id: m.id, project }); await reload(); if (project && project !== pid) app.go(`projects/${project}/meetings/${m.id}`); });
  const b = h('button.chip', { type: 'button', 'data-f': 'filed', title, 'aria-expanded': 'false', onclick: () => menu(b, [...[...app.projects.values()].map(x => ({ text: x.name, icon: swatch(x), on: x.id === m.project, pick: set(x.id) })), m.project && { text: L('Show it in every project', 'L’afficher dans tous les projets'), icon: ICON.x(), pick: set(null) }], title) }, p ? swatch(p) : ICON.folder(), h('span.cut', {}, p?.name ?? L('Choose its project', 'Choisir son projet')), ICON.down()); return b;
}
const NOT_YET = L('Not translated into English yet. You can read the original.', 'Pas encore traduit en anglais. Vous pouvez lire l’original.');
const again = run(() => api('team/meeting/translate', { id: full.id }));
const working = text => h('p.wait', {}, h('span.dot'), text);
const notRead = (m, k) => h('p.trouble', {}, m.state === 'files' ? 'Fetching the file…' : ['It came as a file that can’t be read here, such as a PDF. In their Zap, choose a text format for the transcript and summary. ', /^https:/.test(m.files[k]) && h('a', { href: m.files[k], target: '_blank', rel: 'noreferrer' }, 'Open the file')]);

function summary(m, away) {
  if (!m.hasSummary) return m.files?.summary ? notRead(m, 'summary') : m.files?.transcript ? notRead(m, 'transcript') : h('p.soft', {}, L('This meeting came without a summary.', 'Cette réunion est arrivée sans résumé.'));
  if (away && !m.summaryEn) return !team ? h('p.soft', {}, NOT_YET) : m.state === 'failed' ? h('p.soft', {}, 'Not translated yet. You can read the original.') : working('Translating the summary…');
  return h('div.text', { dir: 'auto', lang: away ? 'en' : m.lang }, rich(away ? m.summaryEn : m.summary));
}
function transcript(m, away) {
  const out = [], english = away && m.done > 0;
  if (away && !team && m.done < m.parts) out.push(h('p.soft', {}, NOT_YET)); else if (away && m.done < m.parts) {
    const left = m.parts - m.done, minutes = Math.ceil(left / (app.S.using.text === 'groq' ? 3 : 5));
    out.push(m.state === 'transcript' ? h('div.ongoing', { role: 'status' }, h('p', {}, h('span.dot'), `Translating, part ${m.done + 1} of ${m.parts}`), h('div.track', {}, portion(m.done / m.parts)))
      : h('div.offer', {}, h('p', {}, (m.done ? `${m.done} of ${m.parts} parts are translated.` : 'The conversation is not translated yet.') + (left > 2 ? ` It takes about ${minutes} minute${minutes > 1 ? 's' : ''}, and you can leave this page.` : '')), h('button.btn.pri', { type: 'button', disabled: m.state === 'summary', onclick: again }, m.done ? 'Continue' : 'Translate to English')));
  }
  out.push(h('div.talk', { dir: 'auto', lang: english ? 'en' : m.lang }, talk(english ? m.transcriptEn : m.transcript))); return out;
}
const portion = part => { const i = h('i'); i.style.width = Math.max(3, part * 100) + '%'; return i; };

// Plaud writes its summaries in Markdown. Everything is added as text, so nothing in a meeting can run here.
const inline = s => s.split(/(\*\*[^*]+\*\*)/).map(x => /^\*\*.+\*\*$/.test(x) ? h('b', {}, x.slice(2, -2)) : x.replace(/`/g, ''));
export function rich(text) {
  const out = []; let ul = null;
  for (const raw of text.split('\n')) {
    const l = raw.trim(); let m; if (!l || /^([-*_]\s*){3,}$/.test(l)) { ul = null; continue; }
    if ((m = /^(#{1,6})\s+(.*)/.exec(l))) { ul = null; out.push(h(m[1].length < 3 ? 'h2' : 'h3', {}, inline(m[2]))); continue; }
    if ((m = /^(?:[-*•]|\d+[.)])\s+(?:\[([ xX])\]\s*)?(.*)/.exec(l))) {
      const numbered = /^\d/.test(l), deep = /^(\s{2,}|\t)/.test(raw); if (!ul || ((ul.tagName === 'OL') !== numbered && !deep)) { ul = h(numbered ? 'ol' : 'ul'); if (numbered) ul.start = parseInt(l); out.push(ul); }
      ul.append(h('li' + (deep ? '.deep' : '') + (m[1] ? '.task' : ''), {}, m[1] && h('span.tick' + (m[1] === ' ' ? '' : '.yes'), {}, ICON.check()), h('span', {}, inline(m[2])))); continue;
    }
    ul = null; out.push(h('p', {}, inline(l.replace(/^>\s*/, ''))));
  }
  return out;
}
// Splits a transcript into who said what. Lines that fit no known pattern stay ordinary text.
const TIME = String.raw`[\[(]?(\d{1,2}:\d{2}(?::\d{2})?)(?:[.,]\d+)?[\])]?`;
const HEAD = new RegExp(`^${TIME}(?:\\s*(?:-->|-|–)\\s*\\d[\\d:.,]*\\]?)?\\s*(.{0,60}?):?$`), TAIL = new RegExp(`^(\\D{1,50}?\\d{0,2})\\s*[-–|]?\\s+${TIME}:?$`);
const NAME = String.raw`(?:Speaker|Intervenant|Orateur|Locuteur)\s*\w{1,3}|\p{Lu}[\p{L}'’.-]*(?:\s\p{Lu}[\p{L}'’.-]*){0,3}`, SAYS = new RegExp(`^(?:${TIME}\\s*)?(${NAME})\\s*:\\s+(.+)$`, 'u'), ONLY = new RegExp(`^(?:${NAME})$`, 'u');
export function turns(text) {
  const out = []; let cur = null; const add = (who, time, said) => { cur = { who, time, said: said ? [said] : [] }; out.push(cur); };
  for (const raw of text.split('\n')) {
    const l = raw.trim(); let m; if (!l) continue;
    if ((m = SAYS.exec(l))) add(m[2], m[1], m[3]); else if ((m = HEAD.exec(l))) { const w = m[2].trim(); ONLY.test(w) ? add(w, m[1], '') : add('', m[1], w); } else if ((m = TAIL.exec(l)) && ONLY.test(m[1].trim())) add(m[1].trim(), m[2], ''); else if (cur) cur.said.push(l); else add('', '', l);
  }
  return out.map(t => t.said.length ? t : { ...t, who: '', said: [t.who] }).filter(t => t.said[0]);      // a line that only looked like a name is still shown
}
const talk = text => turns(text).map(t => h('div.turn-of' + (t.who ? '' : '.bare'), {}, t.who && avatar(t.who, 's'), h('div', {}, (t.who || t.time) && h('p.by', {}, t.who && h('b', {}, t.who), t.time && h('time', {}, t.time)), t.said.map(s => h('p', {}, s)))));

/* ---------- connecting a client ---------- */
const letter = url => `Bonjour,

Voici comment nous envoyer automatiquement vos réunions Plaud avec Zapier (l’étape Webhooks demande une formule Zapier payante) :

1. Sur zapier.com, créez un Zap. Déclencheur : Plaud, événement « Transcript & Summary Ready ». Connectez votre compte Plaud.
2. Action : « Webhooks by Zapier », événement « POST ».
3. Dans « URL », collez cette adresse :
${url}
4. « Payload Type » : JSON. Laissez « Data » vide.
5. Testez, puis publiez le Zap.

Toutes les réunions transcrites ensuite par Plaud nous seront envoyées. Pour n’en envoyer que certaines, ajoutez une étape « Filter ».
Cette adresse est personnelle : ne la partagez pas.`;
export function connect() {
  if (!team) return share(typeof pid === 'number' ? pid : null);
  const me = app.S.me, inside = new Set(app.projects.get(pid)?.people.map(x => x.id)), first = c => inside.has(c.id) ? 0 : 1, people = [...(me.chat ? [{ id: me.chat, name: me.name + ' (you)' }] : []), ...app.S.chats.filter(c => c.kind === 'direct' && !c.moved && !c.closed).sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name))], here = /^(localhost|127\.|\[::1\])/.test(location.hostname), project = pid, body = h('div'), pick = h('select', { id: 'm-who', onchange: () => show(pick.value) }, people.map(c => h('option', { value: c.id }, c.name)));
  async function show(id) {
    let b; try { b = await api('team/intake?chat=' + encodeURIComponent(id)); } catch (e) { return failed(e); } if (pick.value !== id) return; const url = location.origin + '/api/in/' + b.code;
    const replace = run(async e => { const t = e.currentTarget; if (b.last && !t.dataset.sure) { t.dataset.sure = 1; t.textContent = 'Stop the old address working?'; return; } await api('team/intake/reset', { chat: id }); await show(id); toast('New address made. The old one no longer works.'); });
    const mine = id === me.chat; body.replaceChildren(h('div.linkbox', {}, h('b', {}, 'The private address'), h('div.line', {}, h('input', { readonly: true, value: url, 'aria-label': 'The private address', onfocus: e => e.target.select() }), h('button.btn', { type: 'button', onclick: run(() => copy(url, 'Address copied.')) }, 'Copy'))),
      h('p.state', {}, h('span.lamp' + (b.trouble ? '.bad' : b.last ? '.on' : '')), b.trouble ? 'Something arrived, but it had no transcript or summary.' : b.last ? `Working. Last received ${new Date(b.last).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}, ${clock(b.last)}.` : 'Nothing received yet.'),
      here && h('p.trouble', {}, 'This address works on this computer only. Zapier can reach it once the chat is online.'),
      h('div.line.two', {}, mine ? h('button.btn.pri', { type: 'button', onclick: () => { d.shut(); share(typeof project === 'number' ? project : null, id); } }, 'Show the steps, or add a file') : h('button.btn.pri', { type: 'button', disabled: here, onclick: run(() => copy(letter(url), 'Instructions copied. Paste them in the chat or an email.')) }, 'Copy instructions in French'), h('button.link.bad', { type: 'button', onclick: replace }, 'Replace address')));
  }
  const d = dialog('box', CONNECT, [h('header.top', {}, h('h2', {}, CONNECT), shutButton(() => d.shut())), h('div.mid', {}, h('p.soft', {}, 'Set it up once in Zapier. From then on each Plaud meeting arrives here. Members find the same steps in their own Meetings tab.'),
    people.length ? [h('label', { for: 'm-who' }, 'Whose Plaud'), pick, body] : h('p.trouble', {}, 'Nobody else has an account yet.'))]);
  if (people.length) show(pick.value);
}
