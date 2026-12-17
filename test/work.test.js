import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../lib/store.js';
import { createApp } from '../lib/app.js';

delete process.env.ELEVENLABS_API_KEY; delete process.env.ANTHROPIC_API_KEY; delete process.env.GROQ_API_KEY;
const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (fn, ms = 3000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + fn); await wait(10); } };
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(60, 1)]), PDF = Buffer.from('%PDF-1.4 something');

let n = 0;
async function setup(t, { answer = q => ({ texts: q.texts.map(x => `[${q.to}] ${x}`) }), keys = { groq: 'k' } } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'work-')), store = new Store(dir), errors = [], calls = [], x = { store, errors, calls, answer, dir }; store.saveKeys(keys);
  const ask = async q => { const u = JSON.parse(q.user); calls.push(u); const a = await x.answer(u, calls.length); return typeof a === 'string' ? a : JSON.stringify(a); };
  const make = () => createApp({ store, password: 'longenough', log: e => errors.push(e), translatePause: 5, makeLanguage: k => ({ claude: null, groq: k.groq ? { ask, onBackup: false } : null, translate: async ({ text }) => ({ language: 'none', text, english: '', french: '', doubts: [] }) }) });
  let app = make(); await new Promise(r => app.listen(0, '127.0.0.1', r)); const base = () => `http://127.0.0.1:${app.address().port}/api/`;
  const person = () => { let cookie = ''; const p = async (path, body, headers = {}) => {
    if (path === 'enter/new' && x.owned) { const r = await x.team('team/account', body); return r.status === 200 ? p('enter', { email: body.email, password: body.password }) : r; }       // the owner makes the accounts
    const bin = Buffer.isBuffer(body), r = await fetch(base() + path, { method: body ? 'POST' : 'GET', headers: { 'X-Chat': '1', cookie, ...(body && { 'Content-Type': bin ? 'application/octet-stream' : 'application/json' }), ...headers }, body: body && (bin ? body : JSON.stringify(body)) });
    const set = r.headers.getSetCookie(); if (set.length) cookie = set.map(c => c.split(';')[0]).filter(c => !c.endsWith('=')).join('; '); const raw = Buffer.from(await r.arrayBuffer()); let data = raw; try { data = JSON.parse(raw); } catch { /* a file */ } return { status: r.status, data, headers: r.headers, raw };
  }; p.ok = async (...a) => { const r = await p(...a); assert.equal(r.status, 200, a[0] + ' ' + JSON.stringify(r.data)); return r.data; };
    p.listen = async side => { const c = new AbortController(), got = []; t.after(() => c.abort()); const r = await fetch(`${base()}${side}/events`, { headers: { cookie }, signal: c.signal }); (async () => { let s = ''; for await (const b of r.body) { s += Buffer.from(b).toString(); let n; while ((n = s.indexOf('\n\n')) >= 0) { const l = s.slice(0, n); s = s.slice(n + 2); if (l.startsWith('data: ')) got.push(JSON.parse(l.slice(6))); } } })().catch(() => {}); await wait(20); return got; };
    return p; };
  x.person = person; x.team = person(); await x.team.ok('enter/new', { name: 'Sam Reed', email: 'sam@example.com', password: 'longenough' }); await x.team.ok('enter/own', {}); x.owned = true; x.join = async name => { const p = person(); p.email = `p${++n}@example.com`; await p.ok('enter/new', { name, email: p.email, password: 'longenough' }); p.id = (await x.team.ok('team/state')).chats.find(c => c.name === name).id; return p; };
  x.amelie = await x.join('Amélie'); x.paul = await x.join('Paul'); x.project = await x.team.ok('team/project', { name: 'Kitchen', chat: x.amelie.id, color: 2 });
  x.ticket = (more = {}) => x.team.ok('team/ticket', { title: 'Order the handles', project: x.project.id, shared: true, ...more });
  x.restart = async () => { await app.stop(); app = make(); await new Promise(r => app.listen(0, '127.0.0.1', r)); };
  t.after(async () => { await app.stop(); await wait(30); store.close(); rmSync(dir, { recursive: true, force: true }); assert.deepEqual(errors, []); }); return x;
}
const titles = w => w.tickets.map(t => t.title).sort();

test('clients see their own projects in full, except what is marked team only, and nobody else’s', async t => {
  const x = await setup(t), open = await x.ticket(), hidden = await x.ticket({ title: 'Our margin', shared: false });
  const mine = await x.amelie.ok('client/work'); assert.deepEqual(titles(mine), ['Order the handles']); assert.deepEqual(mine.projects.map(p => p.name), ['Kitchen']);
  assert.equal(mine.projects[0].chat, x.project.chat); assert.ok('details' in mine.tickets[0] && 'tags' in mine.tickets[0] && !('shared' in mine.tickets[0]));
  assert.equal((await x.team.ok('team/ticket', { title: 'By default', project: x.project.id })).shared, true); await x.team.ok('team/ticket/save', { id: (await x.team.ok('team/work')).tickets.find(k => k.title === 'By default').id, gone: true });
  const his = await x.paul.ok('client/work'); assert.deepEqual([his.projects, his.tickets, his.topics], [[], [], []]);
  for (const p of [`client/ticket?id=${hidden.id}`, 'client/ticket?id=999']) assert.equal((await x.amelie(p)).status, 404);
  assert.equal((await x.paul(`client/ticket?id=${open.id}`)).status, 404); assert.equal((await x.paul(`client/files?project=${x.project.id}`)).status, 404);
  assert.equal((await x.paul('client/comment', { ticket: open.id, body: 'Bonjour' })).status, 404); assert.equal((await x.paul('client/topic', { project: x.project.id, body: 'Bonjour ?' })).status, 404); assert.equal((await x.paul('client/ticket', { project: x.project.id, title: 'x' })).status, 404);
  assert.equal((await x.person()('client/work')).status, 401); assert.equal((await x.amelie('team/work')).status, 401);
  await x.team.ok('team/ticket/save', { id: open.id, shared: false }); assert.deepEqual((await x.amelie.ok('client/work')).tickets, []);
});

test('comments go both ways with replies, names and translations, and internal ones stay inside', async t => {
  const x = await setup(t), k = await x.ticket(); await x.team.ok('team/comment', { ticket: k.id, body: 'Which colour would you like?' });
  await x.team.ok('team/comment', { ticket: k.id, body: 'He always pays late', inner: true });
  let c = await until(async () => { const d = await x.amelie.ok(`client/ticket?id=${k.id}&lang=fr`); return d.talk[0].tr && d.titleTr && d; }); assert.equal(c.talk.length, 1); assert.equal(c.comments, 1); assert.equal(c.talk[0].name, 'Sam Reed'); assert.equal(c.talk[0].tr, '[French] Which colour would you like?'); assert.equal(c.titleTr, '[French] Order the handles');
  assert.ok(!('inner' in c.talk[0]) && 'owner' in c.talk[0]);
  await x.amelie.ok('client/comment', { ticket: k.id, parent: c.talk[0].id, body: 'Laiton brossé' });
  let d = await until(async () => { const d = await x.team.ok(`team/ticket?id=${k.id}`); return d.talk[2]?.tr && d; }); assert.deepEqual([d.talk[2].name, d.talk[2].body, d.talk[2].tr, d.talk[2].parent, d.talk[2].side], ['Amélie', 'Laiton brossé', '[English] Laiton brossé', c.talk[0].id, 'client']); assert.equal(d.talk[1].inner, true); assert.equal(d.talk[1].tr, '');
  assert.ok(!x.calls.some(q => q.texts.includes('He always pays late')), 'internal comments are never sent to a translator');
  // a reply under an internal comment is internal too, and clients cannot reply to one
  await x.team.ok('team/comment', { ticket: k.id, parent: d.talk[1].id, body: 'True' }); assert.equal((await x.amelie('client/comment', { ticket: k.id, parent: d.talk[1].id, body: 'Quoi ?' })).status, 404); assert.equal((await x.amelie.ok(`client/ticket?id=${k.id}`)).talk.length, 2);
  // only your own comments
  assert.equal((await x.amelie('client/comment/save', { id: c.talk[0].id, body: 'x' })).status, 403); assert.equal((await x.team('team/comment/save', { id: d.talk[2].id, gone: true })).status, 403); assert.equal((await x.amelie('client/comment/save', { id: d.talk[1].id, gone: true })).status, 404);
  await x.amelie.ok('client/comment/save', { id: d.talk[2].id, body: 'Laiton mat' }); await x.team.ok('team/comment/save', { id: d.talk[0].id, gone: true });
  c = await x.amelie.ok(`client/ticket?id=${k.id}`); assert.deepEqual(c.talk.map(m => [!!m.gone, m.body, !!m.edited]), [[true, undefined, false], [false, 'Laiton mat', true]]);
});

test('sending the same comment twice keeps one, and comments can be assigned and resolved', async t => {
  const x = await setup(t), k = await x.ticket(), nonce = 'abcdefgh12345678'; await x.team.ok('team/comment', { ticket: k.id, body: 'Call them', nonce, owner: 'Lina' }); await x.team.ok('team/comment', { ticket: k.id, body: 'Call them', nonce });
  let d = await x.team.ok(`team/ticket?id=${k.id}`); assert.equal(d.talk.length, 1); assert.equal(d.talk[0].owner, 'Lina'); await x.team.ok('team/comment/save', { id: d.talk[0].id, done: true }); d = await x.team.ok(`team/ticket?id=${k.id}`); assert.equal(d.talk[0].done, true);
  assert.equal((await x.team('team/comment', { ticket: k.id, body: '  ' })).status, 400);
});

test('what was written before sharing, or for another client, is never shown', async t => {
  const x = await setup(t), k = await x.ticket({ shared: false }); await x.team.ok('team/comment', { ticket: k.id, body: 'Old internal remark' }); await x.team.ok(`team/file?ticket=${k.id}&name=cost.pdf`, PDF);
  await x.team.ok('team/ticket/save', { id: k.id, shared: true }); let c = await x.amelie.ok(`client/ticket?id=${k.id}`); assert.deepEqual([c.talk, c.files, c.files.length], [[], [], 0]);
  const f = (await x.team.ok(`team/ticket?id=${k.id}`)).files[0]; assert.equal((await x.amelie(`file/${f.key}`)).status, 404); await x.team.ok('team/file/save', { id: f.id, inner: false }); assert.equal((await x.amelie.ok(`client/ticket?id=${k.id}`)).files.length, 1); assert.equal((await x.amelie(`file/${f.key}`)).status, 200);
  await x.team.ok('team/comment', { ticket: k.id, body: 'For Amélie' }); const other = await x.team.ok('team/project', { name: 'Paul’s house', chat: x.paul.id });
  const moved = await x.team.ok('team/ticket/save', { id: k.id, project: other.id }); assert.equal(moved.shared, false); assert.equal(moved.chat, other.chat); assert.equal((await x.amelie(`client/ticket?id=${k.id}`)).status, 404);
  await x.team.ok('team/ticket/save', { id: k.id, shared: true }); c = await x.paul.ok(`client/ticket?id=${k.id}`); assert.deepEqual([c.talk, c.files], [[], []]); assert.equal((await x.paul(`file/${f.key}`)).status, 404); assert.equal((await x.amelie(`file/${f.key}`)).status, 404);
  assert.equal((await x.team('team/project/save', { id: other.id, chat: x.amelie.id })).status, 400, 'a project keeps its client');
});

test('a project is between the managers until someone is added', async t => {
  const x = await setup(t), p = await x.team.ok('team/project', { name: 'Draft' }), k = await x.ticket({ project: p.id, shared: true }); assert.equal(k.shared, false); await x.team.ok('team/topic', { project: p.id, body: 'Can we afford this?', ticket: k.id, risk: 'critical' }); await x.team.ok(`team/file?project=${p.id}&name=plan.pdf`, PDF); await x.team.ok('team/comment', { ticket: k.id, body: 'ours' }); await x.team.ok(`team/file?ticket=${k.id}&name=margin.pdf`, PDF);
  await x.team.ok('team/project/add', { id: p.id, person: x.paul.id }); const w = await x.paul.ok('client/work'); assert.deepEqual([w.projects.length, titles(w), w.tickets[0].blocked, w.topics], [1, ['Order the handles'], 0, []]); assert.deepEqual(await x.paul.ok(`client/files?project=${p.id}`), []);
  const d = await x.paul.ok(`client/ticket?id=${k.id}`); assert.deepEqual([d.talk, d.files, d.activity.map(a => a.kind)], [[], [], ['created']]);
  // Everyone leaves, and someone new comes: what was hidden meanwhile stays hidden.
  await x.team.ok('team/ticket/save', { id: k.id, shared: false }); await x.paul.ok('client/project/remove', { id: p.id }); const late = await x.ticket({ project: p.id, title: 'Late' }); assert.equal(late.shared, false); await x.team.ok('team/project/add', { id: p.id, person: x.amelie.id }); assert.deepEqual(titles(await x.amelie.ok('client/work')), []);
});

test('files: kinds, names, parts, limits, and what may open in a browser', async t => {
  const x = await setup(t), k = await x.ticket(), up = (who, side, name, body) => who(`${side}/file?ticket=${k.id}&name=${encodeURIComponent(name)}`, body);
  const png = (await up(x.team, 'team', 'Plan étage.png', PNG)).data, html = (await up(x.amelie, 'client', '../../evil.html', Buffer.from('<script>alert(1)</script>'))).data, fake = (await up(x.amelie, 'client', 'photo.png', Buffer.from('<svg onload=alert(1)>'))).data;
  assert.equal(png.mime, 'image/png'); assert.equal(html.mime, 'application/octet-stream'); assert.equal(fake.mime, 'application/octet-stream'); assert.doesNotMatch(html.name, /[/\\]/);
  let r = await x.amelie(`file/${png.key}`); assert.equal(r.status, 200); assert.ok(r.raw.equals(PNG)); assert.match(r.headers.get('content-disposition'), /^inline; filename="Plan _tage\.png"; filename\*=UTF-8''Plan%20%C3%A9tage\.png$/);
  r = await x.team(`file/${html.key}`); assert.match(r.headers.get('content-disposition'), /^attachment/); assert.match(r.headers.get('content-security-policy'), /sandbox/); assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  r = await x.amelie(`file/${png.key}`, undefined, { Range: 'bytes=0-7' }); assert.equal(r.status, 206); assert.equal(r.raw.length, 8); assert.equal((await x.paul(`file/${png.key}`)).status, 404); assert.equal((await x.person()(`file/${png.key}`)).status, 404); assert.equal((await x.team('file/..%2Fchat.db')).status, 404);
  assert.equal((await up(x.team, 'team', 'empty.txt', Buffer.alloc(0))).status, 400); assert.equal((await up(x.team, 'team', 'big.zip', Buffer.alloc(25e6 + 1))).status, 413);
  assert.equal((await x.amelie('client/file/save', { id: png.id, gone: true })).status, 403); await x.amelie.ok('client/file/save', { id: html.id, gone: true }); assert.equal((await x.team(`file/${html.key}`)).status, 404); await x.amelie.ok('client/file/save', { id: html.id, gone: false }); assert.equal((await x.team(`file/${html.key}`)).status, 200);
  assert.deepEqual((await x.team.ok(`team/files?project=${x.project.id}`)).map(f => f.from), Array(3).fill('Order the handles'));
});

test('files chosen while writing arrive with the comment, and are private until then', async t => {
  const x = await setup(t), k = await x.ticket(), f = await x.amelie.ok(`client/file?ticket=${k.id}&hold=1&name=a.png`, PNG); assert.equal((await x.team(`file/${f.key}`)).status, 404); assert.equal((await x.team.ok(`team/ticket?id=${k.id}`)).files.length, 0);
  await x.paul('client/comment', { ticket: k.id, body: 'x', files: [f.id] }); await x.amelie.ok('client/comment', { ticket: k.id, body: '', files: [f.id] }); const d = await x.team.ok(`team/ticket?id=${k.id}`); assert.equal(d.talk[0].files[0].id, f.id); assert.equal((await x.team(`file/${f.key}`)).status, 200);
  const g = await x.team.ok(`team/file?ticket=${k.id}&hold=1&name=secret.png`, PNG); await x.team.ok('team/comment', { ticket: k.id, body: 'ours', inner: true, files: [g.id] }); assert.equal((await x.amelie(`file/${g.key}`)).status, 404); assert.equal((await x.amelie.ok(`client/ticket?id=${k.id}`)).files.length, 1);
  await x.amelie.ok('client/comment/save', { id: d.talk[0].id, gone: true }); assert.equal((await x.team(`file/${f.key}`)).status, 404);
});

test('questions: risk, status, who is waited for, answers, and what only the writer may do', async t => {
  const x = await setup(t), k = await x.ticket(), a = await x.amelie.ok('client/topic', { project: x.project.id, ticket: k.id, body: 'Peut-on livrer avant Noël ?', risk: 'blocking' });
  assert.deepEqual([a.risk, a.status, a.side, a.waiting, a.mine], ['blocking', 'open', 'client', 'team', true]); let w = await x.team.ok('team/work'); assert.equal(w.tickets[0].blocked, 1); assert.equal(w.topics[0].unread, 1); assert.equal(w.topics[0].name, 'Amélie');
  await x.team.ok('team/topic/save', { id: a.id, status: 'review', risk: 'critical' }); assert.equal((await x.team.ok('team/work')).tickets[0].blocked, 0);
  await x.team.ok('team/comment', { topic: a.id, body: 'Yes, on the 22nd.' }); let q = await x.amelie.ok(`client/topic?id=${a.id}`); assert.equal(q.waiting, 'client'); assert.equal(q.talk.length, 1);
  await x.amelie.ok('client/topic/save', { id: a.id, answer: q.talk[0].id }); q = await x.team.ok(`team/topic?id=${a.id}`); assert.deepEqual([q.status, q.answer, q.waiting], ['answered', q.talk[0].id, '']);
  await x.amelie.ok('client/topic/save', { id: a.id, status: 'review' }); assert.equal((await x.amelie('client/topic/save', { id: a.id, gone: true })).status, 400); await x.amelie.ok('client/topic/save', { id: a.id, status: 'done' });
  const b = await x.team.ok('team/topic', { project: x.project.id, body: 'Do you have the measurements?' }); assert.equal(b.waiting, 'client'); await x.amelie.ok('client/topic/save', { id: b.id, status: 'done', risk: 'high', ticket: k.id }); for (const no of [{ body: 'x' }, { gone: true }]) assert.equal((await x.amelie('client/topic/save', { id: b.id, ...no })).status, 403); assert.equal((await x.paul(`client/topic?id=${b.id}`)).status, 404);
  const inner = await x.team.ok('team/topic', { project: x.project.id, body: 'Is she solvent?', inner: true, risk: 'high' }); assert.equal((await x.amelie(`client/topic?id=${inner.id}`)).status, 404); await x.team.ok('team/comment', { topic: inner.id, body: 'Probably' });
  await x.team.ok('team/topic/save', { id: inner.id, inner: false }); assert.deepEqual((await x.amelie.ok(`client/topic?id=${inner.id}`)).talk, [], 'what we said about it stays with us');
  const n = await x.amelie.ok('client/topic', { project: x.project.id, kind: 'note', body: 'Tout est parfait' }); assert.deepEqual([n.kind, n.waiting], ['note', '']); assert.equal((await x.team('team/topic', { project: x.project.id, body: 'x', risk: 'huge' })).status, 400);
});

test('a ticket keeps its checklist, tags and history, and clients work on it too', async t => {
  const x = await setup(t), k = await x.ticket({ items: ['Measure', 'Order'], tags: ['Urgent', 'urgent', ' wood '] }); await x.team.ok('team/ticket/save', { id: k.id, status: 'review' }); await x.team.ok('team/ticket/save', { id: k.id, owner: 'Lina', tags: ['wood'] });
  let d = await x.team.ok(`team/ticket?id=${k.id}`); await x.team.ok('team/item/save', { id: d.checklist[0].id, done: true }); await x.team.ok('team/item', { ticket: k.id, texts: ['Fit them'] }); d = await x.team.ok(`team/ticket?id=${k.id}`);
  assert.deepEqual([d.items, d.itemsDone, d.tags], [3, 1, ['wood']]); assert.deepEqual(d.activity.map(a => [a.kind, a.name, a.a, a.b]), [['created', 'Sam Reed', '', ''], ['status', 'Sam Reed', 'planned', 'review'], ['owner', 'Sam Reed', '', 'Lina'], ['tags', 'Sam Reed', '["Urgent","urgent","wood"]', '["wood"]'], ['ticked', 'Sam Reed', '', 'Measure']]);
  const c = await x.amelie.ok(`client/ticket?id=${k.id}`); assert.deepEqual(c.activity.map(a => a.kind), ['created', 'status', 'owner', 'tags', 'ticked']); assert.equal(c.checklist.length, 3); await x.amelie.ok('client/item/save', { id: c.checklist[1].id, done: true }); await x.amelie.ok('client/item', { ticket: k.id, text: 'Vérifier' }); assert.equal((await x.team.ok(`team/ticket?id=${k.id}`)).itemsDone, 2); await x.amelie.ok('client/item/save', { id: (await x.team.ok(`team/ticket?id=${k.id}`)).checklist[3].id, gone: true }); assert.equal((await x.amelie('team/item/save', { id: 1, done: true })).status, 401);
  const copy = await x.team.ok('team/ticket/copy', { id: k.id }); assert.deepEqual([copy.title, copy.status, copy.items, copy.itemsDone, copy.shared, copy.project], ['Order the handles (copy)', 'planned', 3, 0, true, x.project.id]);
});

test('typing in a title leaves one line in the history, and a change put back leaves none', async t => {
  const x = await setup(t), k = await x.ticket(); for (const title of ['Order t', 'Order tw', 'Order two']) await x.team.ok('team/ticket/save', { id: k.id, title }); await x.team.ok('team/ticket/save', { id: k.id, priority: 1 }); await x.team.ok('team/ticket/save', { id: k.id, priority: 3 });
  assert.deepEqual((await x.team.ok(`team/ticket?id=${k.id}`)).activity.map(a => [a.kind, a.a, a.b]), [['created', '', ''], ['title', 'Order the handles', 'Order two']]);
});

test('a client can ask for something, and the team sees who asked, in English', async t => {
  const x = await setup(t), k = await x.amelie.ok('client/ticket?lang=fr', { project: x.project.id, title: 'Ajouter une étagère', details: 'Au-dessus de l’évier' }); assert.deepEqual([k.status, k.mine], ['planned', true]);
  const w = await until(async () => { const w = await x.team.ok('team/work'); return w.tickets[0].titleTr && w; }); assert.deepEqual([w.tickets[0].titleTr, w.tickets[0].asker, w.tickets[0].shared, w.tickets[0].unread], ['[English] Ajouter une étagère', 'Amélie', true, 1]);
  await x.team.ok('team/seen', { ticket: k.id }); assert.equal((await x.team.ok('team/work')).tickets[0].unread, 0); assert.equal((await x.amelie('client/ticket', { project: x.project.id, title: ' ' })).status, 400);
});

test('new comments count as unread until the other side has looked', async t => {
  const x = await setup(t), k = await x.ticket(); await x.team.ok('team/comment', { ticket: k.id, body: 'Hi' }); await x.team.ok('team/comment', { ticket: k.id, body: 'psst', inner: true }); assert.equal((await x.amelie.ok('client/work')).tickets[0].unread, 1); assert.equal((await x.team.ok('team/work')).tickets[0].unread, 0);
  await x.amelie.ok('client/seen', { ticket: k.id }); assert.equal((await x.amelie.ok('client/work')).tickets[0].unread, 0); await wait(3); await x.amelie.ok('client/comment', { ticket: k.id, body: 'Oui' }); assert.equal((await x.team.ok('team/work')).tickets[0].unread, 1);
});

test('a project made for a group: the people of one are the people of the other', async t => {
  const x = await setup(t), g = (await x.team.ok('team/group', { name: 'Site', people: [x.amelie.id, x.paul.id] })).chat, p = await x.team.ok('team/project', { name: 'Site', chat: g }), k = await x.ticket({ project: p.id }); assert.equal(p.chat, g); assert.equal((await x.team('team/project', { name: 'Twice', chat: g })).status, 400, 'one project for a group');
  await x.paul.ok('client/comment', { ticket: k.id, body: 'Je passe mercredi' }); const c = await x.amelie.ok(`client/ticket?id=${k.id}`); assert.deepEqual([c.talk[0].name, c.talk[0].mine, c.talk[0].side], ['Paul', false, 'client']);
  for (const [path, b] of [['save', { name: 'x' }], ['save', { add: [x.paul.id] }], ['remove', { person: x.paul.id }], ['delete', {}]]) assert.equal((await x.team('team/group/' + path, { chat: g, ...b })).status, 400, 'looked after in the project');
  await x.team.ok('team/project/remove', { id: p.id, person: x.paul.id }); assert.equal((await x.paul(`client/ticket?id=${k.id}`)).status, 404); assert.equal((await x.paul('client/message', { chat: g, text: 'x' })).status, 403);
  // The group of a deleted project can go too. If the project comes back, it gets a new one, and the old talk is not passed on.
  await x.team.ok('team/project/save', { id: p.id, gone: true }); await x.team.ok('team/group/delete', { chat: g }); await x.team.ok('team/project/save', { id: p.id, gone: false }); assert.equal((await x.amelie(`client/ticket?id=${k.id}`)).status, 404); const now = (await x.team.ok('team/work')).projects.find(y => y.id === p.id); assert.ok(now.chat && now.chat !== g); assert.deepEqual(now.people, []);
  await x.team.ok('team/project/add', { id: p.id, person: x.paul.id }); await x.team.ok('team/ticket/save', { id: k.id, shared: true }); assert.deepEqual((await x.paul.ok(`client/ticket?id=${k.id}`)).talk, [], 'the old group’s talk is not passed on');
});

test('translation: each text once, mixed-up answers are redone, and a failure leaves the original', async t => {
  const x = await setup(t, { answer: (q, n) => n === 1 ? { texts: ['only one'] } : q.texts.includes('Boom') ? 'not json' : { texts: q.texts.map(y => 'fr ' + y) } }); await x.ticket({ title: 'Alpha one' }); await x.ticket({ title: 'Beta two' });
  await x.amelie.ok('client/work'); const w = await until(async () => { const w = await x.amelie.ok('client/work'); return w.tickets.every(y => y.titleTr) && w; }); assert.deepEqual(w.tickets.map(y => y.titleTr).sort(), ['fr Alpha one', 'fr Beta two']);
  const n = x.calls.length; await x.amelie.ok('client/work'); await wait(40); assert.equal(x.calls.length, n, 'nothing is translated twice'); await x.restart(); await x.amelie.ok('client/work'); await wait(40); assert.equal(x.calls.length, n);
  const b = await x.ticket({ title: 'Boom' }); await x.amelie.ok('client/work'); await wait(60); assert.equal((await x.amelie.ok(`client/ticket?id=${b.id}`)).titleTr, null);
  const before = x.calls.length; await x.ticket({ title: 'Nous avons commandé les poignées pour vous' }); await x.amelie.ok('client/work'); await wait(40); assert.equal(x.calls.length, before, 'plain French needs no translation for a French reader');
});

test('live: each side hears about changes, and clients hear nothing about hidden work', async t => {
  const x = await setup(t), team = await x.team.listen('team'), her = await x.amelie.listen('client'), his = await x.paul.listen('client'), hidden = await x.ticket({ shared: false }); await x.team.ok('team/comment', { ticket: hidden.id, body: 'ours' }); await wait(30); assert.ok(team.some(e => e.tickets?.[0].id === hidden.id)); assert.equal(her.filter(e => e.opened === 't' + hidden.id).length, 0);
  const k = await x.ticket(); await until(() => her.some(e => e.opened === 't' + k.id)); assert.equal(his.length, 0); await x.team.ok('team/ticket/move', { id: k.id, status: 'done', before: null }); await x.team.ok('team/ticket/save', { id: k.id, gone: true }); await wait(30); assert.ok(her.filter(e => e.opened === 't' + k.id).length >= 3); assert.deepEqual((await x.amelie.ok('client/work')).tickets, []);
});

test('deleting a project hides its tickets, and undo brings back the same ones', async t => {
  const x = await setup(t), a = await x.ticket(), b = await x.ticket({ title: 'Other' }); await x.team.ok('team/ticket/save', { id: b.id, gone: true }); await x.team.ok('team/project/save', { id: x.project.id, gone: true }); assert.deepEqual((await x.team.ok('team/work')).tickets, []); assert.equal((await x.amelie(`client/ticket?id=${a.id}`)).status, 404);
  await x.team.ok('team/project/save', { id: x.project.id, gone: false }); assert.deepEqual((await x.team.ok('team/work')).tickets.map(y => y.id), [a.id]);
});
test('a deleted comment or question can be brought back by whoever wrote it, with its file', async t => {
  const x = await setup(t), k = await x.ticket(), f = await x.amelie.ok(`client/file?ticket=${k.id}&hold=1&name=plan.pdf`, PDF), see = async () => (await x.team.ok(`team/ticket?id=${k.id}`)).talk;
  await x.amelie.ok('client/comment', { ticket: k.id, body: 'Voici le plan', files: [f.id] }); const [c] = await see(); assert.equal(c.files.length, 1);
  await x.amelie.ok('client/comment/save', { id: c.id, gone: true }); assert.deepEqual(await see(), []);
  for (const [who, side] of [[x.paul, 'client'], [x.team, 'team']]) assert.equal((await who(side + '/comment/save', { id: c.id, gone: false })).status, 404);
  await x.amelie.ok('client/comment/save', { id: c.id, gone: false }); const [back] = await see(); assert.equal(back.body, 'Voici le plan'); assert.equal(back.files.length, 1);
  const q = await x.amelie.ok('client/topic', { project: x.project.id, body: 'Et la peinture ?' }); await x.amelie.ok('client/topic/save', { id: q.id, gone: true }); assert.deepEqual((await x.team.ok('team/work')).topics, []);
  assert.equal((await x.team('team/topic/save', { id: q.id, gone: false })).status, 404); await x.amelie.ok('client/topic/save', { id: q.id, gone: false }); assert.equal((await x.team.ok('team/work')).topics.length, 1);
});

test('a client works on tickets like the team does: edit, move, order, assign, copy, and delete their own', async t => {
  const x = await setup(t); await x.team.ok('team/settings', { businessName: 'Atelier', about: '', words: [], people: ['Lina'] }); const a = await x.ticket({ title: 'A one' }), b = await x.ticket({ title: 'B two' }), secret = await x.ticket({ title: 'Secret', shared: false, status: 'review' });
  let c = await x.amelie.ok('client/ticket/save', { id: a.id, title: 'Poignées', details: 'En laiton', priority: 1, due: '2027-01-15', owner: 'Lina', tags: ['bois'], shared: false, chat: x.paul.id, message: 1 }); assert.deepEqual([c.title, c.priority, c.due, c.owner, c.tags, c.chat], ['Poignées', 1, '2027-01-15', 'Lina', ['bois'], x.project.chat]);
  const team = async id => x.team.ok('team/ticket?id=' + id), d = await until(async () => { const d = await team(a.id); return d.titleTr && d.detailsTr && d; }); assert.deepEqual([d.titleTr, d.detailsTr, d.shared], ['[English] Poignées', '[English] En laiton', true], 'their words are translated for us, and they cannot hide a ticket');
  await x.team.ok('team/ticket/save', { id: a.id, title: 'Brass handles' }); assert.equal((await team(a.id)).titleTr, ''); assert.equal((await until(async () => { const t = await x.amelie.ok('client/ticket?lang=fr&id=' + a.id); return t.titleTr && t; })).titleTr, '[French] Brass handles');
  const out = await x.amelie.ok('client/ticket/move', { id: b.id, status: 'review' }); assert.deepEqual(out.map(k => k.id), [b.id], 'the order of a stage never tells about hidden tickets'); assert.equal((await x.amelie('client/ticket/move', { id: secret.id, status: 'done' })).status, 404);
  assert.equal((await x.amelie('client/ticket/save', { id: b.id, owner: 'Somebody' })).status, 400); await x.amelie.ok('client/ticket/save', { id: b.id, owner: 'Amélie' }); assert.deepEqual((await x.team.ok('team/state')).settings.people, ['Sam Reed', 'Lina'], 'clients are not added to the team');
  assert.equal((await x.amelie('client/ticket/save', { id: b.id, gone: true })).status, 403); const copy = await x.amelie.ok('client/ticket/copy?lang=fr', { id: b.id }); assert.deepEqual([copy.title, copy.mine, copy.owner], ['B two (copie)', true, 'Amélie']);
  await x.amelie.ok('client/ticket/save', { id: copy.id, gone: true }); assert.equal((await x.amelie.ok('client/work')).tickets.length, 2); await x.amelie.ok('client/ticket/save', { id: copy.id, gone: false }); assert.equal((await x.amelie.ok('client/work')).tickets.length, 3);
  for (const [p, body] of [['client/ticket/save', { id: a.id, title: 'x' }], ['client/ticket/move', { id: a.id, status: 'done' }], ['client/ticket/copy', { id: a.id }], ['client/item', { ticket: a.id, text: 'x' }]]) assert.equal((await x.paul(p, body)).status, 404, p);
});

test('anyone can start a project, owns it, and everyone in it is in its group chat', async t => {
  const x = await setup(t, { keys: {} }), zoe = await x.join('Zoé'), p = await x.amelie.ok('client/project', { name: 'Salle de bain', color: 3, chat: x.paul.id }), card = async (who = x.amelie, side = 'client') => (await who.ok(side + '/work')).projects.find(q => q.id === p.id), chats = async who => (await who.ok('client/state')).chats, room = async who => (await chats(who)).find(c => c.id === p.chat);
  assert.deepEqual([p.runs, p.owner, p.people], [true, { name: 'Amélie', person: x.amelie.id }, [{ id: x.amelie.id, name: 'Amélie', you: true, owner: true }]]); assert.equal((await room(x.amelie)).name, 'Salle de bain'); assert.equal((await x.amelie('client/project', { name: ' ' })).status, 400); assert.equal(await card(x.paul), undefined);
  // Anyone with an account can be added, by name or by email. Being added puts them in the chat as well.
  assert.deepEqual((await x.amelie.ok('client/state')).contacts.map(c => c.name), ['Paul', 'Zoé']); assert.equal((await x.amelie('client/project/add', { id: p.id, person: 'nobody' })).status, 400); assert.equal((await x.amelie('client/project/add', { id: p.id, email: 'nobody@example.com' })).status, 400);
  const ears = await x.paul.listen('client'); assert.deepEqual(await x.amelie.ok('client/project/add', { id: p.id, email: ' ' + x.paul.email.toUpperCase() }), { name: 'Paul' }); await until(() => ears.some(h => h.work)); assert.deepEqual([(await card(x.paul)).runs, (await room(x.paul)).people.map(q => q.name)], [false, ['Amélie', 'Paul']]); assert.equal((await chats(zoe)).length, 1);
  await x.paul.ok('client/message', { chat: p.chat, text: 'Bonjour tout le monde' }); const heard = await x.amelie.ok('client/messages?chat=' + p.chat); assert.deepEqual([heard.at(-1).body, heard.at(-1).name, heard.find(m => m.kind === 'joined').body], ['Bonjour tout le monde', 'Paul', 'Paul']);
  // A team member works in it and can bring someone in, but the project stays its owner's.
  await x.paul.ok('client/project/add', { id: p.id, person: zoe.id }); assert.ok(await room(zoe)); for (const [path, b] of [['save', { gone: true }], ['remove', { person: zoe.id }], ['owner', { person: x.paul.id }], ['invite', { again: true }]]) assert.equal((await x.paul('client/project/' + path, { id: p.id, ...b })).status, 403, path); assert.equal((await x.amelie('client/project/promote', { id: p.id, person: x.paul.id })).status, 404, 'nobody gives access they do not have');
  await x.amelie.ok('client/project/remove', { id: p.id, person: zoe.id }); assert.equal(await card(zoe), undefined); assert.equal(await room(zoe), undefined, 'out of the project is out of the chat'); assert.equal((await zoe('client/messages?chat=' + p.chat)).status, 403);
  await x.amelie.ok('client/project/save', { id: p.id, name: 'Douche', about: 'Tout refaire' }); assert.equal((await room(x.paul)).name, 'Douche'); assert.ok((await x.team.ok('team/state')).chats.find(c => c.id === p.chat), 'the project managers see every project and its chat'); assert.equal((await x.amelie('client/project/remove', { id: p.id })).status, 400, 'a project always has an owner');
  // Handing it over, leaving, and deleting it.
  await x.amelie.ok('client/project/owner', { id: p.id, person: x.paul.id }); assert.deepEqual([(await card()).runs, (await card(x.paul)).runs], [false, true]); await x.amelie.ok('client/project/remove', { id: p.id }); assert.deepEqual([await card(), await room(x.amelie)], [undefined, undefined]);
  await x.paul.ok('client/project/save', { id: p.id, gone: true }); assert.equal(await room(x.paul), undefined); await x.paul.ok('client/project/save', { id: p.id, gone: false }); assert.ok(await room(x.paul)); assert.equal((await x.amelie('client/project/save', { id: p.id, gone: false })).status, 404);
});

test('a ticket moves between projects when that shows it to nobody new', async t => {
  const x = await setup(t), p = await x.amelie.ok('client/project', { name: 'A' }), q = await x.amelie.ok('client/project', { name: 'B' }), k = await x.amelie.ok('client/ticket', { project: p.id, title: 'Carrelage', status: 'progress', priority: 2, items: ['Mesurer'], tags: ['sol'] }); assert.deepEqual([k.status, k.priority, k.items, k.tags], ['progress', 2, 1, ['sol']]); await x.amelie.ok('client/comment', { ticket: k.id, body: 'Le blanc' });
  const moved = await x.amelie.ok('client/ticket/save', { id: k.id, project: q.id }); assert.deepEqual([moved.project, moved.chat], [q.id, q.chat]); assert.equal((await x.amelie.ok('client/ticket?id=' + k.id)).talk.length, 1);
  await x.amelie.ok('client/project/add', { id: p.id, email: x.paul.email }); assert.equal((await x.amelie('client/ticket/save', { id: k.id, project: p.id })).status, 400, 'a ticket cannot be shown to other people by accident'); assert.equal((await x.amelie('client/ticket', { title: 'x' })).status, 404); assert.equal((await x.team('team/project/save', { id: q.id, chat: x.paul.id })).status, 400);
});

test('members write to each other in private, and start groups of their own', async t => {
  const x = await setup(t, { keys: {} }), zoe = await x.join('Zoé'), p = await x.amelie.ok('client/project', { name: 'A' }); await x.amelie.ok('client/project/add', { id: p.id, email: x.paul.email }); const chats = async who => (await who.ok('client/state')).chats;
  assert.deepEqual((await x.paul.ok('client/state')).contacts, [{ id: x.amelie.id, name: 'Amélie', email: x.amelie.email }, { id: zoe.id, name: 'Zoé', email: zoe.email }], 'everyone with an account');
  const { chat } = await x.paul.ok('client/direct', { person: x.amelie.id }), hers = async () => (await chats(x.amelie)).find(c => c.id === chat); assert.equal((await chats(x.paul)).find(c => c.id === chat).name, 'Amélie'); assert.equal(await hers(), undefined, 'nothing shows up before something is written');
  await x.paul.ok('client/message', { chat, text: 'Entre nous' }); assert.deepEqual([(await hers()).name, (await hers()).kind, (await hers()).unread], ['Paul', 'pair', 1]); assert.equal((await x.amelie.ok('client/direct', { person: x.paul.id })).chat, chat, 'one conversation, whoever starts it');
  // Between those two: the project managers don't read it either.
  const m = (await x.amelie.ok('client/messages?chat=' + chat)).at(-1); assert.doesNotMatch(JSON.stringify(await x.team.ok('team/state')), /Entre nous/); assert.equal((await x.team('team/messages?chat=' + chat)).status, 404); assert.equal((await x.team('team/show', { id: m.id })).status, 404); assert.deepEqual(await x.team.ok('team/retry', { id: m.id }), {}); assert.equal((await zoe('client/messages?chat=' + chat)).status, 403); assert.equal((await x.team('team/send', { chat, body: 'x', lang: 'en' })).status, 404);
  const k = await x.paul.ok('client/ticket', { project: p.id, title: 'Vu ensemble', message: m.id }); assert.equal(k.messageChat, chat); assert.equal((await x.team.ok('team/ticket?id=' + k.id)).message, null, 'a ticket points only those two at it');
  // By email, anyone. A project manager is reached in the chat everyone has with them.
  assert.equal((await chats(zoe)).length, 1); const z = (await x.paul.ok('client/direct', { email: zoe.email })).chat; await x.paul.ok('client/message', { chat: z, text: 'Salut' }); assert.equal((await chats(zoe)).length, 2); assert.equal((await x.paul.ok('client/direct', { email: 'sam@example.com' })).chat, x.paul.id); for (const bad of [{ email: x.paul.email }, { email: 'no@example.com' }, {}]) assert.equal((await x.paul('client/direct', bad)).status, 400);
  // A group of their own, with people they know.
  const g = (await x.paul.ok('client/group', { name: 'Week-end', people: [x.amelie.id, 'someone'] })).chat, mine = async who => (await chats(who)).find(c => c.id === g); assert.deepEqual([(await mine(x.paul)).mine, (await mine(x.amelie)).mine, 'invite' in await mine(x.amelie), (await mine(x.paul)).people.length], [true, undefined, false, 2]);
  for (const [path, b] of [['save', { name: 'x' }], ['remove', { person: x.paul.id }], ['delete', {}]]) assert.equal((await x.amelie('client/group/' + path, { chat: g, ...b })).status, 403, path); assert.equal((await zoe('client/group/remove', { chat: g })).status, 403); await x.paul.ok('client/group/save', { chat: g, name: 'Samedi', add: [zoe.id] }); assert.deepEqual([(await mine(zoe)).name, (await mine(zoe)).people.length], ['Samedi', 3]);
  await x.amelie.ok('client/group/remove', { chat: g }); assert.equal(await mine(x.amelie), undefined); await x.paul.ok('client/group/remove', { chat: g, person: zoe.id }); assert.equal(await mine(zoe), undefined); await x.paul.ok('client/group/delete', { chat: g }); assert.equal(await mine(x.paul), undefined);
  assert.equal((await x.amelie('client/group/remove', { chat: p.chat })).status, 400, 'the chat of a project is left by leaving the project');
  // Someone who becomes a project manager keeps what was said, and is written to with the others from then on.
  await x.team.ok('team/project/promote', { id: p.id, person: x.amelie.id }); assert.equal((await x.paul('client/message', { chat, text: 'x' })).status, 400); assert.equal((await chats(x.paul)).find(c => c.id === chat).last.body, 'Entre nous'); const now = (await x.team.ok('team/work')).projects.find(q => q.id === p.id); assert.deepEqual([now.owner.name, now.people.map(q => q.name)], ['Amélie', ['Paul']], 'her project is still hers');
});

test('files and notes kept for the team leave no trace in what the client reads', async t => {
  const x = await setup(t), k = await x.ticket({ shared: false, title: 'Old title' }); await x.team.ok('team/ticket/save', { id: k.id, title: 'Margin 40%' }); await x.team.ok(`team/file?ticket=${k.id}&name=costs.pdf`, PDF); await wait(5); await x.team.ok('team/ticket/save', { id: k.id, title: 'Handles' }); await x.team.ok('team/ticket/save', { id: k.id, shared: true });
  const f = await x.team.ok(`team/file?ticket=${k.id}&name=later.pdf`, PDF); await x.team.ok('team/file/save', { id: f.id, inner: true }); const raw = JSON.stringify([await x.amelie.ok('client/ticket?id=' + k.id), await x.amelie.ok('client/work'), await x.amelie.ok('client/files')]); assert.doesNotMatch(raw, /Margin|costs|later|inner|shared/);
});

/* ---------- inviting people to one project ---------- */
test('anyone in a project can invite someone, who then sees that project and nothing else', async t => {
  const x = await setup(t), open = await x.ticket(), hidden = await x.ticket({ title: 'Our margin', shared: false }), id = x.project.id, other = await x.team.ok('team/project', { name: 'Bathroom', chat: x.amelie.id }); await x.team.ok('team/ticket', { title: 'Tiles', project: other.id, shared: true });
  assert.equal((await x.paul('client/project/invite', { id })).status, 404, 'not from outside'); const { code } = await x.amelie.ok('client/project/invite', { id }); assert.equal((await x.team.ok('team/project/invite', { id })).code, code, 'one link for everyone');
  assert.deepEqual(await x.person().ok('client/project/invite?p=' + code), { name: 'Kitchen', joined: false }); assert.equal((await x.person()('client/project/invite?p=nope')).status, 404); assert.equal((await x.person()('client/project/invite')).status, 404); assert.equal((await x.person()('client/project/join', { p: code })).status, 401);
  const heard = await x.amelie.listen('client'); assert.deepEqual(await x.paul.ok('client/project/join', { p: code }), { project: id }); await x.paul.ok('client/project/join', { p: code }); await until(() => heard.some(h => h.work));
  const his = await x.paul.ok('client/work'); assert.deepEqual([his.projects.map(p => p.name), titles(his), his.projects[0].chat, his.tickets[0].chat, his.projects[0].runs], [['Kitchen'], ['Order the handles'], x.project.chat, x.project.chat, false]); assert.deepEqual(his.projects[0].people.map(p => [p.name, p.you]), [['Amélie', false], ['Paul', true]]);
  assert.equal((await x.paul('client/ticket?id=' + hidden.id)).status, 404); assert.deepEqual((await x.paul.ok('client/state')).chats.map(c => c.name).slice(1), ['Kitchen'], 'her own chat stays private'); assert.equal((await x.paul('client/messages?chat=' + x.amelie.id)).status, 403); assert.equal((await x.paul('client/send', { chat: x.amelie.id, body: 'Hi', lang: 'en' })).status === 200, false);
  // He works in it like anyone else, and the others hear about it.
  heard.length = 0; await x.paul.ok('client/comment', { ticket: open.id, body: 'Bonjour à tous' }); await until(() => heard.some(h => h.opened === 't' + open.id)); assert.equal((await x.amelie.ok('client/ticket?id=' + open.id)).talk[0].name, 'Paul');
  const ears = await x.paul.listen('client'); await x.amelie.ok('client/comment', { ticket: open.id, body: 'Bienvenue' }); await until(() => ears.some(h => h.opened === 't' + open.id)); const own = await x.paul.ok('client/ticket', { title: 'Livraison', project: id, owner: 'Amélie' }); assert.ok(titles(await x.amelie.ok('client/work')).includes('Livraison')); await x.amelie.ok('client/ticket/save', { id: own.id, owner: 'Paul' });
  await x.paul.ok('client/topic', { project: id, body: 'Quel jour ?', kind: 'question' }); const f = await x.paul.ok(`client/file?project=${id}&name=plan.pdf`, PDF); assert.equal((await x.amelie('file/' + f.key)).status === 404 && (await x.amelie('client/files?project=' + id)).data.length === 0, false);
  assert.equal((await x.paul('client/ticket/save', { id: open.id, project: other.id })).status, 404); await x.team.ok('team/comment', { ticket: open.id, body: 'Margin is 12%', inner: true }); assert.doesNotMatch(JSON.stringify(await x.paul.ok('client/ticket?id=' + open.id)), /Margin/);
  // He can pass the link on, but only the project managers and the owner of the project can remove people or replace the link.
  assert.equal((await x.paul.ok('client/project/invite', { id })).code, code); assert.equal((await x.paul('client/project/invite', { id, again: true })).status, 403); const zoe = await x.join('Zoé'); await zoe.ok('client/project/join', { p: code }); assert.equal((await x.paul('client/project/remove', { id, person: zoe.id })).status, 403);
  await x.restart(); assert.equal((await zoe.ok('client/work')).projects.length, 1); await zoe.ok('client/project/remove', { id }); assert.equal((await zoe.ok('client/work')).projects.length, 0); 
  const gone = await x.paul.listen('client'); assert.equal((await x.amelie('client/project/remove', { id, person: x.paul.id })).status, 403, 'it is the project manager’s'); await x.team.ok('team/project/remove', { id, person: x.paul.id }); await until(() => gone.some(h => h.opened === '*')); assert.deepEqual(titles(await x.paul.ok('client/work')), []); assert.equal((await x.paul('client/ticket?id=' + own.id)).status, 404); assert.equal((await x.paul('client/project/join', { p: code })).status, 404, 'the link they used stops working');
});
test('moving a ticket away hides it from the people who are not in the other project', async t => {
  const x = await setup(t), k = await x.ticket(), other = await x.team.ok('team/project', { name: 'Bathroom', chat: x.amelie.id }), { code } = await x.team.ok('team/project/invite', { id: x.project.id }); await x.paul.ok('client/project/join', { p: code }); const heard = await x.paul.listen('client');
  await x.amelie.ok('client/ticket/save', { id: k.id, project: other.id }); await until(() => heard.some(h => h.opened === 't' + k.id)); assert.equal((await x.paul('client/ticket?id=' + k.id)).status, 404);
});
test('the first person added to a project opens it up, and what the managers wrote before stays private', async t => {
  const x = await setup(t), p = await x.team.ok('team/project', { name: 'Ideas' }), k = await x.team.ok('team/ticket', { title: 'Sketch', project: p.id }); await x.team.ok('team/comment', { ticket: k.id, body: 'Secret note' }); await x.team.ok('team/topic', { project: p.id, body: 'Secret question', kind: 'question' });
  const { code } = await x.team.ok('team/project/invite', { id: p.id }); await x.paul.ok('client/project/join', { p: code }); const his = await x.paul.ok('client/work'); assert.deepEqual([his.projects.map(q => [q.name, q.runs, q.chat]), titles(his), his.topics], [[['Ideas', false, p.chat]], ['Sketch'], []]); assert.doesNotMatch(JSON.stringify(await x.paul.ok('client/ticket?id=' + k.id)), /Secret/);
  await x.amelie.ok('client/project/join', { p: code }); const card = (await x.team.ok('team/work')).projects.find(q => q.id === p.id); assert.deepEqual([card.chat, card.people.map(q => q.name)], [p.chat, ['Paul', 'Amélie']]);
  await x.team.ok('team/project/save', { id: p.id, gone: true }); assert.equal((await x.person()('client/project/invite?p=' + code)).status, 404); assert.deepEqual((await x.amelie.ok('client/work')).projects.map(q => q.name), ['Kitchen']);
});
test('an invitation into a project of a group puts them in that group, and the link to the group lets them into the project', async t => {
  const x = await setup(t), { chat } = await x.team.ok('team/group', { name: 'Site', people: [x.amelie.id] }), p = await x.team.ok('team/project', { name: 'Site work', chat }), { code } = await x.amelie.ok('client/project/invite', { id: p.id }); await x.paul.ok('client/project/join', { p: code }); assert.deepEqual((await x.paul.ok('client/state')).chats.map(c => c.name).slice(1), ['Site']);
  const zoe = await x.join('Zoé'); await zoe.ok('client/join', { g: (await x.team.ok('team/state')).chats.find(c => c.id === chat).invite }); assert.deepEqual((await zoe.ok('client/work')).projects.map(q => q.name), ['Site work']);
  await x.team.ok('team/project/save', { id: p.id, gone: true }); assert.equal((await x.paul.ok('client/work')).projects.length, 0); assert.equal((await x.paul.ok('client/state')).chats.length, 2, 'a group that was there before its project stays'); assert.equal((await x.paul('client/project/join', { p: code })).status, 404);
});

test('projects from before they had a group chat get one, with everyone who was in them', async t => {
  const x = await setup(t), a = await x.team.ok('team/project', { name: 'Old one' }), b = await x.team.ok('team/project', { name: 'Nobody yet' }), k = await x.ticket({ project: b.id, title: 'Plan' }), d = await x.team.ok('team/project', { name: 'For Amélie' }), m = await x.ticket({ project: d.id, title: 'Hers' }), q = x.store;      // put back as they were
  for (const [p, chat] of [[a, null], [b, null], [d, x.amelie.id]]) { q.q('DELETE FROM chats WHERE id = ?').run(p.chat); q.q('UPDATE projects SET chat = ?, opened = 0 WHERE id = ?').run(chat, p.id); q.q('UPDATE tickets SET chat = ?, shared = ? WHERE project = ?').run(chat, chat ? 1 : 0, p.id); } for (const [p, who] of [[a, x.paul], [d, x.paul]]) q.q('INSERT INTO guests(project, person, since) VALUES(?, ?, ?)').run(p.id, who.id, Date.now());
  await x.restart(); await x.restart(); const now = (await x.team.ok('team/work')).projects, of = p => now.find(y => y.id === p.id); assert.deepEqual([a, b, d].map(p => of(p).people.map(y => y.name)), [['Paul'], [], ['Amélie', 'Paul']]); assert.equal(new Set(now.map(p => p.chat)).size, 4);
  assert.deepEqual((await x.paul.ok('client/state')).chats.map(c => c.name).slice(1).sort(), ['For Amélie', 'Old one']); assert.deepEqual([(await x.team.ok('team/ticket?id=' + k.id)).shared, titles(await x.paul.ok('client/work')), (await x.team.ok('team/state')).chats.filter(c => c.kind === 'group').length], [false, ['Hers'], 4]);
});

test('a project without a chat: people are added, work together, and are taken out again', async t => {
  const x = await setup(t), p = await x.team.ok('team/project', { name: 'Ideas' }), other = await x.team.ok('team/project', { name: 'Elsewhere' }), make = (title, more = {}) => x.team.ok('team/ticket', { title, project: p.id, ...more }); assert.equal((await make('Before')).shared, false);
  const heard = await x.paul.listen('client'); await x.team.ok('team/project/add', { id: p.id, person: x.paul.id }); await x.team.ok('team/project/add', { id: p.id, person: x.paul.id }); await until(() => heard.some(h => h.work)); assert.equal((await x.team('team/project/add', { id: p.id, person: 'nobody' })).status, 404);
  const k = await make('After'), hidden = await make('Margin', { shared: false }); assert.deepEqual([k.shared, titles(await x.paul.ok('client/work'))], [true, ['After', 'Before']]); heard.length = 0; await x.team.ok('team/comment', { ticket: k.id, body: 'Hello Paul' }); await until(() => heard.some(h => h.opened === 't' + k.id)); assert.equal((await x.paul.ok('client/ticket?id=' + k.id)).talk[0].body, 'Hello Paul');
  const mine = await x.paul.ok('client/ticket', { project: p.id, title: 'Son idée' }); await x.paul.ok('client/topic', { project: p.id, body: 'Quand ?', kind: 'question' }); await x.team.ok('team/topic', { project: p.id, body: 'Which day?', kind: 'question' }); assert.equal((await x.paul.ok('client/work')).topics.length, 2); await x.team.ok(`team/file?project=${p.id}&name=plan.pdf`, PDF); assert.equal((await x.paul.ok('client/files?project=' + p.id)).length, 1); assert.equal((await x.paul('client/ticket?id=' + hidden.id)).status, 404);
  // Moving it to a project with other people in it never shows it to them by accident.
  await x.team.ok('team/project/add', { id: other.id, person: x.amelie.id }); await x.team.ok('team/project/add', { id: other.id, person: x.paul.id }); assert.equal((await x.paul('client/ticket/save', { id: mine.id, project: other.id })).status, 400); assert.equal((await x.team.ok('team/ticket/save', { id: k.id, project: other.id })).shared, false); assert.deepEqual(titles(await x.amelie.ok('client/work')), []);
  await x.team.ok('team/project/remove', { id: p.id, person: x.paul.id }); assert.deepEqual((await x.paul.ok('client/work')).projects.map(q => q.name), ['Elsewhere']); assert.equal((await x.paul('client/ticket?id=' + mine.id)).status, 404);
});
test('the owner of a project decides who becomes a project manager', async t => {
  const x = await setup(t), id = x.project.id, sam = (await x.team.ok('team/state')).me.id, card = async (p, n = id) => (await p.ok('team/work')).projects.find(q => q.id === n), mail = async name => (await x.team.ok('team/state')).team.find(m => m.name === name), back = async (p, name) => p.ok('enter', { email: (await mail(name)).email, password: 'longenough' });
  assert.deepEqual((await card(x.team)).owner, { name: 'Sam Reed', id: sam }, 'whoever starts a project owns it'); assert.deepEqual((await x.amelie.ok('client/work')).projects[0].owner, { name: 'Sam Reed' });
  const lina = await x.join('Lina'); assert.equal((await x.team('team/project/promote', { id, person: lina.id })).status, 404, 'only someone in the project'); await x.team.ok('team/project/add', { id, person: lina.id }); for (const p of ['promote', 'owner', 'add']) { assert.equal((await lina('client/project/' + p, { id, person: x.amelie.id })).status, { promote: 404, owner: 403, add: 200 }[p], p); assert.equal((await lina('team/project/' + p, { id, person: x.amelie.id, member: sam })).status, 401); }
  const ears = await lina.listen('client'); await x.team.ok('team/project/promote', { id, person: lina.id }); await until(() => ears.some(h => h.out)); assert.deepEqual(await back(lina, 'Lina'), { side: 'team' }); assert.deepEqual((await card(lina)).people.map(p => p.name), ['Amélie']);
  // A project manager gives access in projects of their own, and can only take back what they gave.
  const linaId = (await mail('Lina')).id; await x.team.ok('team/project/add', { id, person: x.paul.id }); assert.equal((await lina('team/project/promote', { id, person: x.paul.id })).status, 403); assert.equal((await lina('team/project/owner', { id, member: linaId })).status, 403, 'nobody appoints themselves');
  const own = await lina.ok('team/project', { name: 'Garden' }); assert.equal(own.owner.name, 'Lina'); await lina.ok('team/project/add', { id: own.id, person: x.paul.id }); await lina.ok('team/project/promote', { id: own.id, person: x.paul.id }); await back(x.paul, 'Paul'); assert.ok('keys' in await x.paul.ok('team/state')); assert.equal((await x.paul('team/person/remove', { id: linaId })).status, 403);
  await lina.ok('team/person/remove', { id: (await mail('Paul')).id }); const now = await x.join('Other') && await x.paul('team/state'); assert.equal(now.data.signedIn, false);
  // What they wrote stays, and nobody writes to their own chat any more.
  await x.team.ok('team/project/promote', { id, person: x.amelie.id }); assert.deepEqual([(await card(x.team)).people.map(p => p.name), (await card(x.team)).chat], [['Paul'], x.project.chat]); assert.equal((await x.team('team/send', { chat: x.amelie.id, body: 'Hi', lang: 'en' })).status, 400);
  await x.team.ok('team/person/remove', { id: linaId }); assert.deepEqual((await card(x.team, own.id)).owner, { name: 'Sam Reed', id: sam }, 'their projects go to the owner of the app'); await x.team.ok('team/person/remove', { id: (await mail('Amélie')).id }); assert.deepEqual((await card(x.team)).people.map(p => p.name), ['Amélie', 'Lina', 'Paul']); await x.team.ok('team/project/owner', { id, member: sam });
});
test('only the owner makes accounts, and whoever gets one can sign in and be added by anyone', async t => {
  const x = await setup(t), out = x.person(), noor = { name: 'Noor', email: ' Noor@Gmail.com ', password: 'chosen-for-noor' }, raw = who => who('team/account', noor), gate = async () => (await x.person()('enter')).data;
  x.owned = false; assert.equal((await out('enter/new', noor)).status, 403, 'nobody signs up by themselves'); assert.equal((await gate()).first, undefined); assert.equal((await raw(out)).status, 401); assert.equal((await raw(x.amelie)).status, 401); x.owned = true;
  const lina = await x.join('Lina'); await x.team.ok('team/project/add', { id: x.project.id, person: lina.id }); await x.team.ok('team/project/promote', { id: x.project.id, person: lina.id }); await lina.ok('enter', { email: lina.email, password: 'longenough' }); assert.equal((await raw(lina)).status, 403, 'a project manager does not either');
  for (const bad of [{ name: ' ' }, { email: 'noor' }, { password: 'short' }, { email: x.paul.email }]) assert.equal((await x.team('team/account', { ...noor, ...bad })).status, 400, JSON.stringify(bad));
  const ears = await x.paul.listen('client'), made = await x.team.ok('team/account', noor); assert.deepEqual([made.name, made.email], ['Noor', 'noor@gmail.com']); assert.doesNotMatch(JSON.stringify(made), /chosen/); await until(() => ears.some(h => h.chats));
  assert.equal((await out.ok('enter', { email: 'noor@gmail.com', password: 'chosen-for-noor' })).side, 'client'); assert.equal((await x.team.ok('team/state')).me.full, true, 'the owner stays signed in as themselves');
  // They add others to their project, and others add them to theirs.
  const hers = await out.ok('client/project', { name: 'Hers' }), his = await x.paul.ok('client/project', { name: 'His' }); await out.ok('client/project/add', { id: hers.id, person: x.paul.id }); await x.paul.ok('client/project/add', { id: his.id, person: made.id });
  for (const who of [out, x.paul]) assert.deepEqual((await who.ok('client/work')).projects.map(p => p.name).sort(), ['Hers', 'His']);
});

test('the owner of the app can delete an account, and nobody else can', async t => {
  const x = await setup(t, { answer: q => q.texts ? { texts: q.texts.map(x => `[${q.to}] ${x}`) } : { found: [] } }), id = x.project.id, state = () => x.team.ok('team/state'), sam = (await state()).me.id, del = (p, b) => p('team/account/delete', b), card = async (n = id) => (await x.team.ok('team/work')).projects.find(q => q.id === n);
  await x.team.ok('team/project/add', { id, person: x.paul.id }); const k = await x.ticket({ owner: 'Paul' }), his = await x.paul.ok('client/ticket', { project: id, title: 'His idea' }); await x.paul.ok('client/comment', { ticket: k.id, body: 'I will order them' }); await x.paul.ok(`client/file?ticket=${k.id}&name=plan.pdf`, PDF);
  const own = await x.paul.ok('client/project', { name: 'Garden' }), room = await x.paul.ok('client/group', { name: 'Friends', people: [x.amelie.id] }), pair = await x.paul.ok('client/direct', { person: x.amelie.id }); await x.paul.ok('client/send', { chat: pair.chat, body: 'Salut' }); await x.paul.ok('client/send', { chat: x.project.chat, body: 'Bonjour' });
  const { code } = await x.paul.ok('client/project/invite', { id }), intake = (await x.paul.ok('client/intake')).code, link = (await x.team.ok('team/link', { chat: x.paul.id })).code, talk = 'Paul: we order the handles on Monday and fit them on Friday.';
  const alone = await x.paul.ok('client/meeting?title=Private', Buffer.from(talk + ' Alone.')), filed = await x.paul.ok(`client/meeting?title=Site&project=${id}`, Buffer.from(talk + ' Filed.'));
  // Members, project managers and strangers can't, and an owner can't be deleted.
  const lina = await x.join('Lina'); await x.team.ok('team/project/add', { id, person: lina.id }); assert.equal((await del(lina, { chat: x.paul.id })).status, 401); await x.team.ok('team/project/promote', { id, person: lina.id }); await lina.ok('enter', { email: lina.email, password: 'longenough' });
  assert.equal((await del(lina, { chat: x.paul.id })).status, 403); assert.equal((await lina.ok('team/state')).accounts, undefined); assert.equal((await del(x.person(), { chat: x.paul.id })).status, 401); assert.equal((await del(x.team, { member: sam })).status, 403); for (const b of [{}, { chat: 'nobody' }, { member: 999 }, { chat: x.project.chat }, { chat: room.chat }]) assert.equal((await del(x.team, b)).status, 404, JSON.stringify(b));
  assert.deepEqual((await state()).accounts, [{ id: x.amelie.id, name: 'Amélie', email: x.amelie.email }, { id: x.paul.id, name: 'Paul', email: x.paul.email }]);
  // Deleted: signed out at once, and no way back in.
  const ears = await x.paul.listen('client'); await x.team.ok('team/account/delete', { chat: x.paul.id }); await until(() => ears.some(h => h.out)); assert.equal((await x.paul.ok('client/state')).me, null); assert.equal((await x.paul('client/work')).status, 401);
  const door = x.person(); assert.equal((await door('enter', { email: x.paul.email, password: 'longenough' })).status, 401); assert.equal((await door('enter/link?k=' + link)).status, 404); assert.equal((await door('client/project/invite?p=' + code)).status, 404); assert.equal((await door('in/' + intake, { title: 'x', transcript: talk })).status, 404); assert.equal((await del(x.team, { chat: x.paul.id })).status, 404, 'only once');
  for (const [p, b] of [['team/link', { chat: x.paul.id }], ['team/project/add', { id, person: x.paul.id }], ['team/send', { chat: x.paul.id, body: 'Hi', lang: 'en' }]]) assert.equal((await x.team(p, b)).status, 400, p); assert.equal((await x.team('team/intake?chat=' + x.paul.id)).status, 404);
  // Their work stays with their name. What they owned is the owner's, and a new link is needed to come in.
  assert.deepEqual([(await card()).people.map(p => p.name), (await card(own.id)).owner, (await card(own.id)).people], [['Amélie'], { name: 'Sam Reed', id: sam }, []]); const full = await x.team.ok('team/ticket?id=' + k.id); assert.deepEqual([full.talk[0].name, full.talk[0].body, full.files[0].by, full.owner], ['Paul', 'I will order them', 'Paul', 'Paul']); assert.equal((await x.amelie.ok('client/ticket?id=' + his.id)).asker, 'Paul'); assert.equal((await x.team.ok('team/messages?chat=' + x.project.chat)).find(m => m.body === 'Bonjour').name, 'Paul');
  const hers = await x.amelie.ok('client/state'), theirs = hers.chats.find(c => c.id === pair.chat); assert.deepEqual([theirs.name, theirs.closed, theirs.last.body, hers.contacts.some(c => c.name === 'Paul'), hers.chats.find(c => c.id === room.chat).people.map(p => p.name)], ['Paul', true, 'Salut', false, ['Amélie']]); assert.equal((await x.amelie('client/send', { chat: pair.chat, body: 'Tu es là ?' })).status, 400);
  const left = await x.team.ok('team/meetings'); assert.deepEqual(left.map(m => [m.id, m.name]), [[filed.id, 'Paul']]); assert.equal(x.store.q('SELECT transcript || title AS s FROM meetings WHERE id = ?').get(alone.id).s, ''); assert.deepEqual((await state()).accounts.map(a => a.name), ['Amélie']);
  // A project manager can be deleted as well. The email is free for a new account, which starts with nothing.
  const manager = (await state()).team.find(m => m.name === 'Lina').id; await x.team.ok('team/account/delete', { member: manager }); assert.equal((await lina('team/work')).status, 401); assert.equal((await lina('enter', { email: lina.email, password: 'longenough' })).status, 401); assert.deepEqual((await state()).team.map(m => m.name), ['Sam Reed']); assert.ok(!(await state()).accounts.some(a => a.name === 'Lina'));
  await door.ok('enter/new', { name: 'Paul', email: x.paul.email, password: 'longenough' }); assert.deepEqual((await door.ok('client/work')).projects, []); assert.equal((await door.ok('client/state')).chats.length, 1); await x.restart(); assert.deepEqual((await state()).accounts.map(a => a.name), ['Amélie', 'Paul']); assert.equal((await card()).people.length, 1);
});
