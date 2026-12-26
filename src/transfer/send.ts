import { dbPromise } from '../data/db'
import { ensureHash } from '../data/items'
import { changed, getSnap, pathOf } from '../data/store'
import type { Item, Outgoing } from '../types'
import { CHUNK, type Link, WINDOW, chunkCount, sleep } from './room'
import { setLink } from './status'

const MAX_TRIES = 3

/** Strips the fields that stay on this device. */
const forWire = ({
  from: _f,
  fresh: _n,
  sentTo: _s,
  syncTo: _y,
  activeAt: _a,
  parentId: _p,
  ...rest
}: Item) => rest

type Target = { target: string; signal: AbortSignal }

async function sendItem(link: Link, item: Item, to: Target) {
  const total = item.kind === 'file' ? item.size! : 0
  setLink(link.device.id, { sending: { name: item.name, done: 0, total } })
  const path = pathOf(item.parentId).map(forWire)
  if (item.kind === 'file') item = { ...item, hash: await ensureHash(item) }
  const offer = { item: forWire(item), path }
  const reply = await link.offer.request(offer as never, { ...to, timeoutMs: 30_000 })
  if (reply.need) await sendContents(link, item, to, reply.from)
}

/** Send a file in chunks, a few at a time. */
async function sendContents(link: Link, item: Item, to: Target, from: number) {
  const blob = await (await dbPromise).get('blobs', item.id)
  if (!blob) throw new Error('This file is missing on this device')
  const total = item.size!
  let done = from * CHUNK
  const inFlight = new Set<Promise<void>>()
  for (let i = from; i < chunkCount(total); i++) {
    const data = new Uint8Array(await blob.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer())
    const chunk: Promise<void> = link.chunk
      .request(data, { ...to, metadata: { id: item.id, i }, timeoutMs: 60_000 })
      .then(() => {
        inFlight.delete(chunk)
        done += data.byteLength
        setLink(link.device.id, { sending: { name: item.name, done, total } })
      })
    chunk.catch(() => {}) // the awaits below report it
    inFlight.add(chunk)
    if (inFlight.size >= WINDOW) await Promise.race(inFlight)
  }
  await Promise.all(inFlight)
  await link.fin.request(item.id, { ...to, timeoutMs: 180_000 })
}

async function markSent(sent: Outgoing, item?: Item) {
  const tx = (await dbPromise).transaction(['outbox', 'items'], 'readwrite')
  const outbox = tx.objectStore('outbox')
  const items = tx.objectStore('items')
  // Queued again while sending? Then it stays queued
  if ((await outbox.get(sent.key))?.seq === sent.seq) await outbox.delete(sent.key)
  const current = item && (await items.get(item.id))
  if (current) await items.put({ ...current, sentTo: { ...current.sentTo, [sent.deviceId]: item.updatedAt } })
  await tx.done
  await changed()
}

/** Send everything queued for a device, in order. */
export async function pump(link: Link) {
  const { id } = link.device
  const nextInQueue = () => getSnap().outbox.find((o) => o.deviceId === id)
  if (link.pumping || !link.peer || !nextInQueue()) return
  link.pumping = true
  let tries = 0
  const wakeLock = await navigator.wakeLock?.request('screen').catch(() => null)
  try {
    while (link.peer && !link.closed) {
      const next = nextInQueue()
      if (!next) break
      const item = getSnap().items.get(next.itemId)
      const { peer, abort } = link
      try {
        if (item) await sendItem(link, item, { target: peer, signal: abort.signal })
        await markSent(next, item)
        tries = 0
        setLink(id, { error: undefined })
      } catch (e) {
        if (peer !== link.peer) continue // reconnected: resume
        if (++tries >= MAX_TRIES) {
          setLink(id, { error: e instanceof Error ? e.message : 'Sending stopped' })
          break
        }
        await sleep(1500)
      }
    }
  } finally {
    link.pumping = false
    setLink(id, { sending: undefined })
    void wakeLock?.release().catch(() => {})
  }
}
