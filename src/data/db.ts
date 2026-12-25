import { type DBSchema, openDB } from 'idb'
import type { Device, Item, Outgoing, Partial_ } from '../types'

interface Schema extends DBSchema {
  items: { key: string; value: Item }
  blobs: { key: string; value: Blob }
  chunks: { key: [string, number]; value: Blob }
  partials: { key: string; value: Partial_ }
  devices: { key: string; value: Device }
  outbox: { key: string; value: Outgoing }
  kv: { key: string; value: unknown }
}

// public/sw.js reads `items` and `blobs` from this database to open files.
export const dbPromise = openDB<Schema>('satchel', 1, {
  upgrade(db) {
    db.createObjectStore('items', { keyPath: 'id' })
    db.createObjectStore('blobs')
    db.createObjectStore('chunks')
    db.createObjectStore('partials', { keyPath: 'id' })
    db.createObjectStore('devices', { keyPath: 'id' })
    db.createObjectStore('outbox', { keyPath: 'key' })
    db.createObjectStore('kv')
  },
})
