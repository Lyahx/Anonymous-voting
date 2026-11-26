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
  const [templates, setTemplates] = useState(null);
  const [template, setTemplate] = useState(''); // '' = Boş
  const [error, setError] = useState('');
  const [using, setUsing] = useState(null); // çift tıkla iki oda açılmasın
  const navigate = useNavigate();

  const load = () => Promise.all([api('/admin/rooms'), api('/admin/templates')])
    .then(([r, t]) => { setRooms(r); setTemplates(t); }).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const create = async (e) => {
    e.preventDefault();
    try {
      const room = await api('/admin/rooms', { method: 'POST', body: {
        title, kind, max_voters: max ? Number(max) : null,
        criteria: kind === 'hackathon' ? toCriteria(criteria) : [],
        ...(template && { template_id: Number(template) }),
      } });
      navigate(`/admin/rooms/${room.id}`);
    } catch (err) {
      setError(err.message);
    }
  };
  const remove = async (room) => {
    if (!confirm(`"${room.title}" odası silinsin mi? Oylar silinecek, kurulum şablonlara kaydedilecek.`)) return;
    await api(`/admin/rooms/${room.id}`, { method: 'DELETE' });
    load();
  };
  const removeTemplate = (t) => {
    if (!confirm(`"${t.title}" şablonu kalıcı olarak silinsin mi?`)) return;
    api(`/admin/templates/${t.id}`, { method: 'DELETE' }).then(load, (e) => setError(e.message));
  };
  const openFromTemplate = async ({ id }) => {
    setError('');
    setUsing(id);
    try {
      const t = await api(`/admin/templates/${id}`);
      const room = await api('/admin/rooms', { method: 'POST', body: {
        title: t.title.replace(/ \(silindi\)$/, '').slice(0, 100),
        kind: t.kind, criteria: t.criteria, max_voters: t.max_voters, template_id: id,
      } });
      navigate(`/admin/rooms/${room.id}`);
    } catch (err) {
      setError(err.message);
      setUsing(null);
    }
  };
  const pickTemplate = async (id) => {
    setError('');
    if (!id) return setTemplate('');
    try {
      const t = await api(`/admin/templates/${id}`);
      setTitle(t.title.slice(0, 100));
      setKind(t.kind);
      if (t.kind === 'hackathon') setCriteria(t.criteria);
      setMax(t.max_voters ?? '');
      setTemplate(id);
    } catch (err) {
      setError(err.message);
    }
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
        <label>
          Şablon
          <select value={template} onChange={(e) => pickTemplate(e.target.value)}>
            <option value="">Boş</option>
            {templates?.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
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
          {/* şablon seçiliyken sabit: şablonun soruları tipe uymalı */}
          <select value={kind} disabled={!!template} onChange={(e) => setKind(e.target.value)}>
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

      <h2>Şablonlar</h2>
      {templates?.length === 0 && <p className="muted">Henüz şablon yok. Oda sayfasında “Şablon olarak kaydet” ile ekle.</p>}
      <ul className="room-list">
        {templates?.map((t, i) => (
          <li key={t.id} style={{ '--c': swatch(i), '--i': i }}>
            <div className="grow">
              <strong>{t.title}</strong>
              <span className="muted">{t.kind === 'hackathon' ? 'Hackathon' : 'Klasik'}, {t.polls} {t.kind === 'hackathon' ? 'takım' : 'soru'}</span>
            </div>
            <button className="btn" disabled={using != null} onClick={() => openFromTemplate(t)}>Kullan</button>
            <Link className="btn ghost" to={`/admin/templates/${t.id}`}>Düzenle</Link>
            <button className="btn ghost danger" onClick={() => removeTemplate(t)}>Sil</button>
          </li>
        ))}
      </ul>
    </main>
  );
}
