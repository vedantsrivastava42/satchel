import { useEffect, useRef } from 'react'
import { sendTo } from '../actions/send'
import { Sheet } from '../components/ui/Sheet'
import { useSnap } from '../data/store'
import { useOnline } from '../hooks/useOnline'
import { DevicesSheet } from './DevicesSheet'
import type { OpenSheet } from './types'

export function SendSheet({ ids, openSheet }: { ids: string[]; openSheet: OpenSheet }) {
  const { devices } = useSnap()
  const online = useOnline()
  const one = devices.length === 1
  const fired = useRef(false)
  useEffect(() => {
    if (!one || fired.current) return
    fired.current = true
    void sendTo(ids, [devices[0].id], online).then(() => openSheet(null))
  })
  if (one) return null
  if (!devices.length) return <DevicesSheet openSheet={openSheet} />
  return (
    <Sheet title="Send to" onClose={() => openSheet(null)}>
      <div className="choices">
        {devices.map((d) => (
          <button key={d.id} onClick={() => void sendTo(ids, [d.id], online).then(() => openSheet(null))}>
            <i className={`dot ${online(d.id) ? 'on' : ''}`} />
            <span>
              <b>{d.name}</b>
              {online(d.id) ? 'Connected' : 'Sends when Satchel is open there'}
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}
