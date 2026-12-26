import { dbPromise } from './db'
import { drawThumbnail } from '../lib/thumbnail'
import type { Item } from '../types'

/** Kept on this device only. `picture` is null when the file could not be drawn. */
type Saved = { hash?: string; picture: Blob | null }

const urls = new Map<string, string | null>()
let queue: Promise<unknown> = Promise.resolve()

const keyOf = (item: Item) => `${item.id}:${item.hash}`

export const thumbnailKey = (id: string) => `thumb:${id}`

export const canDraw = (item: Item) => /^(application\/pdf|image\/)/.test(item.mime ?? '')

/** The picture's address if it has been shown before. */
export const readyThumbnail = (item: Item) => urls.get(keyOf(item))

/** Finds or draws the picture for a file. Drawing happens one file at a time. */
export async function loadThumbnail(item: Item) {
  const key = keyOf(item)
  if (urls.has(key)) return urls.get(key)!
  const saved = (await (await dbPromise).get('kv', thumbnailKey(item.id))) as Saved | undefined
  const picture = saved && saved.hash === item.hash ? saved.picture : await enqueue(() => draw(item))
  if (!urls.has(key)) urls.set(key, picture && URL.createObjectURL(picture))
  return urls.get(key)!
}

async function draw(item: Item) {
  const db = await dbPromise
  const blob = await db.get('blobs', item.id)
  const picture = blob ? await drawThumbnail(blob).catch(() => null) : null
  await db.put('kv', { hash: item.hash, picture } satisfies Saved, thumbnailKey(item.id))
  return picture
}

function enqueue<T>(job: () => Promise<T>) {
  const run = queue.then(job)
  queue = run.catch(() => {})
  return run
}
