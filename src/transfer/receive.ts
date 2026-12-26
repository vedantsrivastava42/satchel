import { dbPromise } from '../data/db'
import { changed, getSnap } from '../data/store'
import { hashOf } from '../lib/hash'
import type { Item } from '../types'
import { fileItem, fileWithoutContents } from './fileIncoming'
import { readItem } from './readItem'
import { CHUNK, type Link, type Offer, type OfferReply, chunkCount } from './room'
import { announceArrival, getNet, setLink } from './status'

const WEEK = 7 * 24 * 60 * 60 * 1000

const NOT_NEEDED: OfferReply = { need: false, from: 0 }

let lastJob: Promise<unknown> = Promise.resolve()

/** Filing reads then writes, so arrivals take turns. */
function oneAtATime<T>(job: () => Promise<T>): Promise<T> {
  const result = lastJob.then(job, job)
  lastJob = result.catch(() => {})
  return result
}

const chunksOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])

const senderOf = ({ device }: Link) => ({
  id: device.id,
  name: getSnap().devices.find((d) => d.id === device.id)?.name ?? device.name,
})

const readPath = (raw: unknown): Item[] =>
  (Array.isArray(raw) ? raw : [])
    .slice(0, 64)
    .map(readItem)
    .filter((i) => i.kind === 'folder')

/** Answer everything a paired device can send us. */
export function receive(link: Link) {
  link.offer.onRequest((offer) => oneAtATime(() => takeOffer(link, offer)))
  link.chunk.onRequest((data, { metadata }) => takeChunk(link, data, metadata as { id: string; i: number }))
  link.fin.onRequest((id) => oneAtATime(() => finish(link, id as string)))
}

/** Say whether we need an item's contents, and from which chunk. */
async function takeOffer(link: Link, offer: Offer): Promise<OfferReply> {
  const item = readItem(offer.item)
  const incoming = { item, path: readPath(offer.path), sender: senderOf(link) }
  const before = await (await dbPromise).get('items', item.id)

  if (item.kind !== 'file') await fileItem(incoming)
  else if (!(await fileWithoutContents(incoming))) return startFile(link, item, incoming.path)

  await changed()
  const after = getSnap().items.get(item.id)
  if (item.kind !== 'folder' && after && after.updatedAt !== before?.updatedAt)
    announceArrival({ device: incoming.sender.name, item })
  return NOT_NEEDED
}

/** Get ready for a file, picking up where an earlier try stopped. */
async function startFile(link: Link, item: Item, path: Item[]): Promise<OfferReply> {
  await checkSpace(item.size!)
  const db = await dbPromise
  const earlier = await db.get('partials', item.id)
  const otherVersion = earlier && (earlier.item.hash !== item.hash || earlier.item.size !== item.size)
  if (otherVersion) await db.delete('chunks', chunksOf(item.id))

  const keys = await db.getAllKeys('chunks', chunksOf(item.id))
  let from = 0
  while (from < keys.length && keys[from][1] === from) from++
  await db.put('partials', { id: item.id, item, path, at: Date.now() })
  setLink(link.device.id, { receiving: { name: item.name, done: from * CHUNK, total: item.size! } })
  return { need: true, from }
}

async function checkSpace(size: number) {
  const space = await navigator.storage?.estimate?.().catch(() => undefined)
  if (space?.quota && space.usage !== undefined && size > space.quota - space.usage)
    throw new Error('Not enough space on the other device')
}

async function takeChunk(link: Link, data: Uint8Array, metadata?: { id: string; i: number }) {
  const { id, i } = metadata ?? { id: '', i: -1 }
  const db = await dbPromise
  const partial = await db.get('partials', id)
  const expected = partial && Number.isInteger(i) && i >= 0 && i < chunkCount(partial.item.size)
  if (!expected || data.byteLength > CHUNK) throw new Error('Unexpected data')
  await db.put('chunks', new Blob([data as BlobPart]), [id, i])

  const progress = getNet().links[link.device.id]?.receiving
  if (progress) {
    const done = Math.min(progress.total, Math.max(progress.done, (i + 1) * CHUNK))
    setLink(link.device.id, { receiving: { ...progress, done } })
  }
  return true
}

/** Put the chunks together, check the result and file it. */
async function finish(link: Link, id: string) {
  const db = await dbPromise
  const partial = await db.get('partials', id)
  if (!partial) throw new Error('Unexpected data')
  const { item, path } = partial
  const sender = senderOf(link)
  const blob = new Blob(await db.getAll('chunks', chunksOf(id)), { type: item.mime })
  const whole = blob.size === item.size && (!item.hash || (await hashOf(blob)) === item.hash)
  if (whole) await fileItem({ item, path, sender }, blob)
  await dropPartial(id)
  setLink(link.device.id, { receiving: undefined })
  if (!whole) throw new Error('The file arrived incomplete')
  await changed()
  announceArrival({ device: sender.name, item })
  return true
}

async function dropPartial(id: string) {
  const tx = (await dbPromise).transaction(['chunks', 'partials'], 'readwrite')
  void tx.objectStore('chunks').delete(chunksOf(id))
  void tx.objectStore('partials').delete(id)
  await tx.done
}

/** Forget half-received files after a week. */
export async function dropOldPartials() {
  for (const partial of await (await dbPromise).getAll('partials'))
    if (Date.now() - partial.at >= WEEK) await dropPartial(partial.id)
}
