import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../lib/store.js';
import { createApp } from '../lib/app.js';
import { sort, fileText, download, pieces, tongue, when } from '../lib/meetings.js';

const until = async (fn, ms = 4000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + fn); await new Promise(r => setTimeout(r, 10)); } };
const TALK = '00:00:01 Speaker 1\nBonjour à tous, nous parlons du projet et de la livraison.\n00:00:09 Speaker 2\nOui, il faut livrer vendredi.\n'.repeat(3), SUM = '## Décisions\n- Livrer vendredi avec les nouveaux plans';

async function setup(t, { answer = s => 'EN ' + s, ...opts } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'meet-')), store = new Store(dir), asked = [], errors = []; store.saveKeys({ groq: 'x' });
  const language = { claude: null, groq: { ask: async q => { asked.push(q.user); return answer(q.user, asked.length); }, onBackup: false } };
  const make = () => createApp({ store, makeLanguage: () => language, log: e => errors.push(e), ...opts }); let app = make(); await new Promise(r => app.listen(0, '127.0.0.1', r));
  const x = { store, asked, errors, language, get base() { return `http://127.0.0.1:${app.address().port}/api/`; }, restart: async () => { await app.stop(); app = make(); await new Promise(r => app.listen(0, '127.0.0.1', r)); } };
  x.person = () => { let cookie = ''; const p = async (path, body) => { const r = await fetch(x.base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'X-Chat': '1', cookie }, body: body === undefined || body instanceof Buffer ? body : JSON.stringify(body) }); const c = r.headers.getSetCookie(); if (c.length) cookie = c.map(v => v.split(';')[0]).filter(v => !v.endsWith('=')).join('; '); return { status: r.status, data: await r.json() }; }; p.cookie = () => cookie; return p; };
  x.team = x.person(); await x.team('enter/new', { name: 'Sam', email: 'sam@example.com', password: 'longenough' }); await x.team('enter/own', {}); x.client = x.person(); await x.client('enter/new', { name: 'Amélie', email: 'amelie@example.com', password: 'longenough' });
  x.code = (await x.client('client/intake')).data.code; x.zap = async (data, type = 'application/json', code = x.code) => { const r = await fetch(x.base + 'in/' + code, { method: 'POST', headers: type ? { 'Content-Type': type, 'User-Agent': 'Zapier' } : {}, body: typeof data === 'string' || data instanceof FormData ? data : JSON.stringify(data) }); return { status: r.status, data: await r.json() }; };
  x.list = async () => (await x.team('team/meetings')).data; x.settled = n => until(async () => { const l = await x.list(); return l.length === n && l.every(m => ['done', 'failed'].includes(m.state)) && l; }); x.read = async id => (await x.team('team/meeting?id=' + id)).data;
  t.after(async () => { await app.stop(); await new Promise(r => setTimeout(r, 20)); store.close(); rmSync(dir, { recursive: true, force: true }); }); return x;
}

test('fields are recognised whatever they are called', () => {
  const held = '2026-12-15T09:30:00Z', want = { title: 'Point projet', transcript: TALK.trim(), summary: SUM };
  for (const [what, d] of Object.entries({
    plain: { title: 'Point projet', transcript: TALK, summary: SUM, start_time: held, file_id: 'f1' },
    renamed: { 'File Name': 'Point projet.m4a', 'Transcript Content': TALK, 'AI Summary': SUM, 'Created At': held, 'File ID': 'f1', 'User Name': 'Amélie' },
    nested: { data: { file: { id: 'f1', name: 'Point projet' }, transcript_summary: { transcript: TALK, summary: SUM }, recordedAt: held } },
    flat: { transcript_summary__title: 'Point projet', transcript_summary__transcript: TALK, transcript_summary__summary: SUM, meeting_date: String(Date.parse(held) / 1000), recording_id: 'f1' },
    french: { Titre: 'Point projet', Transcription: TALK, Résumé: SUM, Date: held, meeting_id: 'f1' },
    json_in_a_field: { payload: JSON.stringify({ title: 'Point projet', transcript: TALK, notes: SUM, date: held, fileId: 'f1' }) }
  })) { const s = sort(d); assert.deepEqual({ title: s.title, transcript: s.transcript, summary: s.summary }, want, what); assert.equal(s.held, Date.parse(held), what); assert.equal(s.id, 'f1', what); }
});
test('speaker lists become text, unknown names fall back to the longest text, and the rest is kept', () => {
  assert.equal(sort({ transcript: [{ speaker: 'Amélie', content: 'Bonjour' }, { speaker: 'Paul', content: 'Salut' }] }).transcript, 'Amélie: Bonjour\nPaul: Salut');
  const s = sort({ zzz: TALK.repeat(2), colour: 'blue' }); assert.equal(s.transcript, TALK.repeat(2).trim()); assert.deepEqual(s.rest, [['colour', 'blue']]);
  const f = sort({ transcript_file: 'https://zapier.com/engine/hydrate/1', summary: SUM }); assert.deepEqual([f.files, f.transcript], [{ transcript: 'https://zapier.com/engine/hydrate/1' }, '']);
  assert.equal(when('nonsense'), null); assert.equal(when('3600'), null); assert.equal(when('1765791000000'), 1765791000000);
});
test('files: text in any encoding, subtitles and Word are read; PDF is not', () => {
  assert.equal(fileText(Buffer.from('R\xe9union', 'latin1')), 'Réunion'); assert.equal(fileText(Buffer.from('﻿Réunion')), 'Réunion'); assert.equal(fileText(Buffer.from('%PDF-1.7 x')), '');
  assert.equal(fileText(Buffer.from('1\n00:00:01,000 --> 00:00:04,000\nBonjour\n\n2\n00:00:05,000 --> 00:00:06,000\nOui')), '00:00:01\nBonjour\n\n00:00:05\nOui');
  const xml = deflateRawSync(Buffer.from('<w:p><w:t>R&#233;union &amp; plans</w:t></w:p><w:p><w:t>Fin</w:t></w:p>')), name = Buffer.from('word/document.xml'), l = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22);
  l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(name.length, 26); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(xml.length, 20); c.writeUInt16LE(name.length, 28); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 10); e.writeUInt32LE(30 + name.length + xml.length, 16);
  assert.equal(fileText(Buffer.concat([l, name, xml, c, name, e])), 'Réunion & plans\nFin');
});
test('files are fetched only from Zapier, Plaud and Amazon storage, also after a redirect', async () => {
  const seen = [], get = to => async u => { seen.push(u.href); return u.hostname === 'zapier.com' ? new Response(null, { status: 302, headers: { location: to } }) : new Response('Bonjour'); };
  assert.equal(await download('https://zapier.com/engine/hydrate/1', get('https://files.s3.us-east-1.amazonaws.com/a.txt')), 'Bonjour');
  for (const bad of ['http://zapier.com/x', 'https://evil.com/x', 'https://zapier.com.evil.com/', 'https://ec2-10-0-0-1.compute.amazonaws.com/', 'http://169.254.169.254/', 'https://s3' + '-'.repeat(200) + '.example/']) { const n = seen.length; assert.equal(await download(bad, get('')), ''); assert.equal(seen.length, n, bad); assert.equal(await download('https://zapier.com/1', get(bad)), '', bad); }
});
test('long text is cut at line ends and nothing is lost', () => { const p = pieces(TALK.repeat(40), 3200); assert.ok(p.length > 3 && p.every(x => x.length <= 3200)); assert.equal(p.join(''), TALK.repeat(40)); assert.deepEqual([tongue(TALK), tongue('We will deliver the plans on Friday and that is it'), tongue('123')], ['fr', 'en', 'none']); });

test('a Plaud meeting arrives: sorted, title and summary in English, the transcript only when asked', async t => {
  const x = await setup(t), r = await x.zap({ title: 'Point projet', transcript: TALK.repeat(30), summary: SUM, created_at: '2026-12-15T09:30:00Z', app: 'Plaud' }); assert.equal(r.status, 200); assert.equal(r.data.received.title, 'Point projet');
  const [m] = await x.settled(1); assert.deepEqual([m.name, m.source, m.titleEn, m.seen, m.lang], ['Amélie', 'Plaud', 'EN Point projet', false, 'fr']); assert.equal(x.asked.length, 1);
  await x.team('team/meeting/translate', { id: m.id }); await until(async () => { const f = await x.read(m.id); return f.state === 'done' && f.done === f.parts && f.parts > 1; }); const f = await x.read(m.id); assert.equal(f.summaryEn, SUM); assert.match(f.transcriptEn, /^EN 00:00:01/);
  await x.team('team/meeting/seen', { id: m.id }); assert.equal((await x.list())[0].seen, true); assert.deepEqual(x.errors, []);
});
test('every way Zapier can send it works: form, files, raw text and several at once', async t => {
  const x = await setup(t); assert.equal((await x.zap(new URLSearchParams({ title: 'Form', transcript: TALK }).toString(), 'application/x-www-form-urlencoded')).status, 200);
  const f = new FormData(); f.append('title', 'File'); f.append('transcript', new Blob([TALK + 'a']), 'talk.txt'); f.append('summary', new Blob([SUM]), 'summary.md'); assert.equal((await x.zap(f, null)).status, 200);
  assert.equal((await x.zap(TALK + 'b', 'text/plain')).status, 200); assert.equal((await x.zap([{ title: 'A', transcript: TALK + 'c' }, { title: 'B', transcript: TALK + 'd' }])).data.received.length, 2);
  const l = await x.settled(5), file = await x.read(l.find(m => m.title === 'File').id); assert.deepEqual([file.transcript, file.summary], [TALK + 'a', SUM]);
});
test('sent twice is kept once, a redone summary updates it, and a different meeting is never overwritten', async t => {
  const x = await setup(t), one = { file_id: 'f1', title: 'Lundi', transcript: TALK, summary: SUM, date: '2026-12-14T09:00:00Z' }; await x.zap(one); const [m] = await x.settled(1); await x.team('team/meeting/seen', { id: m.id }); assert.equal((await x.zap(one)).data.received.already_had_it, true); assert.equal((await x.list())[0].seen, true);
  await x.zap({ ...one, summary: SUM + '\n- Appeler Paul' }); const [n] = await x.settled(1); assert.equal(n.seen, false); await until(async () => /Appeler Paul/.test((await x.read(n.id)).summaryEn));
  await x.zap({ ...one, transcript: TALK + 'Autre', date: '2026-12-15T09:00:00Z' }); await x.settled(2);
});
test('a link to a file is fetched; one that cannot be read keeps the link', async t => {
  const x = await setup(t, { fetchFile: async u => u.endsWith('ok') ? TALK : '' }); await x.zap({ title: 'Lien', transcript_url: 'https://zapier.com/engine/hydrate/ok' }); const [m] = await x.settled(1); assert.equal((await x.read(m.id)).transcript, TALK);
  await x.zap({ title: 'PDF', transcript_url: 'https://zapier.com/engine/hydrate/pdf' }); const f = await x.read((await x.settled(2)).find(m => m.title === 'PDF').id); assert.deepEqual(f.files, { transcript: 'https://zapier.com/engine/hydrate/pdf' });
});
test('nothing usable: the sender is told why, and so is the client', async t => {
  const x = await setup(t), r = await x.zap({ colour: 'blue' }); assert.equal(r.status, 400); assert.match(r.data.error, /leave Data empty/); assert.ok((await x.client('client/intake')).data.trouble); assert.equal((await x.list()).length, 0);
  await x.zap({ transcript: TALK }); assert.equal((await x.client('client/intake')).data.trouble, null);
});
test('addresses are secret, separate per client, and can be replaced', async t => {
  const x = await setup(t), other = x.person(); await other('enter/new', { name: 'Paul', email: 'paul@example.com', password: 'longenough' }); assert.equal((await x.zap({ transcript: TALK }, 'application/json', 'wrong')).status, 404); await x.zap({ transcript: TALK }); await x.settled(1);
  assert.equal((await other('client/meetings')).data.length, 0); const [m] = (await x.client('client/meetings')).data; assert.equal((await x.client('client/meeting?id=' + m.id)).data.transcript.length > 0, true); assert.equal('error' in m, false); assert.equal((await other('client/meeting?id=' + m.id)).status, 404); assert.equal((await x.client('team/meeting/delete', { id: m.id })).status, 401); assert.notEqual((await other('client/intake')).data.code, x.code);
  for (const p of ['team/meetings', 'team/meeting?id=1', 'team/intake?chat=1']) assert.equal((await x.client(p)).status, 401);
  const chat = (await x.list())[0].chat; assert.equal((await x.team('team/intake?chat=' + chat)).data.code, x.code); await x.team('team/intake/reset', { chat }); assert.equal((await x.zap({ transcript: TALK + 'x' })).status, 404);
});
test('clients can upload by hand, and a deleted meeting can be brought back', async t => {
  const x = await setup(t); assert.equal((await x.client('client/meeting?title=' + encodeURIComponent('Réunion.txt'), Buffer.from(TALK))).data.title, 'Réunion'); assert.equal((await x.client('client/meeting?title=a', Buffer.from('%PDF-1.4 aaaaaaaaaaaaaaaaaaaaaaa'))).status, 400);
  const [m] = await x.settled(1); assert.equal(m.source, 'Upload'); await x.team('team/meeting/delete', { id: m.id }); assert.equal((await x.list()).length, 0); await x.team('team/meeting/delete', { id: m.id, undo: true }); assert.equal((await x.list()).length, 1);
});
test('English meetings use no translation, and a stop half-way continues where it was', async t => {
  let hold = false; const x = await setup(t, { answer: async s => { while (hold) await new Promise(r => setTimeout(r, 5)); return 'EN ' + s; } }); await x.zap({ title: 'Kick-off', transcript: 'We will deliver the plans on Friday and that is the end of it.' }); await x.settled(1); assert.equal(x.asked.length, 0);
  await x.zap({ title: 'Longue', transcript: TALK.repeat(40) }); const m = (await x.settled(2)).find(m => m.title === 'Longue'); await x.team('team/meeting/translate', { id: m.id }); await until(async () => (await x.read(m.id)).done >= 1); hold = true; const n = (await x.read(m.id)).done; await x.restart(); hold = false;
  await until(async () => { const f = await x.read(m.id); return f.state === 'done' && f.done === f.parts; }); assert.ok(n >= 1); assert.equal((await x.read(m.id)).transcriptEn.match(/Speaker 1/g).length, 120); assert.deepEqual(x.errors, []);
});
test('live: the team is told, and the client’s line carries no translation', async t => {
  const x = await setup(t), read = async (who, p) => { const r = await fetch(x.base + p, { headers: { cookie: who.cookie() } }), o = { text: '' }; (async () => { try { for await (const c of r.body) o.text += Buffer.from(c).toString(); } catch { /* closed */ } })(); return o; };
  const a = await read(x.team, 'team/events'), b = await read(x.client, 'client/events'); await x.zap({ title: 'Point', transcript: TALK }); await until(() => a.text.includes('EN Point') && b.text.includes('"meetings":true')); assert.doesNotMatch(b.text, /EN |Point/);
});
