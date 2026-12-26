import { joinRoom } from 'trystero'
import { saveDevice } from '../data/devices'
import { keepStorage } from '../data/items'
import { getSnap } from '../data/store'
import { hex } from '../lib/hash'
import type { Device } from '../types'
import { str } from './readItem'
import { APP_ID, BLOCKED, roomName } from './room'

/** No look-alikes such as 0 and O. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'

export function newCode() {
  let code = ''
  while (code.length < 12) {
    const byte = crypto.getRandomValues(new Uint8Array(1))[0]
    if (byte < 240) code += ALPHABET[byte % 30] // 240 up would favour some letters
  }
  return code
}

export const showCode = (code: string) => code.replace(/(.{4})(?=.)/g, '$1-')

/** Accepts a typed code, with or without dashes, or the QR's link. */
export function readCode(raw: string) {
  const code = (/#pair=([\w-]+)/.exec(raw)?.[1] ?? raw).toUpperCase().replace(/[^A-Z0-9]/g, '')
  return code.length === 12 && [...code].every((c) => ALPHABET.includes(c)) ? code : null
}

type Hello = { id: string; name: string; secret?: string }

function readHello(raw: Hello): Hello {
  if (!/^[\w-]{8,64}$/.test(raw?.id ?? '') || raw.id === getSnap().self.id)
    throw new Error('That code belongs to this device')
  return { id: raw.id, name: str(raw.name, 40) || 'Device', secret: raw.secret }
}

async function pairRoom(code: string) {
  const room = joinRoom({ appId: APP_ID, password: code }, await roomName('p', code))
  return { room, hello: room.makeAction<Hello, Hello>('hello', { kind: 'request' }) }
}

/** Wait for a device to use the code. It works once. */
export function hostPairing(code: string, onPaired: (device: Device) => void) {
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
      let reason = 'No device answered. Keep the code open on the other device and try again.'
      const timer = setTimeout(() => reject(new Error(reason)), 35_000)
      room.onError((e) => {
        if (e.code === 'peer-connect-failed') reason = BLOCKED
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
