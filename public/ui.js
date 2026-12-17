// What every part of the app shares: the data, small windows, short notices, and one way to handle errors.
import { $, h, calm, ICON } from './shared.js';
import { L, explain } from './lang.js';
import { pressed } from './motion.js';

// S: settings, keys and chats from the server. tickets: every ticket by its number. The functions are filled in by main.js.
export const app = { S: null, tickets: new Map(), begin: null, go: null };

let timer;
export function toast(text, action, label) {
  const t = $('#toast'); if (t.matches(':popover-open')) t.hidePopover();
  t.replaceChildren(h('span', {}, text), action ? h('button', { type: 'button', onclick: () => { t.hidePopover(); action(); } }, label) : '');
  t.showPopover(); clearTimeout(timer); timer = setTimeout(() => t.matches(':popover-open') && t.hidePopover(), action ? 7000 : 4000);      // a popover, so it also shows above an open window
}
export const failed = e => { if (e.status === 401) return app.begin(); toast(explain(e)); };
export const run = fn => async e => { e?.preventDefault?.(); try { return await fn(e); } catch (x) { failed(x); } };

// A small menu next to a button. Pressing elsewhere or Escape closes it.
export function pop(anchor, kids) {
  if (performance.now() - (anchor.shut ?? -1e3) < 250) return null;                // the press that closed it should not open it again
  const el = h('div.pop', { popover: 'auto' }, kids); (anchor.closest('dialog') ?? document.body).append(el); el.showPopover();
  el.put = () => {                                          // called again when what is inside was drawn later
    const a = anchor.getBoundingClientRect(), gap = 8, w = el.offsetWidth, tall = el.offsetHeight;
    el.style.left = Math.max(gap, a.left + w + gap <= innerWidth ? a.left : Math.min(a.right - w, innerWidth - w - gap)) + 'px';
    el.style.top = Math.max(gap, a.bottom + gap + tall > innerHeight && a.top - gap - tall > 0 ? a.top - gap - tall : Math.min(a.bottom + gap, innerHeight - gap - tall)) + 'px';
  }; el.put();
  anchor.setAttribute('aria-expanded', 'true');
  el.addEventListener('toggle', e => { if (e.newState === 'closed') { anchor.shut = performance.now(); anchor.setAttribute('aria-expanded', 'false'); el.remove(); } });
  return el;
}

// A window above the page: "sheet" slides in from the side, "box" opens in the middle.
export function dialog(kind, label, kids, closed = () => {}) {
  const d = h('dialog.' + kind, { 'aria-label': label }, h('div.in', {}, kids)); let down = null;
  d.shut = () => { if (d.leaving) return; d.leaving = true; d.classList.add('out'); setTimeout(() => d.close(), calm() ? 0 : 180); };
  d.addEventListener('cancel', e => { if (e.target !== d) return; e.preventDefault(); d.shut(); }); d.addEventListener('close', e => { if (e.target !== d) return; d.remove(); closed(); });
  d.addEventListener('pointerdown', e => { down = e.target; }); d.addEventListener('click', e => { if (e.target === d && down === d) d.shut(); });      // a press on the dimmed page
  document.body.append(d); d.showModal(); const p = pressed(); if (p) { const r = d.getBoundingClientRect(), s = getComputedStyle(d); d.style.transformOrigin = `${p.x - (innerWidth - parseFloat(s.width)) / 2}px ${p.y - (innerHeight - parseFloat(s.height)) / 2}px`; if (kind === 'sheet') d.style.transformOrigin = ''; }      // it grows out of what you pressed
  return d;
}
export const shutButton = fn => h('button.ic', { type: 'button', 'aria-label': L('Close', 'Fermer'), title: L('Close', 'Fermer'), onclick: fn }, ICON.x());
export const copy = async (text, say) => { await navigator.clipboard.writeText(text); toast(say); };
export const localDay = (plus = 0) => { const d = new Date(); d.setDate(d.getDate() + plus); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
