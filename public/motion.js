// All movement in one place. Each piece shows what changed, is over in under half a second, and is skipped when the person prefers no motion.
import { calm } from './shared.js';

export const SPRING = 'linear(0, .24 8%, .62 18%, .9 28%, 1.03 38%, 1.055 47%, 1.03 59%, 1.004 72%, 1)', EASE = 'cubic-bezier(.2,.8,.2,1)';
const ON = ':is([aria-pressed=true],[aria-selected=true],[aria-current=page])';

// The coloured shape behind the chosen option. It stretches to the new place, then lets go of the old one.
// was: where it stood before, from spot(). It also works when the buttons were drawn again in between.
export const spot = box => box?.querySelector(ON)?.getBoundingClientRect();
export function slide(box, was) {
  const el = box?.querySelector(ON); if (!el || !was?.width || calm()) return; const r = el.getBoundingClientRect(); if (!r.width || (Math.abs(r.left - was.left) < 1 && Math.abs(r.top - was.top) < 1)) return;
  const at = (x, y, w, h) => `translate(${x - r.left}px,${y - r.top}px) scale(${w / r.width},${h / r.height})`, x = Math.min(r.left, was.left), y = Math.min(r.top, was.top);
  el.animate([{ transform: at(was.left, was.top, was.width, was.height), easing: 'ease-in' }, { transform: at(x, y, Math.max(r.right, was.right) - x, Math.max(r.bottom, was.bottom) - y), offset: .36, easing: EASE }, { transform: 'none' }], { duration: 380, pseudoElement: '::before' });
}

// A message changes language: the new colour spreads from where you pressed, and the words come up one after another.
let press = { x: 0, y: 0, at: -1e9 }; addEventListener('pointerdown', e => { press = { x: e.clientX, y: e.clientY, at: performance.now() }; }, true);
export const pressed = () => performance.now() - press.at < 1500 ? press : null;
export function turn(old, bub, words, changed) {
  if (calm() || !old || !bub) return; const r = bub.getBoundingClientRect();
  if (Math.abs(old.height - r.height) > 2 || Math.abs(old.width - r.width) > 2) bub.animate([{ height: old.height + 'px', width: old.width + 'px', overflow: 'hidden' }, { height: r.height + 'px', width: r.width + 'px', overflow: 'hidden' }], { duration: 340, easing: EASE });
  if (changed) {
    const x = Math.max(0, Math.min(r.width, press.x - r.left)), y = Math.max(0, Math.min(r.height, press.y - r.top)), far = Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)) + 8, veil = document.createElement('span');
    veil.className = 'veil'; bub.prepend(veil); bub.classList.add('turning'); bub.style.setProperty('--was', old.colour);
    const a = veil.animate([{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${far}px at ${x}px ${y}px)` }], { duration: 480, easing: 'cubic-bezier(.35,.1,.2,1)' }); a.onfinish = a.oncancel = () => { veil.remove(); bub.classList.remove('turning'); };
  }
  if (words) rise(words);
}
export function rise(p) {
  const text = p.textContent, parts = text.split(/(\s+)/); if (calm() || parts.length > 160) return; let n = 0;
  p.replaceChildren(...parts.map(w => { if (!w.trim()) return w; const s = document.createElement('span'); s.className = 'w'; s.textContent = w; s.style.animationDelay = Math.min(n++ * 16, 420) + 'ms'; return s; })); setTimeout(() => { if (p.isConnected && p.querySelector('.w')) p.textContent = text; }, 900);
}

// Something is finished: light scatters from that point and fades.
const SPARKS = ['#38BDF8', '#5EEAD4', '#E8DCCB', '#818CF8', '#7DD3FC', '#FEFFFF'];
export function bloom(x, y, host = document.body) {
  if (calm()) return; const box = document.createElement('div'); box.className = 'bloom'; box.setAttribute('aria-hidden', 'true'); host.append(box); const o = box.getBoundingClientRect(); let left = 14;
  for (let i = 0; i < 14; i++) {
    const p = document.createElement('i'), a = i / 14 * Math.PI * 2 + (i % 2) * .2, far = i % 2 ? 46 : 78, turn = a * 180 / Math.PI + 135; p.style.background = SPARKS[i % SPARKS.length]; box.append(p);
    const at = (d, s) => `translate(${x - o.left + Math.cos(a) * d}px,${y - o.top + Math.sin(a) * d}px) rotate(${turn}deg) scale(${s})`;
    p.animate([{ transform: at(6, 0), opacity: 1 }, { transform: at(far, 1), opacity: 1, offset: .55, easing: 'ease-in' }, { transform: at(far + 14, 0), opacity: 1 }], { duration: 760 + (i % 3) * 70, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'both' }).onfinish = () => { if (!--left) box.remove(); };
  }
}
export const centre = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
// A number that changed gives a short hop.
export const hop = el => { if (!calm()) el.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-5px)', offset: .3 }, { transform: 'none' }], { duration: 360, easing: EASE }); };
