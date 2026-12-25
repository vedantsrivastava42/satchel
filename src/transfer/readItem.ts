import { COLORS } from '../data/items'
import { cleanUrl } from '../lib/url'
import type { Item, Kind } from '../types'

const KINDS: Kind[] = ['folder', 'file', 'link', 'note']

export const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)

/** Rebuild an item from the wire field by field, so nothing unexpected is stored. */
export function readItem(raw: unknown): Item {
  const r = (raw ?? {}) as Record<string, unknown>
  const id = str(r.id, 64)
  const kind = r.kind as Kind
  if (!/^[\w-]{8,64}$/.test(id) || !KINDS.includes(kind)) throw new Error('Unreadable item')
  const item: Item = {
    id,
    kind,
    parentId: null,
    name: str(r.name, 255).replace(/[/\\\0]/g, '-') || 'Untitled',
    note: str(r.note, 20_000),
    createdAt: num(r.createdAt),
    updatedAt: num(r.updatedAt),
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
