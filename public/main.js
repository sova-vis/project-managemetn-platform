// The page itself, the same for everyone: getting in, moving around, settings, and the live line to the server.
import { $, h, fill, api, live, avatar, store, ICON } from './shared.js';
import { app, toast, run, copy, dialog, shutButton } from './ui.js';
import { sure } from './ticket.js';
import { side, team, lang, L, t, explain } from './lang.js';
import * as meetings from './meetings.js';
import { projects, leave, redraw, touched, openTicket, openQuestion, openChat, shutWindow, backToChat } from './projects.js';
import { arriveMessage, currentChat, markRead, catchUp, drawHeader, redrawGroup, everybody } from './chat.js';
import { shell, drawBar, firstPage, unread, loose } from './frame.js';
import { eyes } from './eyes.js';

const SERVICE = { claude: 'Claude', groq: 'Groq', elevenlabs: 'ElevenLabs', '': 'no key yet' }, atHome = /^(localhost|127\.|\[::1\])/.test(location.hostname);
let line = null, place = '', base = null, goTo = null;

/* ---------- moving around: the address says where you are, so Back and reload work ---------- */
const WINDOW = /^#(ticket|question|chat)\//, TAB = { tickets: 'tickets', board: 'tickets', list: 'tickets', messages: 'messages', chat: 'messages', chats: 'messages', meetings: 'meetings', questions: 'questions', files: 'files' }, ofChat = id => [...app.projects.values()].find(p => p.chat === id);
app.go = (to, message) => { goTo = message ?? null; if (location.hash === '#' + to) return route(); location.hash = to; if (WINDOW.test('#' + to)) history.replaceState({ above: true }, ''); };
app.home = () => { if (!WINDOW.test(location.hash)) return; if (history.state?.above) history.back(); else location.replace('#' + (base ?? app.start())); };      // closing a window is the same as going back
// Where the app opens: the project that was open last, or else the first one. Someone without a project starts by making one.
app.start = () => { const was = store.get('where'), id = app.projects.has(Number(was)) ? Number(was) : was === 'none' && loose() ? 'none' : app.projects.keys().next().value ?? (loose() ? 'none' : null); return id === null ? 'start' : `projects/${id}/tickets`; };
// The address to show for what was asked. Addresses from before everything lived inside a project still lead to the right place.
function settle(at) {
  const [name, id, sub, ...rest] = at.split('/'); if (['settings', 'ticket', 'question'].includes(name)) return at;
  if (name === 'chat') { const p = ofChat(id); return p ? `projects/${p.id}/messages` : app.S.chats.some(c => c.id === id) ? at : app.start(); }
  if (name === 'meetings') { const p = meetings.path(id, sub); return p.startsWith('projects/none') && !loose() ? app.start() : p; }
  if (name === 'projects' && (id === 'none' ? team : app.projects.has(Number(id)))) return ['projects', id, TAB[sub] ?? 'tickets', ...rest].join('/');
  return app.start();
}
addEventListener('hashchange', () => { if (app.S) route(); });
function route() {
  const main = $('#main'); if (!main) return; const asked = location.hash.slice(1), now = settle(asked), message = goTo; if (now !== asked) { history.replaceState(history.state, '', '#' + now); } goTo = null;
  for (const d of document.querySelectorAll('dialog')) { d.moved = true; d.shut?.(); } shutWindow(); const [name, id, sub, ...rest] = now.split('/');
  // A ticket, a question or a private chat opens above the page you are on, and Back closes it again.
  if (WINDOW.test('#' + now)) { if (!main.firstChild) { base = app.start(); page(main, base.split('/')); } mark(); return void (name === 'ticket' ? openTicket(Number(id)) : name === 'question' ? openQuestion(Number(id)) : openChat(id)); }
  if (now === base && main.firstChild && !message) { backToChat(); return mark(); } base = now; page(main, [name, id, sub, ...rest], message); mark();
}
function page(main, [name, id, sub, ...rest], message) {
  if (name !== 'projects') leave(); place = name;
  if (name === 'settings') return void settings(main); if (name === 'start') return void main.replaceChildren(firstPage());
  const v = projects(id === 'none' ? 'none' : Number(id), sub, rest, message); if (v.parentElement !== main) main.replaceChildren(v);
}
function mark() {
  if (!app.S || !$('.bar-l')) return; const n = unread(), p = app.projects.get(app.here()); drawBar(place);
  document.title = (n ? `(${n}) ` : '') + (place === 'settings' ? t.settings + ' · ' : p ? p.name + ' · ' : '') + 'SovaVis';
}
app.drawList = mark;
app.signOut = async () => { await api('leave', {}); history.replaceState(null, '', '/'); app.S = null; begin(); };

/* ---------- settings ---------- */
const sheet = (...kids) => h('div.settings.view', {}, h('div.scroll', {}, h('div.page', {}, kids)));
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
    !needs && h('button.link', { type: 'button', onclick: run(app.signOut) }, L('Sign out', 'Se déconnecter'))];      // without a password there would be no way back in
}
async function settings(main) {
  if (team) { app.S = await api('team/state').then(s => s.signedIn ? s : app.S).catch(() => app.S); if (place !== 'settings') return; }      // they went elsewhere meanwhile
  main.replaceChildren(sheet(ownSettings(), team && appSettings(main)));
}

// What runs the app. Only project managers and the owner get this, and the server refuses everyone else.
const showLink = (name, code, what) => { const url = location.origin + '/?k=' + code, title = `Personal link for ${name}`, d = dialog('box', title, [h('div.top', {}, h('h2', {}, title), shutButton(() => d.shut())), h('div.mid', {}, h('p', {}, what), h('div.line', {}, h('input', { readonly: true, value: url, 'aria-label': 'Personal link', onfocus: e => e.target.select() }), h('button.btn.pri', { type: 'button', onclick: run(() => copy(url, 'Link copied.')) }, ICON.link(), 'Copy')), h('p.soft', {}, 'Send it only to them. It works once, for 7 days.' + (atHome ? ' Until the app is online, it opens on this computer only.' : '')))]); };
app.showLink = showLink;
// Nobody signs up by themselves: the owner makes the account, and gives the person these details.
function accountForm(again) {
  const ready = (a, pass) => { const text = `${location.origin}\nEmail: ${a.email}\nPassword: ${pass}`, title = `${a.name}’s account is ready`, d = dialog('box', title, [h('div.top', {}, h('h2', {}, title), shutButton(() => d.shut())), h('div.mid', {}, h('p', {}, 'Send these details to them. They can sign in right away, and change the password in their Settings.'), h('pre.details', { tabindex: 0 }, text), atHome && h('p.soft', {}, 'This address opens on this computer only.')), h('div.end', {}, h('button.btn', { type: 'button', onclick: () => d.shut() }, 'Done'), h('button.btn.pri', { type: 'button', onclick: run(() => copy(text, 'Details copied.')) }, ICON.link(), 'Copy details'))]); d.querySelector('.btn.pri').focus(); };
  return ask('form.sec', async f => { const pass = val(f, 'a-pw'), a = await api('team/account', { name: val(f, 'a-name'), email: val(f, 'a-email'), password: pass }); await again(); ready(a, pass); },
    [h('h3', {}, 'Create an account'), h('p', {}, 'People can’t sign up by themselves. Make an account with their email, choose a password, and send them both.'), field('a-name', 'Name', { required: true, maxlength: 60, autocomplete: 'off' }), field('a-email', 'Email', { type: 'email', required: true, maxlength: 120, autocomplete: 'off', placeholder: 'name@gmail.com' }), secret('a-pw', 'Password', false, { required: true, minlength: 8 }), EIGHT()], 'Create account');
}
function people(main) {
  const S = app.S, again = () => settings(main), LEVELS = [['1', 'Owner'], ['0', 'Project manager']];
  const back = m => h('button.link.bad', { type: 'button', onclick: () => sure(`Take back ${m.name}’s access?`, 'They become a member again and see only the projects they were added to. They are signed out everywhere and can sign in with the same email and password. Projects they own move to the owner of the app.', 'Take back access', run(async () => { await api('team/person/remove', { id: m.id }); await again(); app.reloadWork(); toast(`${m.name} is a member again.`); })) }, 'Take back access');
  const level = m => S.me.full && m.mine ? h('select', { 'aria-label': 'Role of ' + m.name, onchange: run(async e => { const full = e.target.value === '1'; await api('team/person/save', { id: m.id, full }); toast(full ? `${m.name} is now an owner too.` : `${m.name} is now a project manager.`); }) }, LEVELS.map(([v, n]) => h('option', { value: v, selected: (v === '1') === m.full }, n))) : h('span.level', {}, m.full ? 'Owner' : 'Project manager');
  // Only the owner of the app deletes accounts, and never an owner's.
  const del = (who, x) => h('button.link.bad', { type: 'button', 'aria-label': `Delete the account of ${x.name}`, onclick: () => sure(`Delete ${x.name}’s account?`, `${x.email ? `The account ${x.email}` : 'This account'} is signed out everywhere and taken out of every project and group. Projects they own become yours. Their tickets, comments, files and messages stay, with their name. Their meetings that aren’t filed under a project are deleted too. This can’t be undone.`, 'Delete account', run(async () => { await api('team/account/delete', who); await again(); app.reloadWork(); toast(`${x.name}’s account was deleted.`); }), true) }, 'Delete account');
  const row = m => h('li', {}, avatar(m.name), h('div', {}, h('b', {}, m.name, m.you && h('span.tag', {}, 'You')), h('small', {}, m.ready ? m.email : 'Has not signed in yet')), level(m),
    m.mine && h('div.acts', {}, h('button.link', { type: 'button', onclick: run(async () => showLink(m.name, (await api('team/link', { member: m.id })).code, m.ready ? 'They choose a new password with it.' : 'They choose their email and password with it.')) }, m.ready ? 'New password link' : 'Personal link'), back(m), S.me.full && !m.full && del({ member: m.id }, m)));
  const rest = everybody(), who = h('select', { id: 'lost' }, rest.map(c => h('option', { value: c.id }, c.name))), inProject = new Set([...app.projects.values()].flatMap(p => p.people.map(x => x.id))), n = rest.filter(c => inProject.has(c.id)).length;
  return [
    h('section.sec', {}, h('h3', {}, 'Who runs the app'), h('p', {}, 'They see every person, chat and project, and the settings below. To add someone, open a project you own, press the people at the top, and choose “Make project manager” next to their name.'), h('ul.access', {}, S.team.map(row)),
      h('p', {}, `Everyone else with an account: ${n} team member${n === 1 ? '' : 's'} with a project, ${rest.length - n} member${rest.length - n === 1 ? '' : 's'} without one.`)),
    S.accounts && accountForm(again),
    S.accounts?.length > 0 && h('section.sec', {}, h('h3', {}, 'Everyone else with an account'), h('p', {}, 'Only you, as the owner of the app, can create and delete accounts.'), h('ul.access.roster', {}, S.accounts.map(x => { const on = [...app.projects.values()].filter(p => p.people.some(y => y.id === x.id)).map(p => p.name); return h('li', {}, avatar(x.name), h('div', {}, h('b', {}, x.name), h('small', {}, x.email || 'No email yet'), h('small', {}, on.length ? on.join(', ') : 'In no project')), h('div.acts', {}, del({ chat: x.id }, x))); }))),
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
  const save = patch => run(async () => { const now = app.S.settings; app.S.settings = await api('team/settings', { businessName: now.businessName, about: now.about, words: now.words, ...patch() }); toast('Saved.'); });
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
const door = (...kids) => { const first = !$('.gate'); fill($('#app'), h('div.gate' + (first ? '.fresh' : ''), {}, h('div.stage-l', {}, h('img.logo', { src: 'logo.svg', alt: 'SovaVis', width: 148, height: 38 }), $('.eyes') ?? eyes(), h('p.motto', {}, L('Seeing clearly.', 'Voir clair.'), h('b', {}, L('Building precisely.', 'Bâtir avec précision.')))), h('section.door', {}, kids))); };
const query_ = new URLSearchParams(location.search); let invited = query_.get('g'), personal = query_.get('k'), invitedTo = query_.get('p'), joining = false;       // ?g= invites to a group, ?p= to a project, ?k= is one person's own link
const tidy = hash => { invited = invitedTo = personal = null; history.replaceState(null, '', '/' + (hash ?? location.hash)); };
const arrived = async r => { if (r.side === 'team') { tidy(); location.reload(); return new Promise(() => {}); } personal = null; await begin(); };
const YOUR_EMAIL = () => L('Email', 'E-mail'), YOUR_PASS = () => L('Password', 'Mot de passe'), EIGHT = () => h('small', {}, L('At least 8 characters.', 'Au moins 8 caractères.'));
const email = (value = '') => field('email', YOUR_EMAIL(), { type: 'email', required: true, maxlength: 120, autocomplete: 'username', value });
const focusFirst = () => [...document.querySelectorAll('.door input, .door select')].find(i => !i.value)?.focus();
// One page for everyone to sign in. The owner makes the accounts, so only a new app without an owner lets someone make the first one here.
function welcome(d, group, fresh = !!d.first, typed = '') {
  const text = group?.project ? L('You were invited to this project. Sign in to join it. The other people in it will see your name.', 'Vous êtes invité dans ce projet. Connectez-vous pour le rejoindre. Les autres participants verront votre nom.') : group ? L('Sign in to join the group. The other people in it will see your name.', 'Connectez-vous pour rejoindre le groupe. Les autres participants verront votre nom.')
    : L('Tickets, messages, meetings and files for every project, in French and English.', 'Tickets, messages, réunions et fichiers de chaque projet, en français et en anglais.');
  door(h('h1', {}, group?.name ?? (fresh ? L('Create your account', 'Créez votre compte') : L('Sign in', 'Se connecter'))), h('p', {}, text),
    d.first && h('div.seg', { role: 'group', 'aria-label': L('Sign in or create an account', 'Se connecter ou créer un compte') }, [[false, L('Sign in', 'Se connecter')], [true, L('Create account', 'Créer un compte')]].map(([on, name]) => h('button', { type: 'button', 'aria-pressed': String(on === fresh), onclick: () => { if (on !== fresh) welcome(d, group, on, $('#email').value); } }, name))),
    ask('form', async f => { const r = await api(fresh ? 'enter/new' : 'enter', { email: val(f, 'email'), password: val(f, 'pw'), ...(fresh && { name: val(f, 'name') }) }); joining = !!group; await arrived(r); },
      [fresh && field('name', L('Your name', 'Votre nom'), { required: true, maxlength: 60, autocomplete: 'name' }), email(typed), secret('pw', YOUR_PASS(), !fresh, { required: true, ...(fresh && { minlength: 8 }) }), fresh ? EIGHT() : null], fresh ? L('Create my account', 'Créer mon compte') : L('Sign in', 'Se connecter')), !d.first && h('p.soft.no-account', {}, L('No account yet, or forgot your password? Ask the owner of the app.', 'Pas encore de compte ou mot de passe oublié ? Demandez au propriétaire de l’application.'))); focusFirst();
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
  const to = invitedTo && await find('client/project/invite?p=' + encodeURIComponent(invitedTo)); if (d.in === 'team') { tidy(to ? `#projects/${to.id}/tickets` : undefined); return true; }
  const group = invitedTo ? to && { ...to, project: true } : invited && await find('client/invite?g=' + encodeURIComponent(invited)); if ((invited || invitedTo) && !group) return gone(L('Ask the person who sent it for a new link.', 'Demandez un nouveau lien à la personne qui vous l’a envoyée.'));
  if (!d.in) { welcome(d, group); return false; } if (!group) { if (d.own && !notMine) { owning(d); return false; } return true; }
  const join = async () => { if (group.project) { const { project } = await api('client/project/join', { p: invitedTo }); return tidy(`#projects/${project}/tickets`); } const { chat } = await api('client/join', { g: invited }); tidy('#chat/' + chat); };
  if (group.joined || joining) { await join(); return true; }
  door(h('h1', {}, group.name), h('p', {}, group.project ? L('You were invited to this project. The other people in it will see your name.', 'Vous êtes invité dans ce projet. Les autres participants verront votre nom.') : L('You were invited to this group. The other people in it will see your name.', 'Vous êtes invité dans ce groupe. Les autres participants verront votre nom.')), ask('form', async () => { await join(); await begin(); }, [], group.project ? L('Join the project', 'Rejoindre le projet') : L('Join the group', 'Rejoindre le groupe'))); return false;
}

/* ---------- staying connected ---------- */
const load = async () => { const s = await api(side + '/state'); return { ...s, ok: team ? s.signedIn : !!s.me }; };
let refreshing = null, again = false;
// Gets the list of chats again. A change that comes in while it is loading starts one more round, so the last word is never missed.
app.refresh = () => {
  if (refreshing) { again = true; return refreshing; }
  return refreshing = (async () => { try { do { again = false; const s = await load(); if (!s.ok) return begin(); const was = app.S.me.full; app.S = s; if (team && was !== s.me.full && place === 'settings') settings($('#main')); drawHeader(); redrawGroup(); redraw(); mark(); } while (again); const open = /^#chat\/(.+)/.exec(location.hash)?.[1]; if (open && !app.S.chats.some(c => c.id === open)) app.home(); } catch { /* the live line will try again */ } finally { refreshing = null; } })();
};
// Someone who was waiting without a project was just added to one: that is where they go.
app.ticketsChanged = drawHeader; app.meetingsChanged = mark; app.workChanged = () => { if (place === 'start' && base === 'start' && app.projects.size) app.go(app.start()); else mark(); };
async function begin() {
  line?.close(); line = null; leave(); base = null; place = ''; app.S = null; for (const d of document.querySelectorAll('dialog')) d.close();
  try {
    const d = await api('enter'); if ((d.in === 'team') !== team) { if (!personal) { location.reload(); return; } }      // the page itself is made for one side
    if (!await doors(d)) return; app.S = await load(); if (!app.S.ok) return door(h('h1', {}, L('Please sign in again', 'Reconnectez-vous')), h('button.btn.pri', { type: 'button', onclick: () => location.reload() }, L('Sign in', 'Se connecter')));
  }
  catch (e) { return door(h('h1', {}, L('No connection', 'Pas de connexion')), h('p', {}, explain(e)), h('button.btn.pri', { type: 'button', onclick: begin }, t.again)); }
  shell(); await Promise.all([app.reloadWork(), meetings.reload().catch(() => {})]); if (!app.S) return; route(); let dropped = false;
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
