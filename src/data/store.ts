import { createStore } from '../lib/createStore'
import { guessDeviceName } from '../lib/device'
import type { Device, Item, Outgoing, Self, Source } from '../types'
import { dbPromise } from './db'
import { newId } from './items'

type Snapshot = {
  ready: boolean
  items: Map<string, Item>
  children: Map<string | null, Item[]>
  devices: Device[]
  outbox: Outgoing[]
  self: Self
  /** Linked folders, by folder id. */
  sources: Map<string, Source>
  /** Last added, changed or opened. Folders count what's inside. */
  activity: Map<string, number>
}

/** Stops a damaged folder loop from running forever. */
const MAX_DEPTH = 64

const store = createStore<Snapshot>({
  ready: false,
  items: new Map(),
  children: new Map(),
  devices: [],
  outbox: [],
  self: { id: '', name: '' },
  sources: new Map(),
  activity: new Map(),
})

export const { get: getSnap, subscribe, use: useSnap } = store

async function load() {
  const tx = (await dbPromise).transaction(['items', 'devices', 'outbox', 'kv'], 'readwrite')
  const kv = tx.objectStore('kv')
  const [items, devices, outbox, savedSelf, sources] = await Promise.all([
    tx.objectStore('items').getAll(),
    tx.objectStore('devices').getAll(),
    tx.objectStore('outbox').getAll(),
    kv.get('self') as Promise<Self | undefined>,
    kv.getAll(IDBKeyRange.bound('source:', 'source:\uffff')) as Promise<Source[]>,
  ])
  const self = savedSelf ?? { id: newId(), name: guessDeviceName() }
  if (!savedSelf) void kv.put(self, 'self')
  await tx.done

  const byId = new Map(items.map((item) => [item.id, item]))
  store.set({
    ready: true,
    items: byId,
    children: groupByParent(items),
    devices: devices.sort((a, b) => a.pairedAt - b.pairedAt),
    outbox: outbox.sort((a, b) => a.seq - b.seq),
    self,
    sources: new Map(sources.map((source) => [source.folderId, source])),
    activity: latestActivity(byId),
  })
}

function groupByParent(items: Item[]) {
  const children = new Map<string | null, Item[]>()
  for (const item of items) {
    const siblings = children.get(item.parentId)
    if (siblings) siblings.push(item)
    else children.set(item.parentId, [item])
  }
  return children
}

function latestActivity(items: Map<string, Item>) {
  const activity = new Map<string, number>()
  for (const item of items.values()) {
    const at = Math.max(item.updatedAt, item.createdAt, item.activeAt ?? 0)
    let current: Item | undefined = item
    while (current && (activity.get(current.id) ?? 0) < at) {
      activity.set(current.id, at)
      current = current.parentId ? items.get(current.parentId) : undefined
    }
  }
  return activity
}

const otherTabs = new BroadcastChannel('satchel')
let running: Promise<void> | null = null
let queued: Promise<void> | null = null

/** Reload from the database. Bursts of changes share one reload. */
function refresh(): Promise<void> {
  if (!running) return (running = load().finally(() => (running = null)))
  return (queued ??= running.then(() => {
    queued = null
    return refresh()
  }))
}

/** Call after every write. */
export async function changed() {
  await refresh()
  otherTabs.postMessage(1)
}

otherTabs.onmessage = () => void refresh()

export const ready = refresh()

/** The folders leading to an item, then the item itself. */
export function pathOf(id: string | null): Item[] {
  const { items } = getSnap()
  const path: Item[] = []
  let current = id ? items.get(id) : undefined
  while (current && path.length < MAX_DEPTH) {
    path.unshift(current)
    current = current.parentId ? items.get(current.parentId) : undefined
  }
  return path
}

/** Everything inside a folder, at any depth. */
export function descendants(id: string): Item[] {
  const { children } = getSnap()
  const found: Item[] = []
  const walk = (parentId: string) => {
    for (const child of children.get(parentId) ?? []) {
      found.push(child)
      if (child.kind === 'folder') walk(child.id)
    }
  }
  walk(id)
  return found
}
