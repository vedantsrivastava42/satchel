import { joinRoom } from 'trystero'
import { saveDevice } from '../data/devices'
import { hex } from '../data/hash'
import { keepStorage } from '../data/items'
import { getSnap } from '../data/store'
import { str } from './readItem'
import { APP_ID, BLOCKED, roomName } from './room'
import type { Device } from '../types'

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
  if (!/^[\w-]{8,64}$/.test(h?.id ?? '') || h.id === getSnap().self.id)
    throw new Error('That code belongs to this device')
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
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(new Error('Cancelled'))
      })
      room.onPeerJoin(async ({ peerId }) => {
        try {
          const { self } = getSnap()
          const them = readHello(
            await hello.request({ id: self.id, name: self.name }, { target: peerId, timeoutMs: 15_000 }),
          )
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
