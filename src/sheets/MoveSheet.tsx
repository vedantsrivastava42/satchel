import { useState } from 'react'
import { FolderSelect } from '../components/ui/FolderSelect'
import { Sheet } from '../components/ui/Sheet'
import { showToast } from '../components/ui/Toaster'
import { moveItems } from '../data/items'
import { plural } from '../lib/format'
import type { OpenSheet } from './types'

export function MoveSheet({ ids, openSheet }: { ids: string[]; openSheet: OpenSheet }) {
  const [dest, setDest] = useState<string | null>(null)
  const move = async () => {
    await moveItems(ids, dest)
    openSheet(null)
    showToast('Moved')
  }
  return (
    <Sheet
      title={`Move ${plural(ids.length, 'item')}`}
      onClose={() => openSheet(null)}
      footer={
        <button className="primary" onClick={() => void move()}>
          Move here
        </button>
      }
    >
      <label>
        Move to
        <FolderSelect value={dest} onChange={setDest} without={ids} />
      </label>
    </Sheet>
  )
}
