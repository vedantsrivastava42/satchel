import type { MessageAction, RequestAction, Room } from 'trystero'
import { hex } from '../data/hash'
import type { Device } from '../types'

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

export const APP_ID = 'satchel-v1'

export const CHUNK = 256 * 1024

export const WINDOW = 8

export const roomName = async (prefix: string, secret: string) =>
  prefix +
  hex(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`satchel:${prefix}:${secret}`)),
    ),
  ).slice(0, 40)

export const BLOCKED =
  "The devices found each other, but this network blocks a direct connection. Put both on the same Wi-Fi or on your phone's hotspot."

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export const chunkCount = (size = 0) => Math.ceil(size / CHUNK)

export type Offer = { item: unknown; path: unknown[] }

export type OfferReply = { need: boolean; from: number }

export type Link = {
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
