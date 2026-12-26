import { guessDeviceName } from '../lib/device'
import type { Device } from '../types'
import { dbPromise } from './db'
import { keepStorage, withContents } from './items'
import { changed, getSnap } from './store'

/** Queue things for a device, folders with everything inside. `onlyNew` skips what it has. */
export async function queueSend(ids: string[], deviceId: string, onlyNew = false) {
  const list = withContents(ids).filter((id) => {
    const item = getSnap().items.get(id)
    return item && !(onlyNew && (item.sentTo?.[deviceId] ?? 0) >= item.updatedAt)
  })
  if (!list.length) return 0
  const tx = (await dbPromise).transaction('outbox', 'readwrite')
  let seq = Date.now() * 1000
  for (const itemId of list) void tx.store.put({ key: `${deviceId}:${itemId}`, deviceId, itemId, seq: seq++ })
  await tx.done
  await changed()
  return list.length
}

export async function clearOutbox(deviceId: string) {
  const tx = (await dbPromise).transaction('outbox', 'readwrite')
  for (const o of await tx.store.getAll()) if (o.deviceId === deviceId) void tx.store.delete(o.key)
  await tx.done
  await changed()
}

export async function saveDevice(device: Device) {
  await (await dbPromise).put('devices', device)
  keepStorage()
  await changed()
}

export async function forgetDevice(id: string) {
  await clearOutbox(id)
  await (await dbPromise).delete('devices', id)
  await changed()
}

export async function renameSelf(name: string) {
  const self = { ...getSnap().self, name: name.trim().slice(0, 40) || guessDeviceName() }
  await (await dbPromise).put('kv', self, 'self')
  await changed()
}

export const nameOf = (id: string) => getSnap().devices.find((d) => d.id === id)?.name ?? 'device'
