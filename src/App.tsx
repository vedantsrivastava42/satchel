import { ArrowLeft, FolderSync, CheckCheck, Clock, Ellipsis, Laptop, ListChecks, Plus, Search, Send, Smartphone, Trash2, FolderInput, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { descendants, getSnap, moveItems, patchItem, pathOf, removeItems, useSnap } from './db'
import { canLink, checkAllSources, checkSource, sourceFor, type Check } from './folders'
import { onArrival, readCode, useNet } from './net'
import { fromDrop, fromInput, handleFromDrop, newNote, reportCheck, sendTo, Sheets, useOnline, type OpenSheet, type SheetState } from './sheets'
import type { Item } from './types'
import { Badge, Formatted, FolderSelect, go, openItem, plain, say, SortSelect, Toaster, useHash, useSort } from './ui'
import { cleanUrl, formatDate, formatSize, hostOf, isInstalled, isIOS, plural } from './util'

type InstallEvent = Event & { prompt: () => Promise<unknown> }
let installEvent: InstallEvent | null = null
const installSubs = new Set<() => void>()
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installEvent = e as InstallEvent
  for (const f of installSubs) f()
})

export function App() {
  const snap = useSnap()
  const hash = useHash()
  const [sheet, open] = useState<SheetState | null>(null)
  const [query, setQuery] = useState('')
  const [, , kind, id] = /^#\/((\w)\/([\w-]+))?/.exec(hash) ?? []
  const current = id ? snap.items.get(id) : undefined
  const folder = kind === 'f' && current?.kind === 'folder' ? current : undefined
  const note = kind === 'n' && current?.kind === 'note' ? current : undefined
  const parentId = folder?.id ?? note?.parentId ?? null

  useEffect(() => setQuery(''), [hash])
  useEffect(() => void scrollTo(0, 0), [id])

  // A pairing link, or something shared from another Android app
  useEffect(() => {
    if (!snap.ready) return
    const code = readCode(location.hash.startsWith('#pair=') ? location.hash : '')
    if (code) {
      history.replaceState(null, '', '/')
      open({ type: 'devices', code })
    }
    if (new URLSearchParams(location.search).has('shared')) {
      history.replaceState(null, '', '/')
      void takeShared(open)
    }
  }, [snap.ready, hash])

  // Arrivals come one by one; report them together
  useEffect(() => {
    let batch: Item[] = []
    let timer = 0
    return onArrival(({ device, item }) => {
      batch.push(item)
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        const first = getSnap().items.get(batch[0].id)
        const text = batch.length === 1 ? `“${batch[0].name || 'Untitled note'}” arrived from ${device}` : `${plural(batch.length, 'item')} arrived from ${device}`
        say(text, { label: 'Show', run: () => go(first?.parentId ? `/f/${first.parentId}` : '/') })
        batch = []
      }, 1200)
    })
  }, [])

  // Linked folders: look for new files on opening the app and on coming back to it
  useEffect(() => {
    if (!snap.ready) return
    const look = () => {
      if (!document.hidden && getSnap().sources.size)
        void checkAllSources().then((n) => n && say(`${plural(n, 'file')} came in from your linked folders`))
    }
    look()
    document.addEventListener('visibilitychange', look)
    addEventListener('focus', look)
    return () => {
      document.removeEventListener('visibilitychange', look)
      removeEventListener('focus', look)
    }
  }, [snap.ready])

  const dragging = useDropAndPaste(parentId, open)

  if (!snap.ready) return null
  return (
    <div className="app">
      <Sidebar active={parentId} open={open} />
      <main>
        <TransferBar />
        {note ? <NoteEditor key={note.id} note={note} open={open} />
          : query ? <Results query={query} setQuery={setQuery} open={open} />
          : folder ? <FolderView key={folder.id} folder={folder} open={open} />
          : <Home open={open} setQuery={setQuery} />}
      </main>
      {!note && <button className="fab" onClick={() => open({ type: 'add', parentId })}><Plus size={22} />Add</button>}
      <Sheets sheet={sheet} open={open} />
      {dragging && <div className="dropzone"><p>Drop to add{folder ? ` to ${folder.name}` : ''}</p></div>}
      <Toaster />
    </div>
  )
}

async function takeShared(open: OpenSheet) {
  const cache = await caches.open('satchel-shared')
  const files: File[] = []
  let text = { title: '', text: '', url: '' }
  for (const req of await cache.keys()) {
    const res = (await cache.match(req))!
    if (req.url.endsWith('/text')) text = await res.json()
    else files.push(new File([await res.blob()], decodeURIComponent(res.headers.get('x-name') ?? 'Shared file'), { type: res.headers.get('content-type') ?? '' }))
    await cache.delete(req)
  }
  const url = cleanUrl(text.url) ?? cleanUrl(/https?:\/\/\S+/.exec(text.text)?.[0] ?? '')
  if (files.length) open({ type: 'files', parentId: null, picked: files.map((file) => ({ file, path: [] })) })
  else if (url) open({ type: 'link', parentId: null, url, title: text.title })
  else if (text.text) void newNote(null, open, text.text, text.title)
}

function useDropAndPaste(parentId: string | null, open: OpenSheet) {
  const [dragging, setDragging] = useState(false)
  const parent = useRef(parentId)
  parent.current = parentId
  useEffect(() => {
    let depth = 0
    const has = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].some((t) => t === 'Files' || t === 'text/uri-list')
    const enter = (e: DragEvent) => has(e) && (depth++, setDragging(true))
    const leave = (e: DragEvent) => has(e) && --depth <= 0 && ((depth = 0), setDragging(false))
    const over = (e: DragEvent) => has(e) && e.preventDefault()
    const drop = async (e: DragEvent) => {
      if (!has(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      const link = cleanUrl(e.dataTransfer!.getData('text/uri-list').split('\n')[0] ?? '')
      const [picked, handle] = await Promise.all([fromDrop(e.dataTransfer!), handleFromDrop(e.dataTransfer!)])
      if (picked.length) open({ type: 'files', parentId: parent.current, picked, handle })
      else if (link) open({ type: 'link', parentId: parent.current, url: link })
      else say('That folder is empty')
    }
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, dialog')) return
      const files = e.clipboardData?.files
      const url = cleanUrl(e.clipboardData?.getData('text') ?? '')
      if (files?.length) open({ type: 'files', parentId: parent.current, picked: fromInput(files) })
      else if (url) open({ type: 'link', parentId: parent.current, url })
    }
    addEventListener('dragenter', enter)
    addEventListener('dragleave', leave)
    addEventListener('dragover', over)
    addEventListener('drop', drop)
    addEventListener('paste', paste)
    return () => {
      removeEventListener('dragenter', enter)
      removeEventListener('dragleave', leave)
      removeEventListener('dragover', over)
      removeEventListener('drop', drop)
      removeEventListener('paste', paste)
    }
  }, [open])
  return dragging
}

// ---------- chrome ----------

function DeviceButton({ open }: { open: OpenSheet }) {
  const { devices } = useSnap()
  const online = useOnline()
  const live = devices.filter((d) => online(d.id))
  const Icon = matchMedia('(pointer: coarse)').matches ? Laptop : Smartphone
  return (
    <button className="device-button" onClick={() => open({ type: 'devices' })}>
      {devices.length ? <i className={`dot ${live.length ? 'on' : ''}`} /> : <Icon size={17} />}
      <span>{live.length ? live.map((d) => d.name).join(', ') : devices.length ? 'Not connected' : 'Connect a device'}</span>
    </button>
  )
}

function Sidebar({ active, open }: { active: string | null; open: OpenSheet }) {
  const snap = useSnap()
  const order = useSort()
  const tops = (snap.children.get(null) ?? []).filter((i) => i.kind === 'folder').sort(order)
  const root = pathOf(active)[0]?.id
  return (
    <aside>
      <a className="brand" href="#/"><img src="/icon-192.png" alt="" width={28} height={28} />Satchel</a>
      <button className="primary" onClick={() => open({ type: 'add', parentId: active })}><Plus size={18} />Add</button>
      <nav aria-label="Collections">
        <a href="#/" aria-current={!active ? 'page' : undefined}>Everything</a>
        {tops.map((t) => <a key={t.id} href={`#/f/${t.id}`} aria-current={root === t.id ? 'page' : undefined}><span className={`mini-folder ${t.color ?? 'plain'}`} />{t.name}</a>)}
        <button onClick={() => open({ type: 'folder', parentId: null })}><Plus size={16} />New collection</button>
      </nav>
      <DeviceButton open={open} />
    </aside>
  )
}

function TransferBar() {
  const { links } = useNet()
  const { outbox } = useSnap()
  const rows = Object.entries(links).flatMap(([id, l]) => [
    ...(l.sending ? [{ key: `${id}s`, p: l.sending, text: `Sending ${l.sending.name || 'note'}`, left: outbox.filter((o) => o.deviceId === id).length }] : []),
    ...(l.receiving ? [{ key: `${id}r`, p: l.receiving, text: `Receiving ${l.receiving.name}`, left: 0 }] : []),
  ])
  return (
    <>
      {rows.map(({ key, p, text, left }) => (
        <div className="transfer" key={key}>
          <span>{text}</span>
          <small>{p.total ? `${Math.floor((p.done / p.total) * 100)}%` : ''}{left > 1 ? ` · ${left} left` : ''}</small>
          <progress max={p.total || 1} value={p.done} />
        </div>
      ))}
    </>
  )
}

function InstallHint() {
  const [, tick] = useState(0)
  const [gone, setGone] = useState(() => localStorage.getItem('install-hint') === 'off')
  useEffect(() => {
    const f = () => tick((n) => n + 1)
    installSubs.add(f)
    return () => void installSubs.delete(f)
  }, [])
  if (gone || isInstalled() || (!installEvent && !isIOS)) return null
  const hide = () => (localStorage.setItem('install-hint', 'off'), setGone(true))
  return (
    <div className="install">
      <p>{installEvent ? 'Install Satchel to open it like any other app.' : <>To install, tap <b>Share</b> in Safari, then <b>Add to Home Screen</b>. Do this before adding files.</>}</p>
      {installEvent && <button className="primary" onClick={() => void installEvent!.prompt().then(() => ((installEvent = null), hide()))}>Install</button>}
      <button className="icon" aria-label="Dismiss" onClick={hide}><X size={18} /></button>
    </div>
  )
}

// ---------- screens ----------

function SearchBox({ value, onChange, focus }: { value: string; onChange: (q: string) => void; focus?: boolean }) {
  return (
    <div className="search">
      <Search size={18} aria-hidden />
      <input type="search" aria-label="Search" placeholder="Search names, descriptions and notes" autoFocus={focus} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

function Home({ open, setQuery }: { open: OpenSheet; setQuery: (q: string) => void }) {
  const snap = useSnap()
  const order = useSort()
  const top = snap.children.get(null) ?? []
  const folders = top.filter((i) => i.kind === 'folder').sort(order)
  const loose = top.filter((i) => i.kind !== 'folder').sort(order)
  const recent = [...snap.items.values()].filter((i) => i.kind !== 'folder' && i.parentId).sort((a, b) => Number(!!b.fresh) - Number(!!a.fresh) || b.createdAt - a.createdAt).slice(0, 5)
  return (
    <>
      <div className="topbar"><span className="brand"><img src="/icon-192.png" alt="" width={30} height={30} />Satchel</span><DeviceButton open={open} /></div>
      <InstallHint />
      {snap.items.size === 0 ? (
        <Welcome open={open} />
      ) : (
        <>
          <SearchBox value="" onChange={setQuery} />
          <section>
            <div className="list-head"><h1>Collections</h1>{folders.length > 1 && <SortSelect />}</div>
            <div className="folders">
              {folders.map((f) => <FolderCard key={f.id} folder={f} />)}
              <button className="new-folder" onClick={() => open({ type: 'folder', parentId: null })}><Plus size={20} />New collection</button>
            </div>
          </section>
          {loose.length > 0 && <List title="Not in a collection" items={loose} open={open} />}
          {recent.length > 0 && <List title="Recently added" items={recent} open={open} where />}
        </>
      )}
    </>
  )
}

function Welcome({ open }: { open: OpenSheet }) {
  const { devices } = useSnap()
  return (
    <div className="welcome">
      <h1>Everything you'd otherwise lose in Downloads</h1>
      <p>Keep PDFs, links and notes in folders you name, and send them from your laptop to your phone with the folders intact.</p>
      <div className="row-actions">
        <button className="primary" onClick={() => open({ type: 'add', parentId: null })}><Plus size={18} />Add something</button>
        {!devices.length && <button onClick={() => open({ type: 'devices' })}>Connect your {matchMedia('(pointer: coarse)').matches ? 'laptop' : 'phone'}</button>}
      </div>
    </div>
  )
}

const Papers = ({ n }: { n: number }) => <>{n > 1 && <i className="paper two" />}{n > 0 && <i className="paper" />}</>

function FolderCard({ folder }: { folder: Item }) {
  const { children } = useSnap()
  const kids = children.get(folder.id) ?? []
  const fresh = descendants(folder.id).filter((k) => k.fresh).length
  return (
    <a className={`folder ${folder.color ?? 'sand'}`} href={`#/f/${folder.id}`}>
      <Papers n={kids.length} />
      <div className="front">
        <b>{folder.name}</b>
        {folder.note && <p>{plain(folder.note)}</p>}
        <small>{kids.length ? plural(kids.length, 'item') : 'Empty'}{fresh > 0 && <mark>{fresh} new</mark>}</small>
      </div>
    </a>
  )
}

function Crumbs({ item }: { item: Item }) {
  const path = pathOf(item.parentId)
  const back = item.parentId ? `#/f/${item.parentId}` : '#/'
  return (
    <nav className="crumbs" aria-label="Path">
      <a className="icon" href={back} aria-label="Back"><ArrowLeft size={20} /></a>
      <a href="#/">Everything</a>
      {path.map((p) => <a key={p.id} href={`#/f/${p.id}`}>{p.name}</a>)}
    </nav>
  )
}

/** Shown when this folder, or one it sits in, is linked or syncing. Opening it checks for new files. */
function SyncLine({ folder, open }: { folder: Item; open: OpenSheet }) {
  const { devices } = useSnap()
  const source = sourceFor(folder.id)
  const root = source && getSnap().items.get(source.folderId)
  const [check, setCheck] = useState<Check | null>(null)
  const run = async (quiet: boolean) => {
    if (!source || !root) return
    setCheck(null)
    // The browser only shows its permission question right after a tap
    const r = await checkSource(source.folderId, !quiet || !!navigator.userActivation?.isActive).catch(() => null)
    setCheck(r)
    if (r) reportCheck(r, root.name, quiet)
  }
  useEffect(() => void run(true), [source?.folderId])
  const holder = pathOf(folder.id).reverse().find((p) => p.syncTo?.length)
  const to = devices.filter((d) => holder?.syncTo?.includes(d.id)).map((d) => d.name)
  if (!source && !to.length) return null
  return (
    <div className="sync-line">
      <FolderSync size={17} aria-hidden />
      <p>
        {source && (check?.state === 'ask' ? <>Satchel needs permission to read “{source.name}” again.</>
          : check?.state === 'missing' ? <>“{source.name}” was moved or deleted on this device.</>
          : <>Linked to “{source.name}” on this device{source.checkedAt > 0 && `, checked ${formatDate(source.checkedAt)}`}.</>)}
        {to.length > 0 && ` New files go to ${to.join(' and ')}.`}
      </p>
      {check?.state === 'ask' ? <button onClick={() => void run(false)}>Allow</button>
        : check?.state === 'missing' && root ? <button onClick={() => open({ type: 'sync', id: root.id })}>Fix</button> : null}
    </div>
  )
}

function FolderView({ folder, open }: { folder: Item; open: OpenSheet }) {
  const snap = useSnap()
  const order = useSort()
  useEffect(() => void patchItem(folder.id, { activeAt: Date.now() }, false), [])
  const kids = [...(snap.children.get(folder.id) ?? [])].sort(order)
  const color = pathOf(folder.id)[0]?.color ?? 'sand'
  return (
    <>
      <Crumbs item={folder} />
      <header className={`folder-head ${color}`}>
        <h1>{folder.name}</h1>
        <div className="row-actions">
          <button onClick={() => open({ type: 'send', ids: [folder.id] })}><Send size={17} />Send {folder.parentId ? 'folder' : 'collection'}</button>
          {(canLink() || snap.devices.length > 0) && <button onClick={() => open({ type: 'sync', id: folder.id })}><FolderSync size={17} />Sync</button>}
          <button className="icon" aria-label={`Edit ${folder.name}`} onClick={() => open({ type: 'edit', id: folder.id })}><Ellipsis size={20} /></button>
        </div>
      </header>
      <SyncLine key={folder.id} folder={folder} open={open} />
      {folder.note ? <Formatted text={folder.note} /> : <button className="add-note" onClick={() => open({ type: 'edit', id: folder.id })}>Add a description</button>}
      {kids.length ? <List items={kids} open={open} sortable /> : <div className="empty"><p>Nothing here yet.</p><button onClick={() => open({ type: 'add', parentId: folder.id })}><Plus size={18} />Add to {folder.name}</button></div>}
    </>
  )
}

function Results({ query, setQuery, open }: { query: string; setQuery: (q: string) => void; open: OpenSheet }) {
  const snap = useSnap()
  const order = useSort()
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const hits = [...snap.items.values()].filter((i) => {
    const hay = `${i.name} ${i.note} ${i.url ?? ''} ${i.body ?? ''}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  }).sort(order)
  return (
    <>
      <SearchBox value={query} onChange={setQuery} focus />
      {hits.length ? <List title={plural(hits.length, 'result')} items={hits} open={open} where sortable /> : <div className="empty"><p>Nothing matches “{query}”.</p></div>}
    </>
  )
}

function List({ title, items, open, where, sortable }: { title?: string; items: Item[]; open: OpenSheet; where?: boolean; sortable?: boolean }) {
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const ids = items.filter((i) => picked?.has(i.id)).map((i) => i.id)
  const act = (type: 'send' | 'move' | 'delete') => (open({ type, ids }), setPicked(null))
  const toggle = (id: string) => setPicked((p) => {
    const n = new Set(p)
    if (!n.delete(id)) n.add(id)
    return n
  })
  return (
    <section>
      <div className="list-head">
        {title && <h2>{title}</h2>}
        {sortable && !picked && items.length > 1 && <SortSelect />}
        {picked ? (
          <div className="row-actions">
            <button disabled={!ids.length} onClick={() => act('send')}><Send size={16} />Send {ids.length || ''}</button>
            <button disabled={!ids.length} onClick={() => act('move')}><FolderInput size={16} />Move</button>
            <button disabled={!ids.length} className="danger" onClick={() => act('delete')}><Trash2 size={16} />Delete</button>
            <button onClick={() => setPicked(ids.length === items.length ? new Set() : new Set(items.map((i) => i.id)))}>{ids.length === items.length ? 'None' : 'All'}</button>
            <button onClick={() => setPicked(null)}>Done</button>
          </div>
        ) : <button className="quiet" onClick={() => setPicked(new Set())}><ListChecks size={16} />Select</button>}
      </div>
      <ul className="rows">
        {items.map((i) => <Row key={i.id} item={i} open={open} where={where} picked={picked?.has(i.id)} onPick={picked ? () => toggle(i.id) : undefined} />)}
      </ul>
    </section>
  )
}

function Row({ item, open, where, picked, onPick }: { item: Item; open: OpenSheet; where?: boolean; picked?: boolean; onPick?: () => void }) {
  const snap = useSnap()
  const kids = snap.children.get(item.id)?.length ?? 0
  const waiting = snap.outbox.some((o) => o.itemId === item.id)
  const on = snap.devices.filter((d) => (item.sentTo?.[d.id] ?? 0) >= item.updatedAt)
  const about = plain(item.note || (item.kind === 'note' ? item.body : ''))
  const facts = [
    where && pathOf(item.parentId).map((p) => p.name).join(' / '),
    item.kind === 'folder' && (kids ? plural(kids, 'item') : 'Empty'),
    item.kind === 'file' && formatSize(item.size),
    item.kind === 'link' && hostOf(item.url),
    item.kind !== 'folder' && formatDate(item.createdAt),
  ].filter(Boolean).join(' · ')
  return (
    <li className={picked ? 'picked-row' : ''}>
      <button className="row" onClick={onPick ?? (() => openItem(item))} aria-pressed={onPick ? !!picked : undefined}>
        {onPick && <span className={`tick ${picked ? 'on' : ''}`} />}
        <Badge item={item} />
        <span className="row-text">
          <b>{item.name || 'Untitled note'}{item.fresh && <mark>New</mark>}</b>
          {about && <span>{about}</span>}
          <small>
            {facts}
            {waiting ? <em><Clock size={13} />Waiting to send</em> : on.length > 0 && <em className="ok"><CheckCheck size={14} />On {on.map((d) => d.name).join(', ')}</em>}
          </small>
        </span>
      </button>
      {!onPick && <button className="icon" aria-label={`More for ${item.name || 'note'}`} onClick={() => open({ type: 'edit', id: item.id })}><Ellipsis size={20} /></button>}
    </li>
  )
}

function NoteEditor({ note, open }: { note: Item; open: OpenSheet }) {
  const { devices } = useSnap()
  const online = useOnline()
  const [name, setName] = useState(note.name)
  const [body, setBody] = useState(note.body ?? '')
  const [editing, setEditing] = useState(!note.body)
  const latest = useRef({ name, body, saved: `${note.name}\0${note.body ?? ''}`, stored: `${note.name}\0${note.body ?? ''}` })
  latest.current.name = name
  latest.current.body = body

  const save = async () => {
    const l = latest.current
    const now = `${l.name}\0${l.body}`
    if (now === l.saved) return
    l.saved = now
    const title = l.name.trim() || plain(l.body).slice(0, 60)
    l.stored = `${title}\0${l.body}`
    await patchItem(note.id, { name: title, body: l.body })
  }
  useEffect(() => {
    const t = setTimeout(() => void save(), 500)
    return () => clearTimeout(t)
  }, [name, body])
  useEffect(() => {
    const hide = () => void save()
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      const l = latest.current
      if (!l.name.trim() && !l.body.trim() && getSnap().items.has(note.id)) void removeItems([note.id]) // never written in
      else void save()
    }
  }, [])
  // A newer copy arrived from another device while this was open for reading
  useEffect(() => {
    const incoming = `${note.name}\0${note.body ?? ''}`
    if (editing || incoming === latest.current.stored) return
    setName(note.name)
    setBody(note.body ?? '')
    latest.current.saved = latest.current.stored = incoming
  }, [note.updatedAt])

  return (
    <article className="note">
      <Crumbs item={note} />
      <div className="note-head">
        <input className="note-title" aria-label="Title" placeholder="Title" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="row-actions">
          <button onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit'}</button>
          <button onClick={() => void save().then(() => (devices.length === 1 ? sendTo([note.id], [devices[0].id], online) : open({ type: 'send', ids: [note.id] })))}><Send size={17} />Send</button>
          <button className="icon" aria-label="More" onClick={() => void save().then(() => open({ type: 'edit', id: note.id }))}><Ellipsis size={20} /></button>
        </div>
      </div>
      <div className="note-where">In <FolderSelect value={note.parentId} onChange={(p) => void moveItems([note.id], p)} /></div>
      {editing
        ? <textarea className="note-body" aria-label="Note" autoFocus={!!note.name} value={body} onChange={(e) => setBody(e.target.value)} placeholder={'Write or paste here.\n\n# Heading\n- list item\n- [ ] to do\n**bold**, tables and links work too'} />
        : <Formatted text={body} />}
    </article>
  )
}
