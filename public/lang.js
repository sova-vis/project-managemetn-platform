// Which side this page is for, and its language. The team works in English. Clients read French unless their browser is English or they choose otherwise.
import { EN, FR, EN_CLIENT } from './words.js';
export const side = document.body.dataset.side === 'team' ? 'team' : 'client', team = side === 'team';
let chosen = null; try { chosen = localStorage.getItem('lang'); } catch { /* private window */ }
export const lang = team ? 'en' : ['en', 'fr'].includes(chosen) ? chosen : navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'fr';
document.documentElement.lang = lang;
const tight = s => s.replace(/ (?=[?!:;»])/g, ' ').replace(/« /g, '« ');        // French keeps these signs with the word before them
export const L = (en, fr) => lang === 'fr' ? tight(fr) : en;
export const t = team ? EN : lang === 'fr' ? FR : EN_CLIENT;
export const otherLang = l => l === 'fr' ? 'en' : 'fr';
export const tongue = l => l === 'fr' ? L('French', 'Français') : l === 'en' ? L('English', 'Anglais') : 'Original';
export const into = l => l === 'fr' ? L('Translate to French', 'Traduire en français') : L('Translate to English', 'Traduire en anglais');
export const locale = lang === 'fr' ? 'fr' : team ? [] : 'en';
export const chatName = c => c.name || L('Project managers', 'Chefs de projet');
export const day = (ts, opts) => new Date(ts).toLocaleDateString(locale, opts);

// A quick guess from small words and accents, only used to label a button. The translator decides for real.
const F = /(?<!\p{L})(le|la|les|des|un|une|et|que|qui|pour|dans|avec|nous|vous|je|pas|sur|ce|est|mais|du|au|il|elle|oui|non|merci|bonjour|salut|votre|notre|c’est|c'est|d’accord)(?!\p{L})/giu;
const E = /(?<!\p{L})(the|and|is|are|to|of|that|for|with|we|you|not|this|it|i|in|was|will|have|but|our|your|yes|hello|hi|thanks|please|can)(?!\p{L})/giu;
export const guess = s => { const f = (s.match(F) ?? []).length + (s.match(/[éèêëàâçùûôîïœ]/gi) ?? []).length, e = (s.match(E) ?? []).length; return f > e ? 'fr' : e > f ? 'en' : null; };

// The server explains problems in English. Clients get the common ones in their own language.
const FRENCH = {
  'That email or password is not right.': 'E-mail ou mot de passe incorrect.', 'Enter a valid email.': 'Entrez un e-mail valable.', 'Use at least 8 characters for the password.': 'Le mot de passe doit avoir au moins 8 caractères.', 'That password is too long.': 'Ce mot de passe est trop long.',
  'That email already has an account. Sign in with it.': 'Cet e-mail a déjà un compte. Connectez-vous.', 'Your current password is not right.': 'Votre mot de passe actuel est incorrect.', 'This link no longer works.': 'Ce lien n’est plus valable.', 'This project is full.': 'Ce projet est complet.', 'Only the owner of this project can do that.': 'Seul le propriétaire du projet peut le faire.', 'That password is not right.': 'Ce mot de passe est incorrect.', 'That person is not in this project.': 'Cette personne ne fait pas partie de ce projet.',
  'Choose a person.': 'Choisissez une personne.', 'Nobody has an account with that email yet.': 'Personne n’a encore de compte avec cet e-mail.', 'Ask the owner of this app to create an account for you.': 'Demandez au propriétaire de l’application de vous créer un compte.', 'That is your own email.': 'C’est votre propre e-mail.', 'That person is a project manager and is in every project already.': 'Cette personne est chef de projet et fait déjà partie de tous les projets.',
  'This person no longer has an account.': 'Cette personne n’a plus de compte.',
  'Choose a new owner for this project first.': 'Choisissez d’abord un nouveau propriétaire pour ce projet.', 'Choose someone from the project.': 'Choisissez une personne du projet.', 'This person is a project manager now. Write to them in your chat with the project managers.': 'Cette personne est maintenant chef de projet. Écrivez-lui dans votre discussion avec les chefs de projet.',
  'This is the chat of a project. Change it in the project.': 'C’est la discussion d’un projet. Modifiez-la dans le projet.', 'You are not in this group.': 'Vous ne faites pas partie de ce groupe.', 'Only whoever started this group can do that.': 'Seule la personne qui a créé ce groupe peut le faire.', 'Give the group a name.': 'Donnez un nom au groupe.',
  'This invitation no longer works.': 'Cette invitation n’est plus valable.', 'This group is full.': 'Ce groupe est complet.',
  'Give the ticket a title.': 'Donnez un titre au ticket.', 'Give the project a name.': 'Donnez un nom au projet.', 'Write something first.': 'Écrivez d’abord un message.', 'Enter your name.': 'Entrez votre nom.', 'This checklist is full.': 'Cette liste est pleine.',
  'No words were heard in that recording.': 'Aucune parole n’a été entendue dans cet enregistrement.', 'The recording is empty.': 'L’enregistrement est vide.', 'Your space for files is full.': 'Votre espace de fichiers est plein.', 'That file is empty.': 'Ce fichier est vide.', 'Choose someone from the list.': 'Choisissez une personne dans la liste.',
  'That file is too large. 25 MB is the most.': 'Ce fichier est trop lourd (25 Mo au maximum).', 'Someone has already replied, so it stays.': 'Quelqu’un a déjà répondu : ce message ne peut plus être supprimé.', 'Other people work in that project, so the ticket stays here.': 'D’autres personnes travaillent dans ce projet : le ticket reste ici.', 'That file has no text we can read.': 'Ce fichier ne contient pas de texte lisible.'
};
export const explain = e => {
  if (team) return e.message;
  if (!e.status) return L('No connection. Check your internet and try again.', 'Pas de connexion. Vérifiez votre internet, puis réessayez.');
  if (e.status === 429) return L('Too many tries at once. Wait a moment.', 'Trop de demandes d’un coup. Patientez un instant.');
  if (e.status === 502) return L('The translation did not work. Try again in a moment.', 'La traduction n’a pas fonctionné. Réessayez dans un instant.');
  return lang === 'en' ? e.message : tight(FRENCH[e.message] ?? (e.status === 404 ? 'Cet élément n’est plus disponible.' : 'Une erreur est survenue. Réessayez.'));
};
