import { mimeFor, numbered } from '../lib/files'
import { hashOf } from '../lib/hash'
import type { Item } from '../types'
import { dbPromise } from './db'
import { changed, descendants, getSnap, pathOf } from './store'
import { thumbnailKey } from './thumbnails'

export const COLORS = ['marigold', 'coral', 'sage', 'sky', 'lilac', 'mint', 'sand'] as const

export const newId = () => crypto.randomUUID()

export const getFile = async (item: Item) => {
  const blob = await (await dbPromise).get('blobs', item.id)
  return blob ? new File([blob], item.name, { type: item.mime }) : null
}

/** Ask the browser to keep our files when space runs low. */
export const keepStorage = () => void navigator.storage?.persist?.().catch(() => {})

export async function putItem(item: Item) {
  await (await dbPromise).put('items', item)
  await changed()
}

/** Change some fields. `touch` counts it as an edit, so it syncs. */
export async function patchItem(id: string, patch: Partial<Item>, touch = true) {
  const tx = (await dbPromise).transaction('items', 'readwrite')
  const item = await tx.store.get(id)
  if (item) await tx.store.put({ ...item, ...patch, updatedAt: touch ? Date.now() : item.updatedAt })
  await tx.done
  await changed()
}

/** These ids, plus everything inside them. */
export const withContents = (ids: string[]) => [
  ...new Set(ids.flatMap((id) => [id, ...descendants(id).map((item) => item.id)])),
]

/** Delete for good, with everything inside. */
export async function removeItems(ids: string[]) {
  const all = new Set(withContents(ids))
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
  const blocked = new Set(pathOf(parentId).map((p) => p.id)) // a folder can't go inside itself
  const tx = (await dbPromise).transaction('items', 'readwrite')
  for (const id of ids) {
    const item = await tx.store.get(id)
    if (item && !blocked.has(id)) await tx.store.put({ ...item, parentId })
  }
  await tx.done
  await changed()
}

/** Collections take the colours in turn. */
export function nextColor() {
  const collections = (getSnap().children.get(null) ?? []).filter((i) => i.kind === 'folder')
  return COLORS[collections.length % COLORS.length]
}

export function makeItem(fields: Pick<Item, 'kind' | 'parentId' | 'name'> & Partial<Item>): Item {
  const now = Date.now()
  return { id: newId(), note: '', createdAt: now, updatedAt: now, ...fields }
}

/** A chosen file, with the folders it was in. */
export type Picked = { file: File; path: string[] }

/** The file's fingerprint, worked out if it's missing. */
export async function ensureHash(item: Item): Promise<string | undefined> {
  if (item.hash) return item.hash
  const db = await dbPromise
  const blob = await db.get('blobs', item.id)
  if (!blob) return undefined
  const hash = await hashOf(blob)
  const tx = db.transaction('items', 'readwrite')
  const current = await tx.store.get(item.id)
  if (current && !current.hash && current.size === blob.size) await tx.store.put({ ...current, hash })
  await tx.done
  return hash
}

/** Store a new file. */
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

/** Replace a file's contents. Its place, name and note stay. */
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

/** Save loose files, reusing identical ones. Returns their ids. */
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
