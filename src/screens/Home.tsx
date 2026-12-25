import { Plus } from 'lucide-react'
import { DeviceButton } from '../components/DeviceButton'
import { FolderCard } from '../components/FolderCard'
import { InstallHint } from '../components/InstallHint'
import { List } from '../components/ItemList'
import { SearchBox } from '../components/SearchBox'
import { SortSelect, useSort } from '../components/SortSelect'
import { useSnap } from '../data/store'
import { Welcome } from './Welcome'
import type { OpenSheet } from '../sheets/types'

export function Home({ openSheet, setQuery }: { openSheet: OpenSheet; setQuery: (q: string) => void }) {
  const snap = useSnap()
  const order = useSort()
  const top = snap.children.get(null) ?? []
  const folders = top.filter((i) => i.kind === 'folder').sort(order)
  const loose = top.filter((i) => i.kind !== 'folder').sort(order)
  const recent = [...snap.items.values()]
    .filter((i) => i.kind !== 'folder' && i.parentId)
    .sort((a, b) => Number(!!b.fresh) - Number(!!a.fresh) || b.createdAt - a.createdAt)
    .slice(0, 5)
  return (
    <>
      <div className="topbar">
        <span className="brand">
          <img src="/icon-192.png" alt="" width={30} height={30} />
          Satchel
        </span>
        <DeviceButton openSheet={openSheet} />
      </div>
      <InstallHint />
      {snap.items.size === 0 ? (
        <Welcome openSheet={openSheet} />
      ) : (
        <>
          <SearchBox value="" onChange={setQuery} />
          <section>
            <div className="list-head">
              <h1>Collections</h1>
              {folders.length > 1 && <SortSelect />}
            </div>
            <div className="folders">
              {folders.map((f) => (
                <FolderCard key={f.id} folder={f} />
              ))}
              <button className="new-folder" onClick={() => openSheet({ type: 'folder', parentId: null })}>
                <Plus size={20} />
                New collection
              </button>
            </div>
          </section>
          {loose.length > 0 && <List title="Not in a collection" items={loose} openSheet={openSheet} />}
          {recent.length > 0 && <List title="Recently added" items={recent} openSheet={openSheet} where />}
        </>
      )}
    </>
  )
}
