// One conversation, the same for both sides: its messages, the box you write in, and the window of a group.
import { $, h, fill, api, nonce, player, recorder, clock, grow, follow, avatar, sameDay, dayName, calm, ICON, readFile, chooser, dropzone } from './shared.js';
import { app, toast, failed, run, pop, dialog, shutButton, copy } from './ui.js';
import { side, team, lang, locale, L, t, otherLang, tongue, into, guess, explain, chatName } from './lang.js';
import { STAGES } from './board.js';
import { newTicket } from './ticket.js';
import { spot, slide, turn } from './motion.js';

const drafts = new Map();                      // one unfinished message per chat
const views = new Map();                       // how each message is shown: { text: transcript open, lang: the language chosen, wait, error }
const chatOf = id => app.S.chats.find(c => c.id === id), at = (path, chat) => `${side}/${path}${chat ? '?chat=' + encodeURIComponent(chat) : ''}`;
const PLAY = { play: L('Play voice message', 'Écouter le message vocal'), pause: 'Pause' }, DAYS = { today: t.today, yesterday: t.yesterday };

/* ---------- one message ---------- */
const doubts = list => list?.length > 0 && h('ul.doubts', { 'aria-label': 'Worth checking' }, list.map(d => h('li', {}, d)));
const textIn = (m, l) => l === m.lang ? m.body : l === 'en' ? m.english : l === 'fr' ? m.french : m.body;
const real = l => l === 'fr' || l === 'en';
// French and English side by side in one small switch.
const swap = (now, list, pick, label) => h('div.seg', { role: 'group', 'aria-label': label }, list.map(([id, name, icon]) => h('button', { type: 'button', 'aria-pressed': String(id === now), onclick: () => pick(id) }, icon?.(), name)));

function bubble(m, cont) {
  if (m.who === 'system') return h('p.event', {}, m.kind === 'joined' ? L(`${m.body} joined the group`, `${m.body} a rejoint le groupe`) : L(`${m.body} left the group`, `${m.body} a quitté le groupe`));
  const mine = m.who === side, voice = m.kind === 'voice', o = views.get(m.id) ?? {}, spoken = m.lang ?? (voice ? null : guess(m.body));
  const set = p => { views.set(m.id, { ...views.get(m.id), error: null, ...p }); redraw(m.id, true); };
  // Asks the server for what is missing. If it is already on its way, the answer arrives by itself.
  const need = async (want, ready) => {
    set({ ...want, wait: !ready }); if (ready || m.state === 'working') return;
    try { const got = await api(at('show'), { id: m.id }); views.set(m.id, { ...views.get(m.id), wait: false }); arriveMessage(got); }
    catch (e) { if (e.status === 401) return app.begin(); set({ text: o.text, lang: o.lang, wait: false, error: explain(e) }); }
  };
  // Towards your own language. If it is in your language already, towards the other one.
  const target = real(spoken) && spoken === lang ? otherLang(lang) : lang, translated = real(o.lang) && o.lang !== m.lang && !!textIn(m, o.lang), shows = translated ? o.lang : m.lang;
  // Every message goes both ways, whoever wrote it: French into English and English into French.
  const translate = () => need({ lang: target, text: true }, target !== m.lang && !!textIn(m, target));
  const step = (label, icon, act, busy, cls) => o.wait ? h('span.turn.wait', { role: 'status' }, h('i.spin'), busy) : h('button.turn' + (cls || ''), { type: 'button', ...(act === translate && { title: into(target) }), onclick: act }, icon(), label);
  const choices = () => swap(shows, (real(m.lang) ? [m.lang, otherLang(m.lang)] : [m.lang, lang, otherLang(lang)]).map(l => [l, tongue(l)]), l => l === m.lang || textIn(m, l) ? set({ lang: l }) : need({ lang: l, text: true }), L('Language', 'Langue'));
  let body = null, foot = null;
  if (voice) {
    if (m.state === 'done' && !m.body) foot = h('span.turn.wait', {}, L('No words heard', 'Aucune parole entendue'));
    else if (!o.text || !m.body) foot = step(L('Transcribe', 'Transcrire'), ICON.text, () => need({ text: true }, !!m.body), L('Transcribing…', 'Transcription…'));
    else {
      body = h('p.said', { dir: 'auto', lang: shows }, translated ? textIn(m, o.lang) : m.body);
      foot = [o.lang && !o.wait ? choices() : m.lang !== 'none' && step(L('Translate', 'Traduire'), ICON.globe, translate, L('Translating…', 'Traduction…')), h('button.turn.quiet', { type: 'button', onclick: () => set({ text: false }) }, L('Hide text', 'Masquer le texte'))];
    }
  } else {
    body = h('p', { dir: 'auto', lang: shows }, translated ? textIn(m, o.lang) : m.body);
    if (o.lang && !o.wait && m.lang === 'none') foot = h('span.turn.wait', {}, L('Nothing to translate', 'Rien à traduire')); else if (o.lang && !o.wait && m.lang) foot = choices(); else if (spoken !== 'none' && /\p{L}{2}/u.test(m.body)) foot = step(L('Translate', 'Traduire'), ICON.globe, translate, L('Translating…', 'Traduction…'), spoken === lang && '.quiet');
  }
  const best = textIn(m, lang) || m.body, label = L('Make a ticket from this message', 'Créer un ticket à partir de ce message'), make = best && h('button.ic', { type: 'button', 'aria-label': label, title: label, onclick: () => newTicket({ title: brief(best), details: best.length > brief(best).length + 1 ? best : '', chat: m.chat, message: m.id }) }, ICON.ticket());
  const name = chatOf(m.chat)?.kind === 'pair' ? '' : m.name || (!mine && m.who === 'team' && chatOf(m.chat)?.kind === 'group' ? app.S.settings.businessName || t.us : '');
  const tone = translated ? o.lang : real(spoken) ? spoken : 'xx';      // English is blue and French is coral, everywhere
  return h('div.m.' + tone + (mine ? '.mine' : '') + (cont ? '.cont' : '') + (voice ? '.voiced' : ''), {}, name && !mine && [h('b', {}, name), avatar(name)],
    h('div.lane', {}, h('div.bub', {}, voice && player('/api/audio/' + m.id, m.seconds, PLAY), body, translated && !mine && doubts(m.doubts), foot && h('div.foot', {}, foot), o.error && h('p.oops', { role: 'alert' }, o.error)), make),
    h('small' + (m.added ? '.keep' : ''), {}, clock(m.ts) + (m.added ? ' · Added by a project manager' : team && m.by && m.by !== app.S.me.name ? ' · ' + m.by : '')));
}
// The first sentence, short enough for a ticket title.
const brief = s => { s = s.replace(/\s+/g, ' ').trim().match(/^.{12,}?[.!?](?=\s|$)|^.*$/)[0].replace(/[.]$/, ''); return s.length <= 90 ? s : s.slice(0, 88).replace(/\s+\S*$/, '') + '…'; };

const shown = new Map(); let log = null, stay = null, last = null, current = null, form = null, asked = 0;
function redraw(id, focus) {
  const s = shown.get(id); if (!s) return; const el = bubble(s.m, s.cont), had = s.el.contains(document.activeElement), bub = s.el.querySelector('.bub'), r = bub?.getBoundingClientRect(), old = r && { width: r.width, height: r.height, colour: getComputedStyle(bub).backgroundColor }, said = s.el.querySelector('.bub > p')?.textContent, from = spot(s.el.querySelector('.foot .seg')), tone = s.el.classList[1]; s.el.replaceWith(el); s.el = el;
  const p = el.querySelector('.bub > p'); turn(old, el.querySelector('.bub'), p && p.textContent !== said ? p : null, tone !== el.classList[1]); slide(el.querySelector('.foot .seg'), from);
  if (focus || had) (el.querySelector('.foot [aria-pressed=true]') ?? el.querySelector('.foot button'))?.focus({ preventScroll: true }); if (focus) el.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
}
function put(m, fresh = true) {
  const old = shown.get(m.id), o = views.get(m.id); if (o?.wait && m.state !== 'working') views.set(m.id, { ...o, wait: false, ...(m.state === 'failed' && { lang: undefined, error: explain({ status: 502, message: m.error }) }) });
  if (old) { old.m = m; return redraw(m.id); }
  $('.hint')?.remove(); if (!last || !sameDay(last.ts, m.ts)) { log.append(h('p.date', {}, h('span', {}, dayName(m.ts, DAYS, locale)))); last = null; }
  const cont = !!last && last.who === m.who && (last.name ?? '') === (m.name ?? '') && m.who !== 'system' && m.ts - last.ts < 3e5, el = bubble(m, cont); last = m;
  if (fresh) el.classList.add('fresh'); log.append(el); shown.set(m.id, { el, cont, m }); if (m.who === side) stay.down();
}

/* ---------- writing: what is on show is what the Send button sends ---------- */
const blank_ = () => ({ src: '', lang: null, tr: null, show: 'src' });      // src: your own words. tr: { text, lang, also } is their translation.
function composer(chat) {
  const d = drafts.get(chat) ?? { typed: blank_(), voice: null }; drafts.set(chat, d);
  let busy = '', tries = 0, shownAs = 'src'; const pad = h('div.pad'), now = () => d.voice ?? d.typed;
  const note = h('p.note', { role: 'alert' }), sound = h('div.sound'), top = h('div.modes'), box = h('textarea', { rows: 1, maxlength: 4000, dir: 'auto', placeholder: L('Write a message in English or French', 'Écrivez votre message'), 'aria-label': L('Your message', 'Votre message') });
  const stepB = h('button.btn.soft', { type: 'button' }), send = h('button.btn.pri.send', {}, h('span', {}, t.send), ICON.send()), will = h('small.will'), hints = h('div');
  const from = a => real(a.lang) ? a.lang : guess(a.src), target = a => { const l = from(a); return l ? otherLang(l) : team ? 'fr' : otherLang(lang); };
  const paint = () => {
    const a = now(), v = d.voice, has = !!a.src.trim(), only = a.show === 'voice', value = a.show === 'tr' ? a.tr.text : a.src, l = a.show === 'tr' ? a.tr.lang : from(a);
    form.classList.toggle('voicing', !!v); box.hidden = only; const was = spot(top), tone = only ? 'xx' : a.show === 'src' && !a.lang && !a.tr ? 'xx' : real(l) ? l : 'xx'; pad.classList.remove('fr', 'en', 'xx'); pad.classList.add(tone);
    if (box.value !== value) { box.value = value; if (a.show !== shownAs && !calm()) box.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' }); } shownAs = a.show; box.lang = l ?? '';
    const modes = [v && ['voice', L('Voice', 'Vocal'), ICON.mic], (a.tr || v) && has && ['src', tongue(from(a))], a.tr && ['tr', tongue(a.tr.lang)]].filter(Boolean);
    fill(top, modes.length > 1 && swap(a.show, modes, id => { a.show = id; paint(); if (id !== 'voice') box.focus(); }, L('Which version to send', 'Version à envoyer'))); slide(top, was);
    stepB.hidden = busy === 'send' || (!busy && (has ? !!a.tr : !v)); stepB.disabled = !!busy;
    fill(stepB, busy ? h('i.spin') : v && !has ? ICON.text() : ICON.globe(), h('span', {}, busy === 'hear' ? L('Transcribing…', 'Transcription…') : busy ? L('Translating…', 'Traduction…') : v && !has ? L('Transcribe', 'Transcrire') : into(target(a))));
    will.textContent = !v && !a.tr ? '' : only ? L('Sends your recording', 'Envoie votre enregistrement') : l === 'fr' ? L('Sends in French', 'Envoie en français') : l === 'en' ? L('Sends in English', 'Envoie en anglais') : '';
    fill(hints, a.show === 'tr' && team && doubts(a.doubts)); grow(box); send.disabled = !!busy || (!only && !value.trim());
  };
  const stuck = e => { if (e.status === 401) return app.begin(); note.replaceChildren(explain(e) + ' ', h('button.link', { type: 'button', onclick: advance }, t.again)); };
  // Where an answer goes: your words, and the same in the other language, ready for the next press.
  const learn = (a, o, to) => { a.lang = o.language; a.doubts = o.doubts; const l = real(o.language) ? otherLang(o.language) : to, text = l === 'fr' ? o.french : o.english; a.ready = text ? { of: a.src.trim(), tr: { text, lang: l, also: o } } : null; };
  const reveal = a => { a.tr = { ...a.ready.tr }; a.show = 'tr'; };
  async function advance() {
    const a = now(), n = ++tries, hearing = d.voice && !a.src.trim(), text = a.src.trim(), to = target(a); note.textContent = '';
    if (!hearing && a.ready?.of === text) { reveal(a); paint(); return box.focus(); }
    busy = hearing ? 'hear' : 'translate'; paint();
    try {
      const o = hearing ? await api(at('hear', chat), a.blob, { headers: { 'X-Seconds': a.seconds.toFixed(1) } }) : await api(at('translate'), { chat, text }); if (n !== tries) return;
      if (hearing) { a.src = o.text.slice(0, 4000); learn(a, o, to); a.show = 'src'; } else { learn(a, o, to); if (a.ready) reveal(a); else note.textContent = L('There is nothing to translate here.', 'Il n’y a rien à traduire ici.'); }
    } catch (e) { if (n !== tries) return; stuck(e); }
    busy = ''; paint(); if (!box.hidden) box.focus();
  }
  stepB.onclick = advance;
  box.oninput = () => { const a = now(); note.textContent = ''; if (a.show === 'tr') a.tr.text = box.value; else { a.src = box.value; a.tr = null; a.lang = null; if (busy) { tries++; busy = ''; } } paint(); };
  box.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) { e.preventDefault(); if (!send.disabled) submit(); } };
  const drop = () => { tries++; busy = ''; if (d.voice) URL.revokeObjectURL(d.voice.url); d.voice = null; sound.replaceChildren(); note.textContent = ''; };
  const away = L('Delete this recording', 'Supprimer cet enregistrement'), card = () => sound.replaceChildren(player(d.voice.url, d.voice.seconds, PLAY, d.voice.blob), h('button.ic', { type: 'button', 'aria-label': away, title: away, onclick: () => { drop(); paint(); box.focus(); } }, ICON.trash()));
  // A recording waits here until you send it, as sound or as text.
  const hold = (blob, seconds) => { drop(); d.voice = { ...blank_(), show: 'voice', blob, seconds, url: URL.createObjectURL(blob) }; card(); paint(); stay?.down(); };
  async function submit() {
    const a = now(), mode = a.show, body = (mode === 'tr' ? a.tr.text : a.src).trim(); if (busy || (mode !== 'voice' && !body)) return; busy = 'send'; note.textContent = ''; paint();
    const of = mode + body; if (a.key?.of !== of) a.key = { of, id: nonce() };       // the same key again after a failed try, so it can never arrive twice
    try {
      if (mode === 'voice') await api(at('voice', chat), a.blob, { headers: { 'X-Seconds': a.seconds.toFixed(1), 'X-Nonce': a.key.id } });
      else {
        const l = mode === 'tr' ? a.tr.lang : real(a.lang) && a.tr ? a.lang : null, also = a.tr?.also ?? {}, mate = mode === 'src' ? a.tr?.text : real(a.lang) ? a.src.trim() : l === 'fr' ? also.english : also.french;
        await api(at('send'), { chat, body, lang: l, nonce: a.key.id, ...(l === 'fr' ? { english: mate } : l === 'en' ? { french: mate } : {}) });
      }
      if (d.voice) drop(); else d.typed = blank_(); busy = ''; paint(); box.focus();
    } catch (e) { busy = ''; paint(); if (e.status === 401) return app.begin(); note.textContent = explain(e) + ' ' + L('Your message was not sent.', 'Votre message n’a pas été envoyé.'); }
  }
  const talk = {
    record: L('Record a voice message', 'Enregistrer un message vocal'), listening: L('Recording. Speak in English or French', 'Enregistrement…'), cancel: t.cancel, finish: L('Done', 'Terminer'), short: L('That was too short. Speak, then press Done.', 'Enregistrement trop court. Parlez, puis appuyez sur Terminer.'),
    blocked: L('The microphone is blocked. Allow it for this page in your browser, then try again.', 'Le micro est bloqué. Autorisez-le pour cette page dans votre navigateur, puis réessayez.'), unsupported: L('This browser cannot record. Use a current Chrome, Edge, Firefox or Safari.', 'Ce navigateur ne permet pas d’enregistrer. Utilisez une version récente de Chrome, Edge, Firefox ou Safari.')
  };
  /* Files: a voice note becomes a draft, text goes into the box. The managers can also keep something a person sent elsewhere. */
  const WRONG = { type: L('is not audio or a .txt file.', 'n’est ni un fichier audio ni un fichier .txt.'), big: L('is larger than 15 MB.', 'dépasse 15 Mo.'), empty: L('is empty.', 'est vide.'), long: L('is too long. Messages can be up to 4,000 characters.', 'est trop long (4 000 caractères au maximum).') };
  const wrong = (f, e) => `${f.name} ${WRONG[e.message] ?? L('could not be read.', 'n’a pas pu être lu.')}`;
  const intoDraft = i => { if (i.blob) return hold(i.blob, i.seconds); drop(); const a = d.typed; Object.assign(a, { src: [a.src.trim(), i.text].filter(Boolean).join('\n').slice(0, 4000), tr: null, lang: null, show: 'src' }); paint(); box.focus(); };
  const adder = team ? elsewhere(chat, { wrong, intoDraft, focus: () => box.focus() }) : null;
  const take = async list => { if (form.classList.contains('recording')) return; if (adder) return adder.take(list); note.textContent = ''; for (const f of list.slice(0, 1)) try { intoDraft(await readFile(f)); if (list.length > 1) note.textContent = L('One file at a time. The first one is ready to send.', 'Un fichier à la fois. Le premier est prêt à être envoyé.'); } catch (e) { note.textContent = wrong(f, e); } };
  const attach = L(team ? 'Add a voice note or text' : 'Attach a voice note or text', 'Joindre un message vocal ou un texte'), clip = h('button.ic', { type: 'button', 'aria-label': attach, title: attach, onclick: team ? () => adder.toggle() : chooser(take) }, ICON.clip());
  const form = h('form.say', { onsubmit: e => { e.preventDefault(); submit(); } }), rec = recorder({ text: talk, done: hold, fail: x => { note.textContent = x; }, busy: on => { note.textContent = ''; form.classList.toggle('recording', on); } });
  form.take = take; pad.append(note, sound, top, box, hints, h('div.line.tools', {}, clip, rec, stepB, h('span.gap'), will, send)); form.append(adder?.node ?? '', pad); form.leave = () => { tries++; rec.cancel(); };
  if (d.voice) card(); queueMicrotask(paint); return form;
}
// Something a person sent outside this chat, such as a WhatsApp voice note. Only project managers see it here.
function elsewhere(chat, { wrong, intoDraft, focus }) {
  const group = chatOf(chat)?.kind === 'group', name = chatOf(chat)?.name ?? 'them', add = h('section.add', { hidden: true, 'aria-label': 'Add a voice note or text' }); let items = [], pasteKey = nonce();
  const pasted = h('textarea', { id: 'paste', rows: 2, maxlength: 4000, dir: 'auto', placeholder: 'Or paste text here', 'aria-label': 'Text to add', oninput: () => { grow(pasted); ready(); } }), files = h('div.files'), bad = h('p.note', { role: 'alert' });
  const author = group && h('select', { id: 'add-from', 'aria-label': 'Who it is from' }), theirs = h('button.btn.pri', { type: 'button' }, group ? 'Add' : `From ${name}`), ours = h('button.btn', { type: 'button' }, 'From me');
  const names = () => { if (!group) return; const was = author.value, people = chatOf(chat)?.people ?? []; fill(author, people.map(p => h('option', { value: p.id }, 'From ' + p.name))); if (people.some(p => p.id === was)) author.value = was; author.hidden = theirs.hidden = !people.length; };
  const ready = () => { theirs.disabled = !items.length && !pasted.value.trim(); ours.disabled = theirs.disabled || items.length + !!pasted.value.trim() > 1; };
  const shut = () => { add.hidden = true; items = []; pasted.value = bad.textContent = ''; files.replaceChildren(); };
  const show = () => { names(); files.replaceChildren(...items.map(i => h('div.file', {}, h('span', {}, i.name), i.blob ? player(i.url ??= URL.createObjectURL(i.blob), i.seconds, PLAY, i.blob) : h('small', {}, i.text.slice(0, 90)), h('button.link', { type: 'button', onclick: () => { items = items.filter(x => x !== i); show(); } }, 'Remove')))); ready(); };
  const take = async list => { add.hidden = false; bad.textContent = ''; for (const f of list) try { items.push({ key: nonce(), ...await readFile(f) }); } catch (e) { bad.textContent = wrong(f, e); } show(); };
  theirs.onclick = run(async () => {                                // sent one by one, so they stay in order; what fails stays here
    theirs.disabled = ours.disabled = true; bad.textContent = ''; const to = 'team/add?chat=' + encodeURIComponent(chat) + (group ? '&from=' + encodeURIComponent(author.value) : '');
    try {
      if (pasted.value.trim()) { await api(to, { text: pasted.value, nonce: pasteKey }); pasted.value = ''; pasteKey = nonce(); }
      while (items.length) { const i = items[0]; await (i.blob ? api(to, i.blob, { headers: { 'X-Seconds': i.seconds.toFixed(1), 'X-Nonce': i.key } }) : api(to, { text: i.text, nonce: i.key })); items.shift(); show(); }
      shut(); stay.down(); focus();
    } catch (e) { if (e.status === 401) throw e; bad.textContent = e.message; show(); }
  });
  ours.onclick = () => { const i = items[0] ?? { text: pasted.value.trim() }; shut(); intoDraft(i); };
  add.append(h('div.head', {}, h('b', {}, 'Add a voice note or text'), h('button.link', { type: 'button', onclick: () => { shut(); focus(); } }, 'Cancel')), h('div.line', {}, h('button.btn', { type: 'button', onclick: chooser(take) }, 'Choose files'), h('small', {}, 'Voice notes (also from WhatsApp) or .txt')), files, pasted, bad,
    h('p', {}, 'Who is it from?'), h('div.line', {}, author, theirs, ours), h('small', {}, `From ${group ? 'someone else' : name}: it is kept in this chat and only project managers see it. From me: it goes into your message, so you can transcribe it, translate it and send it as voice, in English or in French.`));
  return { node: add, take, toggle: () => { if (!add.hidden) return shut(); add.hidden = false; show(); add.querySelector('.btn').focus(); } };
}

/* ---------- the conversation ---------- */
const header = h('header.bar'), projectOf = id => [...app.projects.values()].find(p => p.chat === id);
export function drawHeader() {
  const c = chatOf(current); if (!c) return; const open = [...app.tickets.values()].filter(x => x.chat === c.id && x.status !== 'done'), n = open.length, make = () => newTicket({ chat: c.id });
  const inside = [avatar(chatName(c), c.kind === 'group' ? 'group' : ''), h('div', {}, h('h2', {}, chatName(c)), h('small', {}, c.kind === 'group' ? (c.people.length ? c.people.map(p => p.name).join(', ') : L('Nobody has joined yet', 'Personne pour l’instant')) : c.closed ? L('Account deleted. These are the messages from before', 'Compte supprimé. Voici les messages d’avant') : c.kind === 'pair' ? L('Only the two of you read this', 'Vous êtes seuls à lire cette discussion') : team ? (c.moved ? 'Project manager now. These are their messages from before' : app.roleOf(c.id)) : L('Your private chat with the project managers', 'Votre discussion privée avec les chefs de projet')))];
  const tickets = h('button.btn', { type: 'button', 'aria-label': n === 1 ? L('1 open ticket', '1 ticket en cours') : L(`${n} open tickets`, `${n} tickets en cours`), 'aria-expanded': 'false', onclick: () => { const p = pop(tickets, [h('div.lab', {}, L('Open tickets', 'Tickets en cours')), h('div.rows', {}, open.map(x => h('button.row', { type: 'button', onclick: () => { p.hidePopover(); app.go('ticket/' + x.id); } }, h('i.blob.' + x.status, { title: STAGES.find(s => s[0] === x.status)[1] }), h('b', {}, x.titleTr || x.title)))), h('button.link', { type: 'button', onclick: () => { p.hidePopover(); make(); } }, t.newTicket)]); } }, ICON.board(), String(n), h('span.word', {}, n === 1 ? ' ticket' : ' tickets'));
  const forChat = t.newTicket, details = L('People in this group', 'Les personnes de ce groupe');
  fill(header, c.kind === 'group' ? h('button.who', { type: 'button', title: details, onclick: () => groupWindow(c.id) }, inside) : h('div.who', {}, inside),
    n ? tickets : h('button.btn', { type: 'button', 'aria-label': forChat, title: forChat, onclick: make }, ICON.ticket(), h('span.word', {}, forChat)), c.kind === 'group' && h('button.ic', { type: 'button', 'aria-label': details, title: details, onclick: () => groupWindow(c.id) }, ICON.users()), shutButton(() => app.home()));
}
export async function thread(box, id, message) {
  leaveThread(); const n = ++asked; current = id; log = h('div.log', { tabindex: 0, role: 'log', 'aria-label': 'Messages' }); stay = follow(log); shown.clear(); last = null; form = chatOf(id)?.closed ? null : composer(id); drawHeader(); box.replaceChildren(...(projectOf(id) ? [] : [header]), log, form ?? h('p.soft.shut-note', {}, L('This person no longer has an account.', 'Cette personne n’a plus de compte.')));       // in a project the bar at the top already says where you are
  const all = await api(at('messages', id)); if (n !== asked) return;
  if (all.length) all.forEach(m => put(m, false)); else log.append(h('div.hint', {}, ICON.chat(), h('b', {}, team ? 'No messages yet' : L('No messages yet', 'Aucun message')), h('p', {}, !team ? L('Type or record a voice message, in French or English.', 'Écrivez ou enregistrez un message vocal, en français ou en anglais.') : chatOf(id)?.kind === 'group' ? 'Say hello, or share the invitation link first.' : 'Write in English or French. You can translate before you send.'))); stay.down();
  const there = message && shown.get(message)?.el; if (there) { there.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' }); there.classList.add('flash'); }
  await markRead(id);
}
export function leaveThread() { asked++; form?.leave?.(); form = null; current = null; }
export const arriveMessage = m => { if (m.chat === current && log) put(m); };
export const currentChat = () => current;
export async function markRead(id) { const c = chatOf(id); if (c?.unread) { await api(at('read'), { chat: id }); c.unread = 0; app.drawList(); } }
export async function catchUp() { const id = current; if (!id) return; const all = await api(at('messages', id)); if (id === current) all.forEach(m => put(m)); }
export const dropFiles = box => dropzone(box, files => form?.take(files));
// A private chat or a group opens in a window at the side, above the page.
export function chatWindow(id, closed) {
  const box = h('section.thread', { 'aria-label': t.messages }), d = dialog('sheet', chatName(chatOf(id)), box, () => { if (current === id) leaveThread(); closed(d); }); d.classList.add('chat'); dropFiles(box);
  run(() => thread(box, id))(); return d;
}

/* ---------- people and groups ---------- */
const person = (p, ...end) => [avatar(p.name), h('b', {}, p.name, p.id === app.S.me.id && h('span.tag', {}, L('You', 'Vous'))), ...end];
export const everybody = () => app.S.chats.filter(c => c.kind === 'direct' && !c.moved && !c.closed).sort((a, b) => a.name.localeCompare(b.name));
const known = () => team ? everybody() : app.S.contacts;      // the managers know everyone, others know whoever they share a project or a group with
const SEARCH = L('Search people', 'Chercher une personne');
const finder = (list, rows) => list.length > 7 && h('div.find', {}, ICON.search(), h('input', { type: 'search', placeholder: SEARCH, 'aria-label': SEARCH, oninput: e => { const q = e.target.value.trim().toLowerCase(); rows.forEach((r, i) => { r.hidden = !list[i].name.toLowerCase().includes(q); }); } }));
function picker(list, changed) {
  const on = new Set(), rows = list.map(c => h('label.row', {}, h('input', { type: 'checkbox', onchange: e => { e.target.checked ? on.add(c.id) : on.delete(c.id); changed?.(on.size); } }), ...person(c, h('span.tick', {}, ICON.check()))));
  return { on, node: [finder(list, rows), h('div.rows', {}, rows)] };
}
// A conversation with one person. Managers have one with everybody already.
export async function writeTo(who) { if (team) return app.go('chat/' + who.person); const { chat } = await api('client/direct', who); await app.refresh(); app.go('chat/' + chat); }
export function newMessage() {
  const list = known(), err = h('p.note', { role: 'alert' }), mail = h('input', { id: 'n-mail', type: 'email', required: true, maxlength: 120, autocomplete: 'off', placeholder: L('name@example.com', 'nom@exemple.fr') });
  const open = who => async e => { e.preventDefault(); err.textContent = ''; try { await writeTo(who()); d.shut(); } catch (x) { if (x.status === 401) return failed(x); err.textContent = explain(x); } };
  const rows = list.map(p => h('button.row', { type: 'button', onclick: open(() => ({ person: p.id })) }, ...person(p))), title = L('New message', 'Nouveau message');
  const d = dialog('box', title, [h('div.top', {}, h('h2', {}, title), shutButton(() => d.shut())), h('div.mid', {}, finder(list, rows), h('div.rows', {}, h('button.row', { type: 'button', onclick: () => { d.shut(); app.go('chat/' + app.S.me.id); } }, h('span.av.crew', {}, ICON.users()), h('b', {}, L('The project managers', 'Les chefs de projet'))), rows),
    !list.length && h('p', {}, h('small', {}, L('People you share a project or a group with appear here.', 'Les personnes avec qui vous partagez un projet ou un groupe apparaissent ici.'))),
    h('form', { onsubmit: open(() => ({ email: mail.value })) }, h('label', { for: 'n-mail' }, L('Someone else, by email', 'Quelqu’un d’autre, par e-mail')), h('div.line', {}, mail, h('button.btn.pri', {}, L('Write', 'Écrire'))), err)),
    h('div.end', {}, h('button.btn', { type: 'button', onclick: () => { d.shut(); newGroup(); } }, ICON.users(), L('New group', 'Nouveau groupe')), h('span.gap'), h('button.btn', { type: 'button', onclick: () => d.shut() }, t.cancel))]);
}
export function newGroup() {
  const list = known(), title = L('New group', 'Nouveau groupe'), name = h('input', { id: 'g-name', maxlength: 60, required: true, placeholder: L('Kitchen project', 'Projet cuisine'), autocomplete: 'off' }), pick = picker(list), go = h('button.btn.pri', {}, L('Create group', 'Créer le groupe'));
  const d = dialog('box', title, h('form.in', { onsubmit: async e => { e.preventDefault(); go.disabled = true; try { const { chat } = await api(side + '/group', { name: name.value, people: [...pick.on] }); await app.refresh(); d.shut(); app.go('chat/' + chat); if (!pick.on.size) groupWindow(chat); } catch (x) { failed(x); go.disabled = false; } } },
    h('div.top', {}, h('h2', {}, title), shutButton(() => d.shut())), h('div.mid', {}, h('label', { for: 'g-name' }, L('Group name', 'Nom du groupe')), name, list.length > 0 && h('div.lab', {}, L('Who is in it', 'Qui en fait partie')), list.length > 0 && pick.node, h('p', {}, h('small', {}, list.length ? L('You can also invite people with a link, once the group exists.', 'Vous pourrez aussi inviter des personnes avec un lien, une fois le groupe créé.') : L('You get a link to invite people once the group exists.', 'Vous aurez un lien pour inviter des personnes une fois le groupe créé.')))), h('div.end', {}, h('button.btn', { type: 'button', onclick: () => d.shut() }, t.cancel), go)));
  name.focus();
}
let groupOpen = null;
export const redrawGroup = () => groupOpen?.();
export function groupWindow(id) {
  const project = projectOf(id); if (project) return app.peopleWindow(project.id);      // the people of a project are looked after in the project
  const own = team || !!chatOf(id).mine, label = L('Group name', 'Nom du groupe'), body = h('div.mid'), name = own ? h('input.title', { id: 'g-rename', maxlength: 60, 'aria-label': label, value: chatOf(id).name, onkeydown: e => { if (e.key === 'Enter') name.blur(); }, onblur: () => { const v = name.value.trim(), c = chatOf(id); if (!v) name.value = c?.name ?? ''; else if (c && v !== c.name) save({ name: v }); } }) : h('h2', { dir: 'auto' }, chatOf(id).name);
  const save = run(async patch => { await api(side + '/group/save', { chat: id, ...patch }); await app.refresh(); });
  const twice = (text, again, act) => { let sure = false; const b = h('button.link.bad', { type: 'button', onclick: run(async () => { if (!sure) { sure = true; b.textContent = again; return; } await act(); d.shut(); if (location.hash === '#chat/' + id) app.home(); await app.refresh(); }) }, text); return b; };
  const draw = () => {
    const c = chatOf(id), me = app.S.me.id; if (!c) return d.shut(); if (own && document.activeElement !== name) name.value = c.name; const link = location.origin + '/?g=' + c.invite, local = /^(localhost|127\.)/.test(location.hostname), rest = known().filter(p => !c.people.some(x => x.id === p.id));
    const addButton = h('button.btn', { type: 'button', 'aria-expanded': 'false', onclick: () => { const go = h('button.btn.pri', { type: 'button', disabled: true, onclick: () => { p.hidePopover(); save({ add: [...pick.on] }); } }, L('Add to group', 'Ajouter au groupe')), pick = picker(rest, n => { go.disabled = !n; }), p = pop(addButton, [pick.node, h('div.line', {}, h('span.gap'), go)]); } }, ICON.plus(), L('Add people', 'Ajouter des personnes'));
    const write = p => h('button.ic', { type: 'button', 'aria-label': L(`Write to ${p.name} privately`, `Écrire à ${p.name} en privé`), title: L('Write privately', 'Écrire en privé'), onclick: run(async () => { await writeTo({ person: p.id }); d.shut(); }) }, ICON.chat());
    const out = p => h('button.ic', { type: 'button', 'aria-label': L(`Remove ${p.name}`, `Retirer ${p.name}`), title: L('Remove from group', 'Retirer du groupe'), onclick: run(async () => { await api(side + '/group/remove', { chat: id, person: p.id }); await app.refresh(); toast(L(`${p.name} was removed. The invitation link is new.`, `${p.name} a été retiré du groupe. Le lien d’invitation a changé.`)); }) }, ICON.x());
    fill(body, name, own && h('div.linkbox', {}, h('b', {}, L('Invitation link', 'Lien d’invitation')), h('p', {}, h('small', {}, local ? L('Works only on this computer until the app is online. Anyone with it can join.', 'Fonctionne seulement sur cet ordinateur tant que l’application n’est pas en ligne. Toute personne qui l’a peut rejoindre le groupe.') : L('Anyone with this link can join. They see messages from that moment on.', 'Toute personne qui a ce lien peut rejoindre le groupe. Elle voit les messages à partir de ce moment.'))), h('div.line', {}, h('input', { readonly: true, value: link, 'aria-label': L('Invitation link', 'Lien d’invitation'), onfocus: e => e.target.select() }), h('button.btn.pri', { type: 'button', onclick: run(() => copy(link, L('Link copied.', 'Lien copié.'))) }, ICON.link(), L('Copy', 'Copier'))),
        h('button.link', { type: 'button', onclick: async () => { await save({ link: true }); toast(L('New link made. The old one no longer works.', 'Nouveau lien créé. L’ancien ne fonctionne plus.')); } }, L('Replace with a new link', 'Remplacer par un nouveau lien'))),
      h('div.lab', {}, c.people.length === 1 ? L('1 person', '1 personne') : L(`${c.people.length} people`, `${c.people.length} personnes`)), h('div.rows', {}, c.people.map(p => h('div.row', {}, ...person(p, p.id !== me && write(p), own && p.id !== me && out(p)))),
        !c.people.length && h('p.none', {}, 'Nobody yet. Send the link, or add people who have an account.')), own && rest.length > 0 && h('div.line.after', {}, addButton),
      h('div.danger', {}, own ? twice(L('Delete group', 'Supprimer le groupe'), L('Delete the group and all its messages for everyone? Press again to confirm.', 'Supprimer le groupe et tous ses messages pour tout le monde ? Appuyez de nouveau pour confirmer.'), async () => { await api(side + '/group/delete', { chat: id }); toast(L('Group deleted.', 'Groupe supprimé.')); })
        : twice(L('Leave group', 'Quitter le groupe'), L('Leave this group? Press again to confirm.', 'Quitter ce groupe ? Appuyez de nouveau pour confirmer.'), async () => { await api('client/group/remove', { chat: id }); toast(L('You left the group.', 'Vous avez quitté le groupe.')); })));
  };
  const d = dialog('sheet', L('Group details', 'Détails du groupe'), [h('div.top', {}, h('small', {}, L('Group', 'Groupe')), shutButton(() => d.shut())), body], () => { if (groupOpen === draw) groupOpen = null; }); groupOpen = draw; draw(); d.querySelector('.ic').focus();
}
