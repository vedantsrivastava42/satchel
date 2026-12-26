import { Sheet } from '../components/ui/Sheet'
import { patchItem } from '../data/items'
import { useSnap } from '../data/store'
import type { Item } from '../types'
import { LinkedFolder } from './parts/LinkedFolder'
import type { OpenSheet } from './types'

export function SyncSheet({ item, openSheet }: { item: Item; openSheet: OpenSheet }) {
  const { devices } = useSnap()
  const syncTo = item.syncTo ?? []
  const setSync = (deviceId: string, on: boolean) => {
    const others = syncTo.filter((id) => id !== deviceId)
    void patchItem(item.id, { syncTo: on ? [...others, deviceId] : others }, false)
  }
  return (
    <Sheet title={`Sync ${item.name}`} onClose={() => openSheet(null)}>
      <fieldset className="block">
        <legend>Folder on this device</legend>
        <LinkedFolder item={item} />
      </fieldset>
      <fieldset className="toggles">
        <legend>Send anything new to</legend>
        {!devices.length && <p>No devices connected yet.</p>}
        {devices.map((device) => (
          <label key={device.id} className="toggle">
            <input
              type="checkbox"
              checked={syncTo.includes(device.id)}
              onChange={(e) => setSync(device.id, e.target.checked)}
            />
            <span>{device.name}</span>
          </label>
        ))}
      </fieldset>
    </Sheet>
  )
}
