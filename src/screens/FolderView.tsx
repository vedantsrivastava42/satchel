import { useEffect } from 'react'
import { FolderSync, Pencil, Plus, Send } from 'lucide-react'
import { Crumbs } from '../components/Crumbs'
import { Formatted } from '../components/Formatted'
import { Tiles } from '../components/Tiles'
import { useSort } from '../components/SortSelect'
import { SyncLine } from '../components/SyncLine'
import { patchItem } from '../data/items'
import { canLink } from '../data/linkedFolders'
import { descendants, pathOf, useSnap } from '../data/store'
import { isBraveLaptop } from '../lib/device'
import type { OpenSheet } from '../sheets/types'
import type { Item } from '../types'

export function FolderView({ folder, openSheet }: { folder: Item; openSheet: OpenSheet }) {
  const snap = useSnap()
  const order = useSort()
  useEffect(() => void patchItem(folder.id, { activeAt: Date.now() }, false), [])
  const kids = [...(snap.children.get(folder.id) ?? [])].sort(order)
  const files = descendants(folder.id).filter((i) => i.kind !== 'folder').length
  const color = pathOf(folder.id)[0]?.color ?? 'sand'
  return (
    <div className="folder-page">
      <header className="folder-head">
        <Crumbs item={folder} />
        <h1>
          {folder.name} <span className={`count ${color}`}>{files}</span>
        </h1>
        {folder.note && <Formatted text={folder.note} />}
        <SyncLine key={folder.id} folder={folder} openSheet={openSheet} />
        <div className="row-actions">
          <button
            className="primary"
            aria-label={`Send ${folder.parentId ? 'folder' : 'collection'}`}
            onClick={() => openSheet({ type: 'send', ids: [folder.id] })}
          >
            <Send size={17} />
            Send
          </button>
          {(canLink() || isBraveLaptop || snap.devices.length > 0) && (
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
        <Tiles items={kids} openSheet={openSheet} sortable />
      ) : (
        <div className="empty">
          <p>Nothing here yet.</p>
          <button onClick={() => openSheet({ type: 'add', parentId: folder.id })}>
            <Plus size={18} />
            Add to {folder.name}
          </button>
        </div>
      )}
    </div>
  )
}
