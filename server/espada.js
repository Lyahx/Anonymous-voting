// /espada kayıt paneli için saf yardımcılar.

const BROWSERS = [[/Edg/, 'Edge'], [/OPR/, 'Opera'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']];

export function device(ua) {
  const b = ua && BROWSERS.find(([re]) => re.test(ua));
  if (!b) return 'Diğer';
  return `${/iPhone|Android|Mobile/.test(ua) ? 'Mobil' : 'Masaüstü'} · ${b[1]}`;
}

// Filtre → SQL koşulu. Bozuk sayı hata döner: DELETE'te sessizce yok sayılsa tüm kayıtlar silinirdi.
export function logFilter(q) {
  const conds = [];
  const args = [];
  const has = (k) => q[k] != null && q[k] !== '';
  if (has('kind')) conds.push('kind = ?'), args.push(String(q.kind));
  if (has('room')) conds.push('room_code = ? COLLATE NOCASE'), args.push(String(q.room));
  if (has('ip')) conds.push('instr(ip, ?) > 0'), args.push(String(q.ip));
  for (const [k, sql] of [['from', 'at >= ?'], ['to', 'at <= ?'], ['before', 'id < ?']]) {
    if (!has(k)) continue;
    const n = Number(q[k]);
    if (!Number.isFinite(n)) return { error: 'Filtre geçersiz.' };
    conds.push(sql);
    args.push(n);
  }
  return { where: conds.join(' AND ') || '1', args };
}
