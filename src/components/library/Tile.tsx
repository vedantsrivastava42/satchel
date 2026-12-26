import { Check, CheckCheck, Clock, Ellipsis } from 'lucide-react'
import { openItem } from '../../actions/open'
import { descendants, pathOf, useSnap } from '../../data/store'
import { formatDate, formatSize, plural } from '../../lib/format'
import { plainText } from '../../lib/plainText'
import { hostOf } from '../../lib/url'
import type { OpenSheet } from '../../sheets/types'
import type { Item } from '../../types'
import { Cover } from './Cover'

type Props = {
  item: Item
  openSheet: OpenSheet
  /** Say which folder it's in. */
  showPath?: boolean
  picked?: boolean
  /** Set while choosing several. */
  onPick?: () => void
}

export function Tile({ item, openSheet, showPath, picked = false, onPick }: Props) {
  const about = plainText(item.note)
  return (
    <li className={`tile ${picked ? 'picked-tile' : ''}`}>
      <button
        className="row"
        onClick={onPick ?? (() => openItem(item))}
        aria-pressed={onPick ? picked : undefined}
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
            {factsAbout(item, showPath)}
            <SendStatus item={item} />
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

const namesOf = (folders: Item[]) => folders.map((folder) => folder.name).join(' / ')

function factsAbout(item: Item, showPath?: boolean) {
  const facts: string[] = []
  if (showPath) facts.push(namesOf(pathOf(item.parentId)))
  if (item.kind === 'folder') {
    const count = descendants(item.id).filter((i) => i.kind !== 'folder').length
    facts.push(count ? plural(count, 'item') : 'Empty')
  }
  if (item.kind === 'file') facts.push(formatSize(item.size))
  if (item.kind === 'link') facts.push(hostOf(item.url))
  if (item.kind !== 'folder') facts.push(formatDate(item.createdAt))
  return facts.filter(Boolean).join(' · ')
}

function SendStatus({ item }: { item: Item }) {
  const { devices, outbox } = useSnap()
  if (outbox.some((o) => o.itemId === item.id))
    return (
      <em>
        <Clock size={13} />
        Waiting to send
      </em>
    )
  const upToDate = devices.filter((d) => (item.sentTo?.[d.id] ?? 0) >= item.updatedAt)
  if (!upToDate.length) return null
  return (
    <em className="ok">
      <CheckCheck size={14} />
      On {upToDate.map((d) => d.name).join(', ')}
    </em>
  )
}
