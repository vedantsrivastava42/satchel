import { Plus } from 'lucide-react'
import { FolderPermission } from '../components/FolderPermission'
import { InstallHint } from '../components/InstallHint'
import { Shelf } from '../components/Shelf'
import { SortSelect, useSort } from '../components/SortSelect'
import { StorageLine } from '../components/StorageLine'
import { Tiles } from '../components/Tiles'
import { useSnap } from '../data/store'
import type { OpenSheet } from '../sheets/types'
import { Empty } from './Empty'

export function Home({ openSheet }: { openSheet: OpenSheet }) {
  const { items, children } = useSnap()
  const order = useSort()
  const top = children.get(null) ?? []
  const folders = top.filter((i) => i.kind === 'folder').sort(order)
  const loose = top.filter((i) => i.kind !== 'folder').sort(order)
  return (
    <>
      <InstallHint />
      <header className="masthead">
        <h1>
          <img src="/icon-192.png" alt="" width={30} height={30} />
          Satchel
        </h1>
        {folders.length > 1 && <SortSelect />}
        {items.size > 0 && (
          <button aria-label="New collection" onClick={() => openSheet({ type: 'folder', parentId: null })}>
            <Plus size={18} />
            <span>New collection</span>
          </button>
        )}
      </header>
      <FolderPermission />
      {items.size ? (
        <div className="shelves">
          {folders.map((f) => (
            <Shelf key={f.id} folder={f} />
          ))}
          {loose.length > 0 && (
            <div className="loose">
              <Tiles title="Not in a collection" items={loose} openSheet={openSheet} />
            </div>
          )}
        </div>
      ) : (
        <Empty openSheet={openSheet} />
      )}
      <StorageLine openSheet={openSheet} />
    </>
  )
}
