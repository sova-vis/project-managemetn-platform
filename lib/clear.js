// Asked for by the owner: empties the live site once, before it opens. Every account, project, message and file goes.
// The keys, the business settings and today's use stay. It does nothing on any other address, and never runs twice.
import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export const SITE = 'project-managemetn-platform-production.up.railway.app', MARK = 'cleared-2026-12-18';

export function clearOnce(store, site, log = console.log) {
  if (site !== SITE || store.get(MARK)) return false;
  const db = store.db, tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%' AND name <> 'kv'").all().map(t => t.name);
  db.exec('PRAGMA foreign_keys = OFF; PRAGMA secure_delete = ON; BEGIN IMMEDIATE');
  try {
    for (const t of tables) db.exec(`DELETE FROM "${t}"`);
    db.exec("DELETE FROM kv WHERE key NOT IN ('settings', 'used')"); store.saveSettings({ people: [] });       // the list of colleagues' names goes with their accounts
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; } finally { db.exec('PRAGMA foreign_keys = ON'); }
  let files = 0; for (const folder of ['audio', 'files']) { const dir = join(store.dir, folder); let names = []; try { names = readdirSync(dir); } catch { /* no such folder yet */ } for (const n of names) { rmSync(join(dir, n), { force: true }); files++; } }
  db.exec('VACUUM; PRAGMA wal_checkpoint(TRUNCATE)'); store.set(MARK, Date.now()); log(`Cleared once, as asked: ${tables.length} tables and ${files} files.`); return true;
}
