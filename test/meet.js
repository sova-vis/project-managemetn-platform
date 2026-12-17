// The stand-ins and the people the meeting tests share.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../lib/store.js';
import { createApp } from '../lib/app.js';

export const until = async (fn, ms = 4000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('Timed out: ' + fn); await new Promise(r => setTimeout(r, 10)); } };
export const TALK = '00:00:01 Speaker 1\nBonjour à tous, nous parlons du projet et de la livraison.\n00:00:09 Speaker 2\nOui, il faut livrer vendredi.\n'.repeat(3); export const SUM = '## Décisions\n- Livrer vendredi avec les nouveaux plans';

export async function setup(t, { answer = s => 'EN ' + s, find = () => [], ...opts } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'meet-')), store = new Store(dir), asked = [], read = [], errors = []; store.saveKeys({ groq: 'x' });
  const language = { claude: null, groq: { ask: async q => { if (q.schema?.required[0] === 'found') { const d = JSON.parse(q.user); read.push(d); const out = await find(d, read.length); return typeof out === 'string' ? out : JSON.stringify({ found: out }); } if (q.schema) { const d = JSON.parse(q.user); return JSON.stringify({ texts: d.texts.map(t => (d.to === 'French' ? 'FR ' : 'EN ') + t) }); } asked.push(q.user); return answer(q.user, asked.length); }, onBackup: false } };
  const make = () => createApp({ store, makeLanguage: () => language, log: e => errors.push(e), translatePause: 0, ideasPause: 0, ...opts }); let app = make(); await new Promise(r => app.listen(0, '127.0.0.1', r));
  const x = { store, asked, reads: read, errors, language, get base() { return `http://127.0.0.1:${app.address().port}/api/`; }, restart: async () => { await app.stop(); app = make(); await new Promise(r => app.listen(0, '127.0.0.1', r)); } };
  x.person = () => { let cookie = ''; const p = async (path, body) => { if (path === 'enter/new' && x.owned) { const made = await x.team('team/account', body); return made.status === 200 ? p('enter', { email: body.email, password: body.password }) : made; } const r = await fetch(x.base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'X-Chat': '1', cookie }, body: body === undefined || body instanceof Buffer ? body : JSON.stringify(body) }); const c = r.headers.getSetCookie(); if (c.length) cookie = c.map(v => v.split(';')[0]).filter(v => !v.endsWith('=')).join('; '); return { status: r.status, data: await r.json() }; }; p.cookie = () => cookie; return p; };
  x.team = x.person(); await x.team('enter/new', { name: 'Sam', email: 'sam@example.com', password: 'longenough' }); await x.team('enter/own', {}); x.owned = true; x.client = x.person(); await x.client('enter/new', { name: 'Amélie', email: 'amelie@example.com', password: 'longenough' });
  x.code = (await x.client('client/intake')).data.code; x.zap = async (data, type = 'application/json', code = x.code) => { const r = await fetch(x.base + 'in/' + code, { method: 'POST', headers: type ? { 'Content-Type': type, 'User-Agent': 'Zapier' } : {}, body: typeof data === 'string' || data instanceof FormData ? data : JSON.stringify(data) }); return { status: r.status, data: await r.json() }; };
  x.list = async () => (await x.team('team/meetings')).data; x.settled = n => until(async () => { const l = await x.list(); return l.length === n && l.every(m => ['done', 'failed'].includes(m.state)) && l; }); x.read = async id => (await x.team('team/meeting?id=' + id)).data; x.found = n => until(async () => { const l = await x.list(); return l.length === n && l.every(m => ['done', 'failed'].includes(m.ideasState)) && l; });
  t.after(async () => { await app.stop(); await new Promise(r => setTimeout(r, 20)); store.close(); rmSync(dir, { recursive: true, force: true }); }); return x;
}

