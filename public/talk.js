// What the team and the clients share in the project area: writing, comments with replies, files, and small choices.
import { h, api, nonce, avatar, clock, sameDay, dropzone, calm, grow, ICON } from './shared.js';
import { app, toast, failed, pop, dialog, shutButton, localDay } from './ui.js';
import { side, lang, locale, t as words, L, explain, otherLang } from './lang.js';
import { spot, slide } from './motion.js';

// Who is looking.
export const ctx = { side, t: words, lang: locale, by: () => '', fail: failed };
export const RISKS = ['low', 'moderate', 'high', 'critical', 'blocking'], ANSWERS = ['open', 'review', 'answered', 'done'];
const isTeam = () => ctx.side === 'team', path = p => `${ctx.side}/${p}` + (isTeam() ? '' : (p.includes('?') ? '&' : '?') + 'lang=' + lang);
export const call = (p, body) => api(path(p), body);
export const attempt = fn => async e => { e?.preventDefault?.(); try { return await fn(e); } catch (x) { ctx.fail(x); } };

/* ---------- small things ---------- */
export const day = (d, long) => d === localDay() ? ctx.t.today : d === localDay(1) ? ctx.t.tomorrow : d === localDay(-1) ? ctx.t.yesterday : new Date(d + 'T12:00').toLocaleDateString(ctx.lang, { day: 'numeric', month: long ? 'long' : 'short', ...(d.slice(0, 4) !== localDay().slice(0, 4) && { year: 'numeric' }) });
export function when(ts) {
  const d = new Date(ts), text = Date.now() - ts < 6e4 ? ctx.t.now : sameDay(ts, Date.now()) ? clock(ts) : sameDay(ts, Date.now() - 864e5) ? `${ctx.t.yesterday}, ${clock(ts)}` : `${d.toLocaleDateString(ctx.lang, { day: 'numeric', month: 'short' })}, ${clock(ts)}`;
  return h('time', { datetime: d.toISOString(), title: d.toLocaleString(ctx.lang, { dateStyle: 'full', timeStyle: 'short' }) }, text);
}
export const size = n => n < 1000 ? `${n} ${ctx.t.units[0]}` : n < 1e6 ? `${Math.round(n / 1000)} ${ctx.t.units[1]}` : `${(n / 1e6).toLocaleString(ctx.lang, { maximumFractionDigits: 1 })} ${ctx.t.units[2]}`;
export const due = (d, open) => d && h('span.due' + (open && d < localDay() ? '.late' : open && d <= localDay(1) ? '.soon' : ''), { title: open && d < localDay() ? ctx.t.overdue : ctx.t.due }, ICON.calendar(), day(d));
export const flag = p => h('span.flag.p' + p, {}, ICON.flag(), ctx.t.priorities[p]);
export const risk = r => h('span.risk.r-' + r, {}, h('i'), ctx.t.risks[r]);
export const answered = s => h('span.ans.a-' + s, {}, ctx.t.answers[s]);
export const count = (icon, n, label) => n > 0 && h('span.count', { title: label, 'aria-label': `${label}: ${n}` }, icon(), n);
// Moves only what has to move, so something half written keeps its cursor.
export function sync(box, nodes) { let at = box.firstChild; for (const n of nodes.flat().filter(Boolean)) if (n === at) at = at.nextSibling; else box.insertBefore(n, at); while (at) { const next = at.nextSibling; at.remove(); at = next; } }
// Text as people typed it, with web addresses you can press.
export function prose(text) { const out = []; let at = 0; for (const m of text.matchAll(/https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]}'’»]/g)) { out.push(text.slice(at, m.index), h('a', { href: m[0], target: '_blank', rel: 'noreferrer noopener' }, m[0])); at = m.index + m[0].length; } return [...out, text.slice(at)]; }
// A choice next to a button: [{ text, icon, on, cls, pick }]
export function menu(anchor, list, title) {
  const p = pop(anchor, [title && h('div.lab', {}, title), h('div.rows', { role: 'menu' }, list.filter(Boolean).map(o => h('button.row' + (o.cls ? '.' + o.cls : ''), { type: 'button', role: 'menuitem', 'aria-current': o.on && 'true', onclick: () => { p.hidePopover(); o.pick(); } }, o.icon, h('b', {}, o.text), o.on && ICON.check())))]);
  if (!p) return null; p.classList.add('menu'); p.addEventListener('keydown', e => { const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!step) return; e.preventDefault(); const all = [...p.querySelectorAll('.row')]; all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus(); }); p.querySelector('[aria-current], .row')?.focus({ focusVisible: false }); return p;
}
// Shows the reader's language first. The original is one press away.
export function reading(body, tr, tag = 'div.prose') {
  const t = ctx.t, box = h('div.reading'); let own = false;
  const draw = () => box.replaceChildren(h(tag, { dir: 'auto' }, prose(tr && !own ? tr : body)), ...(tr ? [h('div.trnote', {}, ICON.globe(), own ? 'Original' : t.auto, h('button.swap', { type: 'button', onclick: () => { own = !own; draw(); } }, own ? t.translated : t.original))] : tr === null ? [h('small.pending', {}, t.waiting)] : [])); draw(); return box;
}

/* ---------- files ---------- */
export function upload(file, where, progress = () => {}) {
  return new Promise((done, no) => {
    if (file.size > 25e6) return no(Object.assign(new Error(ctx.t.tooBig), { own: true })); const x = new XMLHttpRequest(); x.open('POST', '/api/' + path(`file?${where}&name=${encodeURIComponent(file.name || 'image.png')}`)); x.setRequestHeader('X-Chat', '1'); x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = e => e.lengthComputable && progress(e.loaded / e.total); x.onerror = () => no(new Error(explain({ message: 'No connection. Check your internet and try again.' })));
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch { /* not ours */ } x.status === 200 ? done(d) : no(Object.assign(new Error(d.error || L('Something went wrong. Try again.', 'Une erreur est survenue. Réessayez.')), { status: x.status })); }; x.send(file);
  });
}
export function choose(got) { const i = h('input', { type: 'file', multiple: true }); i.onchange = () => { if (i.files.length) got([...i.files]); }; i.click(); }
const url = (f, save) => `/api/file/${f.key}` + (save ? '?save=1' : ''), KINDS = { pdf: 'pdf', doc: 'word', docx: 'word', odt: 'word', rtf: 'word', txt: 'word', md: 'word', xls: 'xls', xlsx: 'xls', ods: 'xls', csv: 'xls', ppt: 'ppt', pptx: 'ppt', key: 'ppt', zip: 'zip', rar: 'zip', '7z': 'zip' };
const ext = f => /\.([a-z0-9]{1,5})$/i.exec(f.name)?.[1].toLowerCase() ?? '', type = f => f.mime.split('/')[0], looks = f => ['image', 'video', 'audio'].includes(type(f));
export const face = f => type(f) === 'image' ? h('img', { src: url(f), alt: '', loading: 'lazy', draggable: 'false' }) : h('span.doc.' + (KINDS[ext(f)] ?? type(f)), {}, (ext(f) || 'file').slice(0, 4).toUpperCase());
export function look(f, all = [f]) {
  if (!looks(f)) return f.mime === 'application/pdf' ? window.open(url(f), '_blank', 'noopener') : h('a', { href: url(f, true), download: f.name }).click();
  const list = all.filter(looks); let at = list.findIndex(x => x.id === f.id); const stage = h('div.stage-view'), name = h('b'), info = h('small'), get = h('a.ic', { 'aria-label': ctx.t.download, title: ctx.t.download }, ICON.download());
  const go = n => { at = (n + list.length) % list.length; const x = list[at]; name.textContent = x.name; info.textContent = [x.by, size(x.size), list.length > 1 && `${at + 1} / ${list.length}`].filter(Boolean).join(' · '); get.href = url(x, true); stage.replaceChildren(type(x) === 'image' ? h('img', { src: url(x), alt: x.name }) : h(type(x), { src: url(x), controls: true, autoplay: true })); };
  const d = dialog('viewer', f.name, [h('div.top', {}, h('div.name', {}, name, info), get, shutButton(() => d.shut())), h('div.look', {}, list.length > 1 && h('button.ic.side-l', { type: 'button', 'aria-label': ctx.t.before, onclick: () => go(at - 1) }, ICON.back()), stage, list.length > 1 && h('button.ic.side-r', { type: 'button', 'aria-label': ctx.t.after, onclick: () => go(at + 1) }, ICON.back()))]);
  d.addEventListener('keydown', e => { if (list.length > 1 && e.key === 'ArrowLeft') go(at - 1); if (list.length > 1 && e.key === 'ArrowRight') go(at + 1); }); stage.onclick = e => { if (e.target === stage) d.shut(); }; go(at);
}
// Files as tiles. On the team's side each can be renamed, hidden from the client, or deleted.
export function tiles(files, { changed = () => {}, from, share } = {}) {
  const t = ctx.t; return h('div.tiles', {}, files.map(f => {
    const more = (f.mine || isTeam()) && h('button.ic', { type: 'button', 'aria-label': `${t.more}: ${f.name}`, title: t.more, 'aria-expanded': 'false', onclick: () => menu(more, [{ text: t.download, icon: ICON.download(), pick: () => h('a', { href: url(f, true), download: f.name }).click() }, isTeam() && share && { text: f.inner ? 'Show to the team' : 'Hide from the team', icon: f.inner ? ICON.eye() : ICON.lock(), pick: attempt(async () => { await call('file/save', { id: f.id, inner: !f.inner }); changed(); }) },
      { text: t.remove, icon: ICON.trash(), cls: 'bad', pick: attempt(async () => { await call('file/save', { id: f.id, gone: true }); changed(); toast(t.fileGone, attempt(async () => { await call('file/save', { id: f.id, gone: false }); changed(); }), t.undo); }) }]) }, ICON.dots());
    return h('div.tile', {}, h('button.face', { type: 'button', 'aria-label': `${t.open}: ${f.name}`, onclick: () => look(f, files) }, face(f)), h('div.cap', {}, h('div', {}, h('b', { title: f.name, dir: 'auto' }, f.name), h('small', {}, [size(f.size), from ? f.from || f.by : f.by].filter(Boolean).join(' · '))), isTeam() && share && f.inner && h('span.only', { title: 'Only project managers see this file' }, ICON.lock()), more));
  }));
}
// A place that takes files by drop or by choosing, and shows how far each one is.
export function inlet(where, done, slim) {
  const t = ctx.t, rows = h('div.picked'), take = files => files.forEach(f => {
    const bar = h('i'), state = h('small', {}, t.uploading), row = h('div.up', {}, h('b', {}, f.name), state, h('span.meter', {}, bar)); rows.append(row);
    const go = () => { row.classList.remove('bad'); state.textContent = t.uploading; upload(f, where(), p => { bar.style.width = p * 100 + '%'; }).then(x => { row.remove(); done(x); }).catch(e => { row.classList.add('bad'); state.replaceChildren(e.own ? e.message : t.failedFile, ' ', !e.own && h('button.link', { type: 'button', onclick: go }, t.again), h('button.link', { type: 'button', onclick: () => row.remove() }, t.cancel)); }); }; go();
  });
  const node = h('div.inlet' + (slim ? '.slim' : ''), {}, h('button', { type: 'button', onclick: () => choose(take) }, ICON.clip(), h('span', {}, t.drop), h('small', {}, t.dropHint)), rows); node.take = take; return node;
}

/* ---------- writing ---------- */
const drafts = new Map();
// where: what files belong to while they wait. inner: whether the team may choose who reads it, and how that is worded.
export function writer({ key, where, placeholder, button, send, inner, enter = true, cancel, above, after, files: canFiles = true }) {
  const t = ctx.t, picked = h('div.picked'), files = new Map(), old = drafts.get(key) ?? { text: '', secret: false }; let id = nonce(), busy = false, secret = !!inner && old.secret;
  const box = h('textarea', { rows: 1, maxlength: 8000, dir: 'auto', value: old.text, oninput: () => { grow(box); keep(); }, onpaste: e => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length && canFiles) { e.preventDefault(); take(f); } }, onkeydown: e => { if (e.key === 'Enter' && !e.isComposing && ((enter && !e.shiftKey && matchMedia('(hover: hover)').matches) || e.ctrlKey || e.metaKey)) { e.preventDefault(); go(); } if (e.key === 'Escape' && cancel) { e.stopPropagation(); e.preventDefault(); cancel(); } } });
  const keep = () => { box.value || secret ? drafts.set(key, { text: box.value, secret }) : drafts.delete(key); }, b = h('button.btn.pri', { type: 'button', onclick: () => go() });
  const take = list => list.forEach(f => { const bar = h('i'), chip = h('div.up', {}, h('b', {}, f.name), h('button.ic', { type: 'button', 'aria-label': `${t.remove}: ${f.name}`, onclick: () => { files.delete(chip); chip.remove(); } }, ICON.x()), h('span.meter', {}, bar)); picked.append(chip);
    files.set(chip, upload(f, where + '&hold=1', p => { bar.style.width = p * 100 + '%'; }).then(x => { chip.classList.add('ok'); return x.id; }).catch(e => { files.delete(chip); chip.remove(); ctx.fail(e); return null; })); });
  const who = inner && h('div.seg.who-reads', { role: 'group', 'aria-label': 'Who can read this' }, [[false, inner.open, ICON.eye], [true, 'Managers only', ICON.lock]].map(([v, text, icon]) => h('button', { type: 'button', onclick: () => { secret = v; keep(); draw(); box.focus(); } }, icon(), text)));
  const draw = () => { node.classList.toggle('secret', secret); box.placeholder = secret ? 'Write a note for the project managers' : placeholder; box.setAttribute('aria-label', box.placeholder); b.textContent = busy ? t.sending : secret ? 'Save note' : button; if (who) { const was = spot(who); [...who.children].forEach((x, n) => x.setAttribute('aria-pressed', String(!!n === secret))); slide(who, was); } };
  async function go() {
    if (busy) return; if (!box.value.trim() && !files.size) return box.focus(); busy = true; b.disabled = true; draw();
    try { const ids = (await Promise.all(files.values())).filter(Boolean); if (!box.value.trim() && !ids.length) return; await send({ body: box.value.trim(), files: ids, nonce: id, ...(secret && { inner: true }) }); id = nonce(); box.value = ''; files.clear(); picked.replaceChildren(); drafts.delete(key); secret = false; grow(box); }
    catch (e) { ctx.fail(e); } finally { busy = false; b.disabled = false; draw(); }
  }
  const node = h('div.writer', {}, who, above, box, picked, h('div.line', {}, canFiles && h('button.ic', { type: 'button', 'aria-label': t.attach, title: t.attach, onclick: () => choose(take) }, ICON.clip()), after, h('span.gap'), cancel && h('button.btn', { type: 'button', onclick: cancel }, t.cancel), b));
  node.focusBox = () => { grow(box); box.focus(); }; node.take = take; node.box = box; node.relabel = o => { placeholder = o.placeholder ?? placeholder; button = o.button ?? button; draw(); }; if (canFiles) dropzone(node, take); draw(); requestAnimationFrame(() => grow(box)); return node;
}

/* ---------- comments with replies ---------- */
// kind is 'ticket' or 'topic'. options: people() for assigning, answer for questions, inner() says whether the team may choose who reads a comment.
export function talk({ kind, id, changed, placeholder, button, inner, people, onAnswer }) {
  const t = ctx.t, list = h('div.comments'), nodes = new Map(), replies = new Map(), editing = new Set(); let data = null, had = Infinity, first = true;
  const main = writer({ key: kind + id, where: `${kind}=${id}`, placeholder, button, inner, send: async m => { await call('comment', { [kind]: id, ...m }); await changed(true); list.parentElement?.scrollTo({ top: 1e9, behavior: calm() ? 'auto' : 'smooth' }); } });
  const draw1 = (c, reply) => {
    if (c.gone) return h('div.cm.gone', {}, h('p', {}, t.gone)); const isFresh = !c.mine && c.ts > had, answer = data.answer === c.id; let node;
    const save = patch => attempt(async () => { await call('comment/save', { id: c.id, ...patch }); await changed(); }), startReply = () => { const p = c.parent ?? c.id; if (!replies.has(p)) replies.set(p, writer({ key: `${kind}${id}:${p}`, where: `${kind}=${id}`, placeholder: c.inner ? 'Reply to the project managers' : t.reply, button: t.reply, cancel: () => { replies.delete(p); draw(data); }, send: async m => { await call('comment', { [kind]: id, parent: p, ...m }); replies.delete(p); await changed(true); } })); draw(data); replies.get(p).focusBox(); };
    const more = (c.mine || people) && h('button.ic', { type: 'button', 'aria-label': t.more, title: t.more, 'aria-expanded': 'false', onclick: () => menu(more, [people && { text: c.owner ? L('Assign to someone else', 'Confier à quelqu’un d’autre') : L('Assign to someone', 'Confier à quelqu’un'), icon: ICON.user(), pick: () => setTimeout(() => menu(more, [...people().map(p => ({ text: p, icon: avatar(p, 's'), on: c.owner === p, pick: save({ owner: p }) })), c.owner && { text: t.nobody, icon: ICON.x(), pick: save({ owner: '' }) }], L('Who should handle this?', 'Qui doit s’en occuper ?')), 260) },
      c.mine && { text: t.edit, icon: ICON.pen(), pick: edit }, c.mine && { text: t.remove, icon: ICON.trash(), cls: 'bad', pick: attempt(async () => { await call('comment/save', { id: c.id, gone: true }); await changed(); toast(t.deleted, attempt(async () => { await call('comment/save', { id: c.id, gone: false }); await changed(); }), t.undo); }) }]) }, ICON.dots());
    const edit = () => { const box = h('textarea', { value: c.body, maxlength: 8000, dir: 'auto', 'aria-label': t.edit, oninput: () => grow(box) }), stop = () => { editing.delete(c.id); nodes.delete(c.id); draw(data); }; editing.add(c.id); node.querySelector('.reading')?.replaceChildren(box, h('div.line', {}, h('button.btn.pri', { type: 'button', onclick: attempt(async () => { if (!box.value.trim()) return; await call('comment/save', { id: c.id, body: box.value }); editing.delete(c.id); nodes.delete(c.id); await changed(); }) }, t.save), h('button.btn', { type: 'button', onclick: stop }, t.cancel))); grow(box); box.focus(); };
    return node = h('div.cm.' + (c.tr || c.tr === null ? otherLang(lang) : lang) + (c.inner ? '.inner' : '') + (reply ? '.reply' : '') + (isFresh ? '.unseen' : '') + (answer ? '.answer' : ''), {}, avatar(c.name || t.us), h('div.what', {},
      h('header', {}, h('b', {}, c.name || t.us), isTeam() && c.side === 'client' && h('span.tag', {}, t.client), c.inner && h('span.tag.lock', {}, ICON.lock(), t.innerTag), answer && h('span.tag.good', {}, ICON.check(), t.theAnswer), when(c.ts), c.edited && h('small', {}, t.edited), isFresh && h('i.newdot', { title: t.fresh }), h('span.gap'), more),
      c.body ? reading(c.body, c.tr) : h('div.reading'), c.files?.length > 0 && h('div.clips', {}, c.files.map(f => h('button.clip' + (f.mime.startsWith('image/') ? '.pic' : ''), { type: 'button', title: f.name, onclick: () => look(f, c.files) }, face(f), !f.mime.startsWith('image/') && h('span', {}, h('b', {}, f.name), h('small', {}, size(f.size)))))),
      c.owner && h('button.give' + (c.done ? '.ok' : ''), { type: 'button', title: c.done ? L('Mark as open', 'Marquer comme à faire') : L('Mark as done', 'Marquer comme fait'), onclick: save({ done: !c.done }) }, h('span.tick', {}, ICON.check()), c.done ? L(`Done by ${c.owner}`, `Fait par ${c.owner}`) : L(`For ${c.owner}`, `Pour ${c.owner}`)),
      h('footer', {}, h('button.link', { type: 'button', onclick: startReply }, t.reply), onAnswer && !c.inner && h('button.link', { type: 'button', onclick: () => onAnswer(answer ? null : c.id) }, answer ? t.notAnswer : t.isAnswer))));
  };
  const keep = (c, reply) => { const sig = JSON.stringify([c, data.answer === c.id, c.ts > had]), old = nodes.get(c.id); if (old && (old.sig === sig || editing.has(c.id))) return old.node; const node = draw1(c, reply); if (!old && !first) node.classList.add('fresh'); nodes.set(c.id, { node, sig }); return node; };
  const blank = h('div.quiet', {}, ICON.comment(), h('b', {}, kind === 'topic' ? t.noReplies : t.noTalk), kind === 'ticket' && h('p', {}, t.noTalkText));
  function draw(d, since) { data = d; if (since !== undefined) had = since; const top = d.talk.filter(c => !c.parent), out = []; for (const c of top) { out.push(keep(c)); for (const r of d.talk.filter(x => x.parent === c.id)) out.push(keep(r, true)); const w = replies.get(c.id); if (w) { w.classList.add('reply'); out.push(w); } } sync(list, out.length ? out : [blank]); first = false; }
  return { list, writer: main, draw };
}
export const history = (d, t = ctx.t) => h('ul.acts', {}, [...d.activity].reverse().map(a => h('li', {}, avatar(a.name || t.us, 's'), h('p', {}, h('b', {}, a.name || t.us), ' ', t.did[a.kind]?.(a.a, a.b, t, x => day(x, true)) ?? '', when(a.ts)))));
// Tabs that look and behave the same everywhere: [[id, text, badge]]
export function tabs(list, pick, label) { const bar = h('div.vtabs', { role: 'tablist', 'aria-label': label }); bar.draw = (on, l = list) => { const was = spot(bar), focus = bar.contains(document.activeElement); sync(bar, l.map(([id, text, n, icon]) => { const old = bar.querySelector(`[data-id="${id}"]`), sig = text + n; let b = old; if (!b || b.sig !== sig) { b = h('button', { type: 'button', role: 'tab', 'data-id': id, onclick: () => pick(id) }, icon?.(), h('span', {}, text), n > 0 && h('i.badge', {}, n)); b.sig = sig; } b.setAttribute('aria-selected', String(id === on)); b.tabIndex = id === on ? 0 : -1; return b; })); slide(bar, was); if (focus) bar.querySelector('[aria-selected=true]')?.focus(); };
  bar.onkeydown = e => { const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!step) return; const all = [...bar.children], next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length]; next.click(); bar.querySelector(`[data-id="${next.dataset.id}"]`)?.focus(); }; return bar; }
