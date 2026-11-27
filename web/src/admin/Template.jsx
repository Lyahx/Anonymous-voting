import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, TYPES } from '../api.js';
import { KineticText, swatch } from '../fx.jsx';
import PollForm from './PollForm.jsx';
import CriteriaEditor, { CRITERION, toCriteria } from './CriteriaEditor.jsx';

// Hackathon takımları Türkçe alfabetik (sunucudaki byName ile aynı).
const sorted = (kind, polls) => (kind === 'hackathon' ? polls.toSorted((a, b) => a.question.localeCompare(b.question, 'tr', { sensitivity: 'base' })) : polls);

// Düzenlemeler Kaydet'e kadar yalnız bu sayfada yaşar.
export default function Template() {
  const { id } = useParams();
  const [form, setForm] = useState(null); // {title, kind, criteria, max, polls}
  const [edit, setEdit] = useState(null); // düzenlenen sorunun sırası
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    api(`/admin/templates/${id}`).then((t) => setForm({
      title: t.title, kind: t.kind, polls: sorted(t.kind, t.polls), max: t.max_voters ?? '',
      criteria: t.criteria.length ? t.criteria : [{ ...CRITERION }],
    })).catch((e) => setError(e.message));
  }, [id]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setPolls = (polls) => set('polls', sorted(form.kind, polls));
  const save = async (e) => {
    e.preventDefault();
    setError(''); setNotice('');
    try {
      await api(`/admin/templates/${id}`, { method: 'PUT', body: {
        title: form.title, kind: form.kind, polls: form.polls,
        max_voters: form.max ? Number(form.max) : null,
        criteria: form.kind === 'hackathon' ? toCriteria(form.criteria) : [],
      } });
      setNotice('Kaydedildi.');
    } catch (err) {
      setError(err.message);
    }
  };

  if (!form) return <main className="admin">{error ? <p className="error" role="alert">{error}</p> : <p className="muted">Yükleniyor…</p>}</main>;

  const hack = form.kind === 'hackathon';
  return (
    <main className="admin">
      <header className="bar">
        <div>
          <Link to="/admin" className="muted">Tüm odalar</Link>
          <KineticText text={form.title || 'Şablon'} />
        </div>
        <button className="btn" form="template">Kaydet</button>
      </header>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}

      <form id="template" onSubmit={save} className="inline-form">
        <label className="grow">
          Şablon adı
          <input value={form.title} onChange={(e) => set('title', e.target.value)} maxLength={120} required />
        </label>
        <label>
          Max katılımcı (boş = sınırsız)
          <input type="number" min={1} max={10000} value={form.max} onChange={(e) => set('max', e.target.value)} />
        </label>
        <label>
          Oda tipi
          <select value={form.kind} onChange={(e) => set('kind', e.target.value)}>
            <option value="classic">Klasik</option>
            <option value="hackathon">Hackathon</option>
          </select>
        </label>
        {hack && <CriteriaEditor value={form.criteria} onChange={(v) => set('criteria', v)} />}
      </form>

      <h2>{hack ? 'Takımlar' : 'Sorular'}</h2>
      {form.polls.length === 0 && <p className="muted">{hack ? 'Takım yok.' : 'Soru yok.'} Aşağıdan ekle.</p>}
      {form.polls.map((p, i) => (
        <article key={i} className="poll" style={{ '--c': swatch(i) }}>
          {edit === i
            ? <PollForm kind={form.kind} initial={p} submitLabel="Tamam" onCancel={() => setEdit(null)}
                onSubmit={(body) => { setPolls(form.polls.map((q, j) => (j === i ? body : q))); setEdit(null); }} />
            : <header>
                <div className="grow">
                  <h3>{p.question}</h3>
                  {!hack && <p className="muted">{TYPES[p.type]}</p>}
                </div>
                <div className="actions">
                  <button className="btn ghost" onClick={() => setEdit(i)}>Düzenle</button>
                  <button className="btn ghost danger" onClick={() => { setEdit(null); set('polls', form.polls.filter((_, j) => j !== i)); }}>Sil</button>
                </div>
              </header>}
        </article>
      ))}

      <h2>{hack ? 'Takım ekle' : 'Soru ekle'}</h2>
      <PollForm kind={form.kind} submitLabel={hack ? 'Takımı ekle' : 'Soruyu ekle'} onSubmit={(body) => setPolls([...form.polls, body])} />
    </main>
  );
}
