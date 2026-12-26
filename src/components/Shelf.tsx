import { Cover } from './Cover'
import { plain } from './Formatted'
import { useSort } from './SortSelect'
import { descendants } from '../data/store'
import { openItem } from '../lib/open'
import type { Item } from '../types'

const SHOWN = 14

/** One collection as a row of the catalogue: its name, then its pages running off the edge of the screen. */
export function Shelf({ folder }: { folder: Item }) {
  const order = useSort()
  const inside = descendants(folder.id).filter((i) => i.kind !== 'folder')
  const fresh = inside.filter((i) => i.fresh).length
  const href = `#/f/${folder.id}`
  return (
    <section className="shelf">
      <a className="folder" href={href}>
        <h2>{folder.name}</h2>
        <span className={`count ${folder.color ?? 'sand'}`}>{inside.length}</span>
        {fresh > 0 && <mark>{fresh} new</mark>}
        {folder.note && <p>{plain(folder.note)}</p>}
      </a>
      {inside.length > 0 && (
        <div className="strip">
          {inside
            .sort(order)
            .slice(0, SHOWN)
            .map((i) => (
              <button key={i.id} className="leaf" onClick={() => openItem(i)}>
                <Cover item={i} />
                <span className="caption">{i.name || 'Untitled note'}</span>
              </button>
            ))}
          {inside.length > SHOWN && (
            <a className="more" href={href}>
              See all {inside.length}
            </a>
          )}
        </div>
      )}
    </section>
  )
}
