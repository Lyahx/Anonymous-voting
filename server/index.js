import express from 'express';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';
import { db, tx, toPoll, pollsOf, result, castVote } from './db.js';
import { validate, podium, validCriteria, phaseOf, TYPES, maxVoters, BAD_MAX, BAD_CRITERIA, validPoll, validSetup, byName } from './results.js';
import { device, logFilter } from './espada.js';

const PORT = process.env.PORT || 3001;
const PASSWORD = process.env.ADMIN_PASSWORD;
const ESPADA = process.env.ESPADA_PASSWORD;
const PUBLIC_URL = process.env.PUBLIC_URL || '';
const SECRET = process.env.SESSION_SECRET || randomBytes(32).toString('hex');
if (!PASSWORD) {
  console.error('ADMIN_PASSWORD ayarlı değil. .env.example dosyasına bak.');
  process.exit(1);
}

const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 0/O, 1/I karışmaz

export const app = express();
app.disable('x-powered-by');
// Proxy arkasında (Railway vb.) gerçek istemci IP'si için: TRUST_PROXY=1. Doğrudan internete açıkken ayarlama.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));
app.use(express.json({ limit: '20kb' }));

const bad = (res, error, status = 400) => res.status(status).json({ error });
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
const safeEq = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// --- kayıtlar (/espada) ---
// Gizli oy (kesin kural): oy ve seçmenin state/events istekleri hiç kaydedilmez;
// hiçbir kayıtta token, token hash'i, soru id'si ya da oy içeriği olmaz.
const silent = (path) => /^\/api\/(polls\/[^/]+\/vote|rooms\/[^/]+\/(state|events))\/?$/i.test(path);
const pathOf = (path) => path.replace(/\/polls\/[^/]+/gi, '/polls/:id').slice(0, 200);
const insertLog = db.prepare('INSERT INTO logs(at, kind, ip, ua, room_id, room_code, detail) VALUES (?, ?, ?, ?, ?, ?, ?)');
const log = (req, kind, { room, detail } = {}) =>
  insertLog.run(Date.now(), kind, req.ip ?? null, req.get('user-agent')?.slice(0, 300) ?? null,
    room?.id ?? null, room?.code ?? null, detail ? JSON.stringify(detail) : null);

const prune = () => {
  const old = Date.now() - 30 * 86_400_000;
  db.prepare('DELETE FROM logs WHERE at < ?').run(old);
  db.prepare('DELETE FROM voter_ips WHERE at < ?').run(old);
};
prune();
setInterval(prune, 3_600_000).unref();

// Sel gibi gelen 429/403'ler diske taşmasın: anahtar başına pencerede bir kayıt.
const noted = new Set();
const logOnce = (key, req, kind, opts) => noted.has(key) || (noted.add(key), log(req, kind, opts));

let banned = new Set();
const loadBans = () => (banned = new Set(db.prepare('SELECT ip FROM bans').all().map((r) => r.ip)));
loadBans();
// Engel /api'nin tamamında, /api/espada hariç: kendini engelleyen geri açabilsin.
app.use((req, res, next) => {
  const ip = req.ip ?? '';
  if (!/^\/api\//i.test(req.path) || /^\/api\/espada(\/|$)/i.test(req.path)
    || !(banned.has(ip) || banned.has(ip.replace(/^::ffff:/, '')))) return next();
  if (!silent(req.path)) logOnce('banned' + ip, req, 'banned', { detail: { method: req.method, path: pathOf(req.path) } });
  bad(res, 'Erişim engellendi.', 403);
});

// --- basit hız sınırı (bellekte, süreç başına) ---
const hits = new Map();
setInterval(() => (hits.clear(), noted.clear()), 10 * 60_000).unref();
const limit = (name, max, ms = 60_000) => (req, res, next) => {
  const k = name + req.ip;
  const now = Date.now();
  const h = (hits.get(k) || []).filter((t) => now - t < ms);
  if (h.length >= max) {
    if (name !== 'vote') logOnce(k, req, 'rate_limited', { detail: { limit: name } }); // oy asla kaydedilmez
    return bad(res, 'Çok fazla istek. Biraz bekleyip tekrar dene.', 429);
  }
  h.push(now);
  hits.set(k, h);
  next();
};

// --- canlı güncelleme (SSE): istemciler "değişti" sinyali alır, durumu kendisi çeker ---
const subs = new Map(); // "v:<roomId>" seçmenler, "a:<roomId>" admin
const timers = new Map();
setInterval(() => subs.forEach((set) => set.forEach((r) => r.write(': \n\n'))), 25_000).unref();

function subscribe(req, res, key) {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  if (!subs.has(key)) subs.set(key, new Set());
  subs.get(key).add(res);
  req.on('close', () => subs.get(key).delete(res));
}
function ping(key) {
  if (timers.has(key)) return;
  timers.set(key, setTimeout(() => {
    timers.delete(key);
    subs.get(key)?.forEach((r) => r.write('data: 1\n\n'));
  }, 250));
}
const notify = (roomId, voters) => {
  ping('a:' + roomId);
  if (voters) ping('v:' + roomId);
};

// --- seçmen ---
const roomByCode = (code) => db.prepare('SELECT * FROM rooms WHERE code = ?').get(String(code).toUpperCase());
const isVoter = (roomId, th) => !!db.prepare('SELECT 1 FROM voters WHERE room_id = ? AND token_hash = ?').get(roomId, th);
const voterCount = (roomId) => db.prepare('SELECT COUNT(*) AS n FROM voters WHERE room_id = ?').get(roomId).n;
const online = new Map(); // roomId -> Map<tokenHash, bağlantı sayısı>
const onlineCount = (roomId) => online.get(roomId)?.size || 0;

app.post('/api/rooms/:code/join', limit('join', 120), (req, res) => {
  const room = roomByCode(req.params.code);
  if (!room) {
    log(req, 'join_bad_code', { detail: { code: req.params.code.slice(0, 20) } });
    return bad(res, 'Bu kodla bir oda bulunamadı. Kodu kontrol et.', 404);
  }
  let token = req.get('x-token');
  if (token && isVoter(room.id, hash(token))) log(req, 'join_back', { room });
  else {
    if (room.max_voters && voterCount(room.id) >= room.max_voters) {
      log(req, 'join_full', { room });
      return bad(res, 'Oda dolu.', 409);
    }
    token = randomBytes(16).toString('hex');
    db.prepare('INSERT INTO voters(room_id, token_hash) VALUES (?, ?)').run(room.id, hash(token));
    log(req, 'join_new', { room });
    notify(room.id, false);
  }
  // Kişi kartları için token ↔ IP; oy anında değil, yalnız burada yazılır.
  db.prepare('INSERT OR IGNORE INTO voter_ips(room_id, token_hash, ip, at) VALUES (?, ?, ?, ?)')
    .run(room.id, hash(token), req.ip ?? '', Date.now());
  res.json({ token, title: room.title });
});

app.get('/api/rooms/:code/state', (req, res) => {
  const room = roomByCode(req.params.code);
  if (!room) return bad(res, 'Bu kodla bir oda bulunamadı. Kodu kontrol et.', 404);
  const th = hash(req.get('x-token') || '');
  if (!isVoter(room.id, th)) return bad(res, 'Oturum bulunamadı.', 401);
  const polls = pollsOf(room.id);
  const open = polls.find((p) => p.status === 'open');
  res.json({
    title: room.title,
    kind: room.kind,
    phase: phaseOf(polls),
    poll: open && { id: open.id, type: open.type, question: open.question, options: open.options, max_n: open.max_n, criteria: open.criteria },
    voted: open ? !!db.prepare('SELECT 1 FROM receipts WHERE poll_id = ? AND token_hash = ?').get(open.id, th) : false,
    // Yalnız yönetici "birinciyi göster" deyince ve sayısız: projeksiyondaki sürpriz telefondan bozulmasın.
    closed: polls.filter((p) => p.status === 'revealed').reverse()
      .map((p) => ({ id: p.id, question: p.question, ...podium(result(p)) })),
  });
});

app.get('/api/rooms/:code/events', (req, res) => {
  const room = roomByCode(req.params.code);
  if (!room) return res.sendStatus(404);
  subscribe(req, res, 'v:' + room.id);
  const th = hash(req.query.t || '');
  if (!isVoter(room.id, th)) return;
  // Aynı token'la açılan sekmeler tek kişi sayılır: token başına bağlantı sayısı.
  if (!online.has(room.id)) online.set(room.id, new Map());
  const conns = online.get(room.id);
  conns.set(th, (conns.get(th) || 0) + 1);
  notify(room.id, false);
  req.on('close', () => {
    const n = conns.get(th) - 1;
    if (n) conns.set(th, n);
    else conns.delete(th);
    if (!conns.size) online.delete(room.id);
    notify(room.id, false);
  });
});

app.post('/api/polls/:id/vote', limit('vote', 60), (req, res) => {
  const row = db.prepare('SELECT * FROM polls WHERE id = ?').get(req.params.id);
  if (!row || row.status !== 'open') return bad(res, 'Bu soru artık oya açık değil.', 409);
  const poll = toPoll(row);
  const th = hash(req.get('x-token') || '');
  if (!isVoter(poll.room_id, th)) return bad(res, 'Oturum bulunamadı. Sayfayı yenile.', 401);
  const payload = req.body?.payload;
  if (!validate(poll, payload)) return bad(res, 'Oy geçersiz. Seçimini kontrol et.');
  try {
    castVote(poll.id, th, payload);
  } catch (e) {
    if (/UNIQUE|constraint/i.test(e.message)) return bad(res, 'Bu soruya zaten oy verdin.', 409);
    throw e;
  }
  notify(poll.room_id, false);
  res.sendStatus(204);
});

// --- admin ---
const sign = (v) => createHmac('sha256', SECRET).update(v).digest('base64url');
// Admin imzası eskisi gibi öneksiz (açık oturumlar düşmesin); espada önekli, biri diğerinin yerine geçmesin.
const sig = (name, exp) => sign(name === 'admin' ? exp : name + exp);
const authed = (req, name) => {
  const m = new RegExp(`(?:^|; )${name}=([^;]+)`).exec(req.headers.cookie || '');
  const [exp, s] = m ? m[1].split('.') : [];
  return !!s && Number(exp) > Date.now() && safeEq(s, sig(name, exp));
};
const cookie = (name, value, maxAge) =>
  `${name}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${PUBLIC_URL.startsWith('https') ? '; Secure' : ''}`;
const login = (name, password) => (req, res) => {
  const given = String(req.body?.password ?? '');
  if (!safeEq(hash(given), hash(password))) {
    log(req, `${name}_login_fail`);
    return bad(res, 'Parola yanlış.', 401);
  }
  log(req, `${name}_login_ok`);
  const exp = String(Date.now() + 12 * 3600_000);
  res.set('Set-Cookie', cookie(name, `${exp}.${sig(name, exp)}`, 12 * 3600)).sendStatus(204);
};

// admin_action: GET dışı her admin isteği + CSV, yanıt bitince durum koduyla (yetkisiz denemeler dahil).
app.use('/api/admin', (req, res, next) => {
  const csv = /^\/rooms\/\d+\/export\.csv$/i.test(req.path);
  if ((['GET', 'HEAD'].includes(req.method) && !csv) || /^\/(login|logout)\/?$/i.test(req.path)) return next();
  const path = pathOf(req.baseUrl + req.path);
  // Oda silinmeden önce bakılır ki silme kaydında oda görünsün.
  const m = /^\/(rooms|polls)\/(\d+)/i.exec(req.path);
  const roomId = m && (m[1].toLowerCase() === 'rooms' ? m[2] : pollRow(m[2])?.room_id);
  const room = roomId != null ? roomById(roomId) : null;
  res.on('finish', () => log(req, 'admin_action', { room, detail: { method: req.method, path, status: res.statusCode } }));
  next();
});

app.post('/api/admin/login', limit('login', 10), login('admin', PASSWORD));
app.post('/api/admin/logout', (req, res) => {
  log(req, 'admin_logout');
  res.set('Set-Cookie', cookie('admin', '', 0)).sendStatus(204);
});

app.use('/api/admin', (req, res, next) => (authed(req, 'admin') ? next() : bad(res, 'Giriş gerekli.', 401)));

app.get('/api/admin/rooms', (req, res) => {
  res.json(db.prepare(`
    SELECT r.id, r.code, r.title, r.kind, r.max_voters,
      (SELECT COUNT(*) FROM voters v WHERE v.room_id = r.id) AS voters,
      (SELECT COUNT(*) FROM polls p WHERE p.room_id = r.id) AS polls
    FROM rooms r ORDER BY r.id DESC`).all());
});

const BAD_TITLE = 'Oda adı 1-100 karakter olmalı.';
const insertPoll = db.prepare('INSERT INTO polls(room_id, type, question, options, max_n, position) VALUES (?, ?, ?, ?, ?, ?)');
const sortTeams = (room) => {
  if (room.kind !== 'hackathon') return;
  const setPos = db.prepare('UPDATE polls SET position = ? WHERE id = ?');
  db.prepare('SELECT id, question FROM polls WHERE room_id = ?').all(room.id).sort(byName).forEach((p, i) => setPos.run(i + 1, p.id));
};

app.post('/api/admin/rooms', (req, res) => {
  const title = String(req.body?.title ?? '').trim();
  if (!title || title.length > 100) return bad(res, BAD_TITLE);
  let polls = [];
  if (req.body?.template_id != null) {
    const t = db.prepare('SELECT setup FROM templates WHERE id = ?').get(req.body.template_id);
    if (!t) return bad(res, 'Şablon bulunamadı.', 404);
    polls = JSON.parse(t.setup).polls;
  }
  const s = validSetup({ ...req.body, title, polls });
  if (s.error) return bad(res, s.error);
  const { max_voters, kind, criteria } = s;
  for (let i = 0; i < 5; i++) {
    const code = Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
    try {
      const id = tx(() => {
        const id = Number(db.prepare('INSERT INTO rooms(code, title, max_voters, kind, criteria) VALUES (?, ?, ?, ?, ?)')
          .run(code, title, max_voters, kind, JSON.stringify(criteria)).lastInsertRowid);
        s.polls.forEach((p, n) => insertPoll.run(id, p.type, p.question, JSON.stringify(p.options), p.max_n, n + 1));
        return id;
      });
      return res.status(201).json({ id, code, title, max_voters, kind, criteria });
    } catch (e) {
      if (!/UNIQUE/i.test(e.message)) throw e;
    }
  }
  bad(res, 'Oda kodu üretilemedi, tekrar dene.', 500);
});

const roomById = (id) => db.prepare('SELECT * FROM rooms WHERE id = ?').get(id);
const setupOf = (room) => JSON.stringify({
  kind: room.kind, criteria: JSON.parse(room.criteria), max_voters: room.max_voters,
  polls: pollsOf(room.id).map(({ type, question, options, max_n }) => ({ type, question, options, max_n })),
});
const saveTemplate = (title, setup) =>
  Number(db.prepare('INSERT INTO templates(title, setup) VALUES (?, ?)').run(title, setup).lastInsertRowid);

app.delete('/api/admin/rooms/:id', (req, res) => {
  tx(() => {
    const room = roomById(req.params.id);
    if (!room) return;
    saveTemplate(`${room.title} (silindi)`, setupOf(room));
    db.prepare('DELETE FROM rooms WHERE id = ?').run(room.id);
  });
  res.sendStatus(204);
});

app.post('/api/admin/rooms/:id/template', (req, res) => {
  const room = roomById(req.params.id);
  if (!room) return bad(res, 'Oda bulunamadı.', 404);
  res.status(201).json({ id: saveTemplate(room.title, setupOf(room)) });
});

app.get('/api/admin/templates', (req, res) => {
  res.json(db.prepare(`SELECT id, title, setup->>'kind' AS kind, json_array_length(setup, '$.polls') AS polls
    FROM templates ORDER BY id DESC`).all());
});

app.get('/api/admin/templates/:id', (req, res) => {
  const t = db.prepare('SELECT * FROM templates WHERE id = ?').get(req.params.id);
  if (!t) return bad(res, 'Şablon bulunamadı.', 404);
  res.json({ id: t.id, title: t.title, ...JSON.parse(t.setup) });
});

app.put('/api/admin/templates/:id', (req, res) => {
  const { error, title, ...setup } = validSetup(req.body);
  if (error) return bad(res, error);
  const { changes } = db.prepare('UPDATE templates SET title = ?, setup = ? WHERE id = ?').run(title, JSON.stringify(setup), req.params.id);
  if (!changes) return bad(res, 'Şablon bulunamadı.', 404);
  res.sendStatus(204);
});

app.delete('/api/admin/templates/:id', (req, res) => {
  db.prepare('DELETE FROM templates WHERE id = ?').run(req.params.id);
  res.sendStatus(204);
});

app.get('/api/admin/rooms/:id', (req, res) => {
  const room = roomById(req.params.id);
  if (!room) return bad(res, 'Oda bulunamadı.', 404);
  res.json({
    room: { ...room, criteria: JSON.parse(room.criteria) },
    publicUrl: PUBLIC_URL,
    voters: voterCount(room.id),
    online: onlineCount(room.id),
    polls: pollsOf(room.id).map((p) => ({ ...p, result: result(p) })),
  });
});

app.patch('/api/admin/rooms/:id', (req, res) => {
  const room = roomById(req.params.id);
  if (!room) return bad(res, 'Oda bulunamadı.', 404);
  const b = req.body ?? {};
  const set = {};
  if ('title' in b) {
    set.title = String(b.title ?? '').trim();
    if (!set.title || set.title.length > 100) return bad(res, BAD_TITLE);
  }
  if ('max_voters' in b) {
    set.max_voters = maxVoters(b.max_voters);
    if (set.max_voters === undefined) return bad(res, BAD_MAX);
  }
  if ('criteria' in b) {
    if (room.kind !== 'hackathon') return bad(res, 'Kriterler yalnız hackathon odasında var.');
    const c = validCriteria(b.criteria);
    if (!c) return bad(res, BAD_CRITERIA);
    set.criteria = JSON.stringify(c);
  }
  const ok = tx(() => {
    if (set.criteria && db.prepare('SELECT 1 FROM ballots b JOIN polls p ON p.id = b.poll_id WHERE p.room_id = ?').get(room.id)) return false;
    for (const [k, v] of Object.entries(set)) db.prepare(`UPDATE rooms SET ${k} = ? WHERE id = ?`).run(v, room.id);
    return true;
  });
  if (!ok) return bad(res, 'Puan verilmiş odada kriterler değişmez.', 409);
  notify(room.id, true);
  res.sendStatus(204);
});

app.get('/api/admin/rooms/:id/events', (req, res) => {
  const room = roomById(req.params.id);
  if (!room) return res.sendStatus(404);
  subscribe(req, res, 'a:' + room.id);
});

app.post('/api/admin/rooms/:id/polls', (req, res) => {
  const room = roomById(req.params.id);
  if (!room) return bad(res, 'Oda bulunamadı.', 404);
  const p = validPoll(room.kind, JSON.parse(room.criteria), req.body);
  if (p.error) return bad(res, p.error);
  const { n } = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS n FROM polls WHERE room_id = ?').get(room.id);
  tx(() => {
    insertPoll.run(room.id, p.type, p.question, JSON.stringify(p.options), p.max_n, n);
    sortTeams(room);
  });
  notify(room.id, true);
  res.sendStatus(204);
});

// Sonraki takım: açık olanı kapatır, hiç açılmamış ilk takımı açar.
app.post('/api/admin/rooms/:id/next', (req, res) => {
  const room = roomById(req.params.id);
  if (!room) return bad(res, 'Oda bulunamadı.', 404);
  const opened = tx(() => {
    const next = db.prepare("SELECT id FROM polls WHERE room_id = ? AND status = 'draft' ORDER BY position LIMIT 1").get(room.id);
    if (!next) return false;
    db.prepare("UPDATE polls SET status = 'closed' WHERE room_id = ? AND status = 'open'").run(room.id);
    db.prepare("UPDATE polls SET status = 'open' WHERE id = ?").run(next.id);
    return true;
  });
  if (!opened) return bad(res, 'Açılacak takım kalmadı.', 409);
  notify(room.id, true);
  res.sendStatus(204);
});

const pollRow = (id) => db.prepare('SELECT * FROM polls WHERE id = ?').get(id);

app.post('/api/admin/polls/:id/status', (req, res) => {
  const poll = pollRow(req.params.id);
  const status = req.body?.status;
  if (!poll) return bad(res, 'Soru bulunamadı.', 404);
  if (!['open', 'closed', 'revealed'].includes(status)) return bad(res, 'Durum geçersiz.');
  if (status === 'revealed' && poll.type === 'team') return bad(res, 'Takım puanları gösterilmez.');
  // revealed = kapalı + projeksiyonda birinci gösteriliyor; yalnız kapalı sorudan geçilir.
  if (status === 'revealed' && !['closed', 'revealed'].includes(poll.status)) return bad(res, 'Önce oylamayı bitir.', 409);
  tx(() => {
    // Odada aynı anda tek soru açık: yenisi açılınca öncekini kapat.
    if (status === 'open') db.prepare("UPDATE polls SET status = 'closed' WHERE room_id = ? AND status = 'open'").run(poll.room_id);
    db.prepare('UPDATE polls SET status = ? WHERE id = ?').run(status, poll.id);
  });
  notify(poll.room_id, true);
  res.sendStatus(204);
});

app.patch('/api/admin/polls/:id', (req, res) => {
  const poll = pollRow(req.params.id);
  if (!poll) return bad(res, 'Soru bulunamadı.', 404);
  const room = roomById(poll.room_id);
  const p = validPoll(room.kind, JSON.parse(room.criteria), { ...req.body, type: poll.type });
  if (p.error) return bad(res, p.error);
  const ok = tx(() => {
    if (db.prepare('SELECT 1 FROM ballots WHERE poll_id = ?').get(poll.id)) return false;
    db.prepare('UPDATE polls SET question = ?, options = ?, max_n = ? WHERE id = ?')
      .run(p.question, JSON.stringify(p.options), p.max_n, poll.id);
    sortTeams(room);
    return true;
  });
  if (!ok) return bad(res, 'Bu soru oy aldı, düzenlenemez.', 409);
  notify(poll.room_id, true);
  res.sendStatus(204);
});

app.delete('/api/admin/polls/:id', (req, res) => {
  const poll = pollRow(req.params.id);
  if (poll) {
    db.prepare('DELETE FROM polls WHERE id = ?').run(poll.id);
    notify(poll.room_id, true);
  }
  res.sendStatus(204);
});

// Excel'de formül olarak çalışmasın diye = + - @ ile başlayan hücrelere ' eklenir.
const cell = (c) => {
  let s = String(c);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};

app.get('/api/admin/rooms/:id/export.csv', (req, res) => {
  const room = roomById(req.params.id);
  if (!room) return bad(res, 'Oda bulunamadı.', 404);
  const rows = [['Soru', 'Tip', 'Seçenek', 'Değer']];
  for (const p of pollsOf(room.id)) {
    const r = result(p);
    const team = p.type === 'team';
    const fmt = (v) => (v == null ? '' : v.toFixed(2));
    r.labels.forEach((l, i) => rows.push([p.question, TYPES[p.type], l, team ? fmt(r.values[i]) : r.values[i]]));
    rows.push([p.question, TYPES[p.type], 'Toplam oy', r.total]);
    if (r.average != null) rows.push([p.question, TYPES[p.type], 'Ortalama', r.average.toFixed(2)]);
    if (team) rows.push([p.question, TYPES[p.type], 'Puan (0-100)', fmt(r.score)]);
  }
  res.type('text/csv; charset=utf-8')
    .set('Content-Disposition', `attachment; filename="${room.code}.csv"`)
    .send('﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n'));
});

// --- /espada kayıt paneli (ESPADA_PASSWORD yoksa kapalı: yalnız /status yanıt verir) ---
app.get('/api/espada/status', (req, res) => res.json({ enabled: !!ESPADA, authed: !!ESPADA && authed(req, 'espada') }));
app.use('/api/espada', (req, res, next) => (ESPADA ? next() : res.sendStatus(404)));
app.post('/api/espada/login', limit('espada', 10), login('espada', ESPADA));
app.post('/api/espada/logout', (req, res) => res.set('Set-Cookie', cookie('espada', '', 0)).sendStatus(204));
app.use('/api/espada', (req, res, next) => (authed(req, 'espada') ? next() : bad(res, 'Giriş gerekli.', 401)));

app.get('/api/espada/logs', (req, res) => {
  const f = logFilter(req.query);
  if (f.error) return bad(res, f.error);
  const logs = db.prepare(`SELECT * FROM logs WHERE ${f.where} ORDER BY id DESC LIMIT 200`).all(...f.args)
    .map((l) => ({ ...l, detail: l.detail && JSON.parse(l.detail) }));
  res.json({ logs, next: logs.length === 200 ? logs.at(-1).id : null });
});

app.get('/api/espada/summary', (req, res) => {
  const f = logFilter(req.query);
  if (f.error) return bad(res, f.error);
  const { total, ips, adminFails } = db.prepare(`SELECT COUNT(*) AS total, COUNT(DISTINCT ip) AS ips,
    COUNT(*) FILTER (WHERE kind = 'admin_login_fail') AS adminFails FROM logs WHERE ${f.where}`).get(...f.args);
  const topJoiners = db.prepare(`SELECT ip, COUNT(*) AS n FROM logs WHERE ${f.where} AND kind = 'join_new'
    GROUP BY ip ORDER BY n DESC LIMIT 10`).all(...f.args);
  // Cihaz = tekil (IP, user-agent) çifti; aynı telefonun her isteği ayrı sayılmasın.
  const devices = {};
  for (const { ua } of db.prepare(`SELECT ua FROM logs WHERE ${f.where} GROUP BY ip, ua`).all(...f.args)) {
    const label = device(ua);
    devices[label] = (devices[label] || 0) + 1;
  }
  res.json({
    total, ips, adminFails, topJoiners,
    devices: Object.entries(devices).map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n),
  });
});

// Kişi kartları: filtreye uyan kayıtlar IP'ye göre, son görülen üstte. Token/hash/soru id'si/oy zamanı dönmez.
app.get('/api/espada/people', (req, res) => {
  const { before, ...q } = req.query; // burada before = ms (son görülme), logFilter'daki id değil
  const f = logFilter(q);
  const b = before == null || before === '' ? null : Number(before);
  if (f.error || (b != null && !Number.isFinite(b))) return bad(res, 'Filtre geçersiz.');
  // shortcut: aynı ms'de son görülen iki IP sayfa sınırına düşerse biri atlanır; çok kullanıcıda (last, ip) imleci.
  const rows = db.prepare(`SELECT ip, MIN(at) AS first, MAX(at) AS last, COUNT(*) AS events, json_group_array(DISTINCT ua) AS uas
    FROM logs WHERE ${f.where} AND ip IS NOT NULL GROUP BY ip HAVING ? IS NULL OR MAX(at) < ?
    ORDER BY last DESC LIMIT 100`).all(...f.args, b, b);
  const tokensOf = db.prepare(`SELECT v.room_id, v.token_hash, r.code, r.title, r.kind FROM voter_ips v
    JOIN rooms r ON r.id = v.room_id WHERE v.ip = ? ORDER BY v.at, v.rowid`);
  const voted = db.prepare(`SELECT p.question FROM polls p JOIN receipts r ON r.poll_id = p.id
    WHERE p.room_id = ? AND r.token_hash = ? ORDER BY p.position`);
  const missed = db.prepare(`SELECT question FROM polls p WHERE room_id = ? AND status != 'draft'
    AND NOT EXISTS (SELECT 1 FROM receipts r WHERE r.poll_id = p.id AND r.token_hash = ?) ORDER BY position`);
  const people = rows.map(({ ip, first, last, events, uas }) => {
    const rooms = new Map();
    for (const t of tokensOf.all(ip)) {
      if (!rooms.has(t.room_id)) rooms.set(t.room_id, { code: t.code, title: t.title, kind: t.kind, tokens: [] });
      const { tokens } = rooms.get(t.room_id);
      tokens.push({
        n: tokens.length + 1,
        voted: voted.all(t.room_id, t.token_hash).map((p) => p.question),
        missed: missed.all(t.room_id, t.token_hash).map((p) => p.question),
      });
    }
    return {
      ip, first, last, events,
      devices: [...new Set(JSON.parse(uas).map(device))],
      banned: banned.has(ip) || banned.has(ip.replace(/^::ffff:/, '')),
      rooms: [...rooms.values()],
    };
  });
  res.json({ people, next: rows.length === 100 ? rows.at(-1).last : null });
});

app.delete('/api/espada/logs', (req, res) => {
  const f = logFilter(req.query);
  if (f.error) return bad(res, f.error);
  const deleted = Number(db.prepare(`DELETE FROM logs WHERE ${f.where}`).run(...f.args).changes);
  if (f.where === '1') db.prepare('DELETE FROM voter_ips').run(); // "Tümünü sil": eşleşmeler de gider
  log(req, 'espada_action', { detail: { action: 'delete', deleted } });
  res.json({ deleted });
});

app.get('/api/espada/bans', (req, res) => res.json(db.prepare('SELECT ip, at, note FROM bans ORDER BY at DESC').all()));

app.post('/api/espada/bans', (req, res) => {
  const ip = String(req.body?.ip ?? '').trim();
  if (!isIP(ip)) return bad(res, 'IP adresi geçersiz.');
  const note = String(req.body?.note ?? '').trim().slice(0, 200) || null;
  db.prepare('INSERT OR REPLACE INTO bans(ip, at, note) VALUES (?, ?, ?)').run(ip, Date.now(), note);
  loadBans();
  log(req, 'espada_action', { detail: { action: 'ban', ip } });
  res.sendStatus(204);
});

app.delete('/api/espada/bans/:ip', (req, res) => {
  // Engel kontrolü ::ffff: önekini yok sayar; kaldırma da iki biçimi birden siler.
  db.prepare('DELETE FROM bans WHERE ip IN (?, ?)').run(req.params.ip, req.params.ip.replace(/^::ffff:/, ''));
  loadBans();
  log(req, 'espada_action', { detail: { action: 'unban', ip: req.params.ip } });
  res.sendStatus(204);
});

// --- arayüz (üretimde web/dist) ---
app.use('/api', (req, res) => res.sendStatus(404));
const dist = fileURLToPath(new URL('../web/dist/', import.meta.url));
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res) => res.sendFile(dist + 'index.html'));
}

// Testler app'i içe aktarır; yalnız doğrudan çalıştırılınca dinle.
if (process.argv[1] === fileURLToPath(import.meta.url)) app.listen(PORT, () => console.log(`Anonim oylama: http://localhost:${PORT}`));
