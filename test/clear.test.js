import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../lib/store.js';
import { createApp } from '../lib/app.js';
import { clearOnce, SITE } from '../lib/clear.js';

test('the live site is emptied once: everything goes except the keys and settings, and nowhere else', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'clear-')); let store = new Store(dir), app; const errors = [];
  const open = async () => { app = createApp({ store, password: 'start-here', makeLanguage: () => ({ claude: null, groq: null }), log: e => errors.push(e) }); await new Promise(r => app.listen(0, '127.0.0.1', r)); };
  const again = async site => { await app.stop(); store.close(); store = new Store(dir); const done = clearOnce(store, site, () => {}); await open(); return done; };
  const go = async (path, body, cookie = '') => { const r = await fetch(`http://127.0.0.1:${app.address().port}/api/${path}`, { method: body ? 'POST' : 'GET', headers: { 'X-Chat': '1', 'x-forwarded-for': '9.9.9.9', cookie }, body: body && JSON.stringify(body) }); return { status: r.status, data: await r.json(), cookie: r.headers.getSetCookie().map(c => c.split(';')[0]).filter(c => !c.endsWith('=')).join('; ') }; };
  const rows = () => store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name <> 'kv'").all().reduce((n, x) => n + store.db.prepare(`SELECT COUNT(*) AS n FROM "${x.name}"`).get().n, 0);
  t.after(async () => { await app.stop(); store.close(); rmSync(dir, { recursive: true, force: true }); assert.deepEqual(errors, []); }); await open(); assert.equal(rows(), 0);
  const owner = { name: 'Sam', email: 'sam@example.com', password: 'longenough' }, start = async o => { const a = await go('enter/new', o); assert.equal(a.status, 200); const b = await go('enter/own', { password: 'start-here' }, a.cookie); assert.equal(b.data.side, 'team'); return b.cookie; };
  let sam = await start(owner); assert.equal((await go('team/account', { name: 'Paul', email: 'paul@example.com', password: 'longenough' }, sam)).status, 200); const p = (await go('team/project', { name: 'Kitchen' }, sam)).data; assert.equal((await go('team/ticket', { title: 'Handles', project: p.id }, sam)).status, 200);
  store.saveKeys({ groq: 'kept-key' }); store.saveSettings({ businessName: 'Atelier' }); writeFileSync(join(dir, 'audio', 'a.ogg'), 'x'); writeFileSync(join(dir, 'files', 'b'), 'x');
  const full = rows(); for (const site of [undefined, '', 'localhost', 'other.up.railway.app']) { assert.equal(await again(site), false); assert.equal(rows(), full, 'nothing happens anywhere else'); } assert.equal((await go('enter', { email: owner.email, password: owner.password })).status, 200);

  assert.equal(await again(SITE), true); assert.equal(rows(), 0); assert.deepEqual([readdirSync(join(dir, 'audio')), readdirSync(join(dir, 'files'))], [[], []]);
  assert.deepEqual([store.keys.groq, store.settings.businessName, store.settings.people], ['kept-key', 'Atelier', []]); assert.doesNotMatch(readFileSync(join(dir, 'chat.db'), 'latin1'), /paul@example|sam@example|Handles|Kitchen/, 'nothing is left in the file either');
  assert.equal((await go('team/state', undefined, sam)).data.signedIn, false); assert.equal((await go('enter', { email: owner.email, password: owner.password })).status, 401); assert.equal((await go('enter')).data.first, true);
  // The same email can start again, and a restart leaves the new accounts alone.
  sam = await start({ ...owner, password: 'a-new-password' }); assert.equal((await go('team/account', { name: 'Paul', email: 'paul@example.com', password: 'longenough' }, sam)).status, 200); const now = rows();
  assert.equal(await again(SITE), false); assert.equal(rows(), now); assert.equal((await go('enter', { email: owner.email, password: 'a-new-password' })).status, 200); assert.equal((await go('enter', { email: 'paul@example.com', password: 'longenough' })).status, 200); assert.equal((await go('enter')).data.first, undefined);
});
