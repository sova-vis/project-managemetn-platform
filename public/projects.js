// The inside of a project, the same for everyone: its tickets, messages, meetings, questions and files.
import { h, fill, api, avatar, store, ICON } from './shared.js';
import { app, toast, run, pop, dialog, shutButton, localDay } from './ui.js';
import { board, layout, leaveBoard, filter, visible, filters, filtering, order, STAGES } from './board.js';
import { ctx, call, attempt, due, flag, tiles, inlet, count, sync } from './talk.js';
import { questions, question } from './questions.js';
import { ticketWindow, newTicket, pickPerson, pickPriority, pickDue, pickStage, sure } from './ticket.js';
import { team, L, t as T, explain } from './lang.js';
import { everybody, picker, writeTo, thread, leaveThread, currentChat, dropFiles, chatWindow } from './chat.js';
import { mono, preview } from './frame.js';
import * as meetings from './meetings.js';
import { spot as onNow, slide } from './motion.js';

app.projects = new Map(); app.topics = new Map();
const chatOf = id => app.S.chats.find(c => c.id === id), VIEWS = ['tickets', 'messages', 'meetings', 'questions', 'files'], first = n => n.split(' ')[0];
export const COLORS = 8, freeColor = () => { const used = new Set([...app.projects.values()].map(x => x.color)); return Array.from({ length: COLORS }, (_, n) => n).find(n => !used.has(n)) ?? app.projects.size % COLORS; };
// where: the number of the project that is open, or 'none' for the managers' tickets outside a project. mode: how its tickets are laid out.
let el = null, head, body, where = null, view = 'tickets', mode = store.get('view') === 'list' ? 'list' : 'board', part = null, win = null;
export const here = () => ({ where, tab: view });
app.here = () => typeof where === 'number' ? where : null;

/* ---------- the data: loaded once, then kept up to date by the live line ---------- */
app.take = d => {
  for (const t of d.tickets ?? []) t.gone ? app.tickets.delete(t.id) : app.tickets.set(t.id, t); for (const p of d.projects ?? []) app.projects.set(p.id, p); for (const q of d.topics ?? []) q.gone ? app.topics.delete(q.id) : app.topics.set(q.id, q);
  refresh();
};
let loading = null, again = false;
app.reloadWork = () => { if (loading) { again = true; return loading; } return loading = (async () => { try { do { again = false; const d = await call('work'); app.tickets = new Map(d.tickets.map(t => [t.id, t])); app.projects = new Map(d.projects.map(p => [p.id, p])); app.topics = new Map(d.topics.map(q => [q.id, q])); refresh(); } while (again); } catch (e) { if (e.status === 401) app.begin(); } finally { loading = null; } })(); };
// Something that is open on screen changed: 't12' a ticket, 'q3' a question, 'p1' the files of a project, '*' anything.
export function touched(what) { if (win && (what === win.what || what === '*')) win.reload(); if (view === 'files' && el && (what === '*' || /^[ptq]/.test(what))) part?.load?.(); }
let peopleOpen = null;
function refresh() { app.ticketsChanged?.(); app.workChanged?.(); peopleOpen?.(); if (!el) return; if (where !== 'none' && !app.projects.has(where)) return app.go(app.start()); drawHead(); part?.draw?.(); }
export const redraw = refresh;

/* ---------- windows: each has its own address, so Back closes it and a link opens it ---------- */
let opening = 0;
const still = (w, at, n) => { if (location.hash === at && n === opening) { win = w; return; } w.moved = true; w.shut(); };      // they went elsewhere while it was loading
export async function openTicket(id) { const at = location.hash, n = ++opening; try { still(await ticketWindow(id, closed), at, n); } catch (e) { e.status === 404 ? toast(L('That ticket no longer exists.', 'Ce ticket n’est plus disponible.')) : ctx.fail(e); app.home(); } }
export async function openQuestion(id) { const at = location.hash, n = ++opening;
  try { const w = await question(id, { changed: () => app.reloadWork(), openTicket: t => app.go('ticket/' + t), tickets: () => [...app.tickets.values()], people: () => app.people(app.projects.get(app.topics.get(id)?.project)?.chat, app.topics.get(id)?.project), closed }); still(w, at, n); } catch (e) { e.status === 404 ? toast(L('That question no longer exists.', 'Cette question n’est plus disponible.')) : ctx.fail(e); app.home(); }
}
export const openChat = id => { win = chatWindow(id, closed); win.what = 'c' + id; win.reload = () => {}; };
const closed = w => { if (win === w) win = null; if (!w.moved) app.home(); backToChat(); };
export function shutWindow() { if (win) { win.moved = true; win.shut(); win = null; } }
// Who a ticket or a comment can be given to: the names the owner listed, and the people in that chat and project.
app.people = (chat, pid) => [...new Set([...app.S.settings.people, ...(team ? [app.S.me.name] : app.S.owner ? [app.S.owner] : []), ...(app.projects.get(pid)?.people ?? []).map(p => p.name), ...(chat ? (c => !c ? [] : c.kind === 'group' ? c.people.map(p => p.name) : [team ? c.name : app.S.me.name])(chatOf(chat)) : [])].map(n => n.slice(0, 40)))];
// Everyone is a team member. One person owns the app: they make the accounts and look after the keys.
export const ROLES = { team: L('Team member', 'Membre de l’équipe'), owner: L('App owner', 'Propriétaire') };
app.notYet = then => projectWindow(null, then);      // a ticket needs a project to live in, so that comes first

/* ---------- the page ---------- */
const inPlace = t => where === 'none' ? !t.project : t.project === where, mine = () => [...app.tickets.values()].filter(inPlace);
// rest: what comes after the tab in the address, such as the number of a meeting. message: the one to show in the chat.
export function projects(id, tab, rest = [], message) {
  const next = VIEWS.includes(tab) && (id !== 'none' || ['tickets', 'meetings', 'files'].includes(tab)) ? tab : 'tickets', fresh = !el;
  if (fresh) { head = h('header.phead'); body = h('div.pbody'); el = h('div.projects.view', {}, head, body); }
  if (fresh || id !== where || next !== view) { if (where !== id) { filter.q = ''; filter.priorities.clear(); filter.tags.clear(); filter.owner = null; } where = id; view = next; store.set('where', String(id)); build(rest, message); }
  else if (view === 'meetings') meetings.view(rest[0], rest[1], where); else if (view === 'messages') part.open(message, rest[0] ?? null); return el;
}
function build(rest = [], message) {
  leaveBoard(); leaveThread(); meetings.leave(); drawHead(true); el.dataset.view = view;
  part = { tickets: () => mode === 'list' ? listView() : boardView(), messages: () => messageView(message, rest[0]), meetings: () => meetings.view(rest[0], rest[1], where), questions: questionView, files: fileView }[view](); body.replaceChildren(part); part.classList.add('view');
}
export const leave = () => { leaveBoard(); leaveThread(); meetings.leave(); el = part = null; where = null; };
// After a private chat was open above the page, the chat of the project takes its place again.
export const backToChat = () => { if (el && view === 'messages' && !win && !currentChat()) part.open(); };
const spot = () => typeof where === 'number' ? where : team ? null : app.projects.keys().next().value ?? null;

/* ---------- the line above a page: how things stand, and what you can do there ---------- */
let tools = {}, files = null; const SETUP = L('Project settings', 'Réglages du projet'), FILTER = L('Filter', 'Filtrer'), NEW = L('New project', 'Nouveau projet');
const said = (text, strong) => [text, strong && h('b', {}, strong)];
function headline() {
  if (view === 'questions') { const qs = [...app.topics.values()].filter(q => q.project === where && q.kind === 'question' && ['open', 'review'].includes(q.status)); return !qs.length ? T.questions : said(L(`${qs.length} open`, `${qs.length} ouverte${qs.length > 1 ? 's' : ''}`)); }
  if (view === 'files') return !files ? T.files : L(files === 1 ? '1 file' : `${files} files`, files === 1 ? '1 fichier' : `${files} fichiers`);
  const list = mine(), open = list.filter(t => t.status !== 'done'), late = open.filter(t => t.due && t.due < localDay()).length;
  return !list.length ? L('Nothing planned yet', 'Rien de prévu pour l’instant') : !open.length ? L('All done', 'Tout est terminé') : said(L(`${open.length} open`, `${open.length} en cours`) + (late ? ', ' : ''), late > 0 && L(`${late} late`, `${late} en retard`));
}
function drawHead(all) {
  head.hidden = view === 'messages' || view === 'meetings'; if (head.hidden) return; const tickets = view === 'tickets';
  if (all || !tools.title) {
    const label = L('Search tickets', 'Chercher un ticket'), find = h('input', { type: 'search', placeholder: L('Search', 'Chercher'), 'aria-label': label, value: filter.q, oninput: () => { filter.q = find.value.trim().toLowerCase(); part?.draw?.(); } });
    const how = h('div.seg.how', { role: 'group', 'aria-label': L('Layout', 'Affichage') }, [['board', L('Board', 'Tableau'), ICON.board], ['list', L('List', 'Liste'), ICON.list]].map(([id, name, icon]) => h('button', { type: 'button', title: name, 'aria-label': name, 'aria-pressed': String(id === mode), onclick: e => { if (mode === id) return; const was = onNow(how); mode = id; store.set('view', id); for (const b of how.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); slide(how, was); leaveBoard(); part = mode === 'list' ? listView() : boardView(); body.replaceChildren(part); part.classList.add('view'); } }, icon())));
    tools = { title: h('h1.headline'), filter: h('button.btn', { type: 'button', 'aria-label': FILTER, 'aria-expanded': 'false', onclick: () => filters(tools.filter, mine, () => { drawHead(); part?.draw?.(); }) }) };
    head.replaceChildren(tools.title, ...(tickets ? [h('span.gap'), h('div.tools-row', {}, how, h('div.find', {}, ICON.search(), find), tools.filter), h('button.btn.pri', { type: 'button', 'aria-label': T.newTicket, onclick: () => newTicket({ project: spot() }) }, ICON.plus(), h('span.word', {}, T.newTicket))] : []));
  }
  tools.title.replaceChildren(...[headline()].flat().filter(Boolean)); const n = filtering(); tools.filter.replaceChildren(ICON.filter(), h('span.word', {}, FILTER), n ? h('i.badge', {}, n) : '');
}

/* ---------- who is in a project ---------- */
export function peopleWindow(pid) {
  const body = h('div.mid'), title = L('People in this project', 'Les personnes de ce projet'), ADD = L('Add people', 'Ajouter des personnes');
  const add = async ids => { let r; try { for (const person of ids) r = await call('project/add', { id: pid, person }); } finally { await app.reloadWork(); } toast(ids.length > 1 ? L(`${ids.length} people are now in this project and its group chat.`, `${ids.length} personnes font maintenant partie du projet et de sa discussion de groupe.`) : L(`${r.name} is now in this project and its group chat.`, `${r.name} fait maintenant partie du projet et de sa discussion de groupe.`)); };
  const draw = () => {
    const p = app.projects.get(pid); if (!p) return d.shut(); const me = app.S.me;
    const out = x => { let sure = false; const b = h('button.link.bad', { type: 'button', onclick: run(async () => { if (!sure) { sure = true; b.textContent = L('Press again', 'Confirmer'); return; } await call('project/remove', { id: pid, ...(!x.you && { person: x.id }) }); if (x.you) { d.shut(); toast(L('You left the project.', 'Vous avez quitté le projet.')); } else toast(L(`${x.name} was removed.`, `${x.name} n’a plus accès.`)); await app.reloadWork(); }) }, x.you ? L('Leave', 'Quitter') : L('Remove', 'Retirer')); return b; };
    const write = x => h('button.ic', { type: 'button', 'aria-label': L(`Write to ${x.name} privately`, `Écrire à ${x.name} en privé`), title: L('Write privately', 'Écrire en privé'), onclick: run(async () => { await writeTo({ person: x.id }); d.shut(); }) }, ICON.chat());
    const rest = (team ? everybody() : app.S.contacts).filter(c => !p.people.some(x => x.id === c.id));
    const adds = rest.length > 0 && h('button.btn.pri', { type: 'button', 'data-f': 'adds', 'aria-expanded': 'false', onclick: () => { const go = h('button.btn.pri', { type: 'button', disabled: true, onclick: run(async () => { go.disabled = true; pop_.hidePopover(); await add([...pick.on]); }) }, L('Add to project', 'Ajouter au projet')), pick = picker(rest, n => { go.disabled = !n; }), pop_ = pop(adds, [pick.node, h('div.line', {}, h('span.gap'), go)]); } }, ICON.plus(), ADD);
    sync(body, [adds || h('p.soft', {}, L('Everyone with an account is already in this project.', 'Toutes les personnes qui ont un compte sont déjà dans ce projet.')),
    h('div.lab', {}, L('Team', 'Équipe')), h('div.rows', {}, (team || app.S.owner) && h('div.row.static', {}, avatar(team ? me.name : app.S.owner), h('b', {}, team ? me.name : app.S.owner, team && h('span.tag', {}, 'You'), h('span.tag', {}, ROLES.owner)), !team && h('button.ic', { type: 'button', 'aria-label': L(`Write to ${app.S.owner} privately`, `Écrire à ${app.S.owner} en privé`), title: L('Write privately', 'Écrire en privé'), onclick: () => { d.shut(); app.go('chat/' + me.id); } }, ICON.chat())), p.people.map(x => h('div.row.static', {}, avatar(x.name), h('b', {}, x.name, x.you && h('span.tag', {}, L('You', 'Vous'))), h('span.deeds', {}, out(x)), !x.you && write(x))))]);
  };
  const d = dialog('box', title, [h('div.top', {}, h('h2', {}, title), shutButton(() => d.shut())), body], () => { if (peopleOpen === draw) peopleOpen = null; }); d.classList.add('people'); peopleOpen = draw; draw(); app.refresh().then(() => { if (peopleOpen === draw) draw(); }).catch(() => {});
}
app.peopleWindow = peopleWindow;

/* ---------- views ---------- */
function boardView() {
  const box = h('div.fillbox', {}, board({ list: mine, project: spot })), b = box.firstChild;
  // On a phone one stage fills the screen. These show which one, and swiping moves them along.
  const picks = h('div.stagesel', { role: 'group', 'aria-label': T.stage }, STAGES.map(([id, name], n) => h('button', { type: 'button', 'data-s': id, onclick: () => b.scrollTo({ left: b.children[n].offsetLeft - b.offsetLeft - 16, behavior: 'smooth' }) }, h('i.blob.' + id), h('span'))));
  const on = () => { const n = Math.round(b.scrollLeft / Math.max(1, b.children[1].offsetLeft - b.children[0].offsetLeft)); [...picks.children].forEach((x, i) => x.setAttribute('aria-pressed', String(i === Math.max(0, Math.min(3, n))))); }; b.addEventListener('scroll', on, { passive: true }); on();
  box.draw = () => { layout(); STAGES.forEach(([id, name], n) => { const k = mine().filter(t => t.status === id).length, x = picks.children[n]; x.lastChild.textContent = k; x.setAttribute('aria-label', `${name}: ${k}`); }); }; box.prepend(picks); box.draw(); return box;
}

// The Messages tab: the group chat everyone in the project shares, and a private chat with each person in it.
// The address says which one is open: #projects/1/messages for the group, #projects/1/messages/<chat> for a private one.
export const privateChats = p => {                         // the people of a project, each with the private chat you have with them, if there is one yet
  const me = app.S.me.id, list = p.people.filter(q => !q.you && q.id !== me).map(q => ({ id: q.id, name: q.name, chat: team ? (chatOf(q.id) ? q.id : null) : app.S.chats.find(c => c.kind === 'pair' && c.with === q.id)?.id ?? null }));
  return !team && app.S.owner ? [{ id: 'owner', name: app.S.owner, owner: true, chat: me }, ...list] : list;
};
function messageView(message, wanted) {
  const p = () => app.projects.get(where), u = app.S.using, holder = h('section.thread', { 'aria-label': T.messages }), top = h('div.ctop'), list = h('nav.clist', { 'aria-label': L('Conversations', 'Conversations') });
  const box = h('div.convs', {}, list, h('div.cpane', {}, team && u && (!u.text || !u.voice) && h('p.keynote', {}, u.text ? 'Voice messages need a key before they can be transcribed.' : 'Translation needs a key.', ' ', h('button.link', { type: 'button', onclick: () => app.go('settings') }, 'Open settings')), top, holder)); dropFiles(holder);
  let sel = null;                                          // the private chat that is open, or null for the group
  const known = id => !!id && privateChats(p()).some(q => q.chat === id);
  const badge = n => n > 0 && h('i.badge', { 'aria-label': L(`${n} new`, `${n} nouveaux`) }, n > 99 ? '99+' : n);
  const row = (key, mark, name, tag, sub, n, on, act) => h('button.srow', { type: 'button', 'data-c': key, 'aria-current': on ? 'true' : null, onclick: act }, mark, h('span.two-lines', {}, h('b', {}, h('span.cut', {}, name), tag), h('small', { dir: 'auto' }, sub)), badge(n));
  const writeTo = q => run(async () => { let id = q.chat; if (!id) { ({ chat: id } = await api('client/direct', { person: q.id })); await app.refresh(); } app.go(`projects/${where}/messages/${id}`); })();
  const drawList = () => {
    const x = p(); if (!x) return; const g = chatOf(x.chat), had = document.activeElement?.closest('.clist') && document.activeElement.dataset.c, them = privateChats(x);
    fill(list, row('group', mono(x), L('Everyone', 'Tout le monde'), null, g ? preview(g) : L('The project’s group chat', 'La discussion de groupe du projet'), g?.unread ?? 0, !sel, () => app.go(`projects/${where}/messages`)),
      h('h2.eyebrow', {}, L('Private', 'Privé')),
      them.map(q => { const c = q.chat && chatOf(q.chat); return row(q.id, avatar(q.name), first(q.name), q.owner && h('span.tag', {}, ROLES.owner), c?.last ? preview(c) : L(`Write to ${first(q.name)} privately`, `Écrire à ${first(q.name)} en privé`), c?.unread ?? 0, !!sel && sel === q.chat, () => writeTo(q)); }),
      !them.length && h('p.soft.alone', {}, L('Nobody else is in this project yet.', 'Personne d’autre dans ce projet pour l’instant.')));
    if (had) list.querySelector(`[data-c="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
    list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const drawTop = () => {
    const x = p(); if (!x) return; const q = sel && privateChats(x).find(q => q.chat === sel);
    fill(top, q ? [avatar(q.name), h('div', {}, h('b', {}, q.name, q.owner && h('span.tag', {}, ROLES.owner)), h('small', {}, L('Private. Only the two of you read this.', 'Privé. Vous êtes seuls à lire cette discussion.')))]
      : [mono(x), h('div', {}, h('b', {}, L('Everyone', 'Tout le monde')), h('small', {}, x.people.length === 1 ? L('1 person in this project', '1 personne dans ce projet') : L(`${x.people.length} people in this project`, `${x.people.length} personnes dans ce projet`)))]);
  };
  box.open = (message, want = sel) => {
    const x = p(); if (!x) return; sel = known(want) ? want : null; const id = sel ?? x.chat; drawList(); drawTop();
    if (!id || !chatOf(id) || (id === currentChat() && !message)) return; run(() => thread(holder, id, message, true))();
  };
  box.draw = () => { if (sel && !known(sel)) return app.go(`projects/${where}/messages`); drawList(); drawTop(); if (!currentChat()) box.open(); };
  app.chatsChanged = () => { if (box.isConnected) { drawList(); drawTop(); } };
  box.open(message, wanted ?? null); return box;
}

function listView() {
  const box = h('div.scroll'), rows = new Map(), shut = new Set(JSON.parse(store.get('shut') ?? '["done"]')), page = h('div.page.wide-page'), groups = {}; box.append(page); let dirty = false;
  const save = t => patch => attempt(async () => app.take({ tickets: [await call('ticket/save', { id: t.id, ...patch })] }))();
  const cell = (label, kid, act, cls = '') => { const b = h('button.cell' + cls, { type: 'button', 'aria-label': label, 'aria-expanded': 'false', onclick: e => { e.stopPropagation(); act(b); } }, kid); return b; };
  const row = t => h('div.lrow', { role: 'button', tabindex: 0, onclick: () => app.go('ticket/' + t.id), onkeydown: e => { if (e.target === e.currentTarget && e.key === 'Enter') app.go('ticket/' + t.id); } }, cell(T.stage, h('i.blob.' + t.status), a => pickStage(a, t, save(t)), '.dotcell'), h('div.lname', {}, t.unread > 0 && h('i.newdot', { title: T.fresh }), h('span.cut', { dir: 'auto' }, t.titleTr || t.title), t.tags.slice(0, 2).map(x => h('span.label', {}, x)), t.blocked > 0 && h('span.risk.r-blocking', {}, h('i'), L('Blocked', 'Bloqué')), t.items > 0 && h('span.count', { title: T.checklist }, ICON.check2(), `${t.itemsDone}/${t.items}`), count(ICON.comment, t.comments, T.comments), count(ICON.clip, t.files, T.files)),
    cell(T.person, t.owner ? [avatar(t.owner, 's'), h('span.cut', {}, t.owner)] : h('span.unset', {}, T.nobody), a => pickPerson(a, t, save(t)), '.who-cell'), cell(T.due, t.due ? due(t.due, t.status !== 'done') : h('span.unset', {}, L('No date', 'Aucune')), a => pickDue(a, t, save(t)), '.due-cell'), cell(T.priority, flag(t.priority), a => pickPriority(a, t, save(t)), '.pri-cell'));
  for (const [id, name] of STAGES) { const g = groups[id] = { n: h('small'), rows: h('div.lrows'), add: h('input', { maxlength: 200, placeholder: L('Add a ticket', 'Ajouter un ticket'), 'aria-label': L(`Add a ticket to ${name}`, `Ajouter un ticket : ${name}`), onkeydown: attemptKey(async e => { if (e.key !== 'Enter' || !g.add.value.trim()) return; if (!team && !spot()) return app.notYet(() => {}); const title = g.add.value; g.add.value = ''; try { app.take({ tickets: [await call('ticket', { title, status: id, project: spot() })] }); } catch (x) { g.add.value = title; throw x; } }) }) };
    g.toggle = h('button.ghead', { type: 'button', onclick: () => { shut.has(id) ? shut.delete(id) : shut.add(id); store.set('shut', JSON.stringify([...shut])); draw(); } }, ICON.down(), h(`span.stage.${id}`, {}, name), g.n); g.body = h('div.gbody', {}, g.rows, h('label.lrow.ladd', {}, ICON.plus(), g.add)); g.node = h('section.lgroup.' + id, {}, h('header', {}, g.toggle, h('span.lcols', { 'aria-hidden': 'true' }, h('span', {}, T.person), h('span', {}, T.due), h('span', {}, T.priority))), g.body); }
  function attemptKey(fn) { return e => fn(e).catch(ctx.fail); }
  function draw() {
    const seen = new Set(); sync(page, STAGES.map(([id]) => groups[id].node));
    for (const [id] of STAGES) { const g = groups[id], list = mine().filter(t => t.status === id && visible(t)).sort(id === 'done' ? (a, b) => b.changed - a.changed : order); g.n.textContent = list.length; g.toggle.setAttribute('aria-expanded', String(!shut.has(id))); g.body.hidden = shut.has(id); g.node.classList.toggle('closed', shut.has(id));
      sync(g.rows, list.slice(0, 300).map(t => { seen.add(t.id); const sig = JSON.stringify([t, app.projects.get(t.project), localDay()]), old = rows.get(t.id); if (old?.sig === sig) return old.node; const node = row(t); rows.set(t.id, { node, sig }); return node; })); }
    for (const id of rows.keys()) if (!seen.has(id)) rows.delete(id);
  }
  box.draw = draw; draw(); return box;
}

const questionView = () => questions({ project: where, topics: () => [...app.topics.values()].filter(q => q.project === where), tickets: () => [...app.tickets.values()], show: id => app.go('question/' + id), changed: () => app.reloadWork() });

function fileView() {
  const box = h('div.scroll'), page = h('div.page.wide-page'), holder = h('div'), pid = typeof where === 'number' ? where : null; let q = '', list = null; files = null; const find = h('input', { type: 'search', placeholder: L('Search files', 'Chercher un fichier'), 'aria-label': L('Search files', 'Chercher un fichier'), oninput: () => { q = find.value.trim().toLowerCase(); show(); } });
  const show = () => { if (!list) return; const some = list.filter(f => !q || `${f.name} ${f.by} ${f.from}`.toLowerCase().includes(q)); holder.replaceChildren(some.length ? tiles(some, { changed: load, from: true, share: !!(pid && clientName(pid)) }) : h('div.quiet', {}, ICON.clip(), h('b', {}, list.length ? L('Nothing found', 'Aucun résultat') : T.noFiles), h('p', {}, list.length ? L('Try another name.', 'Essayez un autre nom.') : L('Files from tickets and questions are gathered here.', 'Les fichiers des tickets et des questions sont réunis ici.')))); };
  const load = async () => { try { list = (await call('files' + (pid ? '?project=' + pid : ''))).filter(f => where !== 'none' || (f.ticket && !app.tickets.get(f.ticket)?.project)); files = list.length; if (view === 'files' && el) drawHead(); show(); } catch (e) { ctx.fail(e); } }; page.append(h('div.line.filebar', {}, h('div.find', {}, ICON.search(), find)), pid ? inlet(() => 'project=' + pid, load) : '', holder); box.append(page); box.load = load; load(); return box;
}

/* ---------- a project's own settings ---------- */
function projectWindow(p, then) {                          // then: what they were about to do when it turned out they need a project first
  const told = p ? p.aboutTr || p.about : '', name = h('input', { maxlength: 60, value: p?.name ?? '', id: 'p-name', placeholder: L('Kitchen for the Laurents', 'Cuisine, rue des Lilas') }), about = h('textarea', { rows: 3, maxlength: 2000, id: 'p-about', value: told }), swatches = Array.from({ length: COLORS }, (_, n) => n); let color = p?.color ?? freeColor();
  const taken = new Set([...app.projects.values()].map(x => x.chat)), groups = team && !p ? app.S.chats.filter(x => x.kind === 'group' && !taken.has(x.id)) : [];
  const chat = groups.length > 0 && h('select', { id: 'p-chat' }, h('option', { value: '' }, 'A new one'), h('optgroup', { label: 'Use a group you have' }, groups.map(x => h('option', { value: x.id }, x.name))));
  const go = h('button.btn.pri', { type: 'button' }, p ? T.save : L('Create project', 'Créer le projet')); go.onclick = run(async () => {
    if (!name.value.trim()) return name.focus(); go.disabled = true;
    try {
      const out = await call(p ? 'project/save' : 'project', { ...(p && { id: p.id }), name: name.value, color, ...((!p || about.value !== told) && { about: about.value }), ...(chat && { chat: chat.value || null }) }); app.take({ projects: [out] }); d.shut(); if (p) return; if (then) return then();
      await app.refresh(); app.go(`projects/${out.id}/tickets`); toast(L('Project created, with its own group chat.', 'Projet créé, avec sa discussion de groupe.'), () => peopleWindow(out.id), L('Add people', 'Ajouter des personnes'));
    } finally { go.disabled = false; }
  });
  const GONE = L('Delete project', 'Supprimer le projet'), remove = () => sure(L(`Delete ${p.name}?`, `Supprimer ${p.name} ?`), L('Its tickets, questions, files and group chat disappear for everyone in it.', 'Ses tickets, ses questions, ses fichiers et sa discussion de groupe disparaissent pour tout le monde.'), GONE, attempt(async () => { await call('project/save', { id: p.id, gone: true }); d.shut(); app.projects.delete(p.id); await app.reloadWork(); toast(L('Project deleted.', 'Projet supprimé.'), attempt(async () => { await call('project/save', { id: p.id, gone: false }); await app.reloadWork(); }), L('Undo', 'Annuler')); }));
  const colour = L('Colour', 'Couleur'), title = p ? SETUP : NEW;
  const d = dialog('box', title, [h('div.top', {}, h('h2', {}, title), shutButton(() => d.shut())), h('div.mid', {}, then && h('p', {}, L('Tickets live in a project. Start one first.', 'Un ticket fait partie d’un projet. Créez-en un d’abord.')), h('label', { for: 'p-name' }, L('Name', 'Nom')), name, h('div.lab', {}, colour), h('div.colors', { role: 'radiogroup', 'aria-label': colour }, swatches.map(n => h('label.k' + n, {}, h('input', { type: 'radio', name: 'color', checked: n === color, 'aria-label': `${colour} ${n + 1}`, onchange: () => { color = n; } }), h('i')))),
    chat && [h('label', { for: 'p-chat' }, 'Group chat'), chat, h('small', {}, 'Whoever is in the group joins the project.')],
    h('label', { for: 'p-about' }, T.description), about, p?.aboutTr && h('small', {}, L('Translated. The original stays until you change it.', 'Texte traduit. L’original est conservé tant que vous ne le modifiez pas.')), p && h('div.danger', {}, h('button.link.bad', { type: 'button', onclick: remove }, GONE))), h('div.end', {}, h('button.btn', { type: 'button', onclick: () => d.shut() }, T.cancel), go)]); if (!p) name.focus();
}
app.newProject = () => projectWindow(); app.projectSettings = id => projectWindow(app.projects.get(id));
