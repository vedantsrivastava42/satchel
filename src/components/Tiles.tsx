import { useState } from 'react'
import { Check, CheckCheck, Clock, Ellipsis, FolderInput, ListChecks, Send, Trash2 } from 'lucide-react'
import { Cover } from './Cover'
import { plain } from './Formatted'
import { SortSelect } from './SortSelect'
import { descendants, pathOf, useSnap } from '../data/store'
import { formatDate, formatSize, plural } from '../lib/format'
import { openItem } from '../lib/open'
import { hostOf } from '../lib/url'
import type { OpenSheet } from '../sheets/types'
import type { Item } from '../types'

/** Everything in one place as a grid of covers, with a mode for picking several. */
export function Tiles({
  title,
  items,
  openSheet,
  where,
  sortable,
}: {
  title?: string
  items: Item[]
  openSheet: OpenSheet
  where?: boolean
  sortable?: boolean
}) {
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const ids = items.filter((i) => picked?.has(i.id)).map((i) => i.id)
  const act = (type: 'send' | 'move' | 'delete') => {
    openSheet({ type, ids })
    setPicked(null)
  }
  const toggle = (id: string) =>
    setPicked((p) => {
      const n = new Set(p)
      if (!n.delete(id)) n.add(id)
      return n
    })
  return (
    <section>
      <div className="list-head">
        {title && <h2>{title}</h2>}
        {sortable && !picked && items.length > 1 && <SortSelect />}
        {picked ? (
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
            <button
              onClick={() =>
                setPicked(ids.length === items.length ? new Set() : new Set(items.map((i) => i.id)))
              }
            >
              {ids.length === items.length ? 'None' : 'All'}
            </button>
            <button onClick={() => setPicked(null)}>Done</button>
          </div>
        ) : (
          <button className="quiet" onClick={() => setPicked(new Set())}>
            <ListChecks size={16} />
            Select
          </button>
        )}
      </div>
      <ul className="tiles">
        {items.map((i) => (
          <Tile
            key={i.id}
            item={i}
            openSheet={openSheet}
            where={where}
            picked={picked?.has(i.id)}
            onPick={picked ? () => toggle(i.id) : undefined}
          />
        ))}
      </ul>
    </section>
  )
}

function Tile({
  item,
  openSheet,
  where,
  picked,
  onPick,
}: {
  item: Item
  openSheet: OpenSheet
  where?: boolean
  picked?: boolean
  onPick?: () => void
}) {
  const snap = useSnap()
  const inside = descendants(item.id).filter((i) => i.kind !== 'folder').length
  const waiting = snap.outbox.some((o) => o.itemId === item.id)
  const on = snap.devices.filter((d) => (item.sentTo?.[d.id] ?? 0) >= item.updatedAt)
  const about = plain(item.note)
  const facts = [
    where &&
      pathOf(item.parentId)
        .map((p) => p.name)
        .join(' / '),
    item.kind === 'folder' && (inside ? plural(inside, 'item') : 'Empty'),
    item.kind === 'file' && formatSize(item.size),
    item.kind === 'link' && hostOf(item.url),
    item.kind !== 'folder' && formatDate(item.createdAt),
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <li className={`tile ${picked ? 'picked-tile' : ''}`}>
      <button
        className="row"
        onClick={onPick ?? (() => openItem(item))}
        aria-pressed={onPick ? !!picked : undefined}
      >
        <span className="stage">
          <Cover item={item} />
          {onPick && <span className={`tick ${picked ? 'on' : ''}`}>{picked && <Check size={20} />}</span>}
        </span>
        <span className="row-text">
          <b>
            {item.name || 'Untitled note'}
            {item.fresh && <mark>New</mark>}
          </b>
          {about && <span>{about}</span>}
          <small>
            {facts}
            {waiting ? (
              <em>
                <Clock size={13} />
                Waiting to send
              </em>
            ) : (
              on.length > 0 && (
                <em className="ok">
                  <CheckCheck size={14} />
                  On {on.map((d) => d.name).join(', ')}
                </em>
              )
            )}
          </small>
        </span>
      </button>
      {!onPick && (
        <button
          className="icon"
          aria-label={`More for ${item.name || 'note'}`}
          onClick={() => openSheet({ type: 'edit', id: item.id })}
        >
          <Ellipsis size={20} />
        </button>
      )}
    </li>
  )
}
