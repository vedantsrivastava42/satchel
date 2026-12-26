import { Drawer } from '../components/Drawer'
import { InstallHint } from '../components/InstallHint'
import { List } from '../components/ItemList'
import { SortSelect, useSort } from '../components/SortSelect'
import { StorageLine } from '../components/StorageLine'
import { useSnap } from '../data/store'
import type { OpenSheet } from '../sheets/types'
import { Welcome } from './Welcome'

const RECENT = 6

export function Home({ openSheet }: { openSheet: OpenSheet }) {
  const { items, children } = useSnap()
  const order = useSort()
  const top = children.get(null) ?? []
  const folders = top.filter((i) => i.kind === 'folder').sort(order)
  const loose = top.filter((i) => i.kind !== 'folder').sort(order)
  const recent = [...items.values()]
    .filter((i) => i.kind !== 'folder' && i.parentId)
    .sort((a, b) => Number(!!b.fresh) - Number(!!a.fresh) || b.createdAt - a.createdAt)
    .slice(0, RECENT)

  if (!items.size)
    return (
      <>
        <InstallHint />
        <Welcome openSheet={openSheet} />
        <StorageLine openSheet={openSheet} />
      </>
    )
  return (
    <>
      <InstallHint />
      <div className="home">
        <section>
          <div className="list-head">
            <h1>Collections</h1>
            {folders.length > 1 && <SortSelect />}
          </div>
          <Drawer folders={folders} onNew={() => openSheet({ type: 'folder', parentId: null })} />
        </section>
        <div>
          {loose.length > 0 && <List title="Not in a collection" items={loose} openSheet={openSheet} />}
          {recent.length > 0 && <List title="Recently added" items={recent} openSheet={openSheet} where />}
        </div>
      </div>
      <StorageLine openSheet={openSheet} />
    </>
  )
}
