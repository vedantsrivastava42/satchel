/**
 * Device-to-device transfer.
 *
 * Two paired devices share a random 256-bit secret. Each secret names one private room, and only a
 * device that holds the secret can find or join it. Public relays carry nothing but the encrypted
 * introduction; files then go straight from one device to the other.
 *
 * There is deliberately no "list" or "fetch" message: a paired device can hand you things, but it
 * cannot look at or ask for what you have.
 */
import { joinRoom, type MessageAction, type RequestAction, type Room } from 'trystero'
import { useSyncExternalStore } from 'react'
import { changed, dbp, descendants, ensureHash, getSnap, keepStorage, pathOf, queueSend, ready, saveDevice, subscribe } from './db'
import { hashOf } from './hash'
import type { Device, Item, Kind } from './types'
import { cleanUrl, COLORS } from './util'

const APP_ID = 'satchel-v1'
const CHUNK = 256 * 1024
const WINDOW = 8

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
const roomName = async (prefix: string, secret: string) =>
  prefix + hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`satchel:${prefix}:${secret}`)))).slice(0, 40)
const BLOCKED = 'The devices found each other, but this network blocks a direct connection. Put both on the same Wi-Fi or on your phone\'s hotspot.'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// ---------- state for the interface ----------

export type Progress = { name: string; done: number; total: number }
export type LinkState = { online: boolean; sending?: Progress; receiving?: Progress; error?: string }
type NetState = { links: Record<string, LinkState>; elsewhere: boolean }

let state: NetState = { links: {}, elsewhere: false }
const subs = new Set<() => void>()
const setState = (s: NetState) => {
  state = s
  for (const f of subs) f()
}
const setLink = (id: string, patch: Partial<LinkState>) =>
  setState({ ...state, links: { ...state.links, [id]: { ...(state.links[id] ?? { online: false }), ...patch } } })
export const useNet = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => state,
  )

type Arrival = { device: string; item: Item }
const arrivalSubs = new Set<(a: Arrival) => void>()
export const onArrival = (f: (a: Arrival) => void) => (arrivalSubs.add(f), () => void arrivalSubs.delete(f))

// ---------- receiving ----------

const KINDS: Kind[] = ['folder', 'file', 'link', 'note']
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)

/** Rebuild an item from the wire field by field, so nothing unexpected is stored. */
function readItem(raw: unknown): Item {
  const r = (raw ?? {}) as Record<string, unknown>
  const id = str(r.id, 64)
  const kind = r.kind as Kind
  if (!/^[\w-]{8,64}$/.test(id) || !KINDS.includes(kind)) throw new Error('Unreadable item')
  const item: Item = {
    id, kind, parentId: null,
    name: str(r.name, 255).replace(/[/\\\0]/g, '-') || 'Untitled',
    note: str(r.note, 20_000),
    createdAt: num(r.createdAt), updatedAt: num(r.updatedAt),
  }
  if (kind === 'folder' && COLORS.includes(r.color as never)) item.color = r.color as string
  if (kind === 'note') item.body = str(r.body, 2_000_000)
  if (kind === 'link') {
    const url = cleanUrl(str(r.url, 8000))
    if (!url) throw new Error('Unreadable link')
    item.url = url
  }
  if (kind === 'file') {
    const mime = str(r.mime, 128)
    item.mime = /^[\w.+-]+\/[\w.+-]+(;.*)?$/.test(mime) ? mime : 'application/octet-stream'
    item.size = num(r.size)
    if (/^[0-9a-f]{64}$/.test(str(r.hash, 64))) item.hash = r.hash as string
  }
  return item
}

let gate: Promise<unknown> = Promise.resolve()
/** Folder matching reads then writes, so arrivals are filed one at a time. */
const oneAtATime = <T,>(fn: () => Promise<T>): Promise<T> => {
  const p = gate.then(fn, fn)
  gate = p.catch(() => {})
  return p
}

/** Find or create the same folder path the item had on the other device. Returns the parent id. */
async function filePath(path: Item[], from: string): Promise<string | null> {
  const db = await dbp
  const tx = db.transaction('items', 'readwrite')
  const folders = (await tx.store.getAll()).filter((i) => i.kind === 'folder')
  let parent: string | null = null
  for (const f of path) {
    const match: Item | undefined = folders.find((x) => x.id === f.id) ?? folders.find((x) => x.parentId === parent && x.name === f.name)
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
  const db = await dbp
  const parentId = await filePath(path, from)
  if (item.kind === 'folder') {
    const at = await filePath([...path, item], from)
    const cur = at && (await db.get('items', at))
    if (cur && item.updatedAt > cur.updatedAt)
      await db.put('items', { ...cur, name: item.name, note: item.note || cur.note, color: item.color ?? cur.color, updatedAt: item.updatedAt })
    return
  }
  const cur = await db.get('items', item.id)
  // The sender has this version, so it never needs sending back
  const sentTo = { ...cur?.sentTo, [sender]: item.updatedAt }
  const tx = db.transaction(['items', 'blobs'], 'readwrite')
  if (blob) void tx.objectStore('blobs').put(blob, item.id)
  if (!cur) void tx.objectStore('items').put({ ...item, parentId, from, fresh: true, activeAt: Date.now(), sentTo })
  // Already here: take newer text, but leave it wherever it was filed on this device.
  else if (item.updatedAt > cur.updatedAt) void tx.objectStore('items').put({ ...cur, ...item, parentId: cur.parentId, from, fresh: true, activeAt: Date.now(), sentTo })
  await tx.done
}

/**
 * Can this file be filed without sending its contents? Either this device has this very version,
 * or it holds the same contents somewhere else, whatever the name.
 */
async function alreadyHere(item: Item, path: Item[], from: string, sender: string): Promise<boolean> {
  const db = await dbp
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
    if (i.kind === 'file' && i.id !== item.id && i.size === item.size && (await ensureHash(i)) === item.hash) twins.push(i)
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

const chunkRange = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])
const chunkCount = (size = 0) => Math.ceil(size / CHUNK)

type Offer = { item: unknown; path: unknown[] }
type OfferReply = { need: boolean; from: number }

function receive(link: Link) {
  const { offer, chunk, fin } = link
  const who = () => getSnap().devices.find((d) => d.id === link.device.id)?.name ?? link.device.name
  const arrived = (item: Item) => {
    for (const f of arrivalSubs) f({ device: who(), item })
  }

  offer.onRequest((msg) =>
    oneAtATime(async (): Promise<OfferReply> => {
      const { item: rawItem, path: rawPath } = msg as Offer
      const item = readItem(rawItem)
      const path = (Array.isArray(rawPath) ? rawPath : []).slice(0, 64).map(readItem).filter((p) => p.kind === 'folder')
      const db = await dbp
      const before = await db.get('items', item.id)
      const have = item.kind !== 'file' ? (await fileItem(item, path, who(), link.device.id), true) : await alreadyHere(item, path, who(), link.device.id)
      if (have) {
        await changed()
        const after = getSnap().items.get(item.id)
        if (item.kind !== 'folder' && after && after.updatedAt !== before?.updatedAt) arrived(item)
        return { need: false, from: 0 }
      }
      const room = await navigator.storage?.estimate?.().catch(() => undefined)
      if (room?.quota && room.usage !== undefined && item.size! > room.quota - room.usage) throw new Error('Not enough space on the other device')
      const old = await db.get('partials', item.id)
      if (old && (old.item.hash !== item.hash || old.item.size !== item.size)) await db.delete('chunks', chunkRange(item.id)) // pieces of another version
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
    const db = await dbp
    const p = await db.get('partials', id)
    if (!p || !Number.isInteger(i) || i < 0 || i >= chunkCount(p.item.size) || data.byteLength > CHUNK) throw new Error('Unexpected data')
    await db.put('chunks', new Blob([data as BlobPart]), [id, i])
    const cur = state.links[link.device.id]?.receiving
    if (cur) setLink(link.device.id, { receiving: { ...cur, done: Math.min(cur.total, Math.max(cur.done, (i + 1) * CHUNK)) } })
    return true
  })

  fin.onRequest((id) =>
    oneAtATime(async () => {
      const db = await dbp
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

// ---------- sending ----------

/** What goes over the wire: no local-only fields. */
const wire = ({ from: _f, fresh: _n, sentTo: _s, syncTo: _y, activeAt: _a, parentId: _p, ...rest }: Item) => rest

async function sendItem(link: Link, item: Item, peer: string, signal: AbortSignal) {
  const id = link.device.id
  const opts = { target: peer, signal }
  const total = item.kind === 'file' ? item.size! : 0
  setLink(id, { sending: { name: item.name, done: 0, total } })
  const path = pathOf(item.parentId).map(wire)
  if (item.kind === 'file') item = { ...item, hash: await ensureHash(item) }
  const reply = await link.offer.request({ item: wire(item), path } as never, { ...opts, timeoutMs: 30_000 })
  if (!reply.need) return
  const blob = await (await dbp).get('blobs', item.id)
  if (!blob) throw new Error('This file is missing on this device')

  let done = reply.from * CHUNK
  const inFlight = new Set<Promise<void>>()
  for (let i = reply.from; i < chunkCount(total); i++) {
    const data = new Uint8Array(await blob.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer())
    const p: Promise<void> = link.chunk.request(data, { ...opts, metadata: { id: item.id, i }, timeoutMs: 60_000 }).then(() => {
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

async function pump(link: Link) {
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
        const tx = (await dbp).transaction(['outbox', 'items'], 'readwrite')
        // If it was queued again while sending, seq has moved on and it stays queued.
        if ((await tx.objectStore('outbox').get(next.key))?.seq === next.seq) await tx.objectStore('outbox').delete(next.key)
        const cur = item && (await tx.objectStore('items').get(item.id))
        if (cur) await tx.objectStore('items').put({ ...cur, sentTo: { ...cur.sentTo, [id]: item.updatedAt } })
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

// ---------- staying connected to paired devices ----------

type Link = {
  device: Device
  room: Room
  peer: string | null
  abort: AbortController
  pumping: boolean
  closed: boolean
  hi: MessageAction<{ name: string }>
  offer: RequestAction<Offer & never, OfferReply>
  chunk: RequestAction<Uint8Array, boolean>
  fin: RequestAction<string, boolean>
}
const links = new Map<string, Link>()

function setPeer(link: Link, peer: string | null) {
  if (link.peer === peer) return
  link.abort.abort()
  link.abort = new AbortController()
  link.peer = peer
  if (!link.closed) setLink(link.device.id, { online: !!peer, error: undefined, ...(peer ? {} : { receiving: undefined }) })
}

async function open(device: Device) {
  const name = await roomName('d', device.secret)
  if (links.has(device.id)) return
  const room = joinRoom({ appId: APP_ID, password: device.secret }, name)
  const link: Link = {
    device, room, peer: null, abort: new AbortController(), pumping: false, closed: false,
    hi: room.makeAction<{ name: string }>('hi'),
    offer: room.makeAction('offer', { kind: 'request' }) as unknown as Link['offer'],
    chunk: room.makeAction<Uint8Array, boolean>('chunk', { kind: 'request' }),
    fin: room.makeAction<string, boolean>('fin', { kind: 'request' }),
  }
  links.set(device.id, link)
  receive(link)
  link.hi.onMessage(async (m) => {
    const cur = getSnap().devices.find((d) => d.id === device.id)
    if (cur) await saveDevice({ ...cur, name: str(m?.name, 40) || cur.name, lastSeen: Date.now() })
  })
  room.onPeerJoin(({ peerId }) => {
    setPeer(link, peerId)
    void link.hi.send({ name: getSnap().self.name }, { target: peerId }).catch(() => {})
    void pump(link)
  })
  room.onError((e) => {
    if (e.code === 'peer-connect-failed' && !link.peer && !link.closed) setLink(device.id, { error: BLOCKED })
  })
  room.onPeerLeave(({ peerId }) => {
    if (peerId === link.peer) setPeer(link, Object.keys(room.getPeers()).find((p) => p !== peerId) ?? null)
  })
}

async function close(id: string) {
  const link = links.get(id)
  if (!link) return
  link.closed = true
  setPeer(link, null)
  links.delete(id)
  const { [id]: _gone, ...rest } = state.links
  setState({ ...state, links: rest })
  await link.room.leave().catch(() => {})
}

/** Folders set to sync: queue whatever their devices don't have yet. */
async function queueSynced() {
  const { items, devices, outbox } = getSnap()
  const queued = new Set(outbox.map((o) => o.key))
  for (const folder of items.values())
    for (const d of folder.syncTo ?? []) {
      if (!devices.some((x) => x.id === d)) continue
      const due = [folder, ...descendants(folder.id)].filter((i) => (i.sentTo?.[d] ?? 0) < i.updatedAt && !queued.has(`${d}:${i.id}`))
      if (due.length) await queueSend(due.map((i) => i.id), d, true)
    }
}

let syncing = Promise.resolve()
/** Make the open rooms match the paired devices, and start on anything queued. */
const sync = () =>
  (syncing = syncing.then(async () => {
    const { devices } = getSnap()
    for (const [id, link] of links) if (devices.find((d) => d.id === id)?.secret !== link.device.secret) await close(id)
    for (const d of devices) if (!links.has(d.id)) await open(d)
    await queueSynced()
    for (const link of links.values()) if (link.peer && !state.links[link.device.id]?.error) void pump(link)
  }).catch(() => {}))

export function retry(deviceId: string) {
  setLink(deviceId, { error: undefined })
  const link = links.get(deviceId)
  if (link) void pump(link)
}

/** Phones freeze connections in the background. On return, check each one and rebuild the dead ones. */
async function recheck() {
  await Promise.all(
    [...links.values()].map(async (link) => {
      const alive = link.peer && (await Promise.race([link.room.ping(link.peer).then(() => true, () => false), sleep(2500).then(() => false)]))
      if (!alive && links.get(link.device.id) === link) await close(link.device.id)
    }),
  )
  await sync()
}

let started = false
export async function start() {
  if (started) return
  started = true
  await ready
  const run = async () => {
    setState({ ...state, elsewhere: false })
    const db = await dbp
    for (const p of await db.getAll('partials'))
      if (Date.now() - p.at > 7 * 864e5) {
        await db.delete('chunks', chunkRange(p.id))
        await db.delete('partials', p.id)
      }
    subscribe(() => void sync())
    void sync()
    let hiddenAt = 0
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hiddenAt = Date.now()
      else if (hiddenAt && Date.now() - hiddenAt > 4000) void recheck()
    })
    addEventListener('online', () => void recheck())
    addEventListener('pagehide', () => {
      for (const l of links.values()) void l.room.leave().catch(() => {})
    })
    addEventListener('pageshow', (e) => e.persisted && void recheck())
  }
  if (!navigator.locks) return void run()
  // Only one tab holds the connections; another takes over when it closes.
  setTimeout(() => !held && setState({ ...state, elsewhere: true }), 800)
  let held = false
  void navigator.locks.request('satchel-net', async () => {
    held = true
    await run()
    await new Promise(() => {})
  })
}

// ---------- pairing ----------

const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
export function newCode() {
  let out = ''
  while (out.length < 12) {
    const n = crypto.getRandomValues(new Uint8Array(1))[0]
    if (n < 240) out += ALPHABET[n % 30]
  }
  return out
}
export const showCode = (c: string) => c.replace(/(.{4})(?=.)/g, '$1-')
/** Accepts a typed code, a spaced or dashed one, or the whole link from the QR. */
export function readCode(raw: string) {
  const s = (/#pair=([\w-]+)/.exec(raw)?.[1] ?? raw).toUpperCase().replace(/[^A-Z0-9]/g, '')
  return s.length === 12 && [...s].every((c) => ALPHABET.includes(c)) ? s : null
}

type Hello = { id: string; name: string; secret?: string }
const readHello = (h: Hello): Hello => {
  if (!/^[\w-]{8,64}$/.test(h?.id ?? '') || h.id === getSnap().self.id) throw new Error('That code belongs to this device')
  return { id: h.id, name: str(h.name, 40) || 'Device', secret: h.secret }
}

async function pairRoom(code: string) {
  const room = joinRoom({ appId: APP_ID, password: code }, await roomName('p', code))
  return { room, hello: room.makeAction<Hello, Hello>('hello', { kind: 'request' }) }
}

/** Show a code and wait. The first device to use it is paired, then the code is dead. */
export function hostPairing(code: string, onPaired: (d: Device) => void) {
  let stop = () => {}
  let cancelled = false
  void pairRoom(code).then(({ room, hello }) => {
    stop = () => void room.leave().catch(() => {})
    if (cancelled) return stop()
    let used: string | null = null
    hello.onRequest(async (raw) => {
      const them = readHello(raw)
      if (used && used !== them.id) throw new Error('This code was already used')
      used = them.id
      const secret = hex(crypto.getRandomValues(new Uint8Array(32)))
      const device: Device = { id: them.id, name: them.name, secret, pairedAt: Date.now() }
      await saveDevice(device)
      setTimeout(() => {
        stop()
        onPaired(device)
      }, 1200) // let the reply leave first
      const { self } = getSnap()
      return { id: self.id, name: self.name, secret }
    })
  })
  return () => {
    cancelled = true
    stop()
  }
}

export async function joinPairing(code: string, signal: AbortSignal): Promise<Device> {
  const { room, hello } = await pairRoom(code)
  try {
    return await new Promise<Device>((resolve, reject) => {
      let why = 'No device answered. Keep the code open on the other device and try again.'
      const timer = setTimeout(() => reject(new Error(why)), 35_000)
      room.onError((e) => {
        if (e.code === 'peer-connect-failed') why = BLOCKED
      })
      signal.addEventListener('abort', () => (clearTimeout(timer), reject(new Error('Cancelled'))))
      room.onPeerJoin(async ({ peerId }) => {
        try {
          const { self } = getSnap()
          const them = readHello(await hello.request({ id: self.id, name: self.name }, { target: peerId, timeoutMs: 15_000 }))
          if (!/^[0-9a-f]{64}$/.test(them.secret ?? '')) throw new Error('Pairing failed. Try a new code.')
          const device: Device = { id: them.id, name: them.name, secret: them.secret!, pairedAt: Date.now() }
          await saveDevice(device)
          keepStorage()
          clearTimeout(timer)
          resolve(device)
        } catch (e) {
          clearTimeout(timer)
          reject(e)
        }
      })
    })
  } finally {
    void room.leave().catch(() => {})
  }
}
