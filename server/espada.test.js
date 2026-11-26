// DB_FILE=:memory: ile çalışır (npm test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { device, logFilter } from './espada.js';
import { db } from './db.js';

test('device: user-agent etiketi', () => {
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
  const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
  const edge = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36 Edg/126.0';
  const firefox = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:127.0) Gecko/20100101 Firefox/127.0';
  assert.equal(device(iphone), 'Mobil · Safari');
  assert.equal(device(android), 'Mobil · Chrome');
  assert.equal(device(edge), 'Masaüstü · Edge');
  assert.equal(device(firefox), 'Masaüstü · Firefox');
  assert.equal(device('curl/8.7.1'), 'Diğer');
  assert.equal(device(null), 'Diğer');
});

test('logFilter: filtre → SQL', () => {
  assert.deepEqual(logFilter({}), { where: '1', args: [] });
  assert.deepEqual(logFilter({ kind: '', room: '', ip: '', from: '', to: '' }), { where: '1', args: [] });
  assert.deepEqual(logFilter({ kind: 'join_new', room: 'abc', ip: '10.', from: '5', to: '9', before: '100' }), {
    where: 'kind = ? AND room_code = ? COLLATE NOCASE AND instr(ip, ?) > 0 AND at >= ? AND at <= ? AND id < ?',
    args: ['join_new', 'abc', '10.', 5, 9, 100],
  });
  // Bozuk sayı hiçbir zaman "filtre yok" sayılmaz (DELETE her şeyi silmesin).
  assert.ok(logFilter({ from: 'dün' }).error);
});

test('oy ve seçmen state isteği hiçbir kayıt yazmaz (engelli ve 429 dahil)', async (t) => {
  process.env.ADMIN_PASSWORD ||= 'test';
  process.env.ESPADA_PASSWORD = 'esp';
  const { app } = await import('./index.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => (server.closeAllConnections(), server.close()));
  const base = `http://127.0.0.1:${server.address().port}`;
  const count = () => db.prepare('SELECT COUNT(*) AS n FROM logs').get().n;
  const post = (path, body, headers = {}) =>
    fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

  const roomId = Number(db.prepare("INSERT INTO rooms(code, title) VALUES ('VOTE22', 'T')").run().lastInsertRowid);
  const pollId = Number(db.prepare(`INSERT INTO polls(room_id, type, question, options, position, status)
    VALUES (?, 'single', 'Q', '["A","B"]', 1, 'open')`).run(roomId).lastInsertRowid);

  const before = count();
  const { token } = await (await post('/api/rooms/VOTE22/join', {})).json();
  assert.equal(count(), before + 1, 'katılım kaydedilmeli (kayıt gerçekten çalışıyor)');

  const vote = (payload, id = pollId) => post(`/api/polls/${id}/vote`, { payload }, { 'x-token': token }).then((r) => r.status);
  let n = count();
  assert.equal(await vote(0), 204);
  assert.equal(await vote(1), 409);
  assert.equal(await vote(7), 400);
  assert.equal(await vote(0, 99999), 409);
  assert.equal((await fetch(`${base}/api/rooms/VOTE22/state`, { headers: { 'x-token': token } })).status, 200);
  let status;
  for (let i = 0; i < 70 && status !== 429; i++) status = await vote(0);
  assert.equal(status, 429);
  assert.equal(count(), n, 'oy/state isteği kayıt yazdı');

  // Engelli IP: katılım 403 + "banned" kaydı, oy 403 ama kayıt yok.
  const ip = db.prepare("SELECT ip FROM logs WHERE kind = 'join_new' ORDER BY id DESC").get().ip;
  const login = await post('/api/espada/login', { password: 'esp' });
  assert.equal(login.status, 204);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await post('/api/espada/bans', { ip }, { cookie })).status, 204);
  n = count();
  assert.equal(await vote(0), 403);
  assert.equal(count(), n, 'engelli oy isteği kayıt yazdı');
  assert.equal((await post('/api/rooms/VOTE22/join', {})).status, 403);
  assert.equal(count(), n + 1);

  const all = JSON.stringify(db.prepare('SELECT * FROM logs').all());
  const th = createHash('sha256').update(token).digest('hex');
  assert.ok(!all.includes(token) && !all.includes(th), 'kayıtta token ya da hash var');
});
