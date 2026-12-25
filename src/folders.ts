/**
 * Adding a folder that is already here, and keeping a collection linked to a folder on this computer.
 * Files are compared by their contents, so a renamed folder is still recognised.
 */
import { changed, dbp, descendants, ensureHash, getSnap, keepStorage, makeItem, nextColor, pathOf, removeItems, type Picked } from './db'
import { hashOf } from './hash'
import type { Item, Source } from './types'
import { mimeFor } from './util'

declare global {
  interface Window {
    showDirectoryPicker?: (o?: { mode?: 'read'; id?: string }) => Promise<FileSystemDirectoryHandle>
  }
  interface FileSystemHandle {
    queryPermission(o: { mode: 'read' }): Promise<PermissionState>
    requestPermission(o: { mode: 'read' }): Promise<PermissionState>
  }
}

export const canLink = () => 'showDirectoryPicker' in window
const isHidden = (n: string) => n.startsWith('.') || n === '__MACOSX'
const numbered = (name: string, taken: (n: string) => boolean) => {
  let out = name
  for (let n = 2; taken(out); n++) out = name.replace(/(\.[^.]+)?$/, ` (${n})$1`)
  return out
}

// ---------- is this folder already here? ----------

type Entry = { file: File; rel: string[] } // rel: folders below the top one
export type Match = {
  top: string
  folder: Item
  /** already here, not here yet, and here with the same name but different contents */
  same: number
  fresh: number
  changed: number
  /** files in the existing folder that the new one doesn't have */
  extra: number
}
export type Choice = 'merge' | 'replace' | 'both'

const topsOf = (picked: Picked[]) => {
  const tops = new Map<string, Entry[]>()
  for (const { file, path } of picked) {
    if (!path.length) continue
    const list = tops.get(path[0]) ?? []
    list.push({ file, rel: path.slice(1) })
    tops.set(path[0], list)
  }
  return tops
}
const relOf = (item: Item, rootId: string) => {
  const path = pathOf(item.id).map((p) => p)
  return path.slice(path.findIndex((p) => p.id === rootId) + 1).map((p) => p.name).join('/')
}

export async function findMatches(picked: Picked[], dest: string | null): Promise<Match[]> {
  const snap = getSnap()
  const out: Match[] = []
  const files = [...snap.items.values()].filter((i) => i.kind === 'file')
  for (const [top, entries] of topsOf(picked)) {
    // Only files whose size also exists here can be copies, so only those are read
    const sizes = new Set(entries.map((e) => e.file.size))
    const byHash = new Map<string, Item[]>()
    for (const f of files) {
      if (!sizes.has(f.size!)) continue
      const h = await ensureHash(f)
      if (h) byHash.set(h, [...(byHash.get(h) ?? []), f])
    }
    const here = new Set(files.map((f) => f.size))
    const hashes = await Promise.all(entries.map((e) => (here.has(e.file.size) ? hashOf(e.file) : null)))

    const hits = new Map<string, { same: number; placed: number }>()
    entries.forEach((e, i) => {
      const placedIn = new Set<string>()
      const anyIn = new Set<string>()
      for (const f of byHash.get(hashes[i] ?? '') ?? [])
        for (const folder of pathOf(f.parentId)) {
          anyIn.add(folder.id)
          if (relOf(f, folder.id) === [...e.rel, e.file.name].join('/')) placedIn.add(folder.id)
        }
      for (const id of anyIn) {
        const h = hits.get(id) ?? { same: 0, placed: 0 }
        h.same++
        if (placedIn.has(id)) h.placed++
        hits.set(id, h)
      }
    })
    const count = (id: string) => descendants(id).filter((d) => d.kind === 'file').length
    const best = [...hits]
      .map(([id, h]) => ({ id, ...h, size: count(id) }))
      .filter((c) => c.same * 2 >= entries.length || c.same * 2 >= c.size)
      .sort((a, b) => b.placed - a.placed || b.same - a.same || a.size - b.size)[0]
    const folder = best ? snap.items.get(best.id) : (snap.children.get(dest) ?? []).find((i) => i.kind === 'folder' && i.name === top)
    if (!folder) continue

    const inside = descendants(folder.id).filter((d) => d.kind === 'file')
    const names = new Set(inside.map((f) => relOf(f, folder.id)))
    const insideIds = new Set(inside.map((f) => f.id))
    const m: Match = { top, folder, same: 0, fresh: 0, changed: 0, extra: 0 }
    const used = new Set<string>()
    entries.forEach((e, i) => {
      const copy = (byHash.get(hashes[i] ?? '') ?? []).find((f) => insideIds.has(f.id))
      const rel = [...e.rel, e.file.name].join('/')
      if (copy) m.same++
      else if (names.has(rel)) m.changed++
      else m.fresh++
      if (copy) used.add(copy.id)
      for (const f of inside) if (relOf(f, folder.id) === rel) used.add(f.id)
    })
    m.extra = inside.length - used.size
    out.push(m)
  }
  return out
}

// ---------- putting files into an existing folder ----------

async function saveNew(file: File, parentId: string, name: string, fresh?: boolean) {
  const item = makeItem({ kind: 'file', parentId, name, mime: mimeFor(file.name, file.type), size: file.size, hash: await hashOf(file), ...(fresh ? { fresh } : {}) })
  const tx = (await dbp).transaction(['items', 'blobs'], 'readwrite')
  void tx.objectStore('blobs').put(file.slice(0, file.size, item.mime), item.id)
  void tx.objectStore('items').put(item)
  await tx.done
  return item
}
/** New contents for a file that is already here. It keeps its place, name and description. */
async function saveOver(id: string, file: File, fresh?: boolean) {
  const hash = await hashOf(file)
  const tx = (await dbp).transaction(['items', 'blobs'], 'readwrite')
  const cur = await tx.objectStore('items').get(id)
  if (cur) {
    void tx.objectStore('blobs').put(file.slice(0, file.size, cur.mime), id)
    void tx.objectStore('items').put({ ...cur, hash, size: file.size, updatedAt: Date.now(), ...(fresh ? { fresh } : {}) })
  }
  await tx.done
}

type Tree = { items: Item[]; dirs: Record<string, string> }
async function treeOf(rootId: string, dirs: Record<string, string> = {}): Promise<Tree> {
  return { items: await (await dbp).getAll('items'), dirs: { ...dirs, '': rootId } }
}
/** The sub-folder at a relative path, created if needed. */
async function dirAt(t: Tree, rel: string[]) {
  let parent = t.dirs['']
  for (let i = 0; i < rel.length; i++) {
    const key = rel.slice(0, i + 1).join('/')
    let dir = t.items.find((x) => x.id === t.dirs[key]) ?? t.items.find((x) => x.kind === 'folder' && x.parentId === parent && x.name === rel[i])
    if (!dir) {
      dir = makeItem({ kind: 'folder', parentId: parent, name: rel[i] })
      await (await dbp).put('items', dir)
      t.items.push(dir)
    }
    t.dirs[key] = dir.id
    parent = dir.id
  }
  return parent
}
const under = (t: Tree, rootId: string) => {
  const ids = new Set([rootId])
  for (let grew = true; grew; ) {
    grew = false
    for (const i of t.items) if (i.parentId && ids.has(i.parentId) && !ids.has(i.id)) grew = !!ids.add(i.id)
  }
  return t.items.filter((i) => i.kind === 'file' && ids.has(i.id))
}

/** Put a folder's files into one that exists. Identical files are never stored again. */
async function putInto(rootId: string, entries: Entry[], choice: 'merge' | 'replace') {
  const t = await treeOf(rootId)
  const inside = under(t, rootId)
  const claimed = new Set<string>()
  const waiting: Entry[] = []
  // Exact matches claim their file first, so a copy elsewhere can't take it
  for (const e of entries) {
    const parent = await dirAt(t, e.rel)
    const at = inside.find((f) => f.parentId === parent && f.name === e.file.name && !claimed.has(f.id))
    if (at && at.size === e.file.size && (await ensureHash(at)) === (await hashOf(e.file))) claimed.add(at.id)
    else waiting.push(e)
  }
  for (const e of waiting) {
    const parent = await dirAt(t, e.rel)
    const hash = await hashOf(e.file)
    let copy: Item | undefined
    for (const f of inside)
      if (f.size === e.file.size && !(choice === 'replace' && claimed.has(f.id)) && (await ensureHash(f)) === hash) {
        copy = f
        break
      }
    if (copy) {
      claimed.add(copy.id)
      if (choice === 'replace') await (await dbp).put('items', { ...copy, hash, parentId: parent, name: e.file.name, updatedAt: Date.now() })
      continue
    }
    const at = inside.find((f) => f.parentId === parent && f.name === e.file.name && !claimed.has(f.id))
    if (at && choice === 'replace') {
      claimed.add(at.id)
      await saveOver(at.id, e.file)
      continue
    }
    const made = await saveNew(e.file, parent, numbered(e.file.name, (n) => t.items.some((i) => i.parentId === parent && i.name === n)))
    t.items.push(made)
    claimed.add(made.id)
  }
  if (choice === 'replace') {
    await changed()
    await removeItems(inside.filter((f) => !claimed.has(f.id)).map((f) => f.id))
    // Then the sub-folders that emptied out, deepest first
    const old = descendants(rootId).filter((d) => d.kind === 'folder').reverse()
    for (const d of old) if (!getSnap().children.get(d.id)?.length) await removeItems([d.id])
  }
}

/** Save picked folders, following the choice made for each one that was already here. Returns top name -> folder id. */
export async function addFolders(picked: Picked[], dest: string | null, matches: Match[], choices: Record<string, Choice>) {
  const out: Record<string, string> = {}
  for (const [top, entries] of topsOf(picked)) {
    const match = matches.find((m) => m.top === top)
    const choice = choices[top] ?? 'merge'
    if (match && choice !== 'both') {
      await putInto(match.folder.id, entries, choice)
      out[top] = match.folder.id
      continue
    }
    const name = numbered(top, (n) => (getSnap().children.get(dest) ?? []).some((i) => i.kind === 'folder' && i.name === n))
    const folder = makeItem({ kind: 'folder', parentId: dest, name, color: dest === null ? nextColor() : undefined })
    await (await dbp).put('items', folder)
    const t = await treeOf(folder.id)
    for (const e of entries) {
      const parent = await dirAt(t, e.rel)
      t.items.push(await saveNew(e.file, parent, numbered(e.file.name, (n) => t.items.some((i) => i.parentId === parent && i.name === n))))
    }
    out[top] = folder.id
    await changed()
  }
  keepStorage()
  await changed()
  return out
}

// ---------- a folder on this computer ----------

async function readAll(dir: FileSystemDirectoryHandle, rel: string[] = []): Promise<Entry[]> {
  const out: Entry[] = []
  for await (const h of (dir as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
    if (isHidden(h.name)) continue
    if (h.kind === 'file') out.push({ file: await (h as FileSystemFileHandle).getFile(), rel })
    else out.push(...(await readAll(h as FileSystemDirectoryHandle, [...rel, h.name])))
  }
  return out
}
export const pickedFrom = async (dir: FileSystemDirectoryHandle): Promise<Picked[]> =>
  (await readAll(dir)).map((e) => ({ file: e.file, path: [dir.name, ...e.rel] }))

export const sourceFor = (folderId: string) => {
  const { sources } = getSnap()
  const at = pathOf(folderId).reverse().find((p) => sources.has(p.id))
  return at && sources.get(at.id)
}

export async function linkFolder(folderId: string, handle: FileSystemDirectoryHandle) {
  await (await dbp).put('kv', { folderId, handle, name: handle.name, files: {}, dirs: {}, checkedAt: 0 } satisfies Source, `source:${folderId}`)
  await changed()
  return checkSource(folderId, true)
}
export async function unlinkFolder(folderId: string) {
  await (await dbp).delete('kv', `source:${folderId}`)
  await changed()
}

export type Check = { state: 'ok'; added: number; updated: number } | { state: 'ask' | 'missing' | 'gone' }

/**
 * Bring in whatever is new or changed in the linked folder. Nothing is ever removed here,
 * and a file deleted in Satchel stays deleted: its path is remembered.
 */
export function checkSource(folderId: string, ask: boolean): Promise<Check> {
  const run = async (): Promise<Check> => {
    const db = await dbp
    const key = `source:${folderId}`
    const src = (await db.get('kv', key)) as Source | undefined
    if (!src || !(await db.get('items', folderId))) return { state: 'gone' }
    let entries: Entry[]
    try {
      let allowed = await src.handle.queryPermission({ mode: 'read' })
      if (allowed === 'prompt' && ask) allowed = await src.handle.requestPermission({ mode: 'read' }).catch(() => 'prompt' as const)
      if (allowed !== 'granted') return { state: 'ask' }
      entries = await readAll(src.handle)
    } catch (e) {
      return { state: (e as Error).name === 'NotFoundError' ? 'missing' : 'ask' }
    }

    const t = await treeOf(folderId, src.dirs)
    const files = { ...src.files }
    let added = 0
    let updated = 0
    const news = entries.filter((e) => {
      const was = files[[...e.rel, e.file.name].join('/')]
      return !was || was.size !== e.file.size || was.mtime !== e.file.lastModified
    })
    const taken = new Set(Object.values(files).map((f) => f.id))
    for (const e of news) {
      const rel = [...e.rel, e.file.name].join('/')
      const stamp = { size: e.file.size, mtime: e.file.lastModified }
      const was = files[rel]
      if (was) {
        const item = t.items.find((i) => i.id === was.id)
        if (item && (await ensureHash(item)) !== (await hashOf(e.file))) {
          await saveOver(item.id, e.file, true)
          updated++
        }
        files[rel] = { id: was.id, ...stamp }
        continue
      }
      let copy: Item | undefined
      const near = under(t, folderId).filter((f) => f.size === e.file.size && !taken.has(f.id))
      // Prefer the copy with the same name when there are several
      for (const f of near.sort((a, b) => Number(b.name === e.file.name) - Number(a.name === e.file.name)))
        if ((await ensureHash(f)) === (await hashOf(e.file))) {
          copy = f
          break
        }
      if (!copy) {
        const parent = await dirAt(t, e.rel)
        copy = await saveNew(e.file, parent, numbered(e.file.name, (n) => t.items.some((i) => i.parentId === parent && i.name === n)), true)
        t.items.push(copy)
        added++
      }
      taken.add(copy.id)
      files[rel] = { id: copy.id, ...stamp }
    }
    // Unlinked while this was running? Then leave it unlinked.
    if (await db.get('kv', key)) await db.put('kv', { ...src, files, dirs: t.dirs, checkedAt: Date.now() } satisfies Source, key)
    await changed()
    return { state: 'ok', added, updated }
  }
  // One check at a time per folder, across tabs, so nothing is added twice
  return navigator.locks ? (navigator.locks.request(`satchel-source-${folderId}`, run) as Promise<Check>) : run()
}

/** Check every linked folder the browser already lets us read, without asking anything. */
export async function checkAllSources() {
  let n = 0
  for (const id of getSnap().sources.keys()) {
    const r = await checkSource(id, false).catch(() => null)
    if (r?.state === 'ok') n += r.added + r.updated
  }
  return n
}
