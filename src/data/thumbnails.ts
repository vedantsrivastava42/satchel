import { drawThumbnail } from '../lib/drawThumbnail'
import type { Item } from '../types'
import { dbPromise } from './db'

/** Stays on this device. `picture` is null if it couldn't be drawn. */
type Saved = { hash?: string; picture: Blob | null }

const urls = new Map<string, string | null>()
let queue: Promise<unknown> = Promise.resolve()

const keyOf = (item: Item) => `${item.id}:${item.hash}`

export const thumbnailKey = (id: string) => `thumb:${id}`

export const canDraw = (item: Item) => /^(application\/pdf|image\/)/.test(item.mime ?? '')

/** The picture's address, if already loaded. */
export const readyThumbnail = (item: Item) => urls.get(keyOf(item))

/** Load or draw a file's picture, one at a time. */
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
