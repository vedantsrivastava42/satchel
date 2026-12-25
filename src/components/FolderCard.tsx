import { plain } from './Formatted'
import { descendants, useSnap } from '../data/store'
import { plural } from '../lib/format'
import type { Item } from '../types'

const Papers = ({ n }: { n: number }) => (
  <>
    {n > 1 && <i className="paper two" />}
    {n > 0 && <i className="paper" />}
  </>
)

export function FolderCard({ folder }: { folder: Item }) {
  const { children } = useSnap()
  const kids = children.get(folder.id) ?? []
  const fresh = descendants(folder.id).filter((k) => k.fresh).length
  return (
    <a className={`folder ${folder.color ?? 'sand'}`} href={`#/f/${folder.id}`}>
      <Papers n={kids.length} />
      <div className="front">
        <b>{folder.name}</b>
        {folder.note && <p>{plain(folder.note)}</p>}
        <small>
          {kids.length ? plural(kids.length, 'item') : 'Empty'}
          {fresh > 0 && <mark>{fresh} new</mark>}
        </small>
      </div>
    </a>
  )
}
