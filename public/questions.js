// Questions and comments about a project. Either side writes, the other side answers. Each question has a risk and a status.
import { h, store, avatar, calm, ICON } from './shared.js';
import { toast, dialog, shutButton } from './ui.js';
import { L } from './lang.js';
import { spot, slide } from './motion.js';
import { ctx, call, attempt, RISKS, ANSWERS, risk, answered, when, menu, writer, talk, tiles, reading, count, sync } from './talk.js';

const isTeam = () => ctx.side === 'team', weight = t => RISKS.indexOf(t.risk), open = t => t.kind === 'question' && ['open', 'review'].includes(t.status);
const IN = { open, us: t => t.waiting === 'team', them: t => t.waiting === 'client', closed: t => t.kind === 'question' && !open(t), note: t => t.kind === 'note' };

const setRisk = (anchor, q, done) => menu(anchor, [...RISKS].reverse().map(r => ({ text: ctx.t.risks[r], icon: h('i.lamp.r-' + r), on: q.risk === r, pick: attempt(async () => { await call('topic/save', { id: q.id, risk: r }); done(); }) })), ctx.t.risk);
const setStatus = (anchor, q, done) => menu(anchor, ANSWERS.map(s => ({ text: ctx.t.answers[s], icon: h('i.lamp.a-' + s), on: q.status === s, pick: attempt(async () => { await call('topic/save', { id: q.id, status: s }); done(); }) })), ctx.t.status);
const pillButton = (kid, label, act) => { const b = h('button.pill', { type: 'button', 'aria-label': label, 'aria-expanded': 'false', onclick: e => { e.stopPropagation(); act(b); } }, kid, ICON.down()); return b; };

// project: its number, or null for all of them. Then places() lists them as { id, name, icon, other }, and the person first says which one it is about; none() is for when there is no project yet.
// topics() and tickets() give what the page already has.
export function questions({ project, topics, tickets, show, changed, other: them, shared = true, nameOf, places, none }) {
  const t = ctx.t, key = 'q-view', views = ['open', 'us', 'them', 'closed', 'note']; let view = views.includes(store.get(key)) ? store.get(key) : 'open', ask = null, levels = new Set(); const rows = new Map(), bar = h('div.tabs.wrap', { role: 'group', 'aria-label': t.questions }), list = h('ul.topics'), top = h('div.ask'), node = h('div.scroll', {}, h('div.page', {}, top, bar, list));
  const row = q => h('li', {}, h(`div.topic${q.kind === 'question' && open(q) ? '.r-' + q.risk : '.calm'}` + (q.unread ? '.unseen' : ''), { role: 'button', tabindex: 0, onclick: () => show(q.id), onkeydown: e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(q.id); } } }, avatar(q.name || t.us), h('div.what', {},
    h('header', {}, h('b', {}, q.name || t.us), isTeam() && q.side === 'client' && h('span.tag', {}, t.client), q.inner && h('span.tag.lock', {}, ICON.lock(), t.innerTag), when(q.ts), q.unread > 0 && h('i.newdot', { title: t.fresh })),
    h('p', { dir: 'auto' }, q.tr || q.body),
    h('footer', {}, q.kind === 'question' && pillButton(risk(q.risk), t.risk, a => setRisk(a, q, changed)), q.kind === 'question' && pillButton(answered(q.status), t.status, a => setStatus(a, q, changed)),
      q.waiting && h('span.waits' + ((q.waiting === 'team') === isTeam() ? '.me' : ''), {}, q.waiting === 'team' ? t.waitsUs : t.waitsThem), nameOf && h('span.count', {}, nameOf(q.project)), q.ticketTitle && h('span.count.long', {}, ICON.ticket(), h('span', {}, q.ticketTitle)), count(ICON.comment, q.replies, t.replies(q.replies)), count(ICON.clip, q.files.length, t.files)))));
  const form = place => {
    const project = place.id, other = place.other;
    let kind = 'question', level = 'moderate', ticket = ''; const own = tickets().filter(x => x.project === project && x.status !== 'done');
    const pickKind = h('div.seg', { role: 'group' }, [['question', t.question], ['note', t.comment]].map(([id, text]) => h('button', { type: 'button', 'aria-pressed': String(id === kind), onclick: e => { const was = spot(pickKind); kind = id; [...pickKind.children].forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); slide(pickKind, was); levelRow.hidden = kind === 'note'; w.relabel(words()); w.box.focus(); } }, text)));
    const words = () => ({ placeholder: kind === 'note' ? t.noteWhat : t.askWhat, button: kind === 'note' ? t.sendNote : isTeam() && other && shared ? `Ask ${other}` : t.sendAsk });
    const levelRow = h('div.opts.levels', { role: 'radiogroup', 'aria-label': t.risk }, h('small', {}, t.risk), RISKS.map(r => h('label.opt.r-' + r, {}, h('input', { type: 'radio', name: 'risk', value: r, checked: r === level, onchange: () => { level = r; } }), h('i'), t.risks[r])));
    const pickTicket = own.length > 0 && h('select', { 'aria-label': t.about, onchange: e => { ticket = e.target.value; } }, h('option', { value: '' }, t.noTicket), own.map(x => h('option', { value: x.id }, x.titleTr || x.title)));
    const w = writer({ key: 'ask' + project, where: 'project=' + project, ...words(), enter: false, inner: isTeam() && other && shared && { open: `${other} can read this` }, above: h('div.line.kinds', {}, pickKind, place.name && h('span.inplace', {}, place.icon, h('span.cut', {}, place.name)), pickTicket), cancel: () => { ask = null; draw(); },
      send: async m => { const q = await call('topic', { project, kind, risk: level, ticket: ticket || null, ...m }); ask = null; view = kind === 'note' ? 'note' : 'open'; await changed(); toast(kind === 'note' ? t.commentSent : t.questionSent, () => show(q.id), t.open); } });
    w.insertBefore(levelRow, w.box.nextSibling); w.classList.add('big'); return w;
  };
  const write = place => { ask = form(place); draw(); ask.focusBox(); };
  const begin = () => { if (project) return write({ id: project, other: them }); const all = places(); if (!all.length) return none(); if (all.length === 1) return write(all[0]); menu(start, all.map(p => ({ text: p.name, icon: p.icon, pick: () => write(p) })), L('Which project is it about?', 'Pour quel projet ?')); };
  const start = h('button.askbar', { type: 'button', onclick: begin }, ICON.question(), h('span', {}, t.ask), ICON.plus());
  function draw() {
    const all = topics().filter(q => !project || q.project === project); sync(top, [ask ?? start]);
    const was = spot(bar); bar.replaceChildren(...views.map(v => { const n = all.filter(IN[v]).length; return h('button', { type: 'button', 'aria-pressed': String(v === view), onclick: () => { view = v; store.set(key, v); levels.clear(); draw(); } }, t.views[v], n > 0 && h('i', {}, n)); })); slide(bar, was);
    if (view !== 'note' && view !== 'closed') { const have = RISKS.filter(r => all.some(q => IN[view](q) && q.risk === r)); if (have.length > 1) bar.append(h('span.gap'), ...have.reverse().map(r => h('button.lvl.r-' + r, { type: 'button', 'aria-pressed': String(levels.has(r)), onclick: () => { levels.has(r) ? levels.delete(r) : levels.add(r); draw(); } }, h('i.lamp'), t.risks[r]))); }
    const mine = all.filter(q => IN[view](q) && (!levels.size || levels.has(q.risk))).sort((a, b) => view === 'note' || view === 'closed' ? b.changed - a.changed : weight(b) - weight(a) || a.ts - b.ts), seen = new Set();
    const nodes = mine.map(q => { seen.add(q.id); const sig = JSON.stringify(q), old = rows.get(q.id); if (old?.sig === sig) return old.node; const n = row(q); rows.set(q.id, { node: n, sig }); return n; }); for (const id of rows.keys()) if (!seen.has(id)) rows.delete(id);
    const [a, b] = t.noTopics[view]; sync(list, nodes.length ? nodes : [h('li.quiet', {}, ICON.question(), h('b', {}, a), h('p', {}, b))]);
  }
  draw(); node.draw = draw; return node;
}

// One question or comment, with everything said about it. openTicket(id) is offered when it is about a ticket.
export async function question(id, { changed, openTicket, other, tickets, people, closed }) {
  const t = ctx.t; let d = await call('topic?id=' + id), busy = false, again = false; const { had } = await call('seen', { topic: id });
  const head = h('div.top'), body = h('div.about'), say = talk({ kind: 'topic', id, placeholder: d.mine ? t.reply : t.answer, button: t.send, inner: isTeam() && !d.inner && { open: `${other || 'The team'} can read this` }, people, changed: async () => { await load(); changed(); }, onAnswer: d.kind === 'question' ? attempt(async c => { await call('topic/save', { id, answer: c }); await load(); changed(); }) : null });
  async function load() { if (busy) { again = true; return; } busy = true; try { do { again = false; d = await call('topic?id=' + id); draw(); } while (again); if (document.visibilityState === 'visible' && d.unread) call('seen', { topic: id }).catch(() => {}); } catch (e) { e.status === 404 ? w.shut() : ctx.fail(e); } finally { busy = false; } }
  const after = async () => { await load(); changed(); }, save = patch => attempt(async () => { await call('topic/save', { id, ...patch }); await after(); }); let editing = false, shown = '';
  function draw() {
    const q = d, isQ = q.kind === 'question', more = h('button.ic', { type: 'button', 'aria-label': t.more, title: t.more, 'aria-expanded': 'false', onclick: () => menu(more, [q.mine && { text: t.edit, icon: ICON.pen(), pick: edit }, tickets && { text: q.ticket ? L('Link to another ticket', 'Lier à un autre ticket') : L('Link to a ticket', 'Lier à un ticket'), icon: ICON.ticket(), pick: () => setTimeout(() => menu(more, [...tickets().filter(x => x.project === q.project).slice(0, 60).map(x => ({ text: x.titleTr || x.title, icon: h('i.blob.' + x.status), on: x.id === q.ticket, pick: save({ ticket: x.id }) })), q.ticket && { text: L('No ticket', 'Aucun ticket'), icon: ICON.x(), pick: save({ ticket: null }) }], L('About which ticket?', 'À propos de quel ticket ?')), 260) },
      isTeam() && other && { text: q.inner ? `Show to ${other}` : 'Make it managers only', icon: q.inner ? ICON.eye() : ICON.lock(), pick: save({ inner: !q.inner }) }, q.mine && { text: t.remove, icon: ICON.trash(), cls: 'bad', pick: attempt(async () => { await call('topic/save', { id, gone: true }); changed(); w.shut(); toast(t.deleted, attempt(async () => { await call('topic/save', { id, gone: false }); changed(); }), t.undo); }) }]) }, ICON.dots());
    head.replaceChildren(h('small', {}, isQ ? t.question : t.comment), ...(isQ ? [pillButton(risk(q.risk), t.risk, a => setRisk(a, q, after)), pillButton(answered(q.status), t.status, a => setStatus(a, q, after))] : []), h('span.gap'), more || '', shutButton(() => w.shut()));
    const sig = JSON.stringify([q.body, q.tr, q.files, q.ticket, q.ticketTitle, q.inner, q.status, q.waiting]); if (!editing && sig !== shown) { shown = sig; body.replaceChildren(h('header', {}, avatar(q.name || t.us), h('div', {}, h('b', {}, q.name || t.us), h('small', {}, when(q.ts), q.edited && ` · ${t.edited}`)), isTeam() && q.side === 'client' && h('span.tag', {}, t.client), q.inner && h('span.tag.lock', {}, ICON.lock(), t.innerTag)), reading(q.body, q.tr, 'div.prose.lead'), ...(q.files.length ? [tiles(q.files, { changed: after })] : []), h('div.line.after', {}, q.ticket && h('button.chip', { type: 'button', onclick: () => { w.quiet = true; openTicket(q.ticket); } }, ICON.ticket(), h('span', {}, q.ticketTitle)), isQ && (open(q) ? h('button.btn', { type: 'button', onclick: save({ status: 'done' }) }, ICON.check(), t.markDone) : h('button.btn', { type: 'button', onclick: save({ status: 'open' }) }, t.reopen)), q.waiting && h('span.waits' + ((q.waiting === 'team') === isTeam() ? '.me' : ''), {}, q.waiting === 'team' ? t.waitsUs : t.waitsThem))); }
    say.draw(d, had);
  }
  const edit = () => { editing = true; const box = h('textarea', { value: d.body, rows: 4, maxlength: 8000, dir: 'auto', 'aria-label': t.edit }); body.querySelector('.reading').replaceChildren(box, h('div.line.after', {}, h('button.btn.pri', { type: 'button', onclick: attempt(async () => { if (!box.value.trim()) return; await call('topic/save', { id, body: box.value }); editing = false; shown = ''; await after(); }) }, t.save), h('button.btn', { type: 'button', onclick: () => { editing = false; shown = ''; draw(); } }, t.cancel))); box.focus(); };
  const w = dialog('sheet', d.kind === 'question' ? t.question : t.comment, [head, h('div.mid', {}, body, h('div.lab', {}, t.comments), say.list), say.writer], () => closed?.(w)); w.classList.add('broad'); w.what = 'q' + id; w.reload = load; draw(); requestAnimationFrame(() => { const m = w.querySelector('.mid'), n = w.querySelector('.cm.unseen'); if (n) n.scrollIntoView({ block: 'nearest' }); else if (m && !calm()) m.scrollTop = 0; }); return w;
}
