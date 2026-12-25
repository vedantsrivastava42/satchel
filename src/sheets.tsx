import { Camera, Check, Download, ExternalLink, File as FileIcon, FolderPlus, FolderUp, Link2, NotebookPen, RotateCw, Send, Trash2 } from 'lucide-react'
import qrcode from 'qrcode-generator'
import { useEffect, useMemo, useRef, useState } from 'react'
import { addFiles, clearOutbox, descendants, forgetDevice, keepStorage, makeItem, moveItems, nextColor, patchItem, putItem, queueSend, removeItems, renameSelf, useSnap, type Picked } from './db'
import { hostPairing, joinPairing, newCode, readCode, retry, showCode, useNet } from './net'
import type { Device, Item } from './types'
import { FolderSelect, go, nameOf, openItem, say, saveOrShare, Sheet, useSendTo } from './ui'
import { cleanUrl, COLORS, formatDate, formatSize, isInstalled, isIOS, plural, titleFromUrl } from './util'

export type SheetState =
  | { type: 'add'; parentId: string | null }
  | { type: 'files'; parentId: string | null; picked: Picked[] }
  | { type: 'link'; parentId: string | null; url?: string; title?: string }
  | { type: 'folder'; parentId: string | null }
  | { type: 'edit'; id: string }
  | { type: 'move'; ids: string[] }
  | { type: 'send'; ids: string[] }
  | { type: 'delete'; ids: string[] }
  | { type: 'devices'; code?: string }
export type OpenSheet = (s: SheetState | null) => void

export async function sendTo(ids: string[], deviceIds: string[], online: (id: string) => boolean) {
  if (!deviceIds.length || !ids.length) return
  for (const d of deviceIds) {
    await queueSend(ids, d)
    retry(d)
  }
  const waiting = deviceIds.filter((d) => !online(d))
  say(waiting.length ? `Waiting for ${waiting.map(nameOf).join(' and ')}. It sends when Satchel is open there.` : `Sending to ${deviceIds.map(nameOf).join(' and ')}`)
}
export const useOnline = () => {
  const net = useNet()
  return (id: string) => !!net.links[id]?.online
}

// ---------- picking files ----------

const hidden = (p: string) => p.split('/').some((s) => s.startsWith('.') || s === '__MACOSX')
export function fromInput(files: FileList): Picked[] {
  return [...files]
    .map((file) => ({ file, rel: file.webkitRelativePath || file.name }))
    .filter((f) => !hidden(f.rel))
    .map(({ file, rel }) => ({ file, path: rel.split('/').slice(0, -1) }))
}
export async function fromDrop(dt: DataTransfer): Promise<Picked[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e)
  if (!entries.length) return fromInput(dt.files)
  const out: Picked[] = []
  const walk = async (e: FileSystemEntry, path: string[]): Promise<void> => {
    if (hidden(e.name)) return
    if (e.isFile) {
      const file = await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no))
      out.push({ file, path })
      return
    }
    const reader = (e as FileSystemDirectoryEntry).createReader()
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no))
      if (!batch.length) break
      for (const c of batch) await walk(c, [...path, e.name])
    }
  }
  for (const e of entries) await walk(e, [])
  return out
}

function AddSheet({ parentId, open }: { parentId: string | null; open: OpenSheet }) {
  const files = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const canFolder = 'webkitdirectory' in HTMLInputElement.prototype
  const picked = (l: FileList | null) => {
    const p = l ? fromInput(l) : []
    if (p.length) open({ type: 'files', parentId, picked: p })
    else say('Nothing to add there')
  }
  const inside = parentId !== null
  return (
    <Sheet title="Add" onClose={() => open(null)}>
      <div className="choices">
        <button onClick={() => files.current!.click()}><FileIcon /><span><b>Files</b>PDFs, documents, images, anything</span></button>
        {canFolder && <button onClick={() => folder.current!.click()}><FolderUp /><span><b>A whole folder</b>Keeps its sub-folders as they are</span></button>}
        <button onClick={() => open({ type: 'link', parentId })}><Link2 /><span><b>Link</b>A Claude document or any web page</span></button>
        <button onClick={() => void newNote(parentId, open)}><NotebookPen /><span><b>Note</b>Write or paste formatted text</span></button>
        <button onClick={() => open({ type: 'folder', parentId })}><FolderPlus /><span><b>{inside ? 'New folder' : 'New collection'}</b>{inside ? 'Inside this one' : 'A home for one topic'}</span></button>
      </div>
      <input ref={files} type="file" multiple hidden onChange={(e) => picked(e.target.files)} />
      <input ref={(el) => { folder.current = el; el?.setAttribute('webkitdirectory', '') }} type="file" multiple hidden onChange={(e) => picked(e.target.files)} />
    </Sheet>
  )
}

export async function newNote(parentId: string | null, open: OpenSheet, body = '', name = '') {
  const item = makeItem({ kind: 'note', parentId, name, body })
  await putItem(item)
  keepStorage()
  open(null)
  go(`/n/${item.id}`)
}

function FilesSheet({ parentId, picked, open }: { parentId: string | null; picked: Picked[]; open: OpenSheet }) {
  const [dest, setDest] = useState(parentId)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const online = useOnline()
  const { to, toggles, verb } = useSendTo()
  const total = picked.reduce((n, p) => n + p.file.size, 0)
  const single = picked.length === 1
  const save = async () => {
    setBusy(true)
    try {
      const ids = await addFiles(picked, dest, single ? note.trim() : '')
      open(null)
      if (to.length) await sendTo(ids, to, online)
      else say(`${plural(picked.length, 'file')} saved`)
      if (dest) go(`/f/${dest}`)
    } catch (e) {
      setBusy(false)
      say((e as Error).name === 'QuotaExceededError' ? 'Not enough space on this device' : `Could not save: ${(e as Error).message}`)
    }
  }
  return (
    <Sheet title={`Add ${single ? '1 file' : `${picked.length} files`}`} onClose={() => open(null)} footer={<button className="primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : verb}</button>}>
      <ul className="picked">
        {picked.slice(0, 5).map((p, i) => <li key={i}><span>{[...p.path, p.file.name].join(' / ')}</span><small>{formatSize(p.file.size)}</small></li>)}
        {picked.length > 5 && <li><span>and {picked.length - 5} more</span><small>{formatSize(total)} in all</small></li>}
      </ul>
      <label>Put in<FolderSelect value={dest} onChange={setDest} /></label>
      {single && <label>Description<textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What is this for? (optional)" /></label>}
      {toggles}
    </Sheet>
  )
}

function LinkSheet({ parentId, url: url0 = '', title: title0 = '', open }: { parentId: string | null; url?: string; title?: string; open: OpenSheet }) {
  const [url, setUrl] = useState(url0)
  const [title, setTitle] = useState(title0)
  const [note, setNote] = useState('')
  const [dest, setDest] = useState(parentId)
  const online = useOnline()
  const { to, toggles, verb } = useSendTo()
  const good = cleanUrl(url)
  const save = async () => {
    if (!good) return
    const item = makeItem({ kind: 'link', parentId: dest, name: title.trim() || titleFromUrl(good), url: good, note: note.trim() })
    await putItem(item)
    keepStorage()
    open(null)
    if (to.length) await sendTo([item.id], to, online)
    else say('Link saved')
  }
  return (
    <Sheet title="Add a link" onClose={() => open(null)} footer={<button className="primary" disabled={!good} onClick={() => void save()}>{verb}</button>}>
      <label>Link<input type="url" inputMode="url" data-focus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://claude.ai/…" />
        {url.trim() && !good && <em className="hint bad">This doesn't look like a web link</em>}
      </label>
      <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={good ? titleFromUrl(good) : 'Optional'} /></label>
      <label>Description<textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What is this for? (optional)" /></label>
      <label>Put in<FolderSelect value={dest} onChange={setDest} /></label>
      {toggles}
    </Sheet>
  )
}

function Colors({ value, onChange }: { value?: string; onChange: (c: string) => void }) {
  return (
    <fieldset className="colors">
      <legend>Colour</legend>
      {COLORS.map((c) => (
        <label key={c} className={`swatch ${c}`} title={c}>
          <input type="radio" name="color" aria-label={c} checked={value === c} onChange={() => onChange(c)} />
          {value === c && <Check size={18} aria-hidden />}
        </label>
      ))}
    </fieldset>
  )
}

function FolderSheet({ parentId, open }: { parentId: string | null; open: OpenSheet }) {
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [color, setColor] = useState<string>(nextColor)
  const top = parentId === null
  const save = async () => {
    const item = makeItem({ kind: 'folder', parentId, name: name.trim(), note: note.trim(), color: top ? color : undefined })
    await putItem(item)
    open(null)
    go(`/f/${item.id}`)
  }
  return (
    <Sheet title={top ? 'New collection' : 'New folder'} onClose={() => open(null)} footer={<button className="primary" disabled={!name.trim()} onClick={() => void save()}>Create</button>}>
      <label>Name<input data-focus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && void save()} placeholder={top ? 'Interview prep' : 'Week 1'} /></label>
      <label>Description<textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" /></label>
      {top && <Colors value={color} onChange={setColor} />}
    </Sheet>
  )
}

function EditSheet({ item, open }: { item: Item; open: OpenSheet }) {
  const [name, setName] = useState(item.name)
  const [note, setNote] = useState(item.note)
  const [url, setUrl] = useState(item.url ?? '')
  const [color, setColor] = useState(item.color)
  const [parent, setParent] = useState(item.parentId)
  const folder = item.kind === 'folder'
  const goodUrl = item.kind !== 'link' || !!cleanUrl(url)
  const save = async () => {
    await patchItem(item.id, { name: name.trim() || item.name, note: note.trim(), color, ...(item.kind === 'link' ? { url: cleanUrl(url)! } : {}) })
    if (parent !== item.parentId) await moveItems([item.id], parent)
    open(null)
  }
  const kind = folder ? (item.parentId ? 'folder' : 'collection') : item.kind
  return (
    <Sheet title={`Edit ${kind}`} onClose={() => open(null)} footer={<button className="primary" disabled={!goodUrl} onClick={() => void save()}>Save changes</button>}>
      <div className="quick">
        {!folder && <button onClick={() => (openItem(item), open(null))}><ExternalLink size={17} />Open</button>}
        <button onClick={() => open({ type: 'send', ids: [item.id] })}><Send size={17} />Send</button>
        {item.kind === 'file' && <button onClick={() => void saveOrShare(item)}><Download size={17} />Save or share</button>}
        <button className="danger" onClick={() => open({ type: 'delete', ids: [item.id] })}><Trash2 size={17} />Delete</button>
      </div>
      <label>Name<input value={name} maxLength={255} onChange={(e) => setName(e.target.value)} /></label>
      {item.kind === 'link' && <label>Link<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} /></label>}
      <label>Description<textarea rows={folder ? 6 : 4} value={note} onChange={(e) => setNote(e.target.value)} placeholder={folder ? 'Notes about this collection. Headings, lists and **bold** work.' : 'What is this for?'} /></label>
      <label>Kept in<FolderSelect value={parent} onChange={setParent} without={folder ? [item.id] : undefined} /></label>
      {folder && parent === null && <Colors value={color} onChange={setColor} />}
      <p className="facts">
        {item.kind === 'file' && `${formatSize(item.size)}. `}Added {formatDate(item.createdAt)}{item.from && ` from ${item.from}`}.
        {Object.entries(item.sentTo ?? {}).map(([d, at]) => ` ${at >= item.updatedAt ? 'On' : 'Older version on'} ${nameOf(d)}.`)}
      </p>
    </Sheet>
  )
}

function MoveSheet({ ids, open }: { ids: string[]; open: OpenSheet }) {
  const [dest, setDest] = useState<string | null>(null)
  return (
    <Sheet title={`Move ${plural(ids.length, 'item')}`} onClose={() => open(null)} footer={<button className="primary" onClick={() => void moveItems(ids, dest).then(() => (open(null), say('Moved')))}>Move here</button>}>
      <label>Move to<FolderSelect value={dest} onChange={setDest} without={ids} /></label>
    </Sheet>
  )
}

function SendSheet({ ids, open }: { ids: string[]; open: OpenSheet }) {
  const { devices } = useSnap()
  const online = useOnline()
  const one = devices.length === 1
  const fired = useRef(false)
  useEffect(() => {
    if (!one || fired.current) return
    fired.current = true
    void sendTo(ids, [devices[0].id], online).then(() => open(null))
  })
  if (one) return null
  if (!devices.length) return <DevicesSheet open={open} />
  return (
    <Sheet title="Send to" onClose={() => open(null)}>
      <div className="choices">
        {devices.map((d) => (
          <button key={d.id} onClick={() => void sendTo(ids, [d.id], online).then(() => open(null))}>
            <i className={`dot ${online(d.id) ? 'on' : ''}`} /><span><b>{d.name}</b>{online(d.id) ? 'Connected' : 'Sends when Satchel is open there'}</span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}

function DeleteSheet({ ids, open }: { ids: string[]; open: OpenSheet }) {
  const snap = useSnap()
  const items = ids.map((i) => snap.items.get(i)).filter((i): i is Item => !!i)
  const inside = ids.reduce((n, id) => n + descendants(id).length, 0)
  const run = async () => {
    await removeItems(ids)
    open(null)
    if (ids.some((id) => location.hash.endsWith(id))) go(items[0]?.parentId ? `/f/${items[0].parentId}` : '/')
    say('Deleted')
  }
  return (
    <Sheet title={items.length === 1 ? `Delete “${items[0].name || 'Untitled'}”?` : `Delete ${items.length} items?`} onClose={() => open(null)}
      footer={<><button onClick={() => open(null)}>Keep</button><button className="primary destructive" onClick={() => void run()}>Delete</button></>}>
      <p>{inside > 0 && `This also deletes ${plural(inside, 'item')} inside. `}It is removed from this device only and can't be undone.</p>
    </Sheet>
  )
}

// ---------- devices and pairing ----------

function Qr({ text }: { text: string }) {
  const { d, n } = useMemo(() => {
    const q = qrcode(0, 'M')
    q.addData(text)
    q.make()
    const n = q.getModuleCount()
    let d = ''
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
    return { d, n }
  }, [text])
  return <svg className="qr" viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label="Pairing QR code" shapeRendering="crispEdges"><path d={d} /></svg>
}

function Scanner({ onCode }: { onCode: (c: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const cb = useRef(onCode)
  cb.current = onCode
  useEffect(() => {
    let live = true
    let stream: MediaStream | undefined
    void (async () => {
      try {
        const [s, { default: jsQR }] = await Promise.all([navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }), import('jsqr')])
        stream = s
        if (!live) return s.getTracks().forEach((t) => t.stop())
        const v = video.current!
        v.srcObject = s
        await v.play()
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        while (live) {
          const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight, 1))
          canvas.width = Math.round(v.videoWidth * k)
          canvas.height = Math.round(v.videoHeight * k)
          if (canvas.width && canvas.height) {
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
            const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
            const code = hit && readCode(hit.data)
            if (code) return cb.current(code)
          }
          await new Promise((r) => setTimeout(r, 150))
        }
      } catch (e) {
        if (live) setError((e as Error).name === 'NotAllowedError' ? 'Camera access is off. Type the code instead.' : 'The camera could not start. Type the code instead.')
      }
    })()
    return () => {
      live = false
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])
  return error ? <p className="hint bad">{error}</p> : <video ref={video} className="scanner" muted playsInline />
}

function Pairing({ initial, onDone }: { initial?: string; onDone: (d: Device) => void }) {
  const [mode, setMode] = useState<'show' | 'enter'>(initial || matchMedia('(pointer: coarse)').matches ? 'enter' : 'show')
  const [code] = useState(newCode)
  const [typed, setTyped] = useState(initial ? showCode(initial) : '')
  const [scan, setScan] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const stop = useRef<AbortController | null>(null)
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => (mode === 'show' ? hostPairing(code, (d) => done.current(d)) : undefined), [mode, code])
  useEffect(() => () => stop.current?.abort(), [])

  const connect = async (raw: string) => {
    const c = readCode(raw)
    if (!c || busy) return
    if (c === code) return setError('That is this device\'s own code. Enter the one shown on the other device.')
    setBusy(true)
    setError('')
    stop.current = new AbortController()
    try {
      done.current(await joinPairing(c, stop.current.signal))
    } catch (e) {
      if (!stop.current.signal.aborted) setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pairing">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={mode === 'show'} onClick={() => setMode('show')}>Show a code</button>
        <button role="tab" aria-selected={mode === 'enter'} onClick={() => setMode('enter')}>Enter a code</button>
      </div>
      {mode === 'show' ? (
        <div className="show-code">
          <Qr text={`${location.origin}/#pair=${code}`} />
          <p className="code">{showCode(code)}</p>
          <p>On the other device, open Satchel and tap <b>Connect a device</b>, then scan this or type the code. Keep this open until it connects. Each code works once.</p>
        </div>
      ) : (
        <div className="enter-code">
          {isIOS && !isInstalled() && <p className="notice">Add Satchel to your Home Screen first and pair from there. iPhone keeps the installed app's files separate from Safari's.</p>}
          {scan ? <Scanner onCode={(c) => (setScan(false), setTyped(showCode(c)), void connect(c))} /> : <button onClick={() => setScan(true)} disabled={busy}><Camera size={18} />Scan the QR code</button>}
          <label>Or type the code
            <input className="code-input" value={typed} autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX" onChange={(e) => (setTyped(e.target.value), setError(''))} onKeyDown={(e) => e.key === 'Enter' && void connect(typed)} />
          </label>
          {error && <p className="hint bad" role="alert">{error}</p>}
          <button className="primary" disabled={!readCode(typed) || busy} onClick={() => void connect(typed)}>{busy ? 'Connecting…' : 'Connect'}</button>
        </div>
      )}
    </div>
  )
}

function DevicesSheet({ open, code }: { open: OpenSheet; code?: string }) {
  const { devices, self, outbox } = useSnap()
  const net = useNet()
  const [pairing, setPairing] = useState(!!code || !devices.length)
  const [name, setName] = useState(self.name)
  const [forget, setForget] = useState<string | null>(null)
  return (
    <Sheet title="Devices" onClose={() => open(null)}>
      <label>This device<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onBlur={() => void renameSelf(name)} /></label>
      {net.elsewhere && <p className="notice">Satchel is open in another tab or window, and that one is handling transfers.</p>}
      {devices.length > 0 && (
        <ul className="devices">
          {devices.map((d) => {
            const l = net.links[d.id]
            const waiting = outbox.filter((o) => o.deviceId === d.id).length
            return (
              <li key={d.id}>
                <i className={`dot ${l?.online ? 'on' : ''}`} />
                <div>
                  <b>{d.name}</b>
                  <small>{l?.online ? 'Connected' : net.elsewhere ? 'See the other tab' : d.lastSeen ? `Last connected ${formatDate(d.lastSeen)}` : 'Not connected yet'}{waiting > 0 && `, ${waiting} waiting to send`}</small>
                  {l?.error && <small className="bad">{l.error}</small>}
                  {waiting > 0 && <span className="row-actions">{l?.error && <button onClick={() => retry(d.id)}><RotateCw size={15} />Try again</button>}<button onClick={() => void clearOutbox(d.id)}>Cancel sending</button></span>}
                </div>
                {forget === d.id
                  ? <button className="danger" onClick={() => void forgetDevice(d.id).then(() => (setForget(null), say(`${d.name} removed`)))}>Remove for good</button>
                  : <button onClick={() => setForget(d.id)}>Remove</button>}
              </li>
            )
          })}
        </ul>
      )}
      {pairing
        ? <Pairing initial={code} onDone={(d) => (setPairing(false), say(`Connected to ${d.name}`))} />
        : <button onClick={() => setPairing(true)}>Connect another device</button>}
      <p className="facts">Files go straight between your devices, encrypted. Nothing is stored online, so both need Satchel open while sending. A connected device can send you things but can't see what you have.</p>
    </Sheet>
  )
}

export function Sheets({ sheet, open }: { sheet: SheetState | null; open: OpenSheet }) {
  const snap = useSnap()
  if (!sheet) return null
  switch (sheet.type) {
    case 'add': return <AddSheet {...sheet} open={open} />
    case 'files': return <FilesSheet {...sheet} open={open} />
    case 'link': return <LinkSheet {...sheet} open={open} />
    case 'folder': return <FolderSheet {...sheet} open={open} />
    case 'move': return <MoveSheet {...sheet} open={open} />
    case 'send': return <SendSheet {...sheet} open={open} />
    case 'delete': return <DeleteSheet {...sheet} open={open} />
    case 'devices': return <DevicesSheet {...sheet} open={open} />
    case 'edit': {
      const item = snap.items.get(sheet.id)
      return item ? <EditSheet key={item.id} item={item} open={open} /> : null
    }
  }
}
