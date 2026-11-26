// Oy yükü (payload) biçimleri:
//   single: seçenek indeksi · multi: indeks dizisi · rating: 1..max_n · ranked: tüm indekslerin tercih sırası
//   team: kriter sırasıyla puan dizisi (kriterler odadan gelir: poll.criteria)
const int = Number.isInteger;
const whole = (x) => Math.abs(x - Math.round(x)) < 1e-9; // 0.1 adımlarında kayan nokta hatası
const onStep = (v, { min, max, step }) => Number.isFinite(v) && v >= min && v <= max && whole((v - min) / step);

// Kriter listesini doğrular ve normalize eder; geçersizse null.
export function validCriteria(list) {
  if (!Array.isArray(list) || list.length < 1 || list.length > 10) return null;
  const out = list.map((c) => ({ name: String(c?.name ?? '').trim(), min: c?.min, max: c?.max, step: c?.step }));
  const ok = out.every(({ name, min, max, step }) =>
    name && name.length <= 50 && [min, max, step].every(Number.isFinite) && min < max && step > 0 &&
    whole((max - min) / step) && (max - min) / step <= 100);
  return ok ? out : null;
}

export function validate({ type, options, max_n, criteria }, p) {
  const n = options.length;
  const idx = (i) => int(i) && i >= 0 && i < n;
  switch (type) {
    case 'single': return idx(p);
    case 'multi': return Array.isArray(p) && p.length >= 1 && p.length <= max_n && p.every(idx) && new Set(p).size === p.length;
    case 'rating': return int(p) && p >= 1 && p <= max_n;
    case 'ranked': return Array.isArray(p) && p.length === n && p.every(idx) && new Set(p).size === n;
    case 'team': return Array.isArray(p) && p.length === criteria.length && p.every((v, i) => onStep(v, criteria[i]));
    default: return false;
  }
}

// Seçmen ekranına sayı sızmasın diye yalnız birincileri verir: berabere ise hepsi, puan sorusunda ortalama.
export function podium({ labels, values, average }) {
  if (average != null) return { average };
  const top = Math.max(...values);
  return { winners: labels.filter((_, i) => values[i] === top) };
}

// ranked: Borda sayımı (ilk sıra n-1 puan, son sıra 0).
// team: kriter ortalamaları; score = ortalamaların 0-100'e çevrilmiş hallerinin ortalaması.
export function tally({ type, options, max_n, criteria }, payloads) {
  const total = payloads.length;
  if (type === 'team') {
    const values = criteria.map((_, i) => (total ? payloads.reduce((a, p) => a + p[i], 0) / total : null));
    const score = total ? (criteria.reduce((a, c, i) => a + (values[i] - c.min) / (c.max - c.min), 0) / criteria.length) * 100 : null;
    return { total, labels: criteria.map((c) => c.name), values, score };
  }
  if (type === 'rating') {
    const values = Array(max_n).fill(0);
    for (const p of payloads) values[p - 1]++;
    const sum = payloads.reduce((a, b) => a + b, 0);
    return { total, labels: values.map((_, i) => String(i + 1)), values, average: total ? sum / total : null };
  }
  const values = Array(options.length).fill(0);
  for (const p of payloads) {
    if (type === 'single') values[p]++;
    else if (type === 'multi') p.forEach((i) => values[i]++);
    else p.forEach((optIdx, pos) => { values[optIdx] += options.length - 1 - pos; });
  }
  return { total, labels: options, values };
}

// Oda evresi: hiç soru açılmadıysa waiting, açık ve açılmamış soru kalmadıysa ended.
export function phaseOf(polls) {
  const has = (s) => polls.some((p) => p.status === s);
  if (polls.every((p) => p.status === 'draft')) return 'waiting';
  return has('open') || has('draft') ? 'running' : 'ended';
}
