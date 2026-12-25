import { Plus } from 'lucide-react'
import { DeviceButton } from './DeviceButton'
import { useSort } from './SortSelect'
import { pathOf, useSnap } from '../data/store'
import type { OpenSheet } from '../sheets/types'

export function Sidebar({ active, openSheet }: { active: string | null; openSheet: OpenSheet }) {
  const snap = useSnap()
  const order = useSort()
  const tops = (snap.children.get(null) ?? []).filter((i) => i.kind === 'folder').sort(order)
  const root = pathOf(active)[0]?.id
  return (
    <aside>
      <a className="brand" href="#/">
        <img src="/icon-192.png" alt="" width={28} height={28} />
        Satchel
      </a>
      <button className="primary" onClick={() => openSheet({ type: 'add', parentId: active })}>
        <Plus size={18} />
        Add
      </button>
      <nav aria-label="Collections">
        <a href="#/" aria-current={!active ? 'page' : undefined}>
          Everything
        </a>
        {tops.map((t) => (
          <a key={t.id} href={`#/f/${t.id}`} aria-current={root === t.id ? 'page' : undefined}>
            <span className={`mini-folder ${t.color ?? 'plain'}`} />
            {t.name}
          </a>
        ))}
        <button onClick={() => openSheet({ type: 'folder', parentId: null })}>
          <Plus size={16} />
          New collection
        </button>
      </nav>
      <DeviceButton openSheet={openSheet} />
    </aside>
  )
}
