/** Keeps a collection up to date with a folder on this computer. Files only come in; nothing is removed. */
import { isHidden, numbered } from '../lib/files'
import { hashOf } from '../lib/hash'
import type { Item, Source } from '../types'
import { dbPromise } from './db'
import { ensureHash, saveNewFile, saveOverFile, type Picked } from './items'
import type { Entry } from './matches'
import { changed, getSnap, pathOf } from './store'
import { ensureDir, filesIn, loadTree, nameTaken, type Tree } from './tree'

export type Check =
  | { state: 'ok'; added: number; updated: number }
  /** ask: needs permission. missing: moved or deleted. gone: unlinked. */
  | { state: 'ask' | 'missing' | 'gone' }

const READ = { mode: 'read' } as const

const keyOf = (folderId: string) => `source:${folderId}`

/** Chrome and Edge on a laptop. */
export const canLink = () => 'showDirectoryPicker' in window

async function readFolder(dir: FileSystemDirectoryHandle, path: string[] = []): Promise<Entry[]> {
  const entries: Entry[] = []
  for await (const handle of dir.values()) {
    if (isHidden(handle.name)) continue
    if (handle.kind === 'file') entries.push({ file: await (handle as FileSystemFileHandle).getFile(), path })
    else entries.push(...(await readFolder(handle as FileSystemDirectoryHandle, [...path, handle.name])))
  }
  return entries
}

export async function pickedFrom(dir: FileSystemDirectoryHandle): Promise<Picked[]> {
  const entries = await readFolder(dir)
  return entries.map(({ file, path }) => ({ file, path: [dir.name, ...path] }))
}

/** The link covering this folder: its own, or a parent's. */
export function sourceFor(folderId: string): Source | undefined {
  const { sources } = getSnap()
  const linked = pathOf(folderId).findLast((folder) => sources.has(folder.id))
  return linked && sources.get(linked.id)
}

export async function linkFolder(folderId: string, handle: FileSystemDirectoryHandle): Promise<Check> {
  const source: Source = { folderId, handle, name: handle.name, files: {}, dirs: {}, checkedAt: 0 }
  await (await dbPromise).put('kv', source, keyOf(folderId))
  await changed()
  return checkSource(folderId, true)
}

export async function unlinkFolder(folderId: string) {
  await (await dbPromise).delete('kv', keyOf(folderId))
  await changed()
}

/** Bring in what's new. `mayAsk` allows the browser's permission prompt, which needs a recent tap. */
export function checkSource(folderId: string, mayAsk: boolean): Promise<Check> {
  const run = () => bringInChanges(folderId, mayAsk)
  // One check per folder at a time, across tabs
  return navigator.locks
    ? (navigator.locks.request(`satchel-source-${folderId}`, run) as Promise<Check>)
    : run()
}

/** Check every linked folder. Returns how many files came in. */
export async function checkAllSources(mayAsk = false): Promise<number> {
  let count = 0
  for (const id of getSnap().sources.keys()) {
    const check = await checkSource(id, mayAsk).catch(() => null)
    if (check?.state === 'ok') count += check.added + check.updated
  }
  return count
}

/** Linked folders waiting for permission. */
export async function sourcesToAllow(): Promise<Source[]> {
  const sources = [...getSnap().sources.values()]
  const permissions = await Promise.all(
    sources.map((source) => source.handle.queryPermission(READ).catch(() => 'granted')),
  )
  return sources.filter((_, i) => permissions[i] !== 'granted')
}

async function readSource(
  handle: FileSystemDirectoryHandle,
  mayAsk: boolean,
): Promise<Entry[] | 'ask' | 'missing'> {
  try {
    let permission = await handle.queryPermission(READ)
    if (permission === 'prompt' && mayAsk) permission = await handle.requestPermission(READ)
    return permission === 'granted' ? await readFolder(handle) : 'ask'
  } catch (e) {
    return (e as Error).name === 'NotFoundError' ? 'missing' : 'ask'
  }
}

async function bringInChanges(folderId: string, mayAsk: boolean): Promise<Check> {
  const db = await dbPromise
  const source = (await db.get('kv', keyOf(folderId))) as Source | undefined
  if (!source || !(await db.get('items', folderId))) return { state: 'gone' }
  const entries = await readSource(source.handle, mayAsk)
  if (typeof entries === 'string') return { state: entries }

  const tree = await loadTree(folderId, source.dirs)
  const files = { ...source.files }
  const check = { state: 'ok' as const, added: 0, updated: 0 }

  for (const entry of entries) {
    const { file } = entry
    const key = [...entry.path, file.name].join('/')
    const known = files[key]
    const stamp = { size: file.size, mtime: file.lastModified }
    if (known?.size === stamp.size && known.mtime === stamp.mtime) continue

    if (known) {
      if (await updateFile(tree, known.id, file)) check.updated++
      files[key] = { id: known.id, ...stamp }
      continue
    }

    const linkedIds = new Set(Object.values(files).map((f) => f.id))
    const copy = await findCopy(tree, file, linkedIds)
    if (!copy) check.added++
    const { id } = copy ?? (await addFile(tree, entry))
    files[key] = { id, ...stamp }
  }

  // It may have been unlinked meanwhile
  if (await db.get('kv', keyOf(folderId))) {
    const updated: Source = { ...source, files, dirs: tree.dirs, checkedAt: Date.now() }
    await db.put('kv', updated, keyOf(folderId))
  }
  await changed()
  return check
}

/** False if the contents are the same, or it was deleted in Satchel. */
async function updateFile(tree: Tree, id: string, file: File) {
  const item = tree.items.find((i) => i.id === id)
  if (!item || (await ensureHash(item)) === (await hashOf(file))) return false
  await saveOverFile(id, file)
  return true
}

async function addFile(tree: Tree, { file, path }: Entry) {
  const dir = await ensureDir(tree, path)
  const item = await saveNewFile(file, dir, numbered(file.name, nameTaken(tree, dir)), { fresh: true })
  tree.items.push(item)
  return item
}

/** An unlinked file with the same contents, preferably the same name. */
async function findCopy(tree: Tree, file: File, linkedIds: Set<string>): Promise<Item | undefined> {
  const candidates = filesIn(tree)
    .filter((i) => i.size === file.size && !linkedIds.has(i.id))
    .sort((a, b) => Number(b.name === file.name) - Number(a.name === file.name))
  for (const item of candidates) if ((await ensureHash(item)) === (await hashOf(file))) return item
  return undefined
}
