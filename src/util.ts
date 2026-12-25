import type { Item } from './types'

export const COLORS = ['marigold', 'coral', 'sage', 'sky', 'lilac', 'mint', 'sand'] as const

export const newId = () => crypto.randomUUID()

export const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
export const isAndroid = /Android/.test(navigator.userAgent)
export const isPhone = isIOS || isAndroid
export const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export function guessDeviceName() {
  const ua = navigator.userAgent
  if (/iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad'
  if (/iPhone/.test(ua)) return 'iPhone'
  if (isAndroid) return 'Android phone'
  if (/Mac/.test(ua)) return 'MacBook'
  if (/Windows/.test(ua)) return 'Windows laptop'
  return 'Laptop'
}

export function formatSize(n = 0) {
  if (n < 1000) return `${n} B`
  if (n < 1e6) return `${Math.round(n / 1e3)} KB`
  if (n < 1e9) return `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`
  return `${(n / 1e9).toFixed(1)} GB`
}

export function formatDate(t: number) {
  const d = new Date(t)
  const now = new Date()
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })
}

export const extOf = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? '').toLowerCase()

const EXT_MIME: Record<string, string> = {
  pdf: 'application/pdf', md: 'text/plain', txt: 'text/plain', csv: 'text/csv', json: 'application/json',
  html: 'text/html', htm: 'text/html', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', heic: 'image/heic', mp4: 'video/mp4', mp3: 'audio/mpeg',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}
export const mimeFor = (name: string, given?: string) => given || EXT_MIME[extOf(name)] || 'application/octet-stream'

/** Types a browser can show by itself. Everything else goes to the device's own apps. */
export const canPreview = (mime = '') =>
  mime === 'application/pdf' || mime === 'application/json' || /^(image|text|audio|video)\//.test(mime)

/** Only http(s) links are ever stored, so a link can never run code inside the app. */
export function cleanUrl(raw: string): string | null {
  const s = raw.trim()
  if (!s || /\s/.test(s)) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`)
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : null
  } catch {
    return null
  }
}

export const hostOf = (url = '') => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export function titleFromUrl(url: string) {
  const host = hostOf(url)
  if (host === 'claude.ai') return 'Claude document'
  if (host === 'docs.google.com') return 'Google document'
  const last = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() ?? '').replace(/[-_]+/g, ' ')
  return last && last.length > 3 && last.length < 80 && !/^[0-9a-f ]{16,}$/i.test(last) ? `${last} (${host})` : host
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export const SORTS = { activity: 'Recent activity', name: 'Name, A to Z', nameDesc: 'Name, Z to A', added: 'Newest added' } as const
export type Sort = keyof typeof SORTS

/** Folders always come before files; within each, the chosen order. */
export function sorter(sort: Sort, activity: Map<string, number>) {
  const name = (a: Item, b: Item) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  const by: Record<Sort, (a: Item, b: Item) => number> = {
    activity: (a, b) => (activity.get(b.id) ?? 0) - (activity.get(a.id) ?? 0),
    name,
    nameDesc: (a, b) => name(b, a),
    added: (a, b) => b.createdAt - a.createdAt,
  }
  return (a: Item, b: Item) => Number(b.kind === 'folder') - Number(a.kind === 'folder') || by[sort](a, b) || name(a, b)
}
