import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { tally } from './results.js';

export const db = new DatabaseSync(process.env.DB_FILE || 'data.db');

// Anonimlik: `ballots` token tutmaz, zaman damgası yok, id rastgele ve tablo WITHOUT ROWID
// → oy ile "kim oy verdi" kaydı (receipts) eklenme sırasından eşleştirilemez.
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS rooms(
  id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, title TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS polls(
  id INTEGER PRIMARY KEY, room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  type TEXT NOT NULL, question TEXT NOT NULL, options TEXT NOT NULL,
  max_n INTEGER NOT NULL DEFAULT 1, position INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'draft');
CREATE TABLE IF NOT EXISTS voters(
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE, token_hash TEXT NOT NULL,
  PRIMARY KEY(room_id, token_hash));
CREATE TABLE IF NOT EXISTS receipts(
  poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE, token_hash TEXT NOT NULL,
  PRIMARY KEY(poll_id, token_hash));
CREATE TABLE IF NOT EXISTS ballots(
  id TEXT PRIMARY KEY, poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  payload TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS templates(id INTEGER PRIMARY KEY, title TEXT NOT NULL, setup TEXT NOT NULL);
-- /espada kayıtları. room_id'de FK yok: oda silinse de kayıt kalsın. at = ms, detail = JSON.
CREATE TABLE IF NOT EXISTS logs(
  id INTEGER PRIMARY KEY, at INTEGER NOT NULL, kind TEXT NOT NULL, ip TEXT, ua TEXT,
  room_id INTEGER, room_code TEXT, detail TEXT);
CREATE INDEX IF NOT EXISTS logs_at ON logs(at);
CREATE TABLE IF NOT EXISTS bans(ip TEXT PRIMARY KEY, at INTEGER NOT NULL, note TEXT);
-- /espada kişi kartları: token ↔ IP, yalnız katılımda yazılır (oyda asla). at = ilk görülme (ms).
CREATE TABLE IF NOT EXISTS voter_ips(
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE, token_hash TEXT NOT NULL,
  ip TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(room_id, token_hash, ip));
`);

// rooms'a sonradan eklenen kolonlar: eski data.db'lerde eksikse eklenir, tekrar çalıştırılabilir.
const roomCols = db.prepare('PRAGMA table_info(rooms)').all().map((c) => c.name);
for (const [name, ddl] of [
  ['max_voters', 'INTEGER'], // NULL = sınırsız
  ['kind', "TEXT NOT NULL DEFAULT 'classic'"], // classic | hackathon
  ['criteria', "TEXT NOT NULL DEFAULT '[]'"], // JSON [{name, min, max, step}]
]) {
  if (!roomCols.includes(name)) db.exec(`ALTER TABLE rooms ADD COLUMN ${name} ${ddl}`);
}

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// Takım kriterleri odada tutulur; validate/tally imzası değişmesin diye poll nesnesine eklenir.
export const toPoll = (r) => ({
  ...r,
  options: JSON.parse(r.options),
  ...(r.type === 'team' && { criteria: JSON.parse(db.prepare('SELECT criteria FROM rooms WHERE id = ?').get(r.room_id).criteria) }),
});

export const pollsOf = (roomId) =>
  db.prepare('SELECT * FROM polls WHERE room_id = ? ORDER BY position').all(roomId).map(toPoll);

export const result = (poll) =>
  tally(poll, db.prepare('SELECT payload FROM ballots WHERE poll_id = ?').all(poll.id).map((r) => JSON.parse(r.payload)));

// Aynı token ikinci kez gelirse receipts PK'si UNIQUE hatası fırlatır ve tüm işlem geri alınır.
export function castVote(pollId, tokenHash, payload) {
  tx(() => {
    db.prepare('INSERT INTO receipts(poll_id, token_hash) VALUES (?, ?)').run(pollId, tokenHash);
    db.prepare('INSERT INTO ballots(id, poll_id, payload) VALUES (?, ?, ?)').run(randomUUID(), pollId, JSON.stringify(payload));
  });
}
