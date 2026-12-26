import { useSnap } from '../../data/store'

/** Pick a folder from an indented list. */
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
  const walk = (parentId: string | null, depth: number) => {
    const folders = (snap.children.get(parentId) ?? [])
      .filter((i) => i.kind === 'folder' && !without?.includes(i.id))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    for (const folder of folders) {
      rows.push({ id: folder.id, label: `${'\u2003'.repeat(depth)}${folder.name}` })
      walk(folder.id, depth + 1)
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
