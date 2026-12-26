/** Stays connected to paired devices. */
import { joinRoom } from 'trystero'
import { queueSend, saveDevice } from '../data/devices'
import { descendants, getSnap, ready, subscribe } from '../data/store'
import type { Device } from '../types'
import { str } from './readItem'
import { dropOldPartials, receive } from './receive'
import { APP_ID, BLOCKED, type Link, roomName, sleep } from './room'
import { pump } from './send'
import { getNet, removeLink, setLink, setNet } from './status'

const links = new Map<string, Link>()

function setPeer(link: Link, peer: string | null) {
  if (link.peer === peer) return
  link.abort.abort()
  link.abort = new AbortController()
  link.peer = peer
  if (!link.closed)
    setLink(link.device.id, { online: !!peer, error: undefined, ...(peer ? {} : { receiving: undefined }) })
}

async function connect(device: Device) {
  const name = await roomName('d', device.secret)
  if (links.has(device.id)) return
  const room = joinRoom({ appId: APP_ID, password: device.secret }, name)
  const link: Link = {
    device,
    room,
    peer: null,
    abort: new AbortController(),
    pumping: false,
    closed: false,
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

async function disconnect(id: string) {
  const link = links.get(id)
  if (!link) return
  link.closed = true
  setPeer(link, null)
  links.delete(id)
  removeLink(id)
  await link.room.leave().catch(() => {})
}

/** Queue what synced folders' devices don't have yet. */
async function queueSynced() {
  const { items, devices, outbox } = getSnap()
  const queued = new Set(outbox.map((o) => o.key))
  for (const folder of items.values())
    for (const deviceId of folder.syncTo ?? []) {
      if (!devices.some((d) => d.id === deviceId)) continue
      const due = [folder, ...descendants(folder.id)]
        .filter((i) => (i.sentTo?.[deviceId] ?? 0) < i.updatedAt && !queued.has(`${deviceId}:${i.id}`))
        .map((i) => i.id)
      if (due.length) await queueSend(due, deviceId, true)
    }
}

async function matchPairedDevices() {
  const { devices } = getSnap()
  for (const [id, link] of links)
    if (devices.find((d) => d.id === id)?.secret !== link.device.secret) await disconnect(id)
  for (const device of devices) if (!links.has(device.id)) await connect(device)
  await queueSynced()
  for (const link of links.values()) if (link.peer && !getNet().links[link.device.id]?.error) void pump(link)
}

let syncing = Promise.resolve()

/** Match connections to paired devices and send what's queued. One run at a time. */
function sync() {
  syncing = syncing.then(matchPairedDevices).catch(() => {})
  return syncing
}

export function retry(deviceId: string) {
  setLink(deviceId, { error: undefined })
  const link = links.get(deviceId)
  if (link) void pump(link)
}

async function isAlive(link: Link) {
  if (!link.peer) return false
  const answered = link.room.ping(link.peer).then(
    () => true,
    () => false,
  )
  return Promise.race([answered, sleep(2500).then(() => false)])
}

/** Phones freeze connections in the background, so rebuild dead ones on return. */
async function recheck() {
  await Promise.all(
    [...links.values()].map(async (link) => {
      const alive = await isAlive(link)
      if (!alive && links.get(link.device.id) === link) await disconnect(link.device.id)
    }),
  )
  await sync()
}

function watchForWakeUps() {
  let hiddenAt = 0
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now()
    else if (hiddenAt && Date.now() - hiddenAt > 4000) void recheck()
  })
  addEventListener('online', () => void recheck())
  addEventListener('pageshow', (e) => e.persisted && void recheck())
  addEventListener('pagehide', () => {
    for (const link of links.values()) void link.room.leave().catch(() => {})
  })
}

async function run() {
  setNet({ ...getNet(), elsewhere: false })
  await dropOldPartials()
  subscribe(() => void sync())
  void sync()
  watchForWakeUps()
}

/** Only one tab holds the connections. When it closes, another takes over. */
export async function startConnections() {
  await ready
  if (!navigator.locks) return run()
  let inCharge = false
  setTimeout(() => {
    if (!inCharge) setNet({ ...getNet(), elsewhere: true })
  }, 800)
  void navigator.locks.request('satchel-net', async () => {
    inCharge = true
    await run()
    await new Promise(() => {}) // hold until this tab closes
  })
}
