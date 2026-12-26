import type { Picked } from '../../data/items'
import { formatSize } from '../../lib/format'

const SHOWN = 5

/** The first few files about to be added. */
export function PickedList({ picked }: { picked: Picked[] }) {
  const total = picked.reduce((sum, { file }) => sum + file.size, 0)
  return (
    <ul className="picked">
      {picked.slice(0, SHOWN).map(({ file, path }, i) => (
        <li key={i}>
          <span>{[...path, file.name].join(' / ')}</span>
          <small>{formatSize(file.size)}</small>
        </li>
      ))}
      {picked.length > SHOWN && (
        <li>
          <span>and {picked.length - SHOWN} more</span>
          <small>{formatSize(total)} in all</small>
        </li>
      )}
    </ul>
  )
}
