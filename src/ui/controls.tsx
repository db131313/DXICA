/** The two controls used in every panel. */
export function Range({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void }) {
  return (
    <div className="row">
      <span>{label}</span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </div>
  );
}

export function Seg({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  return (
    <div className="row">
      <span>{label}</span>
      <div className="seg">
        {options.map(([key, name]) => (
          <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{name}</button>
        ))}
      </div>
    </div>
  );
}
