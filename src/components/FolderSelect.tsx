import { useSnap } from '../data/store'

/** Every folder as an indented list, for "where should this go?". */
export function FolderSelect({
  value,
  onChange,
  without,
}: {
  value: string | null
  onChange: (id: string | null) => void
  without?: string[]
}) {
  const snap = useSnap()
  const rows: { id: string; label: string }[] = []
  const walk = (pid: string | null, depth: number) => {
    const kids = (snap.children.get(pid) ?? []).filter((i) => i.kind === 'folder' && !without?.includes(i.id))
    for (const f of kids.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      rows.push({ id: f.id, label: `${'\u2003'.repeat(depth)}${f.name}` })
      walk(f.id, depth + 1)
    }
  }
  walk(null, 0)
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">No collection</option>
      {rows.map((r) => (
        <option key={r.id} value={r.id}>
          {r.label}
        </option>
      ))}
    </select>
  )
}
