import { dbPromise } from './db'
import { hashOf } from './hash'
import { thumbnailKey } from './thumbnails'
import { changed, descendants, getSnap, pathOf } from './store'
import { mimeFor, numbered } from '../lib/files'
import type { Item } from '../types'

export const COLORS = ['marigold', 'coral', 'sage', 'sky', 'lilac', 'mint', 'sand'] as const

export const newId = () => crypto.randomUUID()

export const getFile = async (item: Item) => {
  const blob = await (await dbPromise).get('blobs', item.id)
  return blob ? new File([blob], item.name, { type: item.mime }) : null
}

/** Ask the browser not to clear our storage when the device runs low on space. */
export const keepStorage = () => void navigator.storage?.persist?.().catch(() => {})

export async function putItem(item: Item) {
  await (await dbPromise).put('items', item)
  await changed()
}

export async function patchItem(id: string, patch: Partial<Item>, touch = true) {
  const tx = (await dbPromise).transaction('items', 'readwrite')
  const cur = await tx.store.get(id)
  if (cur) await tx.store.put({ ...cur, ...patch, updatedAt: touch ? Date.now() : cur.updatedAt })
  await tx.done
  await changed()
}

export async function removeItems(ids: string[]) {
  const all = new Set(ids.flatMap((id) => [id, ...descendants(id).map((d) => d.id)]))
  const tx = (await dbPromise).transaction(['items', 'blobs', 'outbox', 'kv'], 'readwrite')
  for (const id of all) {
    void tx.objectStore('kv').delete(`source:${id}`)
    void tx.objectStore('kv').delete(thumbnailKey(id))
    void tx.objectStore('items').delete(id)
    void tx.objectStore('blobs').delete(id)
  }
  for (const o of await tx.objectStore('outbox').getAll())
    if (all.has(o.itemId)) void tx.objectStore('outbox').delete(o.key)
  await tx.done
  await changed()
}

export async function moveItems(ids: string[], parentId: string | null) {
  const blocked = new Set(pathOf(parentId).map((p) => p.id)) // a folder cannot go inside itself
  const tx = (await dbPromise).transaction('items', 'readwrite')
  for (const id of ids) {
    const it = await tx.store.get(id)
    if (it && !blocked.has(id)) await tx.store.put({ ...it, parentId })
  }
  await tx.done
  await changed()
}

export const nextColor = () =>
  COLORS[(getSnap().children.get(null) ?? []).filter((i) => i.kind === 'folder').length % COLORS.length]

export function makeItem(p: Pick<Item, 'kind' | 'parentId' | 'name'> & Partial<Item>): Item {
  const now = Date.now()
  return { id: newId(), note: '', createdAt: now, updatedAt: now, ...p }
}

export type Picked = { file: File; path: string[] }

/** The contents' fingerprint, worked out and remembered if this file doesn't have one yet. */
export async function ensureHash(item: Item): Promise<string | undefined> {
  if (item.hash) return item.hash
  const db = await dbPromise
  const blob = await db.get('blobs', item.id)
  if (!blob) return undefined
  const hash = await hashOf(blob)
  const tx = db.transaction('items', 'readwrite')
  const cur = await tx.store.get(item.id)
  if (cur && !cur.hash && cur.size === blob.size) await tx.store.put({ ...cur, hash })
  await tx.done
  return hash
}

/** Store a file and its contents as a new item. */
export async function saveNewFile(
  file: File,
  parentId: string | null,
  name: string,
  extra: Partial<Item> = {},
) {
  const mime = mimeFor(file.name, file.type)
  const item = makeItem({
    kind: 'file',
    parentId,
    name,
    mime,
    size: file.size,
    hash: await hashOf(file),
    ...extra,
  })
  const tx = (await dbPromise).transaction(['items', 'blobs'], 'readwrite')
  void tx.objectStore('blobs').put(file.slice(0, file.size, mime), item.id)
  void tx.objectStore('items').put(item)
  await tx.done
  return item
}

/** Give an existing file new contents. It keeps its place, name and description. */
export async function saveOverFile(id: string, file: File) {
  const hash = await hashOf(file)
  const tx = (await dbPromise).transaction(['items', 'blobs'], 'readwrite')
  const item = await tx.objectStore('items').get(id)
  if (item) {
    void tx.objectStore('blobs').put(file.slice(0, file.size, item.mime), id)
    void tx.objectStore('items').put({ ...item, hash, size: file.size, updatedAt: Date.now(), fresh: true })
  }
  await tx.done
}

/**
 * Save loose files into a folder. An identical file that is already there is reused;
 * a different one with the same name gets a number. Returns the ids to send.
 */
export async function addFiles(files: File[], parentId: string | null, note = ''): Promise<string[]> {
  const ids: string[] = []
  const siblings = [...(getSnap().children.get(parentId) ?? [])]
  for (const file of files) {
    const namesake = siblings.find((i) => i.kind === 'file' && i.name === file.name)
    if (namesake?.size === file.size && (await ensureHash(namesake)) === (await hashOf(file))) {
      ids.push(namesake.id)
      continue
    }
    const name = numbered(file.name, (n) => siblings.some((i) => i.name === n))
    const item = await saveNewFile(file, parentId, name, { note })
    siblings.push(item)
    ids.push(item.id)
  }
  keepStorage()
  await changed()
  return ids
}
