import { useState } from 'react'
import { RotateCw } from 'lucide-react'
import { Sheet } from '../components/ui/Sheet'
import { showToast } from '../components/ui/Toaster'
import { clearOutbox, forgetDevice, renameSelf } from '../data/devices'
import { useSnap } from '../data/store'
import { formatDate } from '../lib/format'
import { retry } from '../transfer/connections'
import { useNet } from '../transfer/status'
import type { Device } from '../types'
import { Pairing } from './parts/Pairing'
import type { OpenSheet } from './types'

export function DevicesSheet({ openSheet, code }: { openSheet: OpenSheet; code?: string }) {
  const { devices, self, outbox } = useSnap()
  const net = useNet()
  const [pairing, setPairing] = useState(!!code || !devices.length)
  const [name, setName] = useState(self.name)
  const [forget, setForget] = useState<string | null>(null)
  const removeDevice = async (d: Device) => {
    await forgetDevice(d.id)
    setForget(null)
    showToast(`${d.name} removed`)
  }
  const paired = (d: Device) => {
    setPairing(false)
    showToast(`Connected to ${d.name}`)
  }
  return (
    <Sheet title="Devices" onClose={() => openSheet(null)}>
      <label>
        This device
        <input
          value={name}
          maxLength={40}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void renameSelf(name)}
        />
      </label>
      {net.elsewhere && (
        <p className="notice">
          Satchel is open in another tab or window, and that one is handling transfers.
        </p>
      )}
      {devices.length > 0 && (
        <ul className="devices">
          {devices.map((d) => {
            const l = net.links[d.id]
            const waiting = outbox.filter((o) => o.deviceId === d.id).length
            return (
              <li key={d.id}>
                <i className={`dot ${l?.online ? 'on' : ''}`} />
                <div>
                  <b>{d.name}</b>
                  <small>
                    {l?.online
                      ? 'Connected'
                      : net.elsewhere
                        ? 'See the other tab'
                        : d.lastSeen
                          ? `Last connected ${formatDate(d.lastSeen)}`
                          : 'Not connected yet'}
                    {waiting > 0 && `, ${waiting} waiting to send`}
                  </small>
                  {l?.error && <small className="bad">{l.error}</small>}
                  {waiting > 0 && (
                    <span className="row-actions">
                      {l?.error && (
                        <button onClick={() => retry(d.id)}>
                          <RotateCw size={15} />
                          Try again
                        </button>
                      )}
                      <button onClick={() => void clearOutbox(d.id)}>Cancel sending</button>
                    </span>
                  )}
                </div>
                {forget === d.id ? (
                  <button className="danger" onClick={() => void removeDevice(d)}>
                    Remove for good
                  </button>
                ) : (
                  <button onClick={() => setForget(d.id)}>Remove</button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {pairing ? (
        <Pairing initial={code} onDone={paired} />
      ) : (
        <button onClick={() => setPairing(true)}>Connect another device</button>
      )}
      <p className="facts">
        Files go straight between your devices, encrypted. Nothing is stored online, so both need Satchel open
        while sending. A connected device can send you things but can't see what you have.
      </p>
    </Sheet>
  )
}
