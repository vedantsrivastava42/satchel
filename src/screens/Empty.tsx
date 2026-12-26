import { useSnap } from '../data/store'
import { isPhone } from '../lib/device'
import type { OpenSheet } from '../sheets/types'

export function Empty({ openSheet }: { openSheet: OpenSheet }) {
  const { devices } = useSnap()
  const other = isPhone ? 'laptop' : 'phone'
  return (
    <div className="welcome">
      <h1>Nothing on the table yet</h1>
      <p>
        {isPhone
          ? `${devices.length ? 'Send' : 'Connect your laptop and send'} a folder across, or add something from this phone.`
          : 'Drop a folder anywhere on this page. Then send it to your phone, folders and all.'}
      </p>
      <div className="row-actions">
        <button className="primary" onClick={() => openSheet({ type: 'add', parentId: null })}>
          Add something
        </button>
        {!devices.length && (
          <button onClick={() => openSheet({ type: 'devices' })}>Connect your {other}</button>
        )}
      </div>
      <div className="blanks" aria-hidden>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
          <span key={n} className="cover blank" />
        ))}
      </div>
    </div>
  )
}
