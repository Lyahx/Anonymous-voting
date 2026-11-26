export const CRITERION = { name: '', min: 1, max: 10, step: 1 };
// input değerleri string kalır; sunucuya göndermeden önce sayıya çevir
export const toCriteria = (list) => list.map((c) => ({ name: c.name, min: Number(c.min), max: Number(c.max), step: Number(c.step) }));

export default function CriteriaEditor({ value, onChange }) {
  const set = (i, k, v) => onChange(value.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  return (
    <fieldset className="criteria">
      <legend>Kriterler</legend>
      {value.map((c, i) => (
        <div key={i} className="criteria-row">
          {[['name', 'Ad'], ['min', 'Min'], ['max', 'Max'], ['step', 'Adım']].map(([k, label]) => (
            <label key={k} className={k === 'name' ? 'grow' : undefined}>
              <span className={i ? 'sr' : undefined}>{label}</span>
              {k === 'name'
                ? <input value={c.name} onChange={(e) => set(i, k, e.target.value)} maxLength={50} required />
                : <input type="number" step="any" min={k === 'step' ? 0 : undefined} value={c[k]} onChange={(e) => set(i, k, e.target.value)} required />}
            </label>
          ))}
          <button type="button" className="btn ghost danger" disabled={value.length === 1} onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={`${i + 1}. kriteri sil`}>Sil</button>
        </div>
      ))}
      {value.length < 10 && <button type="button" className="btn ghost" onClick={() => onChange([...value, { ...CRITERION }])}>Kriter ekle</button>}
    </fieldset>
  );
}
