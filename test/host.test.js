// The app as a host such as Railway starts it: with its own port, a volume and a proxy in front.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), freePort = () => new Promise(r => { const s = createServer().listen(0, () => { const { port } = s.address(); s.close(() => r(port)); }); });
const start = env => { const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server.js'], { cwd: root, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, RAILWAY_PROJECT_ID: 'x', ...env } }); p.said = ''; for (const s of [p.stdout, p.stderr]) s.on('data', d => { p.said += d; }); p.over = new Promise(r => p.on('close', r)); return p; };

test('on Railway it does not start without a volume', async () => { const p = start({ PORT: String(await freePort()) }); assert.equal(await p.over, 1); assert.match(p.said, /no volume/); });

test('on Railway it uses the port, the volume and the visitor’s address, and only the password makes an owner', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'host-')), port = await freePort(), p = start({ PORT: String(port), RAILWAY_VOLUME_MOUNT_PATH: dir, TEAM_PASSWORD: 'start-here' }); t.after(async () => { p.kill(); await p.over; rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const base = `http://127.0.0.1:${port}`, call = (path, body, from = '1.1.1.1', cookie = '') => fetch(base + '/api/' + path, { method: 'POST', headers: { 'X-Chat': '1', 'x-real-ip': from, 'x-forwarded-for': '9.9.9.9', 'x-forwarded-proto': 'https', cookie }, body: JSON.stringify(body) });
  for (let i = 0; i < 100; i++) { if (await fetch(base + '/health').then(r => r.ok, () => false)) break; await new Promise(r => setTimeout(r, 100)); }
  assert.deepEqual(await (await fetch(base + '/health')).json(), { ok: true });
  const me = await call('enter/new', { name: 'Sam', email: 'sam@example.com', password: 'longenough' }), set = me.headers.getSetCookie(); assert.equal(me.status, 200); assert.match(set[0], /; Secure/); const cookie = set[0].split(';')[0];
  assert.equal((await call('enter/own', {}, '1.1.1.1', cookie)).status, 403); assert.equal((await call('enter/own', { password: 'start-here' }, '1.1.1.1', cookie)).status, 200);
  const wrong = { email: 'sam@example.com', password: 'not this one' }; let last; for (let i = 0; i < 11; i++) last = await call('enter', wrong, '2.2.2.2'); assert.equal(last.status, 429, 'too many tries from one address'); assert.equal((await call('enter', wrong, '3.3.3.3')).status, 401, 'someone else can still sign in');
  for (let i = 0; i < 30; i++) last = await call('enter', wrong, '4.4.4.' + i); assert.equal(last.status, 429, 'too many tries for one account, from many addresses');
});
