import { Search } from 'lucide-react'

export function SearchBox({
  value,
  onChange,
  focus,
}: {
  value: string
  onChange: (q: string) => void
  focus?: boolean
}) {
  return (
    <div className="search">
      <Search size={18} aria-hidden />
      <input
        type="search"
        aria-label="Search"
        placeholder="Search names, descriptions and notes"
        autoFocus={focus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}
