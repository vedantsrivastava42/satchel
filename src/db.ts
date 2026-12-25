import { type DBSchema, openDB } from 'idb'
import { useSyncExternalStore } from 'react'
import { hashOf } from './hash'
import type { Device, Item, Outgoing, Partial_, Self, Source } from './types'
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
  /** Folders linked to one on this computer, by folder id. */
  sources: Map<string, Source>
  /** When each thing was last added, changed or opened. A folder counts everything inside it. */
  activity: Map<string, number>
}

let snap: Snapshot = { ready: false, items: new Map(), children: new Map(), devices: [], outbox: [], self: { id: '', name: '' }, sources: new Map(), activity: new Map() }
const listeners = new Set<() => void>()
const channel = new BroadcastChannel('satchel')

async function load() {
  const db = await dbp
  const tx = db.transaction(['items', 'devices', 'outbox', 'kv'], 'readwrite')
  const [items, devices, outbox, saved, sources] = await Promise.all([
    tx.objectStore('items').getAll(),
    tx.objectStore('devices').getAll(),
    tx.objectStore('outbox').getAll(),
    tx.objectStore('kv').get('self') as Promise<Self | undefined>,
    tx.objectStore('kv').getAll(IDBKeyRange.bound('source:', 'source:\uffff')) as Promise<Source[]>,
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
  const byId = new Map(items.map((i) => [i.id, i]))
  const activity = new Map<string, number>()
  for (const it of items) {
    const at = Math.max(it.updatedAt, it.createdAt, it.activeAt ?? 0)
    for (let cur: Item | undefined = it, n = 0; cur && n < 64 && (activity.get(cur.id) ?? 0) < at; cur = cur.parentId ? byId.get(cur.parentId) : undefined, n++)
      activity.set(cur.id, at)
  }
  snap = {
    ready: true,
    items: byId,
    activity,
    children,
    devices: devices.sort((a, b) => a.pairedAt - b.pairedAt),
    outbox: outbox.sort((a, b) => a.seq - b.seq),
    self,
    sources: new Map(sources.map((x) => [x.folderId, x])),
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
  const tx = (await dbp).transaction(['items', 'blobs', 'outbox', 'kv'], 'readwrite')
  for (const id of all) {
    void tx.objectStore('kv').delete(`source:${id}`)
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

/** The contents' fingerprint, worked out and remembered if this file doesn't have one yet. */
export async function ensureHash(item: Item): Promise<string | undefined> {
  if (item.hash) return item.hash
  const db = await dbp
  const blob = await db.get('blobs', item.id)
  if (!blob) return undefined
  const hash = await hashOf(blob)
  const tx = db.transaction('items', 'readwrite')
  const cur = await tx.store.get(item.id)
  if (cur && !cur.hash && cur.size === blob.size) await tx.store.put({ ...cur, hash })
  await tx.done
  return hash
}

/**
 * Save loose files into a folder. An identical file that is already there is reused;
 * a different one with the same name gets a number. Returns the ids to send.
 */
export async function addFiles(files: File[], parentId: string | null, note = ''): Promise<string[]> {
  const db = await dbp
  const ids: string[] = []
  const here = [...(snap.children.get(parentId) ?? [])]
  for (const file of files) {
    const hash = await hashOf(file)
    const twin = here.find((i) => i.kind === 'file' && i.name === file.name)
    if (twin && twin.size === file.size && (await ensureHash(twin)) === hash) {
      ids.push(twin.id)
      continue
    }
    let name = file.name
    for (let n = 2; here.some((i) => i.name === name); n++) name = file.name.replace(/(\.[^.]+)?$/, ` (${n})$1`)
    const item = makeItem({ kind: 'file', parentId, name, note, mime: mimeFor(file.name, file.type), size: file.size, hash })
    const tx = db.transaction(['items', 'blobs'], 'readwrite')
    void tx.objectStore('blobs').put(file.slice(0, file.size, item.mime), item.id)
    void tx.objectStore('items').put(item)
    await tx.done
    here.push(item)
    ids.push(item.id)
  }
  keepStorage()
  await changed()
  return ids
}

/** Queue things for a device. Folders bring everything inside them. `onlyNew` skips what it already has. */
export async function queueSend(ids: string[], deviceId: string, onlyNew = false) {
  const list = [...new Set(ids.flatMap((id) => [id, ...descendants(id).map((d) => d.id)]))].filter((id) => {
    const it = snap.items.get(id)
    return it && !(onlyNew && (it.sentTo?.[deviceId] ?? 0) >= it.updatedAt)
  })
  if (!list.length) return 0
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
