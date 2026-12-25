import DOMPurify from 'dompurify'
import { ArrowDownUp, X } from 'lucide-react'
import { marked } from 'marked'
import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { getFile, getSnap, patchItem, useSnap } from './db'
import type { Item } from './types'
import { canPreview, extOf, hostOf, isIOS, SORTS, sorter, type Sort } from './util'

// ---------- route: #/f/<folder id> or #/n/<note id>, so the phone's back button works ----------

const onHash = (f: () => void) => (addEventListener('hashchange', f), () => removeEventListener('hashchange', f))
export const useHash = () => useSyncExternalStore(onHash, () => location.hash)
export const go = (to: string) => void (location.hash = to)

// ---------- short messages ----------

type Toast = { text: string; action?: { label: string; run: () => void } }
let toast: (Toast & { n: number }) | null = null
let toastN = 0
const toastSubs = new Set<() => void>()
export function say(text: string, action?: Toast['action']) {
  const n = ++toastN
  toast = { text, action, n }
  for (const f of toastSubs) f()
  setTimeout(() => {
    if (toast?.n !== n) return
    toast = null
    for (const f of toastSubs) f()
  }, action ? 7000 : 4000)
}
export function Toaster() {
  const t = useSyncExternalStore((f) => (toastSubs.add(f), () => void toastSubs.delete(f)), () => toast)
  const box = useRef<HTMLDivElement>(null)
  // A popover sits above open sheets; re-opening it moves it back to the front
  useEffect(() => {
    box.current?.hidePopover()
    if (t) box.current?.showPopover()
  }, [t])
  return (
    <div className="toaster" role="status" ref={box} popover="manual">
      {t && (
        <div className="toast" key={t.n}>
          <span>{t.text}</span>
          {t.action && <button onClick={t.action.run}>{t.action.label}</button>}
        </div>
      )}
    </div>
  )
}

// ---------- sheet: slides up on a phone, centred on a laptop ----------

export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    ;(d.querySelector<HTMLElement>('[data-focus]') ?? d.querySelector<HTMLElement>('.sheet-in'))?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(e) => {
        if (e.target !== ref.current) return // a file picker's cancel bubbles up to here
        e.preventDefault()
        onClose()
      }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-in" tabIndex={-1}>
        <header>
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </dialog>
  )
}

// ---------- formatted text ----------

DOMPurify.addHook('afterSanitizeAttributes', (n) => {
  if (n.tagName === 'A') {
    n.setAttribute('target', '_blank')
    n.setAttribute('rel', 'noopener noreferrer')
  }
})
export function Formatted({ text }: { text: string }) {
  const html = useMemo(
    () =>
      DOMPurify.sanitize(marked.parse(text, { gfm: true, breaks: true, async: false }), {
        FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'iframe'],
        FORBID_ATTR: ['style', 'class', 'id'],
      }),
    [text],
  )
  return <div className="formatted" dangerouslySetInnerHTML={{ __html: html }} />
}
/** One plain line for lists: the same text without its formatting marks. */
export const plain = (t = '') =>
  t.replace(/<[^>]*>/g, ' ').replace(/^[\s|:-]+$/gm, '').replace(/\s*\|\s*/g, ' ').replace(/^\s*(#{1,6}|[-*+]|\d+\.|>)\s+(\[[ x]\]\s*)?/gim, '').replace(/[*_`~]{1,3}/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim().slice(0, 240)

// ---------- opening and sharing ----------

export async function saveOrShare(item: Item) {
  const file = await getFile(item)
  if (!file) return say('This file is missing on this device')
  if (navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = item.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

export function openItem(item: Item) {
  if (item.kind === 'folder') return go(`/f/${item.id}`)
  void patchItem(item.id, { fresh: false, activeAt: Date.now() }, false)
  if (item.kind === 'note') return go(`/n/${item.id}`)
  if (item.kind === 'link') return void window.open(item.url, '_blank', 'noopener,noreferrer')
  // The service worker serves the saved file at this address, and the device's own viewer shows it.
  if (navigator.serviceWorker?.controller && (canPreview(item.mime) || !isIOS))
    return void window.open(`/open/${item.id}/${encodeURIComponent(item.name)}`, '_blank')
  void saveOrShare(item)
}

// ---------- sorting: one choice for the whole app, remembered on this device ----------

const saved = localStorage.getItem('sort') as Sort | null
let sort: Sort = saved && saved in SORTS ? saved : 'activity'
const sortSubs = new Set<() => void>()
export function useSort() {
  const { activity } = useSnap()
  const now = useSyncExternalStore((f) => (sortSubs.add(f), () => void sortSubs.delete(f)), () => sort)
  return useMemo(() => sorter(now, activity), [now, activity])
}
export function SortSelect() {
  useSort()
  return (
    <label className="sort">
      <ArrowDownUp size={16} aria-hidden />
      <select aria-label="Sort by" value={sort} onChange={(e) => {
        sort = e.target.value as Sort
        localStorage.setItem('sort', sort)
        for (const f of sortSubs) f()
      }}>
        {Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
      </select>
    </label>
  )
}

// ---------- small pieces ----------

const TONE: Record<string, string> = {
  pdf: 'red', doc: 'blue', docx: 'blue', txt: 'grey', md: 'grey', xls: 'green', xlsx: 'green', csv: 'green',
  ppt: 'orange', pptx: 'orange', png: 'purple', jpg: 'purple', jpeg: 'purple', webp: 'purple', heic: 'purple', html: 'orange',
}
export function Badge({ item }: { item: Item }) {
  if (item.kind === 'folder') return <span className={`badge mini-folder ${item.color ?? 'plain'}`} aria-hidden />
  const label = item.kind === 'link' ? (hostOf(item.url)[0] ?? '?').toUpperCase() : item.kind === 'note' ? 'Note' : (extOf(item.name) || 'file').slice(0, 4).toUpperCase()
  const tone = item.kind === 'link' ? 'link' : item.kind === 'note' ? 'note' : TONE[extOf(item.name)] ?? 'grey'
  return <span className={`badge tone-${tone}`} aria-hidden>{label}</span>
}

/** Every folder as an indented list, for "where should this go?". */
export function FolderSelect({ value, onChange, without }: { value: string | null; onChange: (id: string | null) => void; without?: string[] }) {
  const snap = useSnap()
  const rows: { id: string; label: string }[] = []
  const walk = (pid: string | null, depth: number) => {
    const kids = (snap.children.get(pid) ?? []).filter((i) => i.kind === 'folder' && !without?.includes(i.id))
    for (const f of kids.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      rows.push({ id: f.id, label: `${'\u2003'.repeat(depth)}${f.name}` })
      walk(f.id, depth + 1)
    }
  }
  walk(null, 0)
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">No collection</option>
      {rows.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
    </select>
  )
}

/** Which paired devices to send to. Remembers the last choice on this device. */
export function useSendTo() {
  const { devices } = useSnap()
  const [off, setOff] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('send-off') ?? '[]')
    } catch {
      return []
    }
  })
  const on = devices.filter((d) => !off.includes(d.id))
  const toggles = devices.length > 0 && (
    <fieldset className="toggles">
      <legend>Send a copy to</legend>
      {devices.map((d) => (
        <label key={d.id} className="toggle">
          <input
            type="checkbox"
            checked={!off.includes(d.id)}
            onChange={(e) => {
              const next = e.target.checked ? off.filter((x) => x !== d.id) : [...off, d.id]
              setOff(next)
              localStorage.setItem('send-off', JSON.stringify(next))
            }}
          />
          <span>{d.name}</span>
        </label>
      ))}
    </fieldset>
  )
  return { to: on.map((d) => d.id), toggles, verb: on.length ? 'Save and send' : 'Save' }
}

export const nameOf = (id: string) => getSnap().devices.find((d) => d.id === id)?.name ?? 'device'
