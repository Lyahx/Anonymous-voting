import { useState } from 'react';
import { TYPES } from '../api.js';

const EMPTY = { type: 'single', question: '', options: '', max_n: 2 };

// onSubmit(body) false (ya da false'a çözülen promise) dönerse girdi korunur; yoksa yeni soru formu boşalır.
// initial verilince tip sabittir: sunucu düzenlemede tipi değiştirmez.
export default function PollForm({ kind, initial, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState(initial ? { ...initial, options: initial.options.join('\n') } : EMPTY);
  const hack = kind === 'hackathon';

  const submit = async (e) => {
    e.preventDefault();
    const options = form.options.split('\n').map((s) => s.trim()).filter(Boolean);
    const max_n = form.type === 'rating' ? Number(form.max_n) || 5 : Number(form.max_n);
    const body = hack ? { type: 'team', question: form.question, options: [], max_n: 1 } : { type: form.type, question: form.question, options, max_n };
    if ((await onSubmit(body)) !== false && !initial) setForm((f) => ({ ...f, question: '', options: '' }));
  };
  const submitBtn = <button className="btn" disabled={!form.question.trim()}>{submitLabel}</button>;
  const cancelBtn = onCancel && <button type="button" className="btn ghost" onClick={onCancel}>İptal</button>;

  if (hack) return (
    <form onSubmit={submit} className="inline-form add-form">
      <label className="grow">
        Takım adı
        <input value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} maxLength={100} />
      </label>
      {submitBtn}{cancelBtn}
    </form>
  );

  return (
    <form onSubmit={submit} className="stack add-form">
      <label>
        Soru tipi
        <select value={form.type} disabled={!!initial} onChange={(e) => setForm({ ...form, type: e.target.value, max_n: e.target.value === 'rating' ? 5 : 2 })}>
          {Object.entries(TYPES).filter(([k]) => k !== 'team').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label>
        Soru
        <input value={form.question} onChange={(e) => setForm({ ...form, question: e.target.value })} maxLength={200} />
      </label>
      {form.type !== 'rating' && (
        <label>
          Seçenekler (her satıra bir tane)
          <textarea rows={5} value={form.options} onChange={(e) => setForm({ ...form, options: e.target.value })} />
        </label>
      )}
      {form.type === 'multi' && (
        <label>
          En fazla kaç seçenek işaretlenebilir
          <input type="number" min={1} max={12} value={form.max_n} onChange={(e) => setForm({ ...form, max_n: e.target.value })} />
        </label>
      )}
      {form.type === 'rating' && (
        <label>
          Puan ölçeği
          <select value={form.max_n} onChange={(e) => setForm({ ...form, max_n: e.target.value })}>
            <option value={5}>1 ile 5</option>
            <option value={10}>1 ile 10</option>
          </select>
        </label>
      )}
      {cancelBtn ? <div className="actions">{submitBtn}{cancelBtn}</div> : submitBtn}
    </form>
  );
}
