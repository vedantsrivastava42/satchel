import { dbPromise } from '../data/db'
import { hashOf } from '../data/hash'
import { ensureHash } from '../data/items'
import { changed, getSnap } from '../data/store'
import { readItem } from './readItem'
import { CHUNK, type Link, type Offer, type OfferReply, chunkCount } from './room'
import { arrivalSubs, setLink, state } from './status'
import type { Item } from '../types'

let gate: Promise<unknown> = Promise.resolve()

/** Folder matching reads then writes, so arrivals are filed one at a time. */
const oneAtATime = <T>(fn: () => Promise<T>): Promise<T> => {
  const p = gate.then(fn, fn)
  gate = p.catch(() => {})
  return p
}

/** Find or create the same folder path the item had on the other device. Returns the parent id. */
async function filePath(path: Item[], from: string): Promise<string | null> {
  const db = await dbPromise
  const tx = db.transaction('items', 'readwrite')
  const folders = (await tx.store.getAll()).filter((i) => i.kind === 'folder')
  let parent: string | null = null
  for (const f of path) {
    const match: Item | undefined =
      folders.find((x) => x.id === f.id) ?? folders.find((x) => x.parentId === parent && x.name === f.name)
    if (match) {
      parent = match.id
      if (!match.note && f.note) await tx.store.put({ ...match, note: f.note })
      continue
    }
    const made: Item = { ...f, parentId: parent, from }
    await tx.store.put(made)
    folders.push(made)
    parent = made.id
  }
  await tx.done
  return parent
}

async function fileItem(item: Item, path: Item[], from: string, sender: string, blob?: Blob) {
  const db = await dbPromise
  const parentId = await filePath(path, from)
  if (item.kind === 'folder') {
    const at = await filePath([...path, item], from)
    const cur = at && (await db.get('items', at))
    if (cur && item.updatedAt > cur.updatedAt)
      await db.put('items', {
        ...cur,
        name: item.name,
        note: item.note || cur.note,
        color: item.color ?? cur.color,
        updatedAt: item.updatedAt,
      })
    return
  }
  const cur = await db.get('items', item.id)
  // The sender has this version, so it never needs sending back
  const sentTo = { ...cur?.sentTo, [sender]: item.updatedAt }
  const tx = db.transaction(['items', 'blobs'], 'readwrite')
  if (blob) void tx.objectStore('blobs').put(blob, item.id)
  if (!cur)
    void tx.objectStore('items').put({ ...item, parentId, from, fresh: true, activeAt: Date.now(), sentTo })
  // Already here: take newer text, but leave it wherever it was filed on this device.
  else if (item.updatedAt > cur.updatedAt)
    void tx
      .objectStore('items')
      .put({ ...cur, ...item, parentId: cur.parentId, from, fresh: true, activeAt: Date.now(), sentTo })
  await tx.done
}

/**
 * Can this file be filed without sending its contents? Either this device has this very version,
 * or it holds the same contents somewhere else, whatever the name.
 */
async function alreadyHere(item: Item, path: Item[], from: string, sender: string): Promise<boolean> {
  const db = await dbPromise
  const cur = await db.get('items', item.id)
  if (cur && (await db.getKey('blobs', item.id)) !== undefined) {
    if (!item.hash || (await ensureHash(cur)) === item.hash) {
      await fileItem(item, path, from, sender)
      return true
    }
    if (item.updatedAt <= cur.updatedAt) return true // this device has a newer version
  }
  if (!item.hash) return false
  const twins: Item[] = []
  for (const i of await db.getAll('items'))
    if (i.kind === 'file' && i.id !== item.id && i.size === item.size && (await ensureHash(i)) === item.hash)
      twins.push(i)
  if (!twins.length) return false
  if (!cur) {
    const parentId = await filePath(path, from)
    const twin = twins.find((t) => t.parentId === parentId && t.name === item.name)
    if (twin) {
      if (!twin.note && item.note) await db.put('items', { ...twin, hash: item.hash, note: item.note })
      return true
    }
  }
  const blob = await db.get('blobs', twins[0].id)
  if (!blob) return false
  await fileItem(item, path, from, sender, blob)
  return true
}

export const chunkRange = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])

export function receive(link: Link) {
  const { offer, chunk, fin } = link
  const who = () => getSnap().devices.find((d) => d.id === link.device.id)?.name ?? link.device.name
  const arrived = (item: Item) => {
    for (const f of arrivalSubs) f({ device: who(), item })
  }

  offer.onRequest((msg) =>
    oneAtATime(async (): Promise<OfferReply> => {
      const { item: rawItem, path: rawPath } = msg as Offer
      const item = readItem(rawItem)
      const path = (Array.isArray(rawPath) ? rawPath : [])
        .slice(0, 64)
        .map(readItem)
        .filter((p) => p.kind === 'folder')
      const db = await dbPromise
      const before = await db.get('items', item.id)
      const have =
        item.kind !== 'file'
          ? (await fileItem(item, path, who(), link.device.id), true)
          : await alreadyHere(item, path, who(), link.device.id)
      if (have) {
        await changed()
        const after = getSnap().items.get(item.id)
        if (item.kind !== 'folder' && after && after.updatedAt !== before?.updatedAt) arrived(item)
        return { need: false, from: 0 }
      }
      const room = await navigator.storage?.estimate?.().catch(() => undefined)
      if (room?.quota && room.usage !== undefined && item.size! > room.quota - room.usage)
        throw new Error('Not enough space on the other device')
      const old = await db.get('partials', item.id)
      if (old && (old.item.hash !== item.hash || old.item.size !== item.size))
        await db.delete('chunks', chunkRange(item.id)) // pieces of another version
      const keys = await db.getAllKeys('chunks', chunkRange(item.id))
      let from = 0
      while (from < keys.length && keys[from][1] === from) from++
      await db.put('partials', { id: item.id, item, path, at: Date.now() })
      setLink(link.device.id, { receiving: { name: item.name, done: from * CHUNK, total: item.size! } })
      return { need: true, from }
    }),
  )

  chunk.onRequest(async (data, { metadata }) => {
    const { id, i } = (metadata ?? {}) as { id: string; i: number }
    const db = await dbPromise
    const p = await db.get('partials', id)
    if (!p || !Number.isInteger(i) || i < 0 || i >= chunkCount(p.item.size) || data.byteLength > CHUNK)
      throw new Error('Unexpected data')
    await db.put('chunks', new Blob([data as BlobPart]), [id, i])
    const cur = state.links[link.device.id]?.receiving
    if (cur)
      setLink(link.device.id, {
        receiving: { ...cur, done: Math.min(cur.total, Math.max(cur.done, (i + 1) * CHUNK)) },
      })
    return true
  })

  fin.onRequest((id) =>
    oneAtATime(async () => {
      const db = await dbPromise
      const p = await db.get('partials', id as string)
      if (!p) throw new Error('Unexpected data')
      const blob = new Blob(await db.getAll('chunks', chunkRange(p.id)), { type: p.item.mime })
      const whole = blob.size === p.item.size && (!p.item.hash || (await hashOf(blob)) === p.item.hash)
      if (whole) await fileItem(p.item, p.path, who(), link.device.id, blob)
      const tx = db.transaction(['chunks', 'partials'], 'readwrite')
      void tx.objectStore('chunks').delete(chunkRange(p.id))
      void tx.objectStore('partials').delete(p.id)
      await tx.done
      setLink(link.device.id, { receiving: undefined })
      if (!whole) throw new Error('The file arrived incomplete')
      await changed()
      arrived(p.item)
      return true
    }),
  )
}

const WEEK = 7 * 24 * 60 * 60 * 1000
/** Forget half-received files that were never finished. */
export async function dropOldPartials() {
  const db = await dbPromise
  for (const partial of await db.getAll('partials')) {
    if (Date.now() - partial.at < WEEK) continue
    await db.delete('chunks', chunkRange(partial.id))
    await db.delete('partials', partial.id)
  }
}
