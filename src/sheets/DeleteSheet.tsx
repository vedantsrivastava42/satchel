import { Sheet } from '../components/ui/Sheet'
import { showToast } from '../components/ui/Toaster'
import { removeItems } from '../data/items'
import { descendants, useSnap } from '../data/store'
import { plural } from '../lib/format'
import { navigate } from '../lib/route'
import type { Item } from '../types'
import type { OpenSheet } from './types'

export function DeleteSheet({ ids, openSheet }: { ids: string[]; openSheet: OpenSheet }) {
  const snap = useSnap()
  const items = ids.map((i) => snap.items.get(i)).filter((i): i is Item => !!i)
  const inside = ids.reduce((n, id) => n + descendants(id).length, 0)
  const run = async () => {
    await removeItems(ids)
    openSheet(null)
    if (ids.some((id) => location.hash.endsWith(id)))
      navigate(items[0]?.parentId ? `/f/${items[0].parentId}` : '/')
    showToast('Deleted')
  }
  return (
    <Sheet
      title={
        items.length === 1 ? `Delete “${items[0].name || 'Untitled'}”?` : `Delete ${items.length} items?`
      }
      onClose={() => openSheet(null)}
      footer={
        <>
          <button onClick={() => openSheet(null)}>Keep</button>
          <button className="primary destructive" onClick={() => void run()}>
            Delete
          </button>
        </>
      }
    >
      <p>
        {inside > 0 && `This also deletes ${plural(inside, 'item')} inside. `}It is removed from this device
        only and can't be undone.
      </p>
    </Sheet>
  )
}
