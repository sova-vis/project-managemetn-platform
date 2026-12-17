// What stays around every page: the bar at the top with the project, its five tabs and the people in it, and the small window that switches between projects.
import { $, h, fill, avatar, ICON } from './shared.js';
import { app, pop, run, toast, localDay } from './ui.js';
import { side, team, lang, L, t, explain, chatName } from './lang.js';
import { spot, slide } from './motion.js';
import { ctx, call } from './talk.js';
import { newMessage } from './chat.js';
import { ROLES, COLORS, here, freeColor } from './projects.js';
import * as meetings from './meetings.js';

export const TABS = [['tickets', L('Tickets', 'Tickets'), ICON.ticket], ['messages', t.messages, ICON.chat], ['meetings', t.meetings, ICON.meet], ['questions', t.questions, ICON.question], ['files', t.files, ICON.file]];
const YOURS = L('Your projects', 'Vos projets'), NEW = L('New project', 'Nouveau projet'), LOOSE = L('Without a project', 'Sans projet'), PRIVATE = L('Private messages', 'Messages privés');
export const mono = p => h('span.mono' + (p ? '.k' + p.color : '.none'), { 'aria-hidden': 'true' }, p ? [...p.name.trim()][0]?.toUpperCase() ?? '?' : ICON.ticket());
const chatOf = id => app.S.chats.find(c => c.id === id), ours = id => [...app.projects.values()].some(p => p.chat === id);
// The managers' own place: tickets in no project, and meetings of people who are in none.
export const loose = () => team && ([...app.tickets.values()].some(x => !x.project) || meetings.loose());

// What is new in a project, tab by tab.
function news(p) {
  const tickets = [...app.tickets.values()].filter(x => x.project === p.id), topics = [...app.topics.values()].filter(q => q.project === p.id), open = tickets.filter(x => x.status !== 'done'), late = open.filter(x => x.due && x.due < localDay()).length;
  const n = { tickets: tickets.filter(x => x.unread).length, messages: chatOf(p.chat)?.unread ?? 0, meetings: meetings.unseen(p.id), questions: topics.filter(q => q.unread).length, files: 0 };
  return { ...n, all: n.tickets + n.messages + n.meetings + n.questions, waiting: topics.filter(q => q.waiting === ctx.side).length, total: tickets.length, open: open.length, late };
}
const privates = () => app.S.chats.filter(c => !ours(c.id) && (c.last || c.unread || c.kind === 'group' || c.kind === 'pair')).sort((a, b) => (b.last?.ts ?? b.created) - (a.last?.ts ?? a.created));
export const unread = () => [...app.projects.values()].reduce((n, p) => n + news(p).all, 0) + privates().reduce((n, c) => n + (c.unread || 0), 0);

/* ---------- the frame ---------- */
export function shell() {
  fill($('#app'), h('div.shell', {}, h('header.bar-l'), h('nav.pnav', { 'aria-label': L('Project', 'Projet') }), h('div.bar-r'), h('main.main', { id: 'main' })), h('p.lost', { hidden: true, role: 'status' }, L('Connection lost. Trying again…', 'Connexion perdue. Nouvelle tentative…')));
}
let open = null, sig = '';
// place: 'projects', 'settings' or 'start'.
export function drawBar(place) {
  const left = $('.bar-l'); if (!left || !app.S) return; const nav = $('.pnav'), right = $('.bar-r'), at = here(), p = app.projects.get(at.where), n = p && news(p), others = unread() - (n?.all ?? 0);
  const now = JSON.stringify([place, at.where, at.tab, p?.name, p?.color, p?.people, n, others > 0, app.S.me, app.projects.size]); if (now === sig && left.firstChild) return open?.(); sig = now;
  const setup = L('Project settings', 'Réglages du projet'), focus = document.activeElement?.closest('.bar-l,.bar-r,.pnav') && document.activeElement.dataset.f;
  fill(left, h('a.logo', { href: '#' + app.start(), 'aria-label': 'SovaVis' }, h('img.full', { src: 'logo.svg', alt: 'SovaVis', width: 124, height: 32 }), h('img.small', { src: 'emblem.svg', alt: 'SovaVis', width: 26, height: 32 })),
    place === 'settings' ? h('h1.pname', {}, t.settings) : place === 'projects' && (p ? h('button.pname', { type: 'button', 'data-f': 'name', title: setup, 'aria-label': `${p.name}. ${setup}`, onclick: () => app.projectSettings(p.id) }, h('span.cut', {}, p.name), ICON.tune()) : h('h1.pname', {}, LOOSE)));
  nav.hidden = place !== 'projects'; const was = spot(nav);
  fill(nav, TABS.filter(([id]) => p || ['tickets', 'meetings', 'files'].includes(id)).map(([id, name, icon]) => { const hot = n?.[id] ?? 0, calm = !hot && id === 'questions' ? n?.waiting : 0; return h('a', { href: `#projects/${at.where}/${id}`, 'data-tab': id, 'data-f': id, 'aria-current': id === at.tab && 'page' }, icon(), h('span', {}, name), hot > 0 ? h('i.badge', { 'aria-label': L(`${hot} new`, `${hot} nouveaux`) }, hot) : calm > 0 && h('i.calm', { title: t.waitsThem }, calm)); })); slide(nav, was);
  const people = L('People in this project', 'Les personnes de ce projet'), shown = p?.people.slice(0, 3) ?? [], more = (p?.people.length ?? 0) - shown.length;
  const sw = h('button.switch-btn', { type: 'button', 'data-f': 'switch', 'aria-label': YOURS, title: YOURS, 'aria-expanded': 'false', 'aria-haspopup': 'dialog', onclick: () => switcher(sw, place) }, p ? mono(p) : avatar(app.S.me.name, 's'), ICON.down(), others > 0 && h('i.newdot', { title: t.fresh }));
  fill(right, place === 'settings' && h('button.btn', { type: 'button', onclick: () => app.go(app.start()) }, ICON.back(), h('span', {}, app.projects.size ? L('Back to the project', 'Retour au projet') : L('Back', 'Retour'))),
    p && place === 'projects' && h('button.folk', { type: 'button', 'data-f': 'folk', 'aria-label': people, title: people, onclick: () => app.peopleWindow(p.id) }, shown.map(x => avatar(x.name, 's')), more > 0 && h('span.av.s.more-folk', {}, '+' + more), h('span.av.s.add-folk', {}, ICON.useradd())), sw);
  if (focus) document.querySelector(`.shell [data-f="${focus}"]`)?.focus({ preventScroll: true }); open?.();
}

/* ---------- the floating window: every project, private messages, and yourself ---------- */
export const preview = c => {                                       // in your own language when it is known
  const m = c.last; if (!m) return L('No messages yet', 'Aucun message'); if (m.who === 'system') return m.kind === 'joined' ? L(`${m.body} joined`, `${m.body} a rejoint le groupe`) : L(`${m.body} left`, `${m.body} a quitté le groupe`);
  const text = (m.lang === lang ? m.body : lang === 'en' ? m.english : m.french) || m.body, voice = L('Voice message', 'Message vocal');
  return (m.who === side ? L('You: ', 'Vous : ') : m.name && c.kind !== 'pair' ? m.name.split(' ')[0] + L(': ', ' : ') : '') + (m.kind === 'voice' ? voice + (text ? L(': ', ' : ') + text : '') : text);
};
function switcher(anchor, place) {
  const box = h('div'), p = pop(anchor, box); if (!p) return; p.classList.add('switcher'); p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', YOURS); let all = false;
  const go = to => () => { p.hidePopover(); app.go(to); }, act = fn => () => { p.hidePopover(); fn(); };
  const badge = n => n > 0 && h('i.badge', { 'aria-label': L(`${n} new`, `${n} nouveaux`) }, n > 99 ? '99+' : n);
  const row = (mark, name, sub, n, on, act) => h('button.srow', { type: 'button', 'aria-current': on && 'true', onclick: act }, mark, h('span.two-lines', {}, h('b', {}, name), h('small', { dir: 'auto' }, sub)), badge(n));
  const draw = () => {
    if (!p.isConnected) { open = null; return; } const at = here(), tab = place === 'projects' && TABS.some(x => x[0] === at.tab) ? at.tab : 'tickets', mine = privates(), some = all ? mine : mine.slice(0, 4), me = app.S.me, top = p.scrollTop;
    fill(box, h('h2.eyebrow', {}, YOURS),
      [...app.projects.values()].map(x => { const n = news(x), sub = !n.total ? L('No tickets yet', 'Aucun ticket') : !n.open ? L('All done', 'Tout est terminé') : L(`${n.open} open`, `${n.open} en cours`) + (n.late ? L(`, ${n.late} late`, `, ${n.late} en retard`) : ''); return row(mono(x), x.name, sub, n.all, place === 'projects' && at.where === x.id, go(`projects/${x.id}/${tab}`)); }),
      loose() && row(mono(null), LOOSE, L('Tickets and meetings only managers see', ''), 0, place === 'projects' && at.where === 'none', go('projects/none/tickets')),
      h('button.srow.fresh-one', { type: 'button', onclick: act(() => app.projects.size ? app.newProject() : app.go('start')) }, h('span.mono.dashed', {}, ICON.plus()), h('b', {}, NEW)),
      h('div.shead', {}, h('h2.eyebrow', {}, PRIVATE), h('button.ic', { type: 'button', 'aria-label': L('New message', 'Nouveau message'), title: L('New message', 'Nouveau message'), onclick: act(newMessage) }, ICON.plus())),
      some.map(c => row(avatar(chatName(c), c.kind === 'group' ? 'group' : ''), chatName(c), preview(c), c.unread, false, go('chat/' + c.id))), mine.length > some.length && h('button.link.all', { type: 'button', onclick: () => { all = true; draw(); } }, L(`Show all ${mine.length}`, `Tout afficher (${mine.length})`)),
      h('div.sme', {}, avatar(me.name), h('span.two-lines', {}, h('b', {}, me.name), h('small', {}, team ? (me.full ? ROLES.owner : ROLES.manager) : app.roleOf(me.id))),
        h('button.ic', { type: 'button', 'aria-label': t.settings, title: t.settings, onclick: go('settings') }, ICON.gear()), me.password && h('button.ic', { type: 'button', 'aria-label': L('Sign out', 'Se déconnecter'), title: L('Sign out', 'Se déconnecter'), onclick: act(run(app.signOut)) }, ICON.out()))); p.scrollTop = top;
  };
  open = draw; draw(); p.put(); p.querySelector('[aria-current], .srow')?.focus({ focusVisible: false });
}

/* ---------- the first thing a new account sees ---------- */
export function firstPage() {
  let color = freeColor(); const name = h('input', { id: 'first-name', maxlength: 60, required: true, autocomplete: 'off', placeholder: L('Harbour website', 'Site du port'), oninput: () => paint() }), err = h('p.note', { role: 'alert' }), b = h('button.btn.pri.big', {}, L('Create project', 'Créer le projet'));
  const word = h('b'), tile = h('span.mono'), mini = h('div.mini-window', { 'aria-hidden': 'true' }, h('div.mini-top', {}, tile, word, avatar(app.S.me.name, 's')), h('div.mini-tabs', {}, TABS.map(([, n], i) => h('span' + (i ? '' : '.on'), {}, n))), h('div.mini-board', {}, ['planned', 'progress', 'review', 'done'].map(s => h('div', {}, h('i.blob.' + s), h('span'), h('span')))));
  const paint = () => { const v = name.value.trim(); word.textContent = v || L('Your project', 'Votre projet'); tile.className = 'mono k' + color; tile.textContent = ([...v][0] ?? L('Y', 'V')).toUpperCase(); };
  const link = h('input', { id: 'first-link', type: 'text', autocomplete: 'off', placeholder: location.origin + '/?p=…' }), bad = h('p.note', { role: 'alert' });
  const join = h('form.joinbox', { hidden: true, onsubmit: e => { e.preventDefault(); const m = /[?&]([pgk])=([\w-]+)/.exec(link.value); if (!m) { bad.textContent = L('That is not an invitation link. It looks like the example in the box.', 'Ce n’est pas un lien d’invitation. Il ressemble à l’exemple dans le champ.'); return link.focus(); } location.href = `/?${m[1]}=${m[2]}`; } }, h('label', { for: 'first-link' }, L('Paste the link you were sent', 'Collez le lien que vous avez reçu')), h('div.line', {}, link, h('button.btn', {}, L('Join', 'Rejoindre'))), bad);
  const have = h('button.link', { type: 'button', 'aria-expanded': 'false', onclick: () => { join.hidden = !join.hidden; have.setAttribute('aria-expanded', String(!join.hidden)); if (!join.hidden) link.focus(); } }, L('I have an invitation link', 'J’ai un lien d’invitation')), colour = L('Colour', 'Couleur');
  const form = h('form.first-form', { onsubmit: async e => {
    e.preventDefault(); if (!name.value.trim()) return name.focus(); if (b.disabled) return; b.disabled = true; err.textContent = '';
    try { const out = await call('project', { name: name.value, color, about: '' }); await app.refresh(); await app.reloadWork(); app.go(`projects/${out.id}/tickets`); toast(L('Your project is ready. Who works on it with you?', 'Votre projet est prêt. Qui y travaille avec vous ?'), () => app.peopleWindow(out.id), L('Add people', 'Ajouter des personnes')); }
    catch (x) { if (x.status === 401) return app.begin(); err.textContent = explain(x); b.disabled = false; }
  } }, h('h1.display', {}, L(`Welcome, ${app.S.me.name.split(' ')[0]}. `, `Bienvenue, ${app.S.me.name.split(' ')[0]}. `), h('b', {}, L('Start your first project.', 'Créez votre premier projet.'))),
    h('div', {}, h('label', { for: 'first-name' }, L('Project name', 'Nom du projet')), name), h('div', {}, h('div.lab', {}, colour), h('div.colors', { role: 'radiogroup', 'aria-label': colour }, Array.from({ length: COLORS }, (_, n) => h('label.k' + n, {}, h('input', { type: 'radio', name: 'first-color', checked: n === color, 'aria-label': `${colour} ${n + 1}`, onchange: () => { color = n; paint(); } }), h('i'))))), err, h('div.line.go-row', {}, b, have));
  paint(); const page = h('div.first.view', {}, h('div.first-in', {}, h('div', {}, form, join), mini)); setTimeout(() => name.isConnected && matchMedia('(hover: hover)').matches && name.focus()); return page;
}
