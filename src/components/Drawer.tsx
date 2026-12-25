import { Plus } from 'lucide-react'
import { plain } from './Formatted'
import { descendants, useSnap } from '../data/store'
import { plural } from '../lib/format'
import type { Item } from '../types'

/** Collections as folders standing in a drawer, each overlapping the one behind it. */
export function Drawer({ folders, onNew }: { folders: Item[]; onNew: () => void }) {
  return (
    <div className="drawer">
      {folders.map((f) => (
        <Folder key={f.id} folder={f} />
      ))}
      <button className="drawer-front" onClick={onNew}>
        <Plus size={18} />
        New collection
      </button>
    </div>
  )
}

function Folder({ folder }: { folder: Item }) {
  const { children } = useSnap()
  const count = children.get(folder.id)?.length ?? 0
  const fresh = descendants(folder.id).filter((i) => i.fresh).length
  return (
    <a className={`folder ${folder.color ?? 'sand'} ${count ? 'filled' : ''}`} href={`#/f/${folder.id}`}>
      <span className="tab">
        {count ? plural(count, 'item') : 'Empty'}
        {fresh > 0 && <mark>{fresh} new</mark>}
      </span>
      <span className="front">
        <b>{folder.name}</b>
        {folder.note && <span>{plain(folder.note)}</span>}
      </span>
    </a>
  )
}
