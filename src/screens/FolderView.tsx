import { useEffect } from 'react'
import { FolderSync, Pencil, Plus, Send } from 'lucide-react'
import { Crumbs } from '../components/Crumbs'
import { Formatted } from '../components/Formatted'
import { List } from '../components/ItemList'
import { useSort } from '../components/SortSelect'
import { SyncLine } from '../components/SyncLine'
import { patchItem } from '../data/items'
import { canLink } from '../data/linkedFolders'
import { pathOf, useSnap } from '../data/store'
import type { OpenSheet } from '../sheets/types'
import type { Item } from '../types'

export function FolderView({ folder, openSheet }: { folder: Item; openSheet: OpenSheet }) {
  const snap = useSnap()
  const order = useSort()
  useEffect(() => void patchItem(folder.id, { activeAt: Date.now() }, false), [])
  const kids = [...(snap.children.get(folder.id) ?? [])].sort(order)
  const color = pathOf(folder.id)[0]?.color ?? 'sand'
  return (
    <>
      <header className={`folder-head ${color}`}>
        <Crumbs item={folder} />
        <h1>{folder.name}</h1>
        {folder.note && <Formatted text={folder.note} />}
        <SyncLine key={folder.id} folder={folder} openSheet={openSheet} />
        <div className="row-actions">
          <button className="primary" onClick={() => openSheet({ type: 'send', ids: [folder.id] })}>
            <Send size={17} />
            Send {folder.parentId ? 'folder' : 'collection'}
          </button>
          {(canLink() || snap.devices.length > 0) && (
            <button onClick={() => openSheet({ type: 'sync', id: folder.id })}>
              <FolderSync size={17} />
              Sync
            </button>
          )}
          <button
            aria-label={`Edit ${folder.name}`}
            onClick={() => openSheet({ type: 'edit', id: folder.id })}
          >
            <Pencil size={16} />
            Edit
          </button>
        </div>
      </header>
      {kids.length ? (
        <List items={kids} openSheet={openSheet} sortable />
      ) : (
        <div className="empty">
          <p>Nothing here yet.</p>
          <button onClick={() => openSheet({ type: 'add', parentId: folder.id })}>
            <Plus size={18} />
            Add to {folder.name}
          </button>
        </div>
      )}
    </>
  )
}
