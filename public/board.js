// The ticket board: four stages side by side, the most urgent tickets on top. Cards are dragged with the mouse or a finger.
import { h, grow, avatar, calm, ICON } from './shared.js';
import { app, failed, pop, localDay } from './ui.js';
import { call, due, count } from './talk.js';
import { team, L, t as T, chatName } from './lang.js';
import { bloom, hop, EASE } from './motion.js';

export const STAGES = ['planned', 'progress', 'review', 'done'].map(id => [id, T.stages[id]]);
export const PRIORITIES = [1, 2, 3, 4].map(n => [n, T.priorities[n]]);
const NAME = Object.fromEntries(PRIORITIES), DONE_SHOWN = 12, WHAT = L('What needs doing?', 'Que faut-il faire ?'), ADD = L('Add a ticket', 'Ajouter un ticket');
const flag = p => h('span.flag.p' + p, {}, ICON.flag(), NAME[p]);
const chatOf = id => app.S.chats.find(c => c.id === id);

/* ---------- the board ---------- */
let el = null, cols = {}, from = null, drag = null, waiting = false, allDone = false;
const cards = new Map(); export const filter = { q: '', priorities: new Set(), owner: null, tags: new Set() }, filtering = () => filter.priorities.size + filter.tags.size + (filter.owner !== null);
export const order = (a, b) => a.priority - b.priority || a.pos - b.pos || a.id - b.id;
export const visible = t => (!filter.q || [t.title, t.titleTr, t.details, t.owner, ...t.tags, chatOf(t.chat)?.name ?? '', '#' + t.id].join(' ').toLowerCase().includes(filter.q)) && (!filter.priorities.size || filter.priorities.has(t.priority)) && (filter.owner === null || t.owner === filter.owner) && (!filter.tags.size || t.tags.some(x => filter.tags.has(x)));

function card(t) {
  const p = !from.project() && app.projects.get(t.project), c = !p && !from.project() && t.chat && chatOf(t.chat), show = () => app.go('ticket/' + t.id), open = () => { if (!drag?.moved) show(); };
  const n = h('div.card.p' + t.priority, { role: 'button', tabindex: 0, 'aria-label': `${t.titleTr || t.title}. ${T.priority}: ${NAME[t.priority]}.`, onclick: open, onkeydown: e => { if (e.target === n && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); show(); } }, onpointerdown: e => grab(e, t.id, n), oncontextmenu: e => { if (drag) e.preventDefault(); } },
    (p || c) && h('span.from', {}, p ? h('i.swatch.k' + p.color) : c.kind === 'group' ? ICON.users() : ICON.chat(), h('span', {}, p ? p.name : chatName(c))), h('h3', { dir: 'auto' }, t.unread > 0 && h('i.newdot', { title: T.fresh }), h('span', {}, t.titleTr || t.title)),
    (t.blocked > 0 || t.tags.length > 0) && h('div.marks', {}, t.blocked > 0 && h('span.risk.r-blocking', {}, h('i'), L('Blocking question', 'Question bloquante')), t.tags.slice(0, 3).map(x => h('span.label', {}, x))),
    h('footer', {}, t.priority < 3 && flag(t.priority), due(t.due, t.status !== 'done'), ((team && !t.shared && app.audience(t.chat, t.project)) || t.owner) && h('span.ends', {}, team && !t.shared && app.audience(t.chat, t.project) && h('span.count', { title: 'Only project managers see this ticket' }, ICON.lock()), t.owner && avatar(t.owner, 's'))),
    (t.items > 0 || t.comments > 0 || t.files > 0) && h('div.counts', {}, t.items > 0 && h('span.count' + (t.itemsDone === t.items ? '.full' : ''), { title: T.checklist }, ICON.check2(), `${t.itemsDone}/${t.items}`), count(ICON.comment, t.comments, T.comments), count(ICON.clip, t.files, T.files)));
  n.addEventListener('touchmove', e => { if (drag?.on) e.preventDefault(); }, { passive: false });      // while a card is held, the page must not scroll under it
  n.sig = sign(t); n.ticket = t.id; return n;
}
const sign = t => JSON.stringify([t, chatOf(t.chat)?.name, localDay(), from.project() ? 0 : app.projects.get(t.project)]);

// Redraws what changed. Cards glide to their new place, and cards that are new to a stage fade in.
export function layout() {
  if (!el) return; if (drag?.on) { waiting = true; return; }
  const was = new Map(); for (const [id, n] of cards) if (n.isConnected) was.set(id, { at: n.getBoundingClientRect(), col: n.parentElement });
  const all = from.list(), keep = new Set();
  for (const [id] of STAGES) {
    const c = cols[id], every = all.filter(t => t.status === id), list = every.filter(visible).sort(id === 'done' ? (a, b) => b.changed - a.changed || b.id - a.id : order), cut = id === 'done' && !allDone && list.length > DONE_SHOWN ? list.length - DONE_SHOWN : 0;
    const nodes = (cut ? list.slice(0, DONE_SHOWN) : list).map(t => { keep.add(t.id); let n = cards.get(t.id); if (!n || n.sig !== sign(t)) { const focused = n && n === document.activeElement, next = card(t); cards.set(t.id, next); if (focused) queueMicrotask(() => next.focus({ preventScroll: true })); n = next; } return n; });
    const number = String(every.length === list.length ? list.length : L(`${list.length} of ${every.length}`, `${list.length} sur ${every.length}`)); if (c.count.textContent !== number) { if (c.count.textContent) hop(c.count); c.count.textContent = number; }
    const rest = cut ? h('button.more', { type: 'button', onclick: () => { allDone = true; layout(); } }, L(`Show ${cut} older`, `Afficher ${cut} plus anciens`)) : !list.length && !c.quick ? h('div.empty', {}, every.length ? L('Nothing matches the filter', 'Aucun résultat avec ce filtre') : id === 'done' ? L('Finished tickets land here', 'Les tickets terminés arrivent ici') : L('No tickets', 'Aucun ticket')) : null;
    const top = c.stack.scrollTop; sync(c.stack, [...nodes, rest, c.quick].filter(Boolean)); c.stack.scrollTop = top;
  }
  for (const id of cards.keys()) if (!keep.has(id)) cards.delete(id);
  glide(was);
}
function sync(box, nodes) { let at = box.firstChild; for (const n of nodes) if (n === at) at = at.nextSibling; else box.insertBefore(n, at); while (at) { const next = at.nextSibling; at.remove(); at = next; } }      // moves only what has to move, so a half-written ticket keeps its cursor
function glide(was) {
  if (calm()) return;
  for (const [id, n] of cards) { for (const a of n.getAnimations()) if (a.id === 'glide') a.cancel(); }
  for (const [id, n] of cards) {
    if (!n.isConnected || n === drag?.node) continue; const old = was.get(id); let frames, time = 300;
    if (old && old.col === n.parentElement) { const now = n.getBoundingClientRect(), x = old.at.left - now.left, y = old.at.top - now.top; if (Math.abs(x) < 1 && Math.abs(y) < 1) continue; frames = [{ transform: `translate(${x}px,${y}px)` }, { transform: 'none' }]; }
    else if (was.size) { frames = [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }]; time = 240; } else continue;
    n.animate(frames, { duration: time, easing: EASE, id: 'glide' });
  }
}

// list() gives the tickets to show, project() the project new ones belong to, or null when several are shown.
export function board(source) {
  cards.clear(); cols = {}; allDone = false; from = source;
  const board = h('div.board', {}, STAGES.map(([id, name]) => {
    const c = cols[id] = { id, count: h('small'), stack: h('div.stack'), quick: null };
    c.node = h(`section.col.${id}`, { 'aria-label': name }, h('header', {}, h('h2.stage', {}, name), c.count, h('span.gap'), h('button.ic', { type: 'button', 'aria-label': `${ADD}: ${name}`, title: ADD, onclick: () => quick(c) }, ICON.plus())), c.stack, h('button.addcard', { type: 'button', onclick: () => quick(c) }, ICON.plus(), ADD)); return c.node;
  }));
  el = board; el.scroller = board; layout(); board.classList.add('enter'); setTimeout(() => board.classList.remove('enter'), 1100); return el;
}
export const leaveBoard = () => { drag?.stop(); el = null; cards.clear(); };

export function filters(anchor, list, changed) {
  const toggle = (text, on, press, cls, kid) => h('button.opt' + cls, { type: 'button', 'aria-pressed': String(on), onclick: () => { press(); draw(); changed(); } }, kid, text);
  const owners = [...new Set(list().map(t => t.owner).filter(Boolean))].sort(), tags = [...new Set(list().flatMap(t => t.tags))].sort(), body = h('div'), p = pop(anchor, body); if (!p) return;
  const draw = () => body.replaceChildren(h('div.lab', {}, T.priority), h('div.opts', {}, PRIORITIES.map(([id, name]) => toggle(name, filter.priorities.has(id), () => filter.priorities.has(id) ? filter.priorities.delete(id) : filter.priorities.add(id), '.p' + id, ICON.flag()))),
    ...(owners.length ? [h('div.lab', {}, T.person), h('div.opts', {}, owners.map(o => toggle(o, filter.owner === o, () => { filter.owner = filter.owner === o ? null : o; }, '', avatar(o, 's'))), toggle(T.nobody, filter.owner === '', () => { filter.owner = filter.owner === '' ? null : ''; }, '.flat'))] : []),
    ...(tags.length ? [h('div.lab', {}, L('Labels', 'Étiquettes')), h('div.opts', {}, tags.map(x => toggle(x, filter.tags.has(x), () => filter.tags.has(x) ? filter.tags.delete(x) : filter.tags.add(x), '.flat')))] : []),
    ...(filtering() ? [h('button.link', { type: 'button', onclick: () => { filter.priorities.clear(); filter.tags.clear(); filter.owner = null; draw(); changed(); } }, L('Clear filter', 'Effacer le filtre'))] : []));
  draw();
}

// Type a title, press Enter, type the next one.
function quick(c) {
  if (!team && !from.project()) return app.notYet(() => quick(c));
  if (c.quick) return c.quick.querySelector('textarea').focus(); let priority = 3, busy = false;
  const box = h('textarea', { rows: 1, maxlength: 200, placeholder: WHAT, 'aria-label': WHAT, oninput: () => grow(box), onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } if (e.key === 'Escape') shut(); } });
  const picks = PRIORITIES.map(([id, name]) => h('button.pick.p' + id, { type: 'button', title: name, 'aria-label': `${T.priority}: ${name}`, 'aria-pressed': String(id === 3), onclick: () => { priority = id; picks.forEach((b, i) => b.setAttribute('aria-pressed', String(PRIORITIES[i][0] === id))); box.focus(); } }, ICON.flag()));
  const shut = () => { c.quick = null; layout(); };
  const add = async () => { const title = box.value.trim(); if (!title) return shut(); if (busy) return; busy = true; try { app.take({ tickets: [await call('ticket', { title, status: c.id, priority, project: from.project() })] }); box.value = ''; grow(box); } catch (e) { failed(e); } busy = false; box.focus(); };
  c.quick = h('div.quick', {}, box, h('div.line', {}, picks, h('span.gap'), h('button.btn.pri', { type: 'button', onclick: add }, L('Add', 'Ajouter'))));
  c.quick.addEventListener('focusout', e => { if (c.quick && !c.quick.contains(e.relatedTarget) && !box.value.trim() && !busy) setTimeout(() => { if (c.quick && !c.quick.contains(document.activeElement) && document.hasFocus()) shut(); }, 120); });
  layout(); c.quick.scrollIntoView({ block: 'nearest', inline: 'nearest' }); box.focus();
}

/* ---------- dragging: with the mouse straight away, with a finger after a short hold ---------- */
function grab(e, id, node) {
  if (e.button || !e.isPrimary || drag?.on) return; const touch = e.pointerType !== 'mouse', x0 = e.clientX, y0 = e.clientY;
  let x = x0, y = y0, ghost, off, frame, lean = 0, last = x0, sway = 0, hold = touch ? setTimeout(() => begin(), 260) : 0; const me = drag = { on: false, moved: false, node, stop: () => end(false) };
  const begin = () => {
    me.on = me.moved = true; const r = node.getBoundingClientRect(); off = { x: x0 - r.left, y: y0 - r.top };
    ghost = node.cloneNode(true); ghost.classList.add('ghost'); ghost.style.width = r.width + 'px'; document.body.append(ghost); node.classList.add('slot'); document.documentElement.classList.add('dragging'); if (touch) navigator.vibrate?.(12); lift(); place(); frame = requestAnimationFrame(edges); sway = requestAnimationFrame(swing);
  };
  const lift = () => { ghost.style.transform = `translate(${x - off.x}px,${y - off.y}px) rotate(${calm() ? 0 : lean.toFixed(2)}deg) scale(1.03)`; };
  const swing = () => { if (!me.on) return; lean += (Math.max(-9, Math.min(9, (x - last) * 1.1)) - lean) * .16; last = x; lift(); sway = requestAnimationFrame(swing); };      // it leans the way you move it, and hangs straight when you stop
  // The card can go anywhere among tickets of its own priority. Urgent always stays above high, and so on. In Done, the latest is on top.
  const place = () => {
    const c = Object.values(cols).map(c => ({ c, r: c.node.getBoundingClientRect() })).sort((a, b) => gap(a.r, x) - gap(b.r, x))[0].c, t = app.tickets.get(id); if (!t) return;
    for (const o of Object.values(cols)) o.node.classList.toggle('over', o === c); me.col = c;
    const others = [...c.stack.children].filter(n => n.ticket && n !== node), middle = y - off.y + ghost.offsetHeight / 2, p = n => app.tickets.get(n.ticket)?.priority ?? 9;
    const before = c.id === 'done' ? others[0] : others.find(n => p(n) > t.priority || (p(n) === t.priority && n.offsetTop - c.stack.scrollTop + c.stack.getBoundingClientRect().top - c.stack.offsetTop + n.offsetHeight / 2 > middle)) ?? others.at(-1)?.nextElementSibling ?? c.stack.firstElementChild;
    const spot = before === node ? node.nextElementSibling : before; if (node.parentElement === c.stack && node.nextElementSibling === spot) return;
    const was = new Map(); for (const [k, n] of cards) if (n.isConnected) was.set(k, { at: n.getBoundingClientRect(), col: n.parentElement });
    c.stack.insertBefore(node, spot ?? null); glide(was);
  };
  const gap = (r, v) => v < r.left ? r.left - v : v > r.right ? v - r.right : 0;
  const edges = () => {
    const b = el?.scroller; if (!b || !me.on) return; const r = b.getBoundingClientRect(), s = me.col?.stack.getBoundingClientRect(), pull = (v, lo, hi) => v < lo + 56 ? -(lo + 56 - v) / 5 : v > hi - 56 ? (v - hi + 56) / 5 : 0;
    const sx = Math.max(-14, Math.min(14, pull(x, r.left, r.right))), sy = s ? Math.max(-12, Math.min(12, pull(y, s.top, s.bottom))) : 0; if (sx) b.scrollLeft += sx; if (sy) me.col.stack.scrollTop += sy; if (sx || sy) place(); frame = requestAnimationFrame(edges);
  };
  const move = e => { if (e.pointerId !== pid) return; x = e.clientX; y = e.clientY; if (!me.on) { if (Math.hypot(x - x0, y - y0) < 6) return; if (touch) return end(false); begin(); } lift(); place(); }, pid = e.pointerId;
  const up = e => { if (e.pointerId === pid) end(true); }, off_ = e => { if (e.pointerId === pid) end(false); }, key = e => { if (e.key === 'Escape' && me.on) { e.stopPropagation(); end(false); } };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', off_); addEventListener('keydown', key, true);
  function end(drop) {
    clearTimeout(hold); cancelAnimationFrame(frame); cancelAnimationFrame(sway); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', off_); removeEventListener('keydown', key, true);
    if (!me.on) { if (drag === me) drag = null; return; }
    me.on = false; document.documentElement.classList.remove('dragging'); for (const c of Object.values(cols)) c.node.classList.remove('over');
    const t = app.tickets.get(id), to = me.col?.id, next = node.nextElementSibling, before = next?.ticket && app.tickets.get(next.ticket)?.priority === t?.priority ? next.ticket : null;
    const finished = drop && to === 'done' && t?.status !== 'done'; if (drop && t && to) send(t, to, before); layout(); waiting = false;
    const now = cards.get(id) ?? node, r = now.getBoundingClientRect(), done = () => { ghost.remove(); now.classList.remove('slot'); node.classList.remove('slot'); if (finished) bloom(r.left + r.width / 2, r.top + r.height / 2); }; now.classList.add('slot');
    if (calm() || !now.isConnected) done(); else { const a = ghost.animate([{ transform: ghost.style.transform }, { transform: `translate(${r.left}px,${r.top}px)` }], { duration: 230, easing: EASE }); a.onfinish = a.oncancel = done; }
    setTimeout(() => { if (drag === me) drag = null; }, 50);      // after the click that follows letting go
  }
}
// Shown at its new place at once. If the server says no, the board goes back to what is saved.
function send(t, status, before) {
  if (status === 'done' && t.status === 'done') return; const now = Math.max(...[...app.tickets.values()].map(o => o.changed)) + 1;
  const band = [...app.tickets.values()].filter(o => o.status === status && o.priority === t.priority && o.id !== t.id).sort(order), at = before ? band.findIndex(o => o.id === before) : band.length;
  const was = [...app.tickets.values()].filter(o => o.status === t.status && o.priority === t.priority).sort(order).map(o => o.id).join(); band.splice(at < 0 ? band.length : at, 0, t);
  if (status === t.status && band.map(o => o.id).join() === was) return;
  band.forEach((o, n) => app.tickets.set(o.id, { ...o, pos: n + 1, ...(o.id === t.id && { status, changed: now }) }));
  call('ticket/move', { id: t.id, status, before }).then(tickets => app.take({ tickets })).catch(e => { failed(e); app.reloadWork(); });
}

