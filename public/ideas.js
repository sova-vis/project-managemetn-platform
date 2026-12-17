// What a meeting asks for: suggested tickets, comments and questions. One press puts one in a project, and nothing gets there by itself.
import { h, fill, avatar, grow, ICON } from './shared.js';
import { app, toast, run } from './ui.js';
import { team, L, t as T } from './lang.js';
import { call, menu, flag, due, risk } from './talk.js';
import { newTicket, swatch } from './ticket.js';

const KIND = {
  ticket: { icon: ICON.ticket, many: L('Tickets', 'Tickets'), add: L('Add ticket', 'Ajouter le ticket') },
  comment: { icon: ICON.comment, many: L('Comments', 'Commentaires'), add: L('Add comment', 'Ajouter le commentaire') },
  question: { icon: ICON.question, many: L('Questions', 'Questions'), add: L('Add question', 'Ajouter la question') }
};
const EDIT = L('Edit', 'Modifier'), DISMISS = L('Dismiss', 'Ignorer'), WHERE = L('Add to which project?', 'Ajouter à quel projet ?');
export const SUGGESTIONS = L('Suggestions', 'Suggestions');
export const many = n => L(`${n} suggestion${n === 1 ? '' : 's'}`, `${n} suggestion${n === 1 ? '' : 's'}`);
const bar = part => { const i = h('i'); i.style.width = Math.max(4, part * 100) + '%'; return h('div.track', {}, i); };

// The panel of one meeting. update(m) brings it up to date without disturbing what someone is typing.
export function panel(first) {
  const home = x => ({ ...x, ideas: x.ideas.map(i => i.project || i.state !== 'new' ? i : { ...i, project: x.project || app.here() || 0 }) }); let m = home(first); const node = h('div.ideas'), cards = new Map(), drafts = new Map(), busy = new Set();
  const suggest = run(async () => { await call('meeting/suggest', { id: m.id }); }), drop = i => run(async () => { await call('idea/save', { id: i.id, gone: true }); toast(L('Suggestion dismissed.', 'Suggestion ignorée.'), run(() => call('idea/save', { id: i.id, gone: false })), T.undo); });
  const open = ref => app.go((ref.what === 'ticket' ? 'ticket/' : 'question/') + ref.id);
  const named = id => app.projects.get(id);
  // A suggestion without a project asks for one first. The others without one go to the same place.
  function choose(anchor, i, then) {
    const all = [...app.projects.values()], set = p => run(async () => { await call('idea/save', { id: i.id, project: p.id }); then?.(p.id); })();
    if (!all.length) return app.notYet(() => { const p = [...app.projects.values()].at(-1); if (p) set(p); }); menu(anchor, all.map(p => ({ text: p.name, icon: swatch(p), on: p.id === i.project, pick: () => set(p) })), WHERE);
  }
  const send = (i, extra = {}) => { const d = drafts.get(i.id); return call('idea/add', { id: i.id, project: i.project, ...(d && { body: d.text, ...(d.risk && { risk: d.risk }) }), ...extra }); };
  const take = out => { if (out.card) app.take({ tickets: [out.card] }); else app.reloadWork(); };
  const add = (i, b) => run(async () => {
    if (!i.project) return choose(b, i, p => add({ ...i, project: p }, b)()); if (busy.has(i.id)) return; busy.add(i.id); b.disabled = true;
    try { const out = await send(i); take(out); drafts.delete(i.id); toast({ ticket: L('Ticket added.', 'Ticket ajouté.'), comment: L('Comment added.', 'Commentaire ajouté.'), question: L('Question added.', 'Question ajoutée.') }[i.kind], out.ref && (() => open(out.ref)), T.open); } finally { busy.delete(i.id); b.disabled = false; }
  });
  const addAll = async e => {
    const b = e.currentTarget, list = m.ideas.filter(i => i.state === 'new' && i.project); b.disabled = true; let n = 0, bad = null;
    for (const i of list) { if (busy.has(i.id)) continue; busy.add(i.id); try { await send(i); drafts.delete(i.id); n++; } catch (x) { bad = x; } busy.delete(i.id); if (bad?.status === 401) return app.begin(); if (bad) break; }
    app.reloadWork(); b.disabled = false; toast(bad ? L(`${n} added. Something went wrong with the next one. Try again.`, `${n} ajoutées. La suivante n’a pas pu être ajoutée. Réessayez.`) : L(`${n} added to your project${new Set(list.map(i => i.project)).size > 1 ? 's' : ''}.`, `${n} ajoutées.`));
  };
  // A ticket opens in the usual window, filled in. A comment or a question is changed right here.
  const edit = i => () => i.kind === 'ticket'
    ? newTicket({ title: i.title, details: i.text + (i.text ? '\n\n' : '') + m.from, due: i.due, priority: i.priority, owner: i.owner, items: i.steps, ...(i.project && { project: i.project }) }, async t => { const out = await call('idea/add', { ...t, id: i.id }); if (!out.card) throw new Error(L('Someone else has already added this.', 'Quelqu’un l’a déjà ajouté.')); return out.card; })
    : (drafts.set(i.id, { text: i.text, risk: i.risk }), cards.delete(i.id), draw(), cards.get(i.id).node.querySelector('textarea').focus());
  function card(i) {
    const p = named(i.project), k = KIND[i.kind], d = drafts.get(i.id), ok = h('button.btn.pri', { type: 'button', onclick: e => add(i, e.currentTarget)() }, ICON.plus(), k.add);
    if (i.state === 'added') return h('li.idea.kept', {}, h('span.tick.yes', {}, ICON.check()), h('span.cut', { dir: 'auto' }, i.title || i.text), i.ref && h('button.link', { type: 'button', onclick: () => open(i.ref) }, T.open));
    const box = d && h('textarea', { rows: 2, maxlength: 4000, dir: 'auto', 'aria-label': EDIT, value: d.text, oninput: () => { d.text = box.value; ok.disabled = !d.text.trim(); grow(box); } }); if (box) requestAnimationFrame(() => grow(box));
    const level = i.kind === 'question' && (d ? h('button.pill', { type: 'button', 'aria-label': T.risk, 'aria-expanded': 'false', onclick: e => menu(e.currentTarget, [...RISKS].reverse().map(r => ({ text: T.risks[r], icon: h('i.lamp.r-' + r), on: d.risk === r, pick: () => { d.risk = r; cards.delete(i.id); draw(); } })), T.risk) }, risk(d.risk), ICON.down()) : risk(i.risk));
    const about = i.ticket ? h('button.chip', { type: 'button', title: L('Open the ticket', 'Ouvrir le ticket'), onclick: () => app.go('ticket/' + i.ticket) }, ICON.ticket(), h('span.cut', {}, i.ticketTitle)) : h('button.chip' + (p ? '' : '.unset'), { type: 'button', 'aria-expanded': 'false', title: WHERE, onclick: e => choose(e.currentTarget, i) }, p ? swatch(p) : ICON.folder(), h('span.cut', {}, p?.name ?? L('Choose a project', 'Choisir un projet')));
    const facts = [i.due && due(i.due, true), i.kind === 'ticket' && i.priority !== 3 && flag(i.priority), i.owner && h('span.who-does', {}, avatar(i.owner, 's'), i.owner), level].filter(Boolean);
    return h('li.idea.of-' + i.kind, {}, i.title && h('h4', { dir: 'auto' }, i.title), box || (i.text && h('p', { dir: 'auto' }, i.text)),
      i.steps?.length > 0 && h('ul.named', {}, i.steps.map(s => h('li', { dir: 'auto' }, h('span.tick'), h('span', {}, s)))), facts.length > 0 && h('div.line.known', {}, facts),
      i.quote && h('q', { dir: 'auto', title: L('What was said', 'Ce qui a été dit') }, i.quote), h('div.line.acts_', {}, ok, !d && h('button.btn', { type: 'button', onclick: edit(i) }, ICON.pen(), EDIT), about, h('span.gap'), h('button.ic', { type: 'button', 'aria-label': DISMISS, title: DISMISS, onclick: drop(i) }, ICON.x())));
  }
  function draw() {
    const on = m.ideas.filter(i => i.state !== 'gone'), fresh = on.filter(i => i.state === 'new'), sorted = fresh.filter(i => i.project), seen = new Set(), reading = m.reading, again = L('Look again', 'Chercher à nouveau');
    const nodes = kind => on.filter(i => i.kind === kind).map(i => { seen.add(i.id); const p = named(i.project), sig = JSON.stringify([i, p?.name, p?.color]), old = cards.get(i.id); if (old?.sig === sig || (old && drafts.has(i.id) && i.state === 'new' && old.project === i.project)) return old.node; const n = card(i); cards.set(i.id, { node: n, sig, project: i.project }); return n; });
    const part = kind => { const list = nodes(kind); return list.length > 0 && h('section', {}, h('h3', {}, KIND[kind].icon(), KIND[kind].many, h('small', {}, list.length)), h('ul', {}, list)); };
    const top = reading ? h('div.ongoing', { role: 'status' }, h('p', {}, h('span.dot'), reading.of > 1 ? L(`Reading the meeting, part ${reading.part} of ${reading.of}`, `Lecture de la réunion, partie ${reading.part} sur ${reading.of}`) : L('Reading the meeting…', 'Lecture de la réunion…')), bar((reading.part - 0.5) / reading.of))
      : m.ideasState === 'failed' ? h('p.trouble', {}, (team && m.ideasError) || L('The meeting could not be read this time.', 'La réunion n’a pas pu être lue cette fois-ci.'), ' ', h('button.link', { type: 'button', onclick: suggest }, T.again)) : null;
    const focus = document.activeElement, kept = node.contains(focus) && focus.matches('textarea') && [focus, focus.selectionStart];
    fill(node, top, fresh.length > 0 && h('div.line.head', {}, h('p', {}, L('Found in this meeting. Check the details, then add what you need.', 'Trouvé dans cette réunion. Vérifiez les détails, puis ajoutez ce qu’il vous faut.')), sorted.length > 1 && h('button.btn.soft', { type: 'button', onclick: addAll }, ICON.plus(), L(`Add all ${sorted.length}`, `Tout ajouter (${sorted.length})`))),
      part('ticket'), part('comment'), part('question'),
      !on.length && !reading && m.ideasState !== 'failed' && h('div.quiet', {}, ICON.ticket(), m.ideasState === 'done' ? [h('b', {}, L('Nothing to add', 'Rien à ajouter')), h('p', {}, L('This meeting brought no new work, news or open questions.', 'Cette réunion n’apporte ni tâche, ni nouvelle, ni question ouverte.')), h('button.btn', { type: 'button', onclick: suggest }, again)]
        : [h('b', {}, L('See what this meeting asks for', 'Voir ce que cette réunion demande')), h('p', {}, L('The whole meeting is read, and you get tickets with dates and people, comments and open questions to add to your project.', 'Toute la réunion est lue : vous obtenez des tickets avec dates et personnes, des commentaires et des questions ouvertes à ajouter à votre projet.')), h('button.btn.pri', { type: 'button', onclick: suggest }, L('Find suggestions', 'Chercher des suggestions'))]),
      on.length > 0 && !reading && m.ideasState !== 'failed' && h('button.link.more', { type: 'button', onclick: suggest }, again));
    for (const id of cards.keys()) if (!seen.has(id)) cards.delete(id); if (kept && kept[0].isConnected) { kept[0].focus({ preventScroll: true }); kept[0].setSelectionRange(kept[1], kept[1]); }
  }
  node.of = m.id; node.update = x => { m = home(x); draw(); }; draw(); return node;
}
