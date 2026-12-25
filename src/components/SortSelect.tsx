import { useMemo, useSyncExternalStore } from 'react'
import { ArrowDownUp } from 'lucide-react'
import { useSnap } from '../data/store'
import { SORTS, type Sort, sorter } from '../lib/sort'

export const saved = localStorage.getItem('sort') as Sort | null

let sort: Sort = saved && saved in SORTS ? saved : 'activity'

const sortSubs = new Set<() => void>()

export function useSort() {
  const { activity } = useSnap()
  const now = useSyncExternalStore(
    (f) => (sortSubs.add(f), () => void sortSubs.delete(f)),
    () => sort,
  )
  return useMemo(() => sorter(now, activity), [now, activity])
}

export function SortSelect() {
  useSort()
  return (
    <label className="sort">
      <ArrowDownUp size={16} aria-hidden />
      <select
        aria-label="Sort by"
        value={sort}
        onChange={(e) => {
          sort = e.target.value as Sort
          localStorage.setItem('sort', sort)
          for (const f of sortSubs) f()
        }}
      >
        {Object.entries(SORTS).map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}
