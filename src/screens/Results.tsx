import { List } from '../components/ItemList'
import { SearchBox } from '../components/SearchBox'
import { useSort } from '../components/SortSelect'
import { useSnap } from '../data/store'
import { plural } from '../lib/format'
import type { OpenSheet } from '../sheets/types'

export function Results({
  query,
  setQuery,
  openSheet,
}: {
  query: string
  setQuery: (q: string) => void
  openSheet: OpenSheet
}) {
  const snap = useSnap()
  const order = useSort()
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = [...snap.items.values()]
    .filter((i) => {
      const hay = `${i.name} ${i.note} ${i.url ?? ''} ${i.body ?? ''}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
    .sort(order)
  return (
    <>
      <SearchBox value={query} onChange={setQuery} focus />
      {hits.length ? (
        <List title={plural(hits.length, 'result')} items={hits} openSheet={openSheet} where sortable />
      ) : (
        <div className="empty">
          <p>Nothing matches “{query}”.</p>
        </div>
      )}
    </>
  )
}
