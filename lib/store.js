// Chats, messages, settings and keys, kept in the data folder.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const DEFAULTS = { businessName: '', about: '', words: [], people: [] };
const whole = m => ({ ...m, doubts: JSON.parse(m.doubts), given: JSON.parse(m.given) });
const LIVE = '(c.project IS NULL OR NOT EXISTS(SELECT 1 FROM projects p WHERE p.id = c.project AND p.gone = 1))';      // the chat of a deleted project is put away with it
export const STAGES = ['planned', 'progress', 'review', 'done'];

export class Store {
  constructor(dir) {
    this.dir = dir; this.audio = join(dir, 'audio'); mkdirSync(this.audio, { recursive: true });
    this.db = new DatabaseSync(join(dir, 'chat.db'));
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, name TEXT NOT NULL, created INTEGER NOT NULL, read_to INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS messages(
        id INTEGER PRIMARY KEY AUTOINCREMENT, chat TEXT NOT NULL, nonce TEXT NOT NULL, ts INTEGER NOT NULL,
        who TEXT NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', lang TEXT, english TEXT NOT NULL DEFAULT '', doubts TEXT NOT NULL DEFAULT '[]',
        file TEXT, mime TEXT, seconds REAL, state TEXT NOT NULL, error TEXT, UNIQUE(chat, nonce));
      CREATE INDEX IF NOT EXISTS by_chat ON messages(chat, id);
      CREATE TABLE IF NOT EXISTS members(chat TEXT NOT NULL, person TEXT NOT NULL, since INTEGER NOT NULL, joined INTEGER NOT NULL, PRIMARY KEY(chat, person));
      CREATE TABLE IF NOT EXISTS tickets(
        id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', status TEXT NOT NULL, priority INTEGER NOT NULL, pos INTEGER NOT NULL,
        due TEXT, owner TEXT NOT NULL DEFAULT '', chat TEXT, message INTEGER, created INTEGER NOT NULL, changed INTEGER NOT NULL, gone INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, until INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS seen(reader TEXT NOT NULL, what TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY(reader, what));
      CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS team(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE, pass TEXT, full INTEGER NOT NULL DEFAULT 0, linked INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS links(code TEXT PRIMARY KEY, member INTEGER, chat TEXT, until INTEGER NOT NULL);`);
    const column = (table, name, type) => { if (!this.db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === name)) this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`); };
    column('messages', 'added', 'INTEGER NOT NULL DEFAULT 0');       // put in by the team from somewhere else, so clients never see it
    column('messages', 'author', 'TEXT');                             // in a group: which client wrote it
    column('messages', 'given', "TEXT NOT NULL DEFAULT '{}'");       // { en, fr }: translations of exactly what was sent, which clients may read too
    column('chats', 'kind', "TEXT NOT NULL DEFAULT 'direct'");        // a direct chat is also the person it belongs to
    column('chats', 'invite', 'TEXT');
    column('chats', 'project', 'INTEGER');                            // the group chat a project made for itself
    column('chats', 'pair', 'TEXT');                                  // two people writing to each other: both ids. Nobody else reads it, the project managers neither
    column('chats', 'holder', 'TEXT');                                // which member started this group, and looks after it
    column('messages', 'by', 'TEXT');                                 // in a group: which project manager wrote it
    column('chats', 'member', 'INTEGER');       // someone who became a project manager: their account lives in team from then on
    column('team', 'given', 'INTEGER');                               // which project owner gave them access
    column('chats', 'closed', 'INTEGER NOT NULL DEFAULT 0');          // when the account was deleted. Only the name stays, for what they wrote
    column('chats', 'email', 'TEXT'); column('chats', 'pass', 'TEXT'); this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS chat_email ON chats(email)');
    column('sessions', 'member', 'INTEGER'); column('sessions', 'chat', 'TEXT');
    this.cache = new Map(); this.keyFile = join(dir, 'keys.json');
  }
  q(sql) { let s = this.cache.get(sql); if (!s) this.cache.set(sql, s = this.db.prepare(sql)); return s; }
  get(key, or = null) { const r = this.q('SELECT value FROM kv WHERE key = ?').get(key); return r ? JSON.parse(r.value) : or; }
  set(key, value) { this.q('INSERT INTO kv(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value)); }

  get settings() { return { ...DEFAULTS, ...this.get('settings', {}) }; }
  saveSettings(patch) { this.set('settings', { ...this.settings, ...patch }); return this.settings; }

  // Keys from the server's environment win, so a hosted copy needs no key file.
  get keys() {
    let k = {}; try { if (existsSync(this.keyFile)) k = JSON.parse(readFileSync(this.keyFile, 'utf8')); } catch { /* unreadable file: treat as no keys */ }
    return { elevenlabs: process.env.ELEVENLABS_API_KEY || k.elevenlabs || '', claude: process.env.ANTHROPIC_API_KEY || k.claude || '', groq: process.env.GROQ_API_KEY || k.groq || '' };
  }
  saveKeys(patch) {
    let k = {}; try { k = JSON.parse(readFileSync(this.keyFile, 'utf8')); } catch { /* first key */ }
    writeFileSync(this.keyFile + '.tmp', JSON.stringify({ ...k, ...patch }, null, 2), { mode: 0o600 }); renameSync(this.keyFile + '.tmp', this.keyFile);
  }

  addColleague(name, full, linked = false) { return Number(this.q('INSERT INTO team(name, full, linked, created) VALUES(?, ?, ?, ?)').run(name, full ? 1 : 0, linked ? 1 : 0, Date.now()).lastInsertRowid); }
  addSession(token, until, member = null, chat = null) { this.q('DELETE FROM sessions WHERE until < ?').run(Date.now()); this.q('INSERT INTO sessions(token, until, member, chat) VALUES(?, ?, ?, ?)').run(token, until, member, chat); }
  session(token) { return this.q('SELECT * FROM sessions WHERE token = ? AND until > ?').get(token, Date.now()); }
  endSession(token) { this.q('DELETE FROM sessions WHERE token = ?').run(token); }

  addChat(id, token, name) { this.q('INSERT INTO chats(id, token, name, created) VALUES(?, ?, ?, ?)').run(id, token, name, Date.now()); return this.chat(id); }
  chat(id) { return this.q('SELECT * FROM chats WHERE id = ?').get(id); }
  chatByToken(token) { return this.q('SELECT * FROM chats WHERE token = ?').get(token); }
  chats() {
    return this.q(`SELECT c.id, c.name, c.email, c.created, c.kind, c.invite, c.holder, c.closed > 0 AS closed, c.member IS NOT NULL AS moved, EXISTS(SELECT 1 FROM members WHERE person = c.id) AS grouped, m.id AS last, (SELECT COUNT(*) FROM messages u WHERE u.chat = c.id AND u.who = 'client' AND u.id > c.read_to) AS unread
      FROM chats c LEFT JOIN messages m ON m.id = (SELECT MAX(id) FROM messages WHERE chat = c.id) WHERE c.pair IS NULL AND ${LIVE} AND ((c.member IS NULL AND c.closed = 0) OR m.id IS NOT NULL) ORDER BY COALESCE(m.ts, c.created) DESC LIMIT 500`).all()
      .map(c => ({ ...c, grouped: !!c.grouped, moved: !!c.moved, closed: !!c.closed, last: c.last ? this.message(c.last) : null, ...(c.kind === 'group' && { people: this.members(c.id) }) }));
  }

  /* ---------- groups ---------- */
  addGroup(id, name, invite, { project = null, pair = null, holder = null } = {}) { this.q("INSERT INTO chats(id, token, name, created, kind, invite, project, pair, holder) VALUES(?, ?, ?, ?, 'group', ?, ?, ?, ?)").run(id, 'group:' + id, name, Date.now(), invite, project, pair, holder); return this.chat(id); }
  pairOf(a, b) { return this.q('SELECT * FROM chats WHERE pair = ?').get([a, b].sort().join('|')); }
  editChat(id, p) { if (p.name) this.q('UPDATE chats SET name = ? WHERE id = ?').run(p.name, id); if (p.invite) this.q('UPDATE chats SET invite = ? WHERE id = ?').run(p.invite, id); return this.chat(id); }
  groupByInvite(code) { return this.q("SELECT * FROM chats WHERE kind = 'group' AND invite = ?").get(code); }
  members(chat) { return this.q('SELECT c.id, c.name, m.since FROM members m JOIN chats c ON c.id = m.person WHERE m.chat = ? AND c.member IS NULL ORDER BY m.joined, c.name').all(chat); }
  member(chat, person) { return this.q('SELECT * FROM members WHERE chat = ? AND person = ?').get(chat, person); }
  groupsOf(person) { return this.q(`SELECT c.*, m.since FROM members m JOIN chats c ON c.id = m.chat WHERE m.person = ? AND ${LIVE} ORDER BY m.joined`).all(person); }
  // How far a client has read in each of their chats. The team's own mark is on the chat itself.
  readTo(person, chat) { return this.q('SELECT ts FROM seen WHERE reader = ? AND what = ?').get(person, 'c' + chat)?.ts ?? 0; }
  readBy(person, chat) { this.q('INSERT INTO seen(reader, what, ts) VALUES(?, ?, COALESCE((SELECT MAX(id) FROM messages WHERE chat = ?), 0)) ON CONFLICT(reader, what) DO UPDATE SET ts = excluded.ts').run(person, 'c' + chat, chat); }
  isClient(name) { return !!this.q("SELECT 1 FROM chats WHERE kind = 'direct' AND substr(name, 1, 40) = ?").get(name); }
  // since: people see what is written after they join, not what was said before.
  addMember(chat, person) { this.q('INSERT OR IGNORE INTO members(chat, person, since, joined) VALUES(?, ?, COALESCE((SELECT MAX(id) FROM messages), 0), ?)').run(chat, person, Date.now()); }
  removeMember(chat, person) { this.q('DELETE FROM members WHERE chat = ? AND person = ?').run(chat, person); }
  removeGroup(id) {                                       // returns the voice files that can go too
    const files = this.q('SELECT file FROM messages WHERE chat = ? AND file IS NOT NULL').all(id).map(r => r.file);
    this.all(() => { for (const sql of ['DELETE FROM messages WHERE chat = ?', 'DELETE FROM members WHERE chat = ?', "DELETE FROM chats WHERE id = ? AND kind = 'group'", 'UPDATE tickets SET chat = NULL, message = NULL WHERE chat = ?']) this.q(sql).run(id); });
    return files;
  }
  all(fn) { this.db.exec('BEGIN'); try { const r = fn(); this.db.exec('COMMIT'); return r; } catch (e) { this.db.exec('ROLLBACK'); throw e; } }

  /* ---------- tickets: in each stage the most urgent come first, and within one priority the team sets the order ---------- */
  ticket(id) { return this.q('SELECT * FROM tickets WHERE id = ?').get(id); }
  tickets() { return this.q('SELECT * FROM tickets WHERE gone = 0 ORDER BY priority, pos, id').all(); }
  last(status, priority) { return this.q('SELECT COALESCE(MAX(pos), 0) + 1 AS n FROM tickets WHERE status = ? AND priority = ?').get(status, priority).n; }
  addTicket(t) {
    const now = Date.now(), r = this.q('INSERT INTO tickets(title, details, status, priority, pos, due, owner, chat, message, created, changed) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(t.title, t.details, t.status, t.priority, this.last(t.status, t.priority), t.due, t.owner, t.chat, t.message, now, now);
    return this.ticket(Number(r.lastInsertRowid));
  }
  editTicket(id, p) {
    const old = this.ticket(id), next = { ...old, ...p }; if (next.status !== old.status || next.priority !== old.priority) p = { ...p, pos: this.last(next.status, next.priority) };
    const k = Object.keys(p); this.q(`UPDATE tickets SET ${k.map(x => x + ' = ?').join(', ')}, changed = ? WHERE id = ?`).run(...k.map(x => p[x]), Date.now(), id); return this.ticket(id);
  }
  moveTicket(id, status, before) {                        // puts it in front of another ticket of the same priority, or last; returns what changed
    const t = this.ticket(id), ids = this.q('SELECT id FROM tickets WHERE status = ? AND priority = ? AND gone = 0 AND id <> ? ORDER BY pos, id').all(status, t.priority, id).map(r => r.id), at = ids.indexOf(before);
    ids.splice(at < 0 ? ids.length : at, 0, id);
    this.all(() => { ids.forEach((x, n) => this.q('UPDATE tickets SET pos = ? WHERE id = ?').run(n + 1, x)); this.q('UPDATE tickets SET status = ?, changed = ? WHERE id = ?').run(status, Date.now(), id); });
    return ids.map(x => this.ticket(x));
  }

  read(chat) { this.q('UPDATE chats SET read_to = COALESCE((SELECT MAX(id) FROM messages WHERE chat = ?), 0) WHERE id = ?').run(chat, chat); }

  message(id) { const m = this.q('SELECT * FROM messages WHERE id = ?').get(id); return m && whole(m); }
  messages(chat, limit = 300) { return this.q('SELECT * FROM messages WHERE chat = ? ORDER BY id DESC LIMIT ?').all(chat, limit).reverse().map(whole); }
  before(chat, id, limit) { return this.q("SELECT COALESCE(c.name, m.who) AS who, m.body FROM messages m LEFT JOIN chats c ON c.id = m.author WHERE m.chat = ? AND m.id < ? AND m.body <> '' AND m.who <> 'system' ORDER BY m.id DESC LIMIT ?").all(chat, id ?? Number.MAX_SAFE_INTEGER, limit).reverse(); }
  byNonce(chat, nonce) { const r = this.q('SELECT id FROM messages WHERE chat = ? AND nonce = ?').get(chat, nonce); return r && this.message(r.id); }
  addMessage(m) {
    const r = this.q('INSERT INTO messages(chat, nonce, ts, who, kind, body, lang, english, file, mime, seconds, state, added, author, by, given, doubts) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(m.chat, m.nonce, Date.now(), m.who, m.kind, m.body ?? '', m.lang ?? null, m.english ?? '', m.file ?? null, m.mime ?? null, m.seconds ?? null, m.state, m.added ? 1 : 0, m.author ?? null, m.by ?? null, JSON.stringify(m.given ?? {}), JSON.stringify(m.doubts ?? []));
    return this.message(Number(r.lastInsertRowid));
  }
  patch(id, p) { const k = Object.keys(p); this.q(`UPDATE messages SET ${k.map(x => x + ' = ?').join(', ')} WHERE id = ?`).run(...k.map(x => p[x] && typeof p[x] === 'object' ? JSON.stringify(p[x]) : p[x]), id); return this.message(id); }
  inState(state) { return this.q('SELECT id FROM messages WHERE state = ? ORDER BY id').all(state).map(r => r.id); }
  close() { this.db.close(); }
}
