import { useMemo } from 'react'
import { ArrowDownUp } from 'lucide-react'
import { useSnap } from '../../data/store'
import { createStore } from '../../lib/createStore'
import { SORTS, type Sort, sorter } from '../../lib/sort'

const saved = localStorage.getItem('sort') as Sort | null

const sort = createStore<Sort>(saved && saved in SORTS ? saved : 'activity')

/** The chosen order, ready to pass to `.sort()`. */
export function useSort() {
  const { activity } = useSnap()
  const chosen = sort.use()
  return useMemo(() => sorter(chosen, activity), [chosen, activity])
}

export function SortSelect() {
  const chosen = sort.use()
  const choose = (next: Sort) => {
    localStorage.setItem('sort', next)
    sort.set(next)
  }
  return (
    <label className="sort">
      <ArrowDownUp size={16} aria-hidden />
      <select aria-label="Sort by" value={chosen} onChange={(e) => choose(e.target.value as Sort)}>
        {Object.entries(SORTS).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  )
}
