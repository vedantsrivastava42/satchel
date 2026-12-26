import { useState } from 'react'
import { Tiles } from '../components/Tiles'
import { useSort } from '../components/SortSelect'
import { useSnap } from '../data/store'
import { plural } from '../lib/format'
import type { OpenSheet } from '../sheets/types'

export function Search({ openSheet }: { openSheet: OpenSheet }) {
  const snap = useSnap()
  const order = useSort()
  const [query, setQuery] = useState('')
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = [...snap.items.values()]
    .filter((i) => {
      const hay = `${i.name} ${i.note} ${i.url ?? ''} ${i.body ?? ''}`.toLowerCase()
      return words.length > 0 && words.every((w) => hay.includes(w))
    })
    .sort(order)
  return (
    <div className="search">
      <input
        type="search"
        aria-label="Search"
        placeholder="Search"
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      {hits.length > 0 ? (
        <Tiles title={plural(hits.length, 'result')} items={hits} openSheet={openSheet} where sortable />
      ) : (
        <p>
          {words.length ? `Nothing matches “${query}”.` : 'Names, descriptions, links and the text of notes.'}
        </p>
      )}
    </div>
  )
}
