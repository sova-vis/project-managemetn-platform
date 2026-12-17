// Used by both pages. Text is always added as text, never as HTML, so nothing anyone types can run here.
export const $ = s => document.querySelector(s);
const real = kids => kids.flat(9).filter(k => k != null && k !== false && k !== '');
export const fill = (el, ...kids) => el.replaceChildren(...real(kids));
export function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k !== 'value') e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...real(kids)); if (props?.value != null) e.value = props.value; return e;       // last, so a select already has its options
}
export const nonce = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

export async function api(path, body, { offline = 'No connection. Check your internet and try again.', headers = {} } = {}) {
  let r; const file = body instanceof Blob;
  try { r = await fetch('/api/' + path, { method: body ? 'POST' : 'GET', headers: { 'X-Chat': '1', ...(body && { 'Content-Type': file ? body.type : 'application/json' }), ...headers }, body: body && (file ? body : JSON.stringify(body)) }); }
  catch { throw new Error(offline); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || 'Something went wrong. Try again.'); e.status = r.status; throw e; }
  return d;
}

export const length = s => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const NS = 'http://www.w3.org/2000/svg';
const icon = (d, cls) => { const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); p.setAttribute('d', d); s.append(p); return s; };
const LINES = {
  comment: 'M5.500 5h13A1.500 1.500 0 0 1 20 6.500v9a1.500 1.500 0 0 1-1.500 1.500H11l-4 3v-3H5.500A1.500 1.500 0 0 1 4 15.500v-9A1.500 1.500 0 0 1 5.500 5zM8 9.500h8M8 12.700h5',
  lock: 'M7 11h10a1 1 0 0 1 1 1v6.500a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V12a1 1 0 0 1 1-1zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', eyeoff: 'M4.500 4.500l15 15M9.800 6.800A8 8 0 0 1 12 6.500c5.500 0 8.500 5.500 8.500 5.500a14 14 0 0 1-2.600 3.200M14.800 16.900a8 8 0 0 1-2.800.600C6.500 17.500 3.500 12 3.500 12a14 14 0 0 1 3.700-4M10.200 10.300a2.500 2.500 0 0 0 3.500 3.500', eye: 'M3.500 12S6.500 6.500 12 6.500 20.500 12 20.500 12 17.500 17.500 12 17.500 3.500 12 3.500 12zM14.500 12a2.500 2.500 0 1 1-5 0 2.500 2.500 0 0 1 5 0z',
  dots: 'M5.300 12a.700.700 0 1 0 1.400 0a.700.700 0 1 0-1.400 0zM11.300 12a.700.700 0 1 0 1.400 0a.700.700 0 1 0-1.400 0zM17.300 12a.700.700 0 1 0 1.400 0a.700.700 0 1 0-1.400 0z', down: 'M7.500 10l4.500 4.500L16.500 10', copy: 'M9 9h9a1 1 0 0 1 1 1v8.500a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1zM5 15V5.500a1 1 0 0 1 1-1h9', download: 'M12 4.500v10M7.500 10.500 12 15l4.500-4.500M5 19.500h14',
  question: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM9.700 9.700a2.400 2.400 0 1 1 3.600 2.100c-.900.500-1.300 1-1.300 1.900M12 16.300h.010', list: 'M9 7h11M9 12h11M9 17h11M4.800 7h.010M4.800 12h.010M4.800 17h.010', tag: 'M12.500 4.500H19a.500.500 0 0 1 .500.500v6.500l-8 8-7-7zM16 8h.010', folder: 'M4 7a1.500 1.500 0 0 1 1.500-1.500h4l2 2.500h7A1.500 1.500 0 0 1 20 9.500v8a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17.500z',
  user: 'M15.500 8.200a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0zM5 19.500c.600-3.200 3.300-5 7-5s6.400 1.800 7 5', pen: 'M5 19l1-4L16 5l3 3L9 18zM14 7l3 3', check2: 'M6.500 4.500h11a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-11a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2zM8.500 12.200l2.500 2.500 4.500-5',
  note: 'M7 4h7l4 4v11a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM13.500 4v4.500H18M9 12.500h6M9 16h4',
  chat: 'M20 11.500a7.500 7.500 0 0 1-11 6.600L4 19.500l1.400-4.600A7.500 7.500 0 1 1 20 11.500z',
  board: 'M5 4.5h2.600a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM10.700 4.500h2.600a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-2.600a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM16.400 4.500H19a1 1 0 0 1 1 1v10.500a1 1 0 0 1-1 1h-2.600a1 1 0 0 1-1-1V5.500a1 1 0 0 1 1-1z',
  tune: 'M4 8h8.500M16.500 8H20M4 16h3.500M11.500 16H20M16.500 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM11.500 16a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  plus: 'M12 5.500v13M5.500 12h13', x: 'M6.500 6.500l11 11M17.500 6.500l-11 11', check: 'M5.500 12.500l4.300 4.300L18.500 8', back: 'M14.500 6 8.500 12l6 6',
  search: 'M16 10.750a5.250 5.250 0 1 1-10.500 0 5.250 5.250 0 0 1 10.500 0zM14.600 14.600 19 19',
  flag: 'M6 20.500V4.800c3.800-2 6.700 1.900 12 0v8.900c-5.300 1.900-8.200-2-12 0',
  calendar: 'M6 6.500h12a1.500 1.500 0 0 1 1.500 1.500v10a1.500 1.500 0 0 1-1.500 1.500H6A1.500 1.500 0 0 1 4.500 18V8A1.500 1.500 0 0 1 6 6.500zM4.500 11h15M8.500 4.500v3.500M15.500 4.500v3.500',
  users: 'M12.500 8.200a3.200 3.200 0 1 1-6.400 0 3.200 3.200 0 0 1 6.400 0zM3.500 19c.500-3 2.900-4.600 5.800-4.600s5.300 1.600 5.800 4.600M15.500 5.200a3.200 3.200 0 0 1 0 6M17.600 14.800c1.600.700 2.600 2.200 2.900 4.200',
  link: 'M10.200 13.800a3.600 3.600 0 0 0 5.100 0l3-3a3.600 3.600 0 0 0-5.100-5.100l-.900.900M13.800 10.200a3.600 3.600 0 0 0-5.100 0l-3 3a3.600 3.600 0 0 0 5.100 5.100l.900-.900',
  trash: 'M5 7h14M10 7V4.800h4V7M7 7l.800 12h8.400L17 7M10.500 10.500v5M13.500 10.500v5', filter: 'M4.500 7h15M7.500 12h9M10.500 17h3',
  ticket: 'M4 7.500A2.500 2.500 0 0 1 6.500 5h11A2.500 2.500 0 0 1 20 7.500v2a2.500 2.500 0 0 0 0 5v2a2.500 2.500 0 0 1-2.500 2.500h-11A2.500 2.500 0 0 1 4 16.500v-2a2.500 2.500 0 0 0 0-5zM14 5v3M14 11v2M14 16v3',
  meet: 'M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4', file: 'M13.500 3.500H7A2 2 0 0 0 5 5.500v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9zM13.500 3.500V9H19', out: 'M14 4.500H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h7M10.500 12H20M16.500 8.500 20 12l-3.500 3.500',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3.500v2.500M12 18v2.500M3.500 12H6M18 12h2.500M6 6l1.800 1.800M16.200 16.200 18 18M6 18l1.800-1.800M16.200 7.800 18 6', useradd: 'M14.500 8.200a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0zM4 19.500c.600-3.200 3.300-5 7-5 2.300 0 4.200.700 5.500 2M18.500 9v6M15.500 12h6',
  text: 'M5 6.5h14M5 11h14M5 15.5h8', globe: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM4 12h16M12 4c2.2 2.3 3.2 5 3.2 8s-1 5.700-3.200 8c-2.200-2.300-3.200-5-3.200-8s1-5.700 3.200-8z', home: 'M5 11l7-6 7 6v7.500a1 1 0 0 1-1 1h-3.500v-5h-5v5H6a1 1 0 0 1-1-1z',
  clip: 'M19 11.800l-7.200 7.100a4.500 4.500 0 0 1-6.400-6.400l7.700-7.600a3 3 0 0 1 4.300 4.200l-7.600 7.600a1.500 1.500 0 0 1-2.200-2.100l6.800-6.800',
  mic: 'M12 14.500a3 3 0 0 0 3-3v-4a3 3 0 0 0-6 0v4a3 3 0 0 0 3 3zM6 11.500a6 6 0 0 0 12 0M12 17.500v3', send: 'M12 18.500v-13M6.500 11 12 5.500l5.500 5.500'
};
export const ICON = { play: () => icon('M8 5.500v13l10.500-6.500z'), pause: () => icon('M7 5.500h3.600v13H7zM13.400 5.500H17v13h-3.600z'), ...Object.fromEntries(Object.entries(LINES).map(([k, d]) => [k, () => icon(d, 'ln')])) };

// The same name always gets the same colour.
export function avatar(name, kind = '') {
  const w = name.trim().split(/\s+/), letters = ([...w[0]][0] ?? '?') + (w.length > 1 ? [...w.at(-1)][0] : ''); let n = 2166136261; for (const c of name) n = Math.imul(n ^ c.codePointAt(0), 16777619); n = (n ^ n >>> 13) >>> 0;
  return h('span.av.c' + n % 7 + (kind && '.' + kind), { 'aria-hidden': 'true', title: name }, letters.toUpperCase());
}

let playing = null;
// The shape of the sound itself, read from the recording once it is on screen. Until then, and if it cannot be read, the bars stay low.
const BARS = 32, shapes = new Map();
function shape(src, blob) {
  if (!shapes.has(src)) shapes.set(src, (async () => {
    const raw = blob ? await blob.arrayBuffer() : await fetch(src).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error('no sound'))), d = (await new OfflineAudioContext(1, 1, 8000).decodeAudioData(raw)).getChannelData(0), n = Math.max(1, Math.floor(d.length / BARS));
    const loud = Array.from({ length: BARS }, (_, i) => { let s = 0; for (let k = i * n; k < (i + 1) * n && k < d.length; k += 4) s += d[k] * d[k]; return Math.sqrt(s / (n / 4)); }), top = Math.max(...loud, .004); return loud.map(v => Math.max(.12, Math.min(1, (v / top) ** .7)));
  })().catch(() => null));
  return shapes.get(src);
}
const seen = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { seen.unobserve(e.target); e.target.read(); } });
export function player(src, seconds, t = { play: 'Play voice message', pause: 'Pause' }, blob) {
  const audio = new Audio(); audio.preload = 'none'; audio.src = src;
  const bars = Array.from({ length: BARS }, () => h('i')), track = h('div.wave', { 'aria-hidden': 'true' }, bars), time = h('span', {}, length(seconds)), b = h('button.play', { type: 'button', 'aria-label': t.play }, ICON.play());
  const show = () => { const on = !audio.paused; b.replaceChildren(on ? ICON.pause() : ICON.play()); b.setAttribute('aria-label', on ? t.pause : t.play); };
  b.onclick = () => { if (audio.paused) { if (playing && playing !== audio) playing.pause(); playing = audio; audio.play().catch(() => { time.textContent = '!'; show(); }); } else audio.pause(); };
  const mark = p => bars.forEach((b, i) => b.classList.toggle('on', i < p * BARS)), step = () => { if (audio.paused) return; mark(audio.currentTime / ((Number.isFinite(audio.duration) ? audio.duration : seconds) || 1)); requestAnimationFrame(step); };
  audio.onplay = () => { show(); step(); }; audio.onpause = show;
  track.read = async () => { const s = await shape(src, blob); if (s) bars.forEach((b, i) => { b.style.transitionDelay = i * 9 + 'ms'; b.style.transform = `scaleY(${s[i]})`; }); }; seen.observe(track);
  audio.ontimeupdate = () => { time.textContent = length(audio.currentTime || seconds); };
  audio.onended = () => { mark(0); time.textContent = length(seconds); show(); };
  return h('div.player', {}, b, track, time);
}

// A microphone button that turns into a small recording bar. done(blob, seconds) is called when the person finishes.
export function recorder({ text, done, fail, busy = () => {} }) {
  const MAX = 300, box = h('div.rec'), mic = h('button.round', { type: 'button', 'aria-label': text.record, title: text.record }, ICON.mic());
  let sound = null, media = null, stream = null, timer = null, startedAt = 0, keep = false, opening = false;
  const idle = () => { clearInterval(timer); sound?.close().catch(() => {}); sound = null; stream?.getTracks().forEach(t => t.stop()); stream = media = null; opening = false; box.replaceChildren(mic); box.classList.remove('on'); busy(false); };
  const stop = k => { keep = k; if (media?.state === 'recording') media.stop(); };
  mic.onclick = async () => {
    if (opening) return; opening = true;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { opening = false; return fail(text.unsupported); }
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch { opening = false; return fail(text.blocked); }
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)), parts = [];
    media = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 64000 }); keep = false;
    media.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    media.onstop = () => {
      const seconds = (performance.now() - startedAt) / 1000, kind = (media.mimeType || type || 'audio/webm').split(';')[0], k = keep; idle(); mic.focus();
      if (!k) return; if (seconds < 0.6) return fail(text.short); done(new Blob(parts, { type: kind }), seconds);
    };
    const time = h('span.time', { role: 'timer' }, '0:00'), end = h('button.btn.pri', { type: 'button', onclick: () => stop(true) }, text.finish);
    startedAt = performance.now(); media.start(1000); busy(true); box.classList.add('on');
    const bars = Array.from({ length: 26 }, () => h('i')); box.replaceChildren(h('span.dot'), time, h('div.wave.now', { 'aria-hidden': 'true' }, bars), h('span.hear', {}, text.listening), h('button.btn', { type: 'button', onclick: () => stop(false) }, text.cancel), end); end.focus();
    timer = setInterval(() => { const s = (performance.now() - startedAt) / 1000; time.textContent = length(s); if (s >= MAX) stop(true); }, 250);
    // The bars follow the voice, so you see that the microphone hears you. Recording does not depend on it.
    try {
      sound = new AudioContext(); const ear = sound.createAnalyser(), data = new Uint8Array(ear.fftSize = 512), past = Array(bars.length).fill(0); sound.createMediaStreamSource(stream).connect(ear); let next = 0; const mine = sound;
      const draw = now => { if (sound !== mine) return; requestAnimationFrame(draw); if (now < next) return; next = now + 70; ear.getByteTimeDomainData(data); let s = 0; for (const v of data) s += (v - 128) ** 2; past.push(Math.min(1, Math.sqrt(s / data.length) / 26)); past.shift(); bars.forEach((b, i) => { b.style.transform = `scaleY(${Math.max(.1, past[i])})`; }); }; requestAnimationFrame(draw);
    } catch { /* no bars, the recording goes on */ }
  };
  box.append(mic); box.cancel = () => stop(false); return box;
}

/* ---------- files ---------- */
const AUDIO = { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', webm: 'audio/webm', weba: 'audio/webm', aac: 'audio/aac', flac: 'audio/flac', amr: 'audio/amr' };      // .opus and .ogg are WhatsApp voice notes
export const ACCEPT = Object.keys(AUDIO).map(e => '.' + e).join(',') + ',.txt,audio/*,text/plain';
// Turns a chosen file into { blob, seconds } or { text }. Throws 'type', 'big', 'empty' or 'long'.
export async function readFile(file) {
  const ext = file.name.split('.').pop().toLowerCase(), type = AUDIO[ext] ?? (Object.values(AUDIO).includes(file.type) ? file.type : null);
  if (!file.size) throw new Error('empty');
  if (type) { if (file.size > 15e6) throw new Error('big'); const blob = new Blob([file], { type }); return { name: file.name, blob, seconds: await duration(blob) }; }
  if (ext !== 'txt' && file.type !== 'text/plain') throw new Error('type');
  if (file.size > 100e3) throw new Error('long');
  const b = new Uint8Array(await file.arrayBuffer()); let text;
  if (b[0] === 0xff && b[1] === 0xfe) text = new TextDecoder('utf-16le').decode(b);
  else try { text = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { text = new TextDecoder('windows-1252').decode(b); }        // older Windows files, so é and ç survive
  text = text.trim(); if (!text) throw new Error('empty'); if (text.length > 4000) throw new Error('long'); return { name: file.name, text };
}
function duration(blob) {
  return new Promise(done => {
    const a = new Audio(), url = URL.createObjectURL(blob), end = s => { clearTimeout(t); URL.revokeObjectURL(url); done(Number.isFinite(s) ? s : 0); }, t = setTimeout(() => end(0), 4000);
    a.preload = 'metadata'; a.onerror = () => end(0);
    a.onloadedmetadata = () => { if (Number.isFinite(a.duration)) return end(a.duration); a.ontimeupdate = () => end(a.duration); a.currentTime = 1e7; };      // some files only know their length after a jump to the end
    a.src = url;
  });
}
export function chooser(got) { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = ACCEPT; i.onchange = () => { if (i.files.length) got([...i.files]); }; return () => { i.value = ''; i.click(); }; }
export function dropzone(el, got) {
  const files = e => [...(e.dataTransfer?.types ?? [])].includes('Files');
  el.addEventListener('dragover', e => { if (files(e)) { e.preventDefault(); el.classList.add('drop'); } }); el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) el.classList.remove('drop'); });
  el.addEventListener('drop', e => { if (files(e)) { e.preventDefault(); el.classList.remove('drop'); if (e.dataTransfer.files.length) got([...e.dataTransfer.files]); } });
}

// Live updates. Calls back(true) after a dropped connection returns, so the page can catch up.
export function live(path, got, up) {
  // A host ends long connections now and then, and is away for a moment at each update. The browser gives up after an error page, so this starts again by itself.
  let s, again, late, wait = 2000;
  const open = () => {
    s = new EventSource('/api/' + path); s.onmessage = e => got(JSON.parse(e.data));
    s.onopen = () => { wait = 2000; clearTimeout(late); late = null; up(true); };
    s.onerror = () => { up('gap'); late ??= setTimeout(() => up(false), 6000); if (s.readyState === 2) { clearTimeout(again); again = setTimeout(open, wait); wait = Math.min(wait * 2, 20000); } };      // a short gap is not worth a warning
  };
  open(); return { close: () => { clearTimeout(again); clearTimeout(late); s.close(); } };
}
// Keeps a message list at its newest message, also when the writing box below it grows, unless the person scrolled up to read.
export function follow(log) {
  let at = true; const down = () => { log.scrollTop = log.scrollHeight; };
  log.addEventListener('scroll', () => { at = log.scrollHeight - log.scrollTop - log.clientHeight < 60; });
  new ResizeObserver(() => { if (at) down(); }).observe(log); new MutationObserver(() => { if (at) down(); }).observe(log, { childList: true });
  return { down: () => { at = true; down(); } };
}
export const clock = ts => new Date(ts).toLocaleTimeString(document.documentElement.lang === 'fr' ? 'fr' : [], { hour: 'numeric', minute: '2-digit' });
export const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();
export const dayName = (ts, t = { today: 'Today', yesterday: 'Yesterday' }, lang = []) => sameDay(ts, Date.now()) ? t.today : sameDay(ts, Date.now() - 864e5) ? t.yesterday : new Date(ts).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long' });
export const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const grow = t => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 190) + 'px'; };
