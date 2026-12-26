import { useState } from 'react'
import { FolderInput, ListChecks, Send, Trash2 } from 'lucide-react'
import type { OpenSheet } from '../../sheets/types'
import type { Item } from '../../types'
import { SortSelect } from '../ui/SortSelect'
import { Tile } from './Tile'

type Props = {
  title?: string
  items: Item[]
  openSheet: OpenSheet
  showPath?: boolean
  sortable?: boolean
}

/** A grid of covers, with a mode for choosing several. */
export function Tiles({ title, items, openSheet, showPath, sortable }: Props) {
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const toggle = (id: string) => {
    const next = new Set(picked)
    if (!next.delete(id)) next.add(id)
    setPicked(next)
  }
  return (
    <section>
      <div className="list-head">
        {title && <h2>{title}</h2>}
        {sortable && !picked && items.length > 1 && <SortSelect />}
        {picked ? (
          <PickedActions items={items} picked={picked} setPicked={setPicked} openSheet={openSheet} />
        ) : (
          <button className="quiet" onClick={() => setPicked(new Set())}>
            <ListChecks size={16} />
            Select
          </button>
        )}
      </div>
      <ul className="tiles">
        {items.map((item) => (
          <Tile
            key={item.id}
            item={item}
            openSheet={openSheet}
            showPath={showPath}
            picked={picked?.has(item.id)}
            onPick={picked ? () => toggle(item.id) : undefined}
          />
        ))}
      </ul>
    </section>
  )
}

type PickedProps = {
  items: Item[]
  picked: Set<string>
  setPicked: (picked: Set<string> | null) => void
  openSheet: OpenSheet
}

function PickedActions({ items, picked, setPicked, openSheet }: PickedProps) {
  const ids = items.map((item) => item.id).filter((id) => picked.has(id))
  const all = ids.length === items.length
  const act = (type: 'send' | 'move' | 'delete') => {
    openSheet({ type, ids })
    setPicked(null)
  }
  return (
    <div className="row-actions">
      <button disabled={!ids.length} onClick={() => act('send')}>
        <Send size={16} />
        Send {ids.length || ''}
      </button>
      <button disabled={!ids.length} onClick={() => act('move')}>
        <FolderInput size={16} />
        Move
      </button>
      <button disabled={!ids.length} className="danger" onClick={() => act('delete')}>
        <Trash2 size={16} />
        Delete
      </button>
      <button onClick={() => setPicked(new Set(all ? [] : items.map((item) => item.id)))}>
        {all ? 'None' : 'All'}
      </button>
      <button onClick={() => setPicked(null)}>Done</button>
    </div>
  )
}
