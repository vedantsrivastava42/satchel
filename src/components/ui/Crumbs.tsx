import { ArrowLeft } from 'lucide-react'
import { pathOf } from '../../data/store'
import type { Item } from '../../types'

export function Crumbs({ item }: { item: Item }) {
  const path = pathOf(item.parentId)
  const back = item.parentId ? `#/f/${item.parentId}` : '#/'
  return (
    <nav className="crumbs" aria-label="Path">
      <a className="icon" href={back} aria-label="Back">
        <ArrowLeft size={20} />
      </a>
      <a href="#/">Everything</a>
      {path.map((p) => (
        <a key={p.id} href={`#/f/${p.id}`}>
          {p.name}
        </a>
      ))}
    </nav>
  )
}
