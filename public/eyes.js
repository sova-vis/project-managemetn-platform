// The owl from the logo on the first page. Its eyes follow you, and close while you type a password.
import { calm } from './shared.js';
const NS = 'http://www.w3.org/2000/svg', RINGS = [[46, .9], [84, .5], [124, .32], [168, .2], [216, .13], [268, .08]], AT = [270, 530], Y = 300;
const make = (tag, props, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); e.append(...kids); return e; };

export function eyes() {
  const pupils = AT.map(x => make('g', { class: 'pupil' }, make('circle', { cx: x, cy: Y, r: 17 })));
  const svg = make('svg', { viewBox: '0 0 800 600', class: 'eyes', 'aria-hidden': 'true' }, ...AT.flatMap(x => RINGS.map(([r, o]) => make('circle', { class: 'ring', cx: x, cy: Y, r, 'stroke-opacity': o }))), ...AT.map(x => make('path', { class: 'lid', d: `M${x - 30} ${Y}q30 20 60 0` })), ...pupils);
  const follow = e => {
    if (!svg.isConnected) return stop(); if (calm()) return; const box = svg.getBoundingClientRect(), k = 800 / (box.width || 800);
    pupils.forEach((p, n) => { const dx = (e.clientX - box.left) * k - AT[n], dy = (e.clientY - box.top) * k - Y, far = Math.hypot(dx, dy) || 1, go = Math.min(22, far / 9); p.style.transform = `translate(${dx / far * go}px, ${dy / far * go}px)`; });
  };
  const look = () => { if (!svg.isConnected) return stop(); svg.classList.toggle('shut', document.activeElement?.type === 'password'); }, soon = () => setTimeout(look);
  const blink = setInterval(() => { if (!svg.isConnected) return stop(); if (calm() || document.hidden) return; svg.classList.add('blink'); setTimeout(() => svg.classList.remove('blink'), 170); }, 5200);
  const stop = () => { clearInterval(blink); removeEventListener('pointermove', follow); for (const x of ['focusin', 'focusout', 'click']) removeEventListener(x, soon); };
  addEventListener('pointermove', follow); for (const x of ['focusin', 'focusout', 'click']) addEventListener(x, soon); return svg;
}
