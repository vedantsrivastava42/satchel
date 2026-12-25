import { dbPromise } from './db'
import { keepStorage } from './items'
import { changed, descendants, getSnap } from './store'
import { guessDeviceName } from '../lib/device'
import type { Device } from '../types'

/** Queue things for a device. Folders bring everything inside them. `onlyNew` skips what it already has. */
export async function queueSend(ids: string[], deviceId: string, onlyNew = false) {
  const list = [...new Set(ids.flatMap((id) => [id, ...descendants(id).map((d) => d.id)]))].filter((id) => {
    const it = getSnap().items.get(id)
    return it && !(onlyNew && (it.sentTo?.[deviceId] ?? 0) >= it.updatedAt)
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

export async function saveDevice(d: Device) {
  await (await dbPromise).put('devices', d)
  keepStorage()
  await changed()
}

export async function forgetDevice(id: string) {
  await clearOutbox(id)
  await (await dbPromise).delete('devices', id)
  await changed()
}

export async function renameSelf(name: string) {
  await (
    await dbPromise
  ).put('kv', { ...getSnap().self, name: name.trim().slice(0, 40) || guessDeviceName() }, 'self')
  await changed()
}

export const nameOf = (id: string) => getSnap().devices.find((d) => d.id === id)?.name ?? 'device'
