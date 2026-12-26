import { Check } from 'lucide-react'
import { COLORS } from '../../data/items'

export function Colors({ value, onChange }: { value?: string; onChange: (c: string) => void }) {
  return (
    <fieldset className="colors">
      <legend>Colour</legend>
      {COLORS.map((c) => (
        <label key={c} className={`swatch ${c}`} title={c}>
          <input
            type="radio"
            name="color"
            aria-label={c}
            checked={value === c}
            onChange={() => onChange(c)}
          />
          {value === c && <Check size={18} aria-hidden />}
        </label>
      ))}
    </fieldset>
  )
}
