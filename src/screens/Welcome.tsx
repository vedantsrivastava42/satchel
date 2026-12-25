import { useSnap } from '../data/store'
import type { OpenSheet } from '../sheets/types'

export function Welcome({ openSheet }: { openSheet: OpenSheet }) {
  const { devices } = useSnap()
  const other = matchMedia('(pointer: coarse)').matches ? 'laptop' : 'phone'
  return (
    <div className="welcome">
      <div>
        <h1>Your satchel is empty</h1>
        <p>
          Add PDFs, links and notes, keep them in collections, and send them to your {other} with the folders
          intact.
        </p>
        <div className="row-actions">
          <button className="primary" onClick={() => openSheet({ type: 'add', parentId: null })}>
            Add something
          </button>
          {!devices.length && (
            <button onClick={() => openSheet({ type: 'devices' })}>Connect your {other}</button>
          )}
        </div>
      </div>
      <img src="/satchel.svg" alt="" width={420} height={420} />
    </div>
  )
}
