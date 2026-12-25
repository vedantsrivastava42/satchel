import { useSyncExternalStore } from 'react'
import { dbPromise } from './db'
import { newId } from './items'
import { guessDeviceName } from '../lib/device'
import type { Device, Item, Outgoing, Self, Source } from '../types'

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

export let snap: Snapshot = {
  ready: false,
  items: new Map(),
  children: new Map(),
  devices: [],
  outbox: [],
  self: { id: '', name: '' },
  sources: new Map(),
  activity: new Map(),
}

const listeners = new Set<() => void>()

const channel = new BroadcastChannel('satchel')

async function load() {
  const db = await dbPromise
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
    for (
      let cur: Item | undefined = it, n = 0;
      cur && n < 64 && (activity.get(cur.id) ?? 0) < at;
      cur = cur.parentId ? byId.get(cur.parentId) : undefined, n++
    )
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

export let queued: Promise<void> | null = null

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

export function pathOf(id: string | null, s = snap): Item[] {
  const out: Item[] = []
  for (
    let cur = id ? s.items.get(id) : undefined;
    cur && out.length < 64;
    cur = cur.parentId ? s.items.get(cur.parentId) : undefined
  )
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
