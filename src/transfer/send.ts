import { dbPromise } from '../data/db'
import { ensureHash } from '../data/items'
import { changed, getSnap, pathOf } from '../data/store'
import { CHUNK, type Link, WINDOW, chunkCount, sleep } from './room'
import { setLink } from './status'
import type { Item } from '../types'

/** What goes over the wire: no local-only fields. */
const wire = ({ from: _f, fresh: _n, sentTo: _s, syncTo: _y, activeAt: _a, parentId: _p, ...rest }: Item) =>
  rest

async function sendItem(link: Link, item: Item, peer: string, signal: AbortSignal) {
  const id = link.device.id
  const opts = { target: peer, signal }
  const total = item.kind === 'file' ? item.size! : 0
  setLink(id, { sending: { name: item.name, done: 0, total } })
  const path = pathOf(item.parentId).map(wire)
  if (item.kind === 'file') item = { ...item, hash: await ensureHash(item) }
  const reply = await link.offer.request({ item: wire(item), path } as never, { ...opts, timeoutMs: 30_000 })
  if (!reply.need) return
  const blob = await (await dbPromise).get('blobs', item.id)
  if (!blob) throw new Error('This file is missing on this device')

  let done = reply.from * CHUNK
  const inFlight = new Set<Promise<void>>()
  for (let i = reply.from; i < chunkCount(total); i++) {
    const data = new Uint8Array(await blob.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer())
    const p: Promise<void> = link.chunk
      .request(data, { ...opts, metadata: { id: item.id, i }, timeoutMs: 60_000 })
      .then(() => {
        inFlight.delete(p)
        done += data.byteLength
        setLink(id, { sending: { name: item.name, done, total } })
      })
    p.catch(() => {}) // surfaced by the awaits below
    inFlight.add(p)
    if (inFlight.size >= WINDOW) await Promise.race(inFlight)
  }
  await Promise.all(inFlight)
  await link.fin.request(item.id, { ...opts, timeoutMs: 180_000 })
}

export async function pump(link: Link) {
  const id = link.device.id
  if (link.pumping || !link.peer || !getSnap().outbox.some((o) => o.deviceId === id)) return
  link.pumping = true
  let tries = 0
  const awake = await navigator.wakeLock?.request('screen').catch(() => null)
  try {
    while (link.peer && !link.closed) {
      const next = getSnap().outbox.find((o) => o.deviceId === id)
      if (!next) break
      const item = getSnap().items.get(next.itemId)
      const { peer, abort } = link
      try {
        if (item) await sendItem(link, item, peer, abort.signal)
        const tx = (await dbPromise).transaction(['outbox', 'items'], 'readwrite')
        // If it was queued again while sending, seq has moved on and it stays queued.
        if ((await tx.objectStore('outbox').get(next.key))?.seq === next.seq)
          await tx.objectStore('outbox').delete(next.key)
        const cur = item && (await tx.objectStore('items').get(item.id))
        if (cur)
          await tx.objectStore('items').put({ ...cur, sentTo: { ...cur.sentTo, [id]: item.updatedAt } })
        await tx.done
        await changed()
        tries = 0
        setLink(id, { error: undefined })
      } catch (e) {
        if (peer !== link.peer) continue // reconnected or gone: resume from where it stopped
        if (++tries >= 3) {
          setLink(id, { error: e instanceof Error ? e.message : 'Sending stopped' })
          break
        }
        await sleep(1500)
      }
    }
  } finally {
    link.pumping = false
    setLink(id, { sending: undefined })
    void awake?.release().catch(() => {})
  }
}
