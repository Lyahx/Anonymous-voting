import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { KineticText, swatch } from '../fx.jsx';
import CriteriaEditor, { CRITERION, toCriteria } from './CriteriaEditor.jsx';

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
        criteria: kind === 'hackathon' ? toCriteria(criteria) : [],
      } });
      navigate(`/admin/rooms/${room.id}`);
    } catch (err) {
      setError(err.message);
    }
  };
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
        {kind === 'hackathon' && <CriteriaEditor value={criteria} onChange={setCriteria} />}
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
