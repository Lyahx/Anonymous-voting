import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { KineticText, swatch } from '../fx.jsx';

const CRITERION = { name: '', min: 1, max: 10, step: 1 };

export default function Rooms() {
  const [rooms, setRooms] = useState(null);
  const [title, setTitle] = useState('');
  const [max, setMax] = useState('');
  const [kind, setKind] = useState('classic');
  const [criteria, setCriteria] = useState([{ ...CRITERION }]);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const load = () => api('/admin/rooms').then(setRooms).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const create = async (e) => {
    e.preventDefault();
    try {
      const room = await api('/admin/rooms', { method: 'POST', body: {
        title, kind, max_voters: max ? Number(max) : null,
        criteria: kind === 'hackathon' ? criteria.map((c) => ({ name: c.name, min: Number(c.min), max: Number(c.max), step: Number(c.step) })) : [],
      } });
      navigate(`/admin/rooms/${room.id}`);
    } catch (err) {
      setError(err.message);
    }
  };
  const setCriterion = (i, k, v) => setCriteria(criteria.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  const remove = async (room) => {
    if (!confirm(`"${room.title}" odası ve içindeki tüm oylar silinsin mi? Bu geri alınamaz.`)) return;
    await api(`/admin/rooms/${room.id}`, { method: 'DELETE' });
    load();
  };
  const logout = async () => {
    await api('/admin/logout', { method: 'POST' });
    navigate('/admin/login');
  };

  return (
    <main className="admin">
      <header className="bar">
        <KineticText text="Oylama odaları" />
        <button className="btn ghost" onClick={logout}>Çıkış yap</button>
      </header>
      {error && <p className="error" role="alert">{error}</p>}

      <form onSubmit={create} className="inline-form">
        <label className="grow">
          Yeni oda adı
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} />
        </label>
        <label>
          Max katılımcı (boş = sınırsız)
          <input type="number" min={1} max={10000} value={max} onChange={(e) => setMax(e.target.value)} />
        </label>
        <label>
          Oda tipi
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="classic">Klasik</option>
            <option value="hackathon">Hackathon</option>
          </select>
        </label>
        {kind === 'hackathon' && (
          <fieldset className="criteria">
            <legend>Kriterler</legend>
            {criteria.map((c, i) => (
              <div key={i} className="criteria-row">
                {[['name', 'Ad'], ['min', 'Min'], ['max', 'Max'], ['step', 'Adım']].map(([k, label]) => (
                  <label key={k} className={k === 'name' ? 'grow' : undefined}>
                    <span className={i ? 'sr' : undefined}>{label}</span>
                    {k === 'name'
                      ? <input value={c.name} onChange={(e) => setCriterion(i, k, e.target.value)} maxLength={50} required />
                      : <input type="number" step="any" min={k === 'step' ? 0 : undefined} value={c[k]} onChange={(e) => setCriterion(i, k, e.target.value)} required />}
                  </label>
                ))}
                <button type="button" className="btn ghost danger" disabled={criteria.length === 1} onClick={() => setCriteria(criteria.filter((_, j) => j !== i))} aria-label={`${i + 1}. kriteri sil`}>Sil</button>
              </div>
            ))}
            {criteria.length < 10 && <button type="button" className="btn ghost" onClick={() => setCriteria([...criteria, { ...CRITERION }])}>Kriter ekle</button>}
          </fieldset>
        )}
        <button className="btn" disabled={!title.trim()}>Oda oluştur</button>
      </form>

      {rooms?.length === 0 && <p className="muted">Henüz oda yok. Yukarıdan ilkini oluştur.</p>}
      <ul className="room-list">
        {rooms?.map((r, i) => (
          <li key={r.id} style={{ '--c': swatch(i), '--i': i }}>
            <Link to={`/admin/rooms/${r.id}`} className="grow">
              <strong>{r.title} {r.kind === 'hackathon' && <span className="chip">Hackathon</span>}</strong>
              <span className="muted">Kod {r.code}, {r.polls} {r.kind === 'hackathon' ? 'takım' : 'soru'}, {r.voters}{r.max_voters ? ` / ${r.max_voters}` : ''} katılımcı</span>
              <span className="go" aria-hidden="true">→</span>
            </Link>
            <button className="btn ghost danger" onClick={() => remove(r)}>Sil</button>
          </li>
        ))}
      </ul>
    </main>
  );
}
