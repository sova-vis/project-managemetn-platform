// For members, and for managers with their own Plaud: sending in their meetings, by itself through Zapier or by hand.
import { h, api, ICON, clock } from './shared.js';
import { dialog, shutButton } from './ui.js';
import { lang, side, team } from './lang.js';

const FR = {
  title: 'Partager vos réunions', intro: 'Vos réunions enregistrées avec Plaud peuvent nous parvenir toutes seules, avec leur résumé et leur transcription.', waiting: 'En attente de votre première réunion', on: t => `Connecté. Dernière réunion reçue le ${t}.`, trouble: 'Un envoi est arrivé sans transcription. Dans l’étape Zapier, laissez « Data » vide, puis refaites le test.',
  auto: 'Automatiquement, avec Zapier', steps: ['Sur zapier.com, créez un Zap. Déclencheur : Plaud, événement « Transcript & Summary Ready ».', 'Action : « Webhooks by Zapier », événement « POST ».', 'Dans « URL », collez votre adresse :', '« Payload Type » : JSON. Laissez « Data » vide.', 'Testez l’étape. Cette page affiche « Connecté ». Publiez ensuite le Zap.'],
  copy: 'Copier', copied: 'Copié', address: 'Votre adresse', secret: 'Cette adresse est personnelle : ne la partagez pas. L’étape Webhooks demande une formule Zapier payante.', all: 'Toutes les réunions que Plaud transcrit ensuite nous seront envoyées. Pour n’en envoyer que certaines, ajoutez une étape « Filter » dans votre Zap.',
  hand: 'À la main', handText: 'Exportez la transcription depuis Plaud, puis choisissez le fichier (.txt, .docx, .srt ou .md).', choose: 'Choisir un fichier', sending: 'Envoi…', sent: 'Reçu, merci.', bad: 'Ce fichier ne contient pas de texte lisible. Essayez un export .txt.', big: 'Ce fichier est trop lourd.', error: 'L’envoi a échoué. Réessayez.', local: 'L’adresse fonctionnera une fois ce site en ligne.'
};
const EN = {
  title: 'Share your meetings', intro: 'Meetings you record with Plaud can reach us by themselves, with their summary and transcript.', waiting: 'Waiting for your first meeting', on: t => `Connected. Last meeting received ${t}.`, trouble: 'Something arrived without a transcript. In the Zapier step, leave “Data” empty, then test again.',
  auto: 'Automatically, with Zapier', steps: ['On zapier.com, create a Zap. Trigger: Plaud, event “Transcript & Summary Ready”.', 'Action: “Webhooks by Zapier”, event “POST”.', 'In “URL”, paste your address:', '“Payload Type”: JSON. Leave “Data” empty.', 'Test the step. This page shows “Connected”. Then publish the Zap.'],
  copy: 'Copy', copied: 'Copied', address: 'Your address', secret: 'This address is personal, so don’t share it. The Webhooks step needs a paid Zapier plan.', all: 'Every meeting Plaud transcribes from then on is sent to us. To send only some of them, add a “Filter” step to your Zap.',
  hand: 'By hand', handText: 'Export the transcript from Plaud, then choose the file (.txt, .docx, .srt or .md).', choose: 'Choose a file', sending: 'Sending…', sent: 'Received, thank you.', bad: 'That file has no text we can read. Try a .txt export.', big: 'That file is too large.', error: 'Sending failed. Try again.', local: 'The address will work once this site is online.'
};
let refresh = null;
export const shareChanged = () => refresh?.();
// project: where a file added by hand goes. chat: a manager's own place for meetings.
export function share(project, chat) {
  const T = lang === 'fr' ? FR : EN;
  const when = ts => new Date(ts).toLocaleDateString(lang, { day: 'numeric', month: 'long' }) + ', ' + clock(ts), state = h('p.state', { role: 'status' }), url = h('input', { readonly: true, id: 'm-url', 'aria-label': T.address, onfocus: e => e.target.select() }), note = h('p.soft', { role: 'status' });
  refresh = async () => {
    let d; try { d = await api(team ? 'team/intake?chat=' + encodeURIComponent(chat) : 'client/intake'); } catch { return; } url.value = location.origin + '/api/in/' + d.code;
    state.replaceChildren(h('span.lamp' + (d.trouble ? '.bad' : d.last ? '.on' : '')), d.trouble ? T.trouble : d.last ? T.on(when(d.last)) : T.waiting);
  };
  const copy = h('button.btn', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(url.value); copy.textContent = T.copied; setTimeout(() => { copy.textContent = T.copy; }, 2000); } catch { url.focus(); } } }, T.copy);
  const file = h('input', { type: 'file', accept: '.txt,.md,.srt,.vtt,.docx,text/plain', hidden: true }), up = h('button.btn', { type: 'button', onclick: () => { file.value = ''; file.click(); } }, ICON.clip(), T.choose);
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return; if (f.size > 5e6) return void (note.textContent = T.big); up.disabled = true; note.textContent = T.sending;
    try { await api(`${side}/meeting?title=${encodeURIComponent(f.name.slice(0, 200))}${project ? '&project=' + project : ''}`, new Blob([f], { type: 'application/octet-stream' })); note.textContent = T.sent; refresh?.(); } catch (e) { note.textContent = e.status === 400 ? T.bad : T.error; } up.disabled = false;
  };
  const here = /^(localhost|127\.)/.test(location.hostname) && h('p.trouble', {}, T.local);
  const d = dialog('sheet', T.title, [h('header.top', {}, h('h2', {}, T.title), shutButton(() => d.shut())), h('div.mid.share', {}, h('p.soft', {}, T.intro), state,
    h('h3', {}, T.auto), h('ol.how', {}, T.steps.map((s, n) => h('li', {}, h('div', {}, s, n === 2 && [h('div.line', {}, url, copy), here])))), h('p.soft', {}, T.all), h('p.soft', {}, T.secret),
    h('h3', {}, T.hand), h('p.soft', {}, T.handText), h('div.line', {}, up, file, note))], () => { refresh = null; });
  refresh();
}
