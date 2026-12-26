/** Puts things from another device into the library. */
import { dbPromise } from '../data/db'
import { ensureHash } from '../data/items'
import type { Item } from '../types'

export type Incoming = {
  item: Item
  /** The folders it sat in on the other device. */
  path: Item[]
  sender: { id: string; name: string }
}

/** Find or create the same folders here. Returns the last one's id. */
async function placeFolders(path: Item[], from: string): Promise<string | null> {
  const tx = (await dbPromise).transaction('items', 'readwrite')
  const folders = (await tx.store.getAll()).filter((i) => i.kind === 'folder')
  let parentId: string | null = null
  for (const folder of path) {
    const match: Item | undefined =
      folders.find((f) => f.id === folder.id) ??
      folders.find((f) => f.parentId === parentId && f.name === folder.name)
    if (match) {
      parentId = match.id
      if (!match.note && folder.note) await tx.store.put({ ...match, note: folder.note })
      continue
    }
    const created: Item = { ...folder, parentId, from }
    await tx.store.put(created)
    folders.push(created)
    parentId = created.id
  }
  await tx.done
  return parentId
}

export async function fileItem(incoming: Incoming, blob?: Blob) {
  if (incoming.item.kind === 'folder') return fileFolder(incoming)
  const { item, path, sender } = incoming
  const db = await dbPromise
  const parentId = await placeFolders(path, sender.name)
  const current = await db.get('items', item.id)
  const arrived = {
    from: sender.name,
    fresh: true,
    activeAt: Date.now(),
    // The sender has this version, so it never goes back
    sentTo: { ...current?.sentTo, [sender.id]: item.updatedAt },
  }
  const tx = db.transaction(['items', 'blobs'], 'readwrite')
  if (blob) void tx.objectStore('blobs').put(blob, item.id)
  if (!current) void tx.objectStore('items').put({ ...item, parentId, ...arrived })
  // Newer text, but it stays where it was filed here
  else if (item.updatedAt > current.updatedAt)
    void tx.objectStore('items').put({ ...current, ...item, parentId: current.parentId, ...arrived })
  await tx.done
}

async function fileFolder({ item, path, sender }: Incoming) {
  const db = await dbPromise
  const id = await placeFolders([...path, item], sender.name)
  const current = id && (await db.get('items', id))
  if (!current || item.updatedAt <= current.updatedAt) return
  await db.put('items', {
    ...current,
    name: item.name,
    note: item.note || current.note,
    color: item.color ?? current.color,
    updatedAt: item.updatedAt,
  })
}

/** True if this device already has the contents, so they needn't be sent. */
export async function fileWithoutContents(incoming: Incoming): Promise<boolean> {
  const { item, path, sender } = incoming
  const db = await dbPromise
  const current = await db.get('items', item.id)
  if (current && (await db.getKey('blobs', item.id)) !== undefined) {
    if (!item.hash || (await ensureHash(current)) === item.hash) {
      await fileItem(incoming)
      return true
    }
    if (item.updatedAt <= current.updatedAt) return true // ours is newer
  }

  const twins = await findTwins(item)
  if (!twins.length) return false
  if (!current) {
    const parentId = await placeFolders(path, sender.name)
    const twin = twins.find((t) => t.parentId === parentId && t.name === item.name)
    if (twin) {
      if (!twin.note && item.note) await db.put('items', { ...twin, hash: item.hash, note: item.note })
      return true
    }
  }
  const blob = await db.get('blobs', twins[0].id)
  if (!blob) return false
  await fileItem(incoming, blob)
  return true
}

/** Other files here with the same contents. */
async function findTwins(item: Item) {
  if (!item.hash) return []
  const twins: Item[] = []
  for (const other of await (await dbPromise).getAll('items')) {
    const maybe = other.kind === 'file' && other.id !== item.id && other.size === item.size
    if (maybe && (await ensureHash(other)) === item.hash) twins.push(other)
  }
  return twins
}
