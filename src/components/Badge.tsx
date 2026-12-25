import { Folder, Link2, NotebookPen } from 'lucide-react'
import { pathOf } from '../data/store'
import { extOf } from '../lib/files'
import type { Item } from '../types'

/** What kind of thing this is, in the colour of the collection it belongs to. */
export function Badge({ item }: { item: Item }) {
  const color = pathOf(item.id)[0]?.color ?? 'plain'
  return (
    <span className={`badge ${color}`} aria-hidden>
      {item.kind === 'folder' && <Folder size={19} />}
      {item.kind === 'link' && <Link2 size={19} />}
      {item.kind === 'note' && <NotebookPen size={18} />}
      {item.kind === 'file' && (extOf(item.name) || 'file').slice(0, 4).toUpperCase()}
    </span>
  )
}
