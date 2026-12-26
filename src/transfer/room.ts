/**
 * Paired devices share a random secret that names their private room.
 * There is no "list" or "fetch" message: a device can send you things, never ask for yours.
 */
import type { MessageAction, RequestAction, Room } from 'trystero'
import { hex } from '../lib/hash'
import type { Device } from '../types'

export const APP_ID = 'satchel-v1'

/** Bytes per message. */
export const CHUNK = 256 * 1024

/** Chunks in flight at once. */
export const WINDOW = 8

export async function roomName(prefix: string, secret: string) {
  const text = new TextEncoder().encode(`satchel:${prefix}:${secret}`)
  return prefix + hex(await crypto.subtle.digest('SHA-256', text)).slice(0, 40)
}

export const BLOCKED =
  "The devices found each other, but this network blocks a direct connection. Put both on the same Wi-Fi or on your phone's hotspot."

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export const chunkCount = (size = 0) => Math.ceil(size / CHUNK)

export type Offer = { item: unknown; path: unknown[] }

export type OfferReply = { need: boolean; from: number }

/** An open connection to a paired device. */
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
