// The page itself, the same for everyone: getting in, moving around, the bar on the left, settings, and the live line to the server.
import { $, h, fill, api, live, clock, avatar, store, ICON } from './shared.js';
import { app, toast, failed, run, copy, dialog, shutButton } from './ui.js';
import { sure } from './ticket.js';
import { side, team, lang, locale, L, t, day, explain, chatName } from './lang.js';
import * as meetings from './meetings.js';
import { spot, slide } from './motion.js';
import { ROLES, projects, leave, lastPlace, redraw, touched, unseen, openTicket, openQuestion, shutWindow } from './projects.js';
import { thread, leaveThread, arriveMessage, currentChat, markRead, catchUp, dropFiles, notice, drawHeader, newGroup, newMessage, redrawGroup, everybody } from './chat.js';

const SERVICE = { claude: 'Claude', groq: 'Groq', elevenlabs: 'ElevenLabs', '': 'no key yet' }, atHome = /^(localhost|127\.|\[::1\])/.test(location.hostname);
let line = null, place = '', base = null, tab = 'all', query = '', goTo = null;
const when = ts => new Date(ts).toDateString() === new Date().toDateString() ? clock(ts) : day(ts, { day: 'numeric', month: 'short' });
const brand = () => app.S?.settings.businessName || L(team ? 'Team' : 'Project space', 'Espace projet');

/* ---------- moving around: the address says where you are, so Back and reload work ---------- */
app.at = () => place;
const WINDOW = /^#(ticket|question)\//;
app.go = (to, message) => { goTo = message ?? null; if (location.hash === '#' + to) return route(); location.hash = to; if (WINDOW.test('#' + to)) history.replaceState({ above: true }, ''); };
app.home = () => { if (!WINDOW.test(location.hash)) return; if (history.state?.above) history.back(); else location.replace('#' + (base ?? 'projects')); };      // closing a window is the same as going back
addEventListener('hashchange', () => { if (app.S) route(); });
function route() {
  const main = $('#main'); if (!main) return; const now = location.hash.slice(1) || 'chats', [name, id, sub] = now.split('/'), message = goTo; goTo = null;
  for (const d of document.querySelectorAll('dialog')) { d.moved = true; d.shut?.(); } shutWindow();
  // A ticket or question opens above the page you are on, and Back closes it again.
  if (name === 'ticket' || name === 'question') { if (!main.firstChild) { place = 'projects'; base = lastPlace(); main.replaceChildren(projects(...base.split('/').slice(1))); } mark(); return void (name === 'ticket' ? openTicket(Number(id)) : openQuestion(Number(id))); }
  if (now === base && main.firstChild && !message) return mark(); base = now;
  if (name !== 'meetings') meetings.leave(); if (!['projects', 'board'].includes(name)) leave(); if (!['chat', 'chats'].includes(name)) leaveThread();
  if (name === 'projects' || name === 'board') { place = 'projects'; const v = projects(...(id ? [id, sub] : lastPlace().split('/').slice(1))); if (v.parentElement !== main) main.replaceChildren(v); }
  else if (name === 'meetings') { place = 'meetings'; const v = meetings.view(id, sub); if (v.parentElement !== main) main.replaceChildren(v); }
  else if (name === 'settings') { place = 'settings'; settings(main); }
  else {
    const c = name === 'chat' && app.S.chats.find(x => x.id === id); place = c ? 'chat/' + id : 'chats'; if (!$('.inbox') || $('.meetings')) main.replaceChildren(inbox());
    $('.inbox').classList.toggle('one', !!c); drawList(); if (c) run(() => thread($('.thread'), id, message))(); else blank();
  }
  mark();
}
function mark() {
  if (!$('.bar-left')) return; const unread = app.S.chats.filter(c => c.unread > 0).length, at = place.startsWith('chat') ? 'chats' : place;
  document.title = (unread ? `(${unread}) ` : '') + ({ chats: t.messages, projects: t.projects, meetings: t.meetings, settings: t.settings }[at] ?? '') + ' · ' + brand();
  const nav = $('.nav'), was = spot(nav); for (const a of nav.children) a.dataset.to === at ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); slide(nav, was);
  for (const [to, n] of [['chats', unread], ['projects', unseen()], ['meetings', meetings.unseen()]]) { const b = $(`.nav a[data-to=${to}] .badge`); b.hidden = !n; b.textContent = n; b.setAttribute('aria-label', L(`${n} new`, `${n} non lus`)); }
}

/* ---------- the list of chats ---------- */
const START = team ? 'New group' : L('New message', 'Nouveau message');
function inbox() {
  const search = L('Search messages', 'Chercher'), find = h('input', { type: 'search', id: 'find-chat', placeholder: search, 'aria-label': search, value: query, oninput: () => { query = find.value.trim().toLowerCase(); drawList(); } }), box = h('section.thread', { 'aria-label': L('Conversation', 'Discussion') }); dropFiles(box);
  return h('div.inbox.view', {}, h('section.side', { 'aria-label': t.messages }, h('header.bar', {}, h('h1', {}, t.messages), h('button.ic', { type: 'button', 'aria-label': START, title: START, onclick: team ? newGroup : newMessage }, ICON.plus())), team && h('div.find', {}, ICON.search(), find),
    team && h('div.tabs', {}, [['all', 'All'], ['direct', 'People'], ['group', 'Groups']].map(([id, name]) => h('button', { type: 'button', 'data-tab': id, onclick: () => { tab = id; drawList(); } }, name))), h('ul.chats')), box);
}
function preview(c) {                                       // in your own language when it is known
  const m = c.last; if (!m) return L('No messages yet', 'Aucun message'); if (m.who === 'system') return m.kind === 'joined' ? L(`${m.body} joined`, `${m.body} a rejoint le groupe`) : L(`${m.body} left`, `${m.body} a quitté le groupe`);
  const text = (m.lang === lang ? m.body : lang === 'en' ? m.english : m.french) || m.body, voice = L('Voice message', 'Message vocal');
  return (m.who === side ? L('You: ', 'Vous : ') : m.name && c.kind !== 'pair' ? m.name.split(' ')[0] + L(': ', ' : ') : '') + (m.kind === 'voice' ? voice + (text ? L(': ', ' : ') + text : '') : text);
}
function drawList() {
  const ul = $('.chats'); if (!ul) return mark(); const { chats } = app.S;
  const was = spot($('.inbox .tabs')); for (const b of document.querySelectorAll('.inbox .tabs button')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab)); slide($('.inbox .tabs'), was);
  // Everyone has a private chat with the project managers. It stays out of the list until someone writes in it, so a new person sees only their project's chat.
  const empty = c => !team && c.kind === 'direct' && !c.last && chats.length > 1 && place !== 'chat/' + c.id;
  const seen = chats.filter(c => !team ? !empty(c) : c.kind === 'group' || c.last || !c.grouped || place === 'chat/' + c.id);      // someone who only ever joined a group is found in that group
  const list = seen.filter(c => (c.last || !c.moved) && (tab === 'all' || c.kind === tab) && (!query || (chatName(c) + ' ' + preview(c) + ' ' + (c.people ?? []).map(p => p.name).join(' ')).toLowerCase().includes(query)));
  ul.replaceChildren(...(list.length ? list.map(c => h('li', {}, h('button.c' + (c.unread ? '.new' : ''), { type: 'button', 'aria-current': place === 'chat/' + c.id && 'true', onclick: () => app.go('chat/' + c.id) }, avatar(chatName(c), c.kind === 'group' ? 'group' : ''),
    h('span', {}, h('span.a', {}, h('b', {}, chatName(c)), h('time', {}, when(c.last?.ts ?? c.created))), h('span.p', { dir: 'auto' }, h('span', {}, preview(c)), c.unread > 0 && h('i.badge', { 'aria-label': L(`${c.unread} unread`, `${c.unread} non lus`) }, c.unread))))))
    : [h('li.none', {}, query ? 'Nothing found.' : tab === 'group' ? h('button.link', { type: 'button', onclick: newGroup }, 'Create your first group') : 'Nobody has signed up yet. Send people the address of this app. Their conversation appears here.')]));
  mark();
}
app.drawList = drawList;
function blank() {
  const box = $('.thread'); if (!team) return notice(box, L('Choose a conversation', 'Choisissez une discussion'), L('Write to the project managers, to someone you work with, or to a whole group.', 'Écrivez aux chefs de projet, à une personne avec qui vous travaillez ou à tout un groupe.'), h('button.btn.pri', { type: 'button', onclick: newMessage }, ICON.chat(), START));
  const u = app.S.using, open = h('button.btn.pri', { type: 'button', onclick: () => app.go('settings') }, 'Open settings');
  if (!u.text || !u.voice) return notice(box, u.text ? 'Voice messages need a key' : 'Translation needs a key', 'Add it in Settings. One Groq key is enough to start.', open, ICON.tune);
  notice(box, app.S.chats.length ? 'Choose a conversation' : 'Ready for your first conversation', 'Read and write in English or French, and translate with one press.', h('button.btn', { type: 'button', onclick: newGroup }, ICON.users(), 'New group'));
}

/* ---------- settings ---------- */
const page = (...kids) => h('div.settings.view', {}, h('header.bar', {}, h('h1', {}, t.settings)), h('div.scroll', {}, h('div.page', {}, kids)));
const field = (id, label, opts = {}) => [h('label', { for: id }, label), h('input', { id, ...opts })];
// A password field with a button that shows what you typed.
function secret(id, label, now, opts = {}) {
  const i = h('input', { id, type: 'password', maxlength: 200, autocomplete: now ? 'current-password' : 'new-password', autocapitalize: 'none', spellcheck: 'false', ...opts }), b = h('button.ic', { type: 'button', onclick: () => { set(i.type === 'password'); i.focus(); } });
  const set = on => { const at = i.selectionStart; i.type = on ? 'text' : 'password'; i.setSelectionRange(at, at); const say = on ? L('Hide password', 'Masquer le mot de passe') : L('Show password', 'Afficher le mot de passe'); b.setAttribute('aria-label', say); b.title = say; fill(b, on ? ICON.eyeoff() : ICON.eye()); }; set(false);
  return [h('label', { for: id }, label), h('div.secret', {}, i, b)];
}
// A form that shows its own problem under the fields.
const ask = (cls, act, kids, button) => { const err = h('p.note', { role: 'alert' }), b = h('button.btn.pri', {}, button), f = h(cls, { onsubmit: async e => { e.preventDefault(); err.textContent = ''; b.disabled = true; try { await act(f); } catch (x) { if (x.status === 401 && app.S) return begin(); err.textContent = explain(x); } b.disabled = false; } }, kids, err, b); return f; };
const val = (f, id) => f.querySelector('#' + id).value;

// What everyone sets for themselves.
function ownSettings() {
  const me = app.S.me, name = h('input', { id: 'my-name', maxlength: team ? 40 : 60, required: true, autocomplete: 'name', value: me.name }), needs = !me.password;
  return [
    h('form.sec', { onsubmit: run(async () => { if (!name.value.trim()) return name.focus(); await api(team ? 'team/me' : 'client/save', { name: name.value }); await app.refresh(); app.reloadWork(); toast(L('Saved.', 'Enregistré.')); }) }, h('h3', {}, L('Your name', 'Votre nom')), h('p', {}, L('Shown next to your messages, tickets and comments.', 'Affiché à côté de vos messages, tickets et commentaires.')), h('label.quiet-label', { for: 'my-name' }, L('Name', 'Nom')), h('div.line', {}, name, h('button.btn.pri', {}, t.save))),
    ask('form.sec', async f => { await api(side + '/signin', { email: val(f, 'my-email'), password: val(f, 'my-new'), current: needs ? '' : val(f, 'my-now') }); await app.refresh(); settings($('#main')); toast(L('Saved.', 'Enregistré.')); },
      [h('h3', {}, L('Your sign-in', 'Votre connexion')), h('p', {}, needs ? L('Add an email and a password, so you can also get in from another phone or computer.', 'Ajoutez un e-mail et un mot de passe pour vous connecter aussi depuis un autre téléphone ou ordinateur.') : L('Leave the new password empty to keep the one you have.', 'Laissez le nouveau mot de passe vide pour garder l’actuel.')),
        field('my-email', L('Email', 'E-mail'), { type: 'email', required: true, maxlength: 120, autocomplete: 'username', value: me.email }), !needs && secret('my-now', L('Current password', 'Mot de passe actuel'), true, { required: true }), secret('my-new', needs ? L('Password', 'Mot de passe') : L('New password', 'Nouveau mot de passe'), false, { minlength: 8, required: needs }), h('small', {}, L('At least 8 characters.', 'Au moins 8 caractères.'))], t.save),
    !team && h('section.sec', {}, h('h3', {}, L('Language', 'Langue')), h('p', {}, L('Menus, tickets and comments appear in this language.', 'Les menus, les tickets et les commentaires s’affichent dans cette langue.')), h('div.seg', { role: 'group', 'aria-label': L('Language', 'Langue') }, [['fr', 'Français'], ['en', 'English']].map(([id, label]) => h('button', { type: 'button', lang: id, 'aria-pressed': String(id === lang), onclick: () => { if (id === lang) return; store.set('lang', id); location.reload(); } }, label)))),
    !team && h('section.sec', {}, h('h3', {}, L('Your Plaud meetings', 'Vos réunions Plaud')), h('p', {}, L('Connect Plaud once, and every meeting you record reaches us by itself.', 'Connectez Plaud une seule fois : chaque réunion enregistrée nous parvient ensuite toute seule.')), h('div.line', {}, h('button.btn', { type: 'button', onclick: () => meetings.connect() }, ICON.link(), L('Connect Plaud', 'Connecter Plaud')))),
    !needs && h('button.link', { type: 'button', onclick: run(async () => { await api('leave', {}); app.S = null; begin(); }) }, L('Sign out', 'Se déconnecter'))];      // without a password there would be no way back in
}
async function settings(main) {
  if (team) { app.S = await api('team/state').then(s => s.signedIn ? s : app.S).catch(() => app.S); if (place !== 'settings') return; }      // they went elsewhere meanwhile
  main.replaceChildren(page(ownSettings(), team && appSettings(main)));
}

// What runs the app. Only project managers and the owner get this, and the server refuses everyone else.
const showLink = (name, code, what) => { const url = location.origin + '/?k=' + code, title = `Personal link for ${name}`, d = dialog('box', title, [h('div.top', {}, h('h2', {}, title), shutButton(() => d.shut())), h('div.mid', {}, h('p', {}, what), h('div.line', {}, h('input', { readonly: true, value: url, 'aria-label': 'Personal link', onfocus: e => e.target.select() }), h('button.btn.pri', { type: 'button', onclick: run(() => copy(url, 'Link copied.')) }, ICON.link(), 'Copy')), h('p.soft', {}, 'Send it only to them. It works once, for 7 days.' + (atHome ? ' Until the app is online, it opens on this computer only.' : '')))]); };
app.showLink = showLink;
function people(main) {
  const S = app.S, again = () => settings(main), LEVELS = [['1', 'Owner'], ['0', 'Project manager']];
  const back = m => h('button.link.bad', { type: 'button', onclick: () => sure(`Take back ${m.name}’s access?`, 'They become a member again and see only the projects they were added to. They are signed out everywhere and can sign in with the same email and password. Projects they own move to the owner of the app.', 'Take back access', run(async () => { await api('team/person/remove', { id: m.id }); await again(); app.reloadWork(); toast(`${m.name} is a member again.`); })) }, 'Take back access');
  const level = m => S.me.full && m.mine ? h('select', { 'aria-label': 'Role of ' + m.name, onchange: run(async e => { const full = e.target.value === '1'; await api('team/person/save', { id: m.id, full }); toast(full ? `${m.name} is now an owner too.` : `${m.name} is now a project manager.`); }) }, LEVELS.map(([v, n]) => h('option', { value: v, selected: (v === '1') === m.full }, n))) : h('span.level', {}, m.full ? 'Owner' : 'Project manager');
  const row = m => h('li', {}, avatar(m.name), h('div', {}, h('b', {}, m.name, m.you && h('span.tag', {}, 'You')), h('small', {}, m.ready ? m.email : 'Has not signed in yet')), level(m),
    m.mine && h('div.acts', {}, h('button.link', { type: 'button', onclick: run(async () => showLink(m.name, (await api('team/link', { member: m.id })).code, m.ready ? 'They choose a new password with it.' : 'They choose their email and password with it.')) }, m.ready ? 'New password link' : 'Personal link'), back(m)));
  const rest = everybody(), who = h('select', { id: 'lost' }, rest.map(c => h('option', { value: c.id }, c.name))), inProject = new Set([...app.projects.values()].flatMap(p => p.people.map(x => x.id))), n = rest.filter(c => inProject.has(c.id)).length;
  return [
    h('section.sec', {}, h('h3', {}, 'Who runs the app'), h('p', {}, 'They see every person, chat and project, and the settings below. To add someone, open a project you own, press Invite, and choose “Make project manager” next to their name.'), h('ul.access', {}, S.team.map(row)),
      h('p', {}, `Everyone else who signed up: ${n} team member${n === 1 ? '' : 's'} with a project, ${rest.length - n} member${rest.length - n === 1 ? '' : 's'} without one.`)),
    rest.length > 0 && h('form.sec', { onsubmit: run(async () => showLink(who.selectedOptions[0].textContent, (await api('team/link', { chat: who.value })).code, 'They choose a new password with it and find everything as it was.')) }, h('h3', {}, 'Someone can’t get in?'), h('p', {}, 'Make them a personal link to choose a new password.'), h('label', { for: 'lost' }, 'Person'), h('div.line', {}, who, h('button.btn.pri', {}, 'Make a link')))];
}
function appSettings(main) {
  const S = app.S, s = S.settings, mine = new Set(S.team.map(m => m.name));
  const key = (which, title, what, steps, url) => {
    const i = h('input', { type: 'password', id: 'k-' + which, autocomplete: 'off', spellcheck: 'false', placeholder: S.keys[which] ? `Saved (${S.keys[which]}). Paste a new one to replace it` : 'Paste the key here' }), err = h('p.note', { role: 'alert' }), b = h('button.btn.pri', {}, 'Save and check');
    return h('form.sec', { onsubmit: async e => { e.preventDefault(); err.textContent = ''; b.disabled = true; b.textContent = 'Checking…'; try { await api('team/key', { which, key: i.value }); await settings(main); toast(title + ' is connected.'); } catch (x) { err.textContent = x.message; b.disabled = false; b.textContent = 'Save and check'; } } },
      h('h3', {}, title, S.keys[which] && h('em', {}, 'Connected')), h('p', {}, what), h('ol', {}, steps.map(t => h('li', {}, t)), h('li', {}, 'Open ', h('a', { href: url, target: '_blank', rel: 'noreferrer' }, url.replace('https://', '')), ', create a key and paste it here.')), h('label', { for: i.id }, title + ' key'), h('div.line', {}, i, b), err);
  };
  const area = (id, rows, value) => h('textarea', { id, rows, value }), name = h('input', { id: 's-name', maxlength: 80, value: s.businessName }), about = area('s-about', 3, s.about), words = area('s-words', 5, s.words.join('\n')), others = area('s-people', 3, s.people.filter(p => !mine.has(p)).join('\n')), lines = t => t.value.split('\n');
  const save = patch => run(async () => { const now = app.S.settings; app.S.settings = await api('team/settings', { businessName: now.businessName, about: now.about, words: now.words, ...patch() }); drawBrand(); toast('Saved.'); });
  return [
    h('header.part', {}, h('h2', {}, 'App settings'), h('p', {}, 'Only project managers and the owner see these.')), people(main),
    h('form.sec', { onsubmit: save(() => ({ businessName: name.value, about: about.value, words: lines(words), people: lines(others) })) }, h('h3', {}, 'Your business'),
      h('label', { for: 's-name' }, 'Business name'), name, h('label', { for: 's-about' }, 'What your business does'), about, h('small', {}, 'One or two sentences. It helps with words that have several meanings.'),
      h('label', { for: 's-words' }, 'Names and special words'), words, h('small', {}, 'One per line: people, products, places. Voice messages will spell them right. This adds about 25% to the cost of voice messages.'),
      h('label', { for: 's-people' }, 'Others you can give tickets to'), others, h('small', {}, 'One name per line, for people who don’t use the app. Everyone in a project can see them.'), h('button.btn.pri', {}, 'Save')),
    h('section.sec', {}, h('h3', {}, 'In use now'), h('p', {}, 'Translation: ', h('b', {}, SERVICE[S.using.text]), S.using.textBackup && '. Its main model has reached today’s limit, so a smaller one is translating. Check important messages.'), h('p', {}, 'Voice to text: ', h('b', {}, S.using.voiceSpent && S.keys.groq ? 'Groq' : SERVICE[S.using.voice]), S.using.voiceSpent ? '. The ElevenLabs minutes are used up.' : S.using.voice === 'elevenlabs' && (S.keys.groq ? ', then Groq when its minutes run out' : '. Add a Groq key to have a backup.'))),
    key('groq', 'Groq', 'Translates until you add a Claude key. It also turns voice into text when ElevenLabs runs out. The free plan allows about 100 translations a day.', ['Create an account at console.groq.com.'], 'https://console.groq.com/keys'),
    key('elevenlabs', 'ElevenLabs', 'Turns voice messages into text and drops the “um” and “euh”.', ['Create an account at elevenlabs.io. When you create the key, allow Speech to Text.'], 'https://elevenlabs.io/app/settings/api-keys'),
    key('claude', 'Claude', 'Optional for now. Once you add it, Claude takes over translation from Groq.', ['Create an account at platform.claude.com and add credit under Billing.'], 'https://platform.claude.com/settings/keys')];
}

/* ---------- getting in: one door for everyone, and the account decides what is behind it ---------- */
const door = (...kids) => fill($('#app'), h('div.gate', {}, h('div.hello', { 'aria-hidden': 'true' }, h('span', { lang: 'fr' }, 'Bonjour'), h('span', { lang: 'en' }, 'Hello')), h('section.door', {}, h('img', { src: 'icon.svg', alt: '' }), kids)));
const query_ = new URLSearchParams(location.search); let invited = query_.get('g'), personal = query_.get('k'), invitedTo = query_.get('p'), joining = false;       // ?g= invites to a group, ?p= to a project, ?k= is one person's own link
const tidy = hash => { invited = invitedTo = personal = null; history.replaceState(null, '', '/' + (hash ?? location.hash)); };
const arrived = async r => { if (r.side === 'team') { tidy(); location.reload(); return new Promise(() => {}); } personal = null; await begin(); };
const YOUR_EMAIL = () => L('Email', 'E-mail'), YOUR_PASS = () => L('Password', 'Mot de passe'), EIGHT = () => h('small', {}, L('At least 8 characters.', 'Au moins 8 caractères.'));
const email = (value = '') => field('email', YOUR_EMAIL(), { type: 'email', required: true, maxlength: 120, autocomplete: 'username', value });
const focusFirst = () => [...document.querySelectorAll('.door input, .door select')].find(i => !i.value)?.focus();
// One page for everyone, to sign in or to make an account. What the account opens is decided by the projects it is added to.
function welcome(d, group, fresh = !!group, typed = '') {
  const text = group?.project ? L('You were invited to this project. Sign in or create your account to join it. The other people in it will see your name.', 'Vous êtes invité dans ce projet. Connectez-vous ou créez votre compte pour le rejoindre. Les autres participants verront votre nom.') : group ? L('Sign in or create your account to join the group. The other people in it will see your name.', 'Connectez-vous ou créez votre compte pour rejoindre le groupe. Les autres participants verront votre nom.')
    : L('Follow your projects, ask questions and send messages, all in one place.', 'Suivez vos projets, posez vos questions et échangez, au même endroit.');
  door(h('h1', {}, group?.name ?? (d.business || L('Welcome', 'Bienvenue'))), h('p', {}, text),
    h('div.seg', { role: 'group', 'aria-label': L('Sign in or create an account', 'Se connecter ou créer un compte') }, [[false, L('Sign in', 'Se connecter')], [true, L('Create account', 'Créer un compte')]].map(([on, name]) => h('button', { type: 'button', 'aria-pressed': String(on === fresh), onclick: () => { if (on !== fresh) welcome(d, group, on, $('#email').value); } }, name))),
    ask('form', async f => { const r = await api(fresh ? 'enter/new' : 'enter', { email: val(f, 'email'), password: val(f, 'pw'), ...(fresh && { name: val(f, 'name') }) }); joining = !!group; await arrived(r); },
      [fresh && field('name', L('Your name', 'Votre nom'), { required: true, maxlength: 60, autocomplete: 'name' }), email(typed), secret('pw', YOUR_PASS(), !fresh, { required: true, ...(fresh && { minlength: 8 }) }), fresh ? EIGHT() : null], fresh ? L('Create my account', 'Créer mon compte') : L('Sign in', 'Se connecter'))); focusFirst();
}
// Until the app has an owner, it asks whoever signs in on its own computer.
let notMine = false;
function owning(d) {
  door(h('h1', {}, L('Is this your app?', 'Cette application est-elle à vous ?')), h('p', {}, L(`You are signed in as ${d.name}. This app has no owner yet. The owner sees every chat and project, holds the API keys and decides who becomes a project manager.`, `Vous êtes connecté en tant que ${d.name}. Cette application n’a pas encore de propriétaire. Le propriétaire voit toutes les discussions et tous les projets, gère les clés API et choisit les chefs de projet.`)),
    ask('form', async f => arrived(await api('enter/own', d.own === 'password' ? { password: val(f, 'start') } : {})), [d.own === 'password' && secret('start', L('The password this app was started with', 'Le mot de passe de démarrage de l’application'), true, { required: true })], L('Yes, I’m the owner', 'Oui, je suis le propriétaire')),
    h('button.link', { type: 'button', onclick: () => { notMine = true; begin(); } }, L('No, continue as a member', 'Non, continuer comme membre'))); focusFirst();
}
async function doors(d) {
  const gone = async what => { tidy(''); door(h('h1', {}, L('This link no longer works', 'Ce lien n’est plus valable')), h('p', {}, what), h('button.btn', { type: 'button', onclick: begin }, L('Continue', 'Continuer'))); return false; }, find = p => api(p).catch(e => { if (e.status !== 404) throw e; return null; });
  if (personal) {
    const l = await find('enter/link?k=' + encodeURIComponent(personal)); if (!l) return gone(L('It was already used or is too old. Ask for a new one, or sign in if you have a password.', 'Il a déjà servi ou il est trop ancien. Demandez-en un nouveau, ou connectez-vous si vous avez un mot de passe.'));
    door(h('h1', {}, L(`Hello ${l.name}`, `Bonjour ${l.name}`)), h('p', {}, L('Choose the email and password you will sign in with.', 'Choisissez l’e-mail et le mot de passe de votre connexion.')), ask('form', async f => { const r = await api('enter/link', { k: personal, email: val(f, 'email'), password: val(f, 'pw') }); tidy(''); if (team && r.side !== 'team') return location.reload(); await arrived(r); }, [email(l.email), secret('pw', L('Choose a password', 'Choisissez un mot de passe'), false, { required: true, minlength: 8 }), EIGHT()], L('Save and continue', 'Enregistrer et continuer'))); focusFirst(); return false;
  }
  const to = invitedTo && await find('client/project/invite?p=' + encodeURIComponent(invitedTo)); if (d.in === 'team') { tidy(to ? `#projects/${to.id}/board` : undefined); return true; }
  const group = invitedTo ? to && { ...to, project: true } : invited && await find('client/invite?g=' + encodeURIComponent(invited)); if ((invited || invitedTo) && !group) return gone(L('Ask the person who sent it for a new link.', 'Demandez un nouveau lien à la personne qui vous l’a envoyée.'));
  if (!d.in) { welcome(d, group); return false; } if (!group) { if (d.own && !notMine) { owning(d); return false; } return true; }
  const join = async () => { if (group.project) { const { project } = await api('client/project/join', { p: invitedTo }); return tidy(`#projects/${project}/board`); } const { chat } = await api('client/join', { g: invited }); tidy('#chat/' + chat); };
  if (group.joined || joining) { await join(); return true; }
  door(h('h1', {}, group.name), h('p', {}, group.project ? L('You were invited to this project. The other people in it will see your name.', 'Vous êtes invité dans ce projet. Les autres participants verront votre nom.') : L('You were invited to this group. The other people in it will see your name.', 'Vous êtes invité dans ce groupe. Les autres participants verront votre nom.')), ask('form', async () => { await join(); await begin(); }, [], group.project ? L('Join the project', 'Rejoindre le projet') : L('Join the group', 'Rejoindre le groupe'))); return false;
}

/* ---------- the bar on the left ---------- */
function drawMe() {
  const b = $('.me'); if (!b) return; const { name, full } = app.S.me;
  fill(b, avatar(name, 's'), h('span.word', {}, h('b', {}, name), h('small', {}, team ? (full ? ROLES.owner : ROLES.manager) : app.roleOf(app.S.me.id)))); b.title = t.settings;
}
app.drawMe = drawMe;
function drawBrand() { const b = $('.brand'); if (b) fill(b, h('img', { src: 'icon.svg', alt: '' }), h('b.word', {}, brand())); }
function shell() {
  const item = (to, name, icon, badge) => h('a', { href: '#' + to, 'data-to': to, title: name }, icon(), h('span', {}, name), badge && h('i.badge', { hidden: true }));
  fill($('#app'), h('div.shell', {}, h('aside.bar-left', {}, h('div.brand'), h('nav.nav', { 'aria-label': L('Main', 'Menu principal') }, item('chats', t.messages, ICON.chat, true), item('projects', t.projects, ICON.board, true), item('meetings', t.meetings, ICON.note, true), item('settings', t.settings, ICON.tune)), h('section.places', { id: 'places', 'aria-label': t.projects }),
    h('button.me', { type: 'button', onclick: () => app.go('settings') })), h('main.main', { id: 'main' })), h('p.lost', { hidden: true, role: 'status' }, L('Connection lost. Trying again…', 'Connexion perdue. Nouvelle tentative…'))); drawBrand(); drawMe();
}

/* ---------- staying connected ---------- */
const load = async () => { const s = await api(side + '/state'); return { ...s, ok: team ? s.signedIn : !!s.me }; };
let refreshing = null, again = false;
// Gets the list of chats again. A change that comes in while it is loading starts one more round, so the last word is never missed.
app.refresh = () => {
  if (refreshing) { again = true; return refreshing; }
  return refreshing = (async () => { try { do { again = false; const s = await load(); if (!s.ok) return begin(); const was = app.S.me.full; app.S = s; if (team && was !== s.me.full && place === 'settings') settings($('#main')); drawList(); drawHeader(); redrawGroup(); redraw(); drawBrand(); drawMe(); } while (again); if (place.startsWith('chat/') && !app.S.chats.some(c => 'chat/' + c.id === place)) app.go('chats'); } catch { /* the live line will try again */ } finally { refreshing = null; } })();
};
app.ticketsChanged = drawHeader; app.meetingsChanged = mark; app.workChanged = () => { mark(); drawMe(); };
async function begin() {
  line?.close(); line = null; leaveThread(); leave(); meetings.leave(); base = null; app.S = null; for (const d of document.querySelectorAll('dialog')) d.close();
  try {
    const d = await api('enter'); if ((d.in === 'team') !== team) { if (!personal) { location.reload(); return; } }      // the page itself is made for one side
    if (!await doors(d)) return; app.S = await load(); if (!app.S.ok) return door(h('h1', {}, L('Please sign in again', 'Reconnectez-vous')), h('button.btn.pri', { type: 'button', onclick: () => location.reload() }, L('Sign in', 'Se connecter')));
  }
  catch (e) { return door(h('h1', {}, L('No connection', 'Pas de connexion')), h('p', {}, explain(e)), h('button.btn.pri', { type: 'button', onclick: begin }, t.again)); }
  shell(); await app.reloadWork(); if (!app.S) return; route(); meetings.reload().catch(() => {}); let dropped = false;
  const inMessage = async m => { arriveMessage(m); await app.refresh(); if (m.chat === currentChat() && document.visibilityState === 'visible') markRead(m.chat).catch(() => {}); };
  line = live(side + '/events', async d => {
    if (d.out) return begin();                               // signed out from somewhere else
    if (d.tickets || d.topics || d.projects) app.take(d); if (d.refresh || d.work) app.reloadWork(); if (d.refresh) touched('*'); if (d.opened) touched(d.opened); if (d.opened === '*' || d.refresh) meetings.touched(); if (d.meeting) meetings.arrive(d.meeting); if (d.meetings) meetings.reload().catch(() => {});
    if (d.message) await inMessage(d.message); else if (d.chats) app.refresh();
  }, async up => { if (up !== 'gap') $('.lost')?.toggleAttribute('hidden', up); if (up !== true) dropped = true; else if (dropped) { dropped = false; await app.refresh(); await app.reloadWork(); touched('*'); meetings.reload().catch(() => {}); catchUp().catch(() => {}); } });
}
app.begin = begin;
document.addEventListener('visibilitychange', () => { const id = currentChat(); if (document.visibilityState === 'visible' && id && app.S) markRead(id).catch(() => {}); });
begin();
