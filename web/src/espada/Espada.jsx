import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { KineticText } from '../fx.jsx';

const KINDS = {
  join_new: 'Katıldı (yeni)', join_back: 'Geri döndü', join_full: 'Oda dolu', join_bad_code: 'Hatalı kod',
  admin_login_ok: 'Admin girişi', admin_login_fail: 'Admin girişi (hatalı)', admin_logout: 'Admin çıkışı',
  admin_action: 'Admin işlemi', rate_limited: 'Hız sınırı', banned: 'Engellendi',
  espada_login_ok: 'Panel girişi', espada_login_fail: 'Panel girişi (hatalı)', espada_action: 'Panel işlemi',
};
const EMPTY = { kind: '', room: '', ip: '', from: '', to: '' };
const group = (kind) => ({ join: 'join', admin: 'admin' })[kind.split('_')[0]] || 'sec';
const time = (at) => new Date(at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'medium' });
const detail = (d) => !d ? '' : d.method ? `${d.method} ${d.path}${d.status ? ` → ${d.status}` : ''}`
  : Object.entries(d).map(([k, v]) => `${k}: ${v}`).join(', ');

// datetime-local → ms; "to" seçilen dakikanın sonuna kadar kapsar.
function query(f, extra = {}) {
  const q = { ...f, from: f.from && new Date(f.from).getTime(), to: f.to && new Date(f.to).getTime() + 59999, ...extra };
  return new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null)).toString();
}

export default function Espada() {
  const [status, setStatus] = useState(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(EMPTY);
  const [logs, setLogs] = useState([]);
  const [next, setNext] = useState(null);
  const [summary, setSummary] = useState(null);
  const [bans, setBans] = useState([]);
  const [banIp, setBanIp] = useState('');
  const [banNote, setBanNote] = useState('');
  const [tick, setTick] = useState(0);
  const authed = status?.authed;
  const qs = query(filters);
  const filtered = qs !== '';
  const reload = () => setTick((t) => t + 1);
  // api() yalnız /admin için 401'de yönlendirir; burada oturum düşünce giriş formuna dön.
  const fail = (e) => (e.status === 401 ? setStatus({ enabled: true, authed: false }) : setError(e.message));

  useEffect(() => { api('/espada/status').then(setStatus, (e) => setError(e.message)); }, []);

  useEffect(() => {
    if (!authed) return;
    let stale = false; // filtreye hızlı yazarken eski yanıt yenisini ezmesin
    setError('');
    Promise.all([api(`/espada/logs?${qs}`), api(`/espada/summary?${qs}`), api('/espada/bans')]).then(([l, s, b]) => {
      if (stale) return;
      setLogs(l.logs);
      setNext(l.next);
      setSummary(s);
      setBans(b);
    }, (e) => !stale && fail(e));
    return () => { stale = true; };
  }, [authed, qs, tick]);

  const login = async (e) => {
    e.preventDefault();
    try {
      await api('/espada/login', { method: 'POST', body: { password } });
      setPassword('');
      setError('');
      setStatus({ enabled: true, authed: true });
    } catch (err) {
      setError(err.message);
    }
  };
  const logout = () => api('/espada/logout', { method: 'POST' }).then(() => setStatus({ enabled: true, authed: false }), fail);
  const more = () => api(`/espada/logs?${query(filters, { before: next })}`)
    .then((l) => { setLogs((x) => [...x, ...l.logs]); setNext(l.next); }, fail);
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const pickIp = (ip) => setFilters((f) => ({ ...f, ip }));

  const ban = (ip, note) => api('/espada/bans', { method: 'POST', body: { ip, note } }).then(reload);
  const banRow = (ip) => {
    const note = prompt(`${ip} engellensin mi? İsteğe bağlı not:`, '');
    if (note !== null) ban(ip, note).catch(fail);
  };
  const banForm = (e) => {
    e.preventDefault();
    ban(banIp.trim(), banNote).then(() => { setBanIp(''); setBanNote(''); }, fail);
  };
  const unban = (ip) => api(`/espada/bans/${encodeURIComponent(ip)}`, { method: 'DELETE' }).then(reload, fail);
  const removeFiltered = () => {
    if (!confirm(`Filtreye uyan ${summary?.total ?? ''} kayıt kalıcı olarak silinsin mi?`)) return;
    api(`/espada/logs?${qs}`, { method: 'DELETE' }).then(reload, fail);
  };
  const removeAll = () => {
    if (!confirm('TÜM kayıtlar kalıcı olarak silinsin mi? Filtre dikkate alınmaz.')) return;
    if (!confirm('Emin misin? Bu geri alınamaz.')) return;
    api('/espada/logs', { method: 'DELETE' }).then(reload, fail);
  };

  if (!status) return error ? <main className="voter"><p className="notice error" role="alert">{error}</p></main> : null;
  if (!status.enabled) {
    return <main className="voter"><p className="notice">Panel kapalı. ESPADA_PASSWORD tanımla.</p></main>;
  }
  if (!authed) {
    return (
      <main className="voter">
        <KineticText text="Kayıt paneli" />
        <form onSubmit={login} className="stack">
          <label>
            Parola
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus
              autoComplete="current-password" />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn" disabled={!password}>Giriş yap</button>
        </form>
      </main>
    );
  }

  return (
    <main className="admin espada">
      <header className="bar">
        <KineticText text="Kayıtlar" />
        <button className="btn ghost" onClick={logout}>Çıkış yap</button>
      </header>
      <p className="muted">Proxy arkasında gerçek IP için TRUST_PROXY=1 gerekir. Oy verme kaydedilmez.</p>
      {error && <p className="error" role="alert">{error}</p>}

      <div className="filters">
        <label>
          Olay
          <select value={filters.kind} onChange={set('kind')}>
            <option value="">Hepsi</option>
            {Object.entries(KINDS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label>Oda kodu<input value={filters.room} onChange={set('room')} /></label>
        <label>IP<input value={filters.ip} onChange={set('ip')} /></label>
        <label>Başlangıç<input type="datetime-local" value={filters.from} onChange={set('from')} /></label>
        <label>Bitiş<input type="datetime-local" value={filters.to} onChange={set('to')} /></label>
        <button className="btn ghost" disabled={!filtered} onClick={() => setFilters(EMPTY)}>Temizle</button>
      </div>

      {summary && (
        <div className="cards">
          <div className="card"><span className="muted">Toplam olay</span><b>{summary.total}</b></div>
          <div className="card"><span className="muted">Tekil IP</span><b>{summary.ips}</b></div>
          <div className="card"><span className="muted">Hatalı admin girişi</span><b>{summary.adminFails}</b></div>
          <div className="card">
            <span className="muted">En çok yeni katılan IP</span>
            {summary.topJoiners.length === 0 && <p className="muted">Yok.</p>}
            <ul>
              {summary.topJoiners.map((j) => (
                <li key={j.ip}>
                  <button className="link" onClick={() => pickIp(j.ip)}>{j.ip}</button>
                  <span>{j.n}</span>
                  <button className="btn ghost danger sm" onClick={() => banRow(j.ip)}>Engelle</button>
                </li>
              ))}
            </ul>
          </div>
          <div className="card">
            <span className="muted">Cihazlar</span>
            <ul>{summary.devices.map((d) => <li key={d.label}><span>{d.label}</span><span>{d.n}</span></li>)}</ul>
          </div>
        </div>
      )}

      <div className="scroll">
        <table>
          <thead>
            <tr><th>Zaman</th><th>Olay</th><th>IP</th><th>Cihaz</th><th>Oda</th><th>Ayrıntı</th><th /></tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td>{time(l.at)}</td>
                <td><span className={`k ${group(l.kind)}`}>{KINDS[l.kind] || l.kind}</span></td>
                <td>{l.ip && <button className="link" onClick={() => pickIp(l.ip)}>{l.ip}</button>}</td>
                <td className="ua" title={l.ua || ''}>{l.ua}</td>
                <td>{l.room_code}</td>
                <td>{detail(l.detail)}</td>
                <td>{l.ip && <button className="btn ghost danger sm" onClick={() => banRow(l.ip)}>Engelle</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {logs.length === 0 && <p className="muted">Kayıt yok.</p>}
      <div className="actions">
        {next != null && <button className="btn ghost" onClick={more}>Daha fazla</button>}
        {/* filtre yokken bu düğme "tümünü sil" olurdu */}
        <button className="btn ghost danger" disabled={!filtered} onClick={removeFiltered}>Filtredekileri sil</button>
        <button className="btn ghost danger" onClick={removeAll}>Tümünü sil</button>
      </div>

      <h2>Engelli IP'ler</h2>
      <form onSubmit={banForm} className="inline-form">
        <label className="grow">IP<input value={banIp} onChange={(e) => setBanIp(e.target.value)} /></label>
        <label className="grow">Not (isteğe bağlı)<input value={banNote} maxLength={200} onChange={(e) => setBanNote(e.target.value)} /></label>
        <button className="btn ghost danger" disabled={!banIp.trim()}>Engelle</button>
      </form>
      {bans.length === 0 ? <p className="muted">Engelli IP yok.</p> : (
        <div className="scroll">
          <table>
            <tbody>
              {bans.map((b) => (
                <tr key={b.ip}>
                  <td>{b.ip}</td>
                  <td>{time(b.at)}</td>
                  <td>{b.note}</td>
                  <td><button className="btn ghost sm" onClick={() => unban(b.ip)}>Kaldır</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
