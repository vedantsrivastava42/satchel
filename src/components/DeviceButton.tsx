import { Laptop, Smartphone } from 'lucide-react'
import { useSnap } from '../data/store'
import { useOnline } from '../lib/send'
import type { OpenSheet } from '../sheets/types'

export function DeviceButton({ openSheet }: { openSheet: OpenSheet }) {
  const { devices } = useSnap()
  const online = useOnline()
  const live = devices.filter((d) => online(d.id))
  const Icon = matchMedia('(pointer: coarse)').matches ? Laptop : Smartphone
  return (
    <button className="device-button" onClick={() => openSheet({ type: 'devices' })}>
      {devices.length ? <i className={`dot ${live.length ? 'on' : ''}`} /> : <Icon size={17} />}
      <span>
        {live.length
          ? live.map((d) => d.name).join(', ')
          : devices.length
            ? 'Not connected'
            : 'Connect a device'}
      </span>
    </button>
  )
}
