import { Plus } from 'lucide-react'
import { useSnap } from '../data/store'
import type { OpenSheet } from '../sheets/types'

export function Welcome({ openSheet }: { openSheet: OpenSheet }) {
  const { devices } = useSnap()
  return (
    <div className="welcome">
      <h1>Everything you'd otherwise lose in Downloads</h1>
      <p>
        Keep PDFs, links and notes in folders you name, and send them from your laptop to your phone with the
        folders intact.
      </p>
      <div className="row-actions">
        <button className="primary" onClick={() => openSheet({ type: 'add', parentId: null })}>
          <Plus size={18} />
          Add something
        </button>
        {!devices.length && (
          <button onClick={() => openSheet({ type: 'devices' })}>
            Connect your {matchMedia('(pointer: coarse)').matches ? 'laptop' : 'phone'}
          </button>
        )}
      </div>
    </div>
  )
}
