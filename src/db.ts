import { type DBSchema, openDB } from 'idb'
import { useSyncExternalStore } from 'react'
import type { Device, Item, Outgoing, Partial_, Self } from './types'
import { COLORS, guessDeviceName, mimeFor, newId } from './util'

interface Schema extends DBSchema {
  items: { key: string; value: Item }
  blobs: { key: string; value: Blob }
  chunks: { key: [string, number]; value: Blob }
  partials: { key: string; value: Partial_ }
  devices: { key: string; value: Device }
  outbox: { key: string; value: Outgoing }
  kv: { key: string; value: unknown }
}

// public/sw.js reads `items` and `blobs` from this database to open files.
export const dbp = openDB<Schema>('satchel', 1, {
  upgrade(db) {
    db.createObjectStore('items', { keyPath: 'id' })
    db.createObjectStore('blobs')
    db.createObjectStore('chunks')
    db.createObjectStore('partials', { keyPath: 'id' })
    db.createObjectStore('devices', { keyPath: 'id' })
    db.createObjectStore('outbox', { keyPath: 'key' })
    db.createObjectStore('kv')
  },
})

// ---------- in-memory snapshot, shared by every component and kept in step across tabs ----------

export type Snapshot = {
  ready: boolean
  items: Map<string, Item>
  children: Map<string | null, Item[]>
  devices: Device[]
  outbox: Outgoing[]
  self: Self
}

let snap: Snapshot = { ready: false, items: new Map(), children: new Map(), devices: [], outbox: [], self: { id: '', name: '' } }
const listeners = new Set<() => void>()
const channel = new BroadcastChannel('satchel')

async function load() {
  const db = await dbp
  const tx = db.transaction(['items', 'devices', 'outbox', 'kv'], 'readwrite')
  const [items, devices, outbox, saved] = await Promise.all([
    tx.objectStore('items').getAll(),
    tx.objectStore('devices').getAll(),
    tx.objectStore('outbox').getAll(),
    tx.objectStore('kv').get('self') as Promise<Self | undefined>,
  ])
  const self = saved ?? { id: newId(), name: guessDeviceName() }
  if (!saved) tx.objectStore('kv').put(self, 'self')
  await tx.done
  const children = new Map<string | null, Item[]>()
  for (const it of items) {
    const list = children.get(it.parentId)
    if (list) list.push(it)
    else children.set(it.parentId, [it])
  }
  snap = {
    ready: true,
    items: new Map(items.map((i) => [i.id, i])),
    children,
    devices: devices.sort((a, b) => a.pairedAt - b.pairedAt),
    outbox: outbox.sort((a, b) => a.seq - b.seq),
    self,
  }
  for (const l of listeners) l()
}

let running: Promise<void> | null = null
let queued: Promise<void> | null = null
/** Reload the snapshot. Bursts of changes share one reload, and the result always includes the caller's write. */
function refresh(): Promise<void> {
  if (!running) return (running = load().finally(() => (running = null)))
  return (queued ??= running.then(() => {
    queued = null
    return refresh()
  }))
}
export async function changed() {
  await refresh()
  channel.postMessage(1)
}
channel.onmessage = () => void refresh()
export const ready = refresh()

export const getSnap = () => snap
export const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
export const useSnap = () => useSyncExternalStore(subscribe, getSnap)

// ---------- reading ----------

export function pathOf(id: string | null, s = snap): Item[] {
  const out: Item[] = []
  for (let cur = id ? s.items.get(id) : undefined; cur && out.length < 64; cur = cur.parentId ? s.items.get(cur.parentId) : undefined)
    out.unshift(cur)
  return out
}

export function descendants(id: string, s = snap): Item[] {
  const out: Item[] = []
  const walk = (pid: string) => {
    for (const c of s.children.get(pid) ?? []) {
      out.push(c)
      if (c.kind === 'folder') walk(c.id)
    }
  }
  walk(id)
  return out
}

export const getFile = async (item: Item) => {
  const blob = await (await dbp).get('blobs', item.id)
  return blob ? new File([blob], item.name, { type: item.mime }) : null
}

// ---------- writing ----------

/** Ask the browser not to clear our storage when the device runs low on space. */
export const keepStorage = () => void navigator.storage?.persist?.().catch(() => {})

export async function putItem(item: Item) {
  await (await dbp).put('items', item)
  await changed()
}

export async function patchItem(id: string, patch: Partial<Item>, touch = true) {
  const tx = (await dbp).transaction('items', 'readwrite')
  const cur = await tx.store.get(id)
  if (cur) await tx.store.put({ ...cur, ...patch, updatedAt: touch ? Date.now() : cur.updatedAt })
  await tx.done
  await changed()
}

export async function removeItems(ids: string[]) {
  const all = new Set(ids.flatMap((id) => [id, ...descendants(id).map((d) => d.id)]))
  const tx = (await dbp).transaction(['items', 'blobs', 'outbox'], 'readwrite')
  for (const id of all) {
    void tx.objectStore('items').delete(id)
    void tx.objectStore('blobs').delete(id)
  }
  for (const o of await tx.objectStore('outbox').getAll()) if (all.has(o.itemId)) void tx.objectStore('outbox').delete(o.key)
  await tx.done
  await changed()
}

export async function moveItems(ids: string[], parentId: string | null) {
  const blocked = new Set(pathOf(parentId).map((p) => p.id)) // a folder cannot go inside itself
  const tx = (await dbp).transaction('items', 'readwrite')
  for (const id of ids) {
    const it = await tx.store.get(id)
    if (it && !blocked.has(id)) await tx.store.put({ ...it, parentId })
  }
  await tx.done
  await changed()
}

export const nextColor = () => COLORS[(snap.children.get(null) ?? []).filter((i) => i.kind === 'folder').length % COLORS.length]

export function makeItem(p: Pick<Item, 'kind' | 'parentId' | 'name'> & Partial<Item>): Item {
  const now = Date.now()
  return { id: newId(), note: '', createdAt: now, updatedAt: now, ...p }
}

export type Picked = { file: File; path: string[] }

const sha = async (b: Blob) => new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer())).join()

/**
 * Save files into a folder, recreating the sub-folders they came from.
 * An identical file that is already there is reused; a different one with the same name gets a number.
 * Returns the ids to send: the outermost new or reused things.
 */
export async function addFiles(picked: Picked[], parentId: string | null, note = ''): Promise<string[]> {
  const db = await dbp
  const top = new Set<string>()
  const known = [...snap.items.values()]
  const kids = (pid: string | null) => known.filter((i) => i.parentId === pid)

  for (const { file, path } of picked) {
    let pid = parentId
    for (const [depth, name] of path.entries()) {
      let folder = kids(pid).find((i) => i.kind === 'folder' && i.name === name)
      if (!folder) {
        folder = makeItem({ kind: 'folder', parentId: pid, name, color: pid === null ? nextColor() : undefined })
        known.push(folder)
        await db.put('items', folder)
      }
      if (depth === 0) top.add(folder.id)
      pid = folder.id
    }
    const same = kids(pid).filter((i) => i.kind === 'file')
    const twin = same.find((i) => i.name === file.name)
    if (twin && twin.size === file.size) {
      const old = await db.get('blobs', twin.id)
      if (old && (await sha(old)) === (await sha(file))) {
        if (!path.length) top.add(twin.id)
        continue
      }
    }
    let name = file.name
    for (let n = 2; same.some((i) => i.name === name); n++) name = file.name.replace(/(\.[^.]+)?$/, ` (${n})$1`)
    const item = makeItem({ kind: 'file', parentId: pid, name, note, mime: mimeFor(file.name, file.type), size: file.size })
    const tx = db.transaction(['items', 'blobs'], 'readwrite')
    void tx.objectStore('blobs').put(file.slice(0, file.size, item.mime), item.id)
    void tx.objectStore('items').put(item)
    await tx.done
    known.push(item)
    if (!path.length) top.add(item.id)
  }
  keepStorage()
  await changed()
  return [...top]
}

/** Queue things for a device. Folders bring everything inside them. */
export async function queueSend(ids: string[], deviceId: string) {
  const list = [...new Set(ids.flatMap((id) => [id, ...descendants(id).map((d) => d.id)]))].filter((id) => snap.items.has(id))
  const tx = (await dbp).transaction('outbox', 'readwrite')
  let seq = Date.now() * 1000
  for (const itemId of list) void tx.store.put({ key: `${deviceId}:${itemId}`, deviceId, itemId, seq: seq++ })
  await tx.done
  await changed()
  return list.length
}

export async function clearOutbox(deviceId: string) {
  const tx = (await dbp).transaction('outbox', 'readwrite')
  for (const o of await tx.store.getAll()) if (o.deviceId === deviceId) void tx.store.delete(o.key)
  await tx.done
  await changed()
}

export async function saveDevice(d: Device) {
  await (await dbp).put('devices', d)
  keepStorage()
  await changed()
}

export async function forgetDevice(id: string) {
  await clearOutbox(id)
  await (await dbp).delete('devices', id)
  await changed()
}

export async function renameSelf(name: string) {
  await (await dbp).put('kv', { ...snap.self, name: name.trim().slice(0, 40) || guessDeviceName() }, 'self')
  await changed()
}
