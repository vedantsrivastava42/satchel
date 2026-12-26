/**
 * Keeping a collection up to date with a real folder on this computer.
 * New and changed files come in. Nothing is ever removed, and a file deleted in Satchel stays deleted.
 * Needs the File System Access API, so Chrome or Edge.
 */
import { isHidden, numbered } from '../lib/files'
import type { Item, Source } from '../types'
import { dbPromise } from './db'
import { hashOf } from './hash'
import { ensureHash, saveNewFile, saveOverFile, type Picked } from './items'
import type { Entry } from './matches'
import { changed, getSnap, pathOf } from './store'
import { ensureDir, filesIn, loadTree, nameTaken, type Tree } from './tree'

export type Check =
  | { state: 'ok'; added: number; updated: number }
  /** 'ask': the browser wants permission again. 'missing': moved or deleted. 'gone': no longer linked. */
  | { state: 'ask' | 'missing' | 'gone' }

const keyOf = (folderId: string) => `source:${folderId}`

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

/** The link that covers this folder: its own, or that of a folder it sits in. */
export function sourceFor(folderId: string): Source | undefined {
  const { sources } = getSnap()
  const linked = pathOf(folderId).findLast((p) => sources.has(p.id))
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

/** Bring in what is new. `mayAsk` lets the browser show its permission question, which needs a recent tap. */
export function checkSource(folderId: string, mayAsk: boolean): Promise<Check> {
  const run = () => bringInChanges(folderId, mayAsk)
  // One check at a time per folder, across tabs, so nothing is added twice
  return navigator.locks
    ? (navigator.locks.request(`satchel-source-${folderId}`, run) as Promise<Check>)
    : run()
}

/** Linked folders the browser won't let us read until it has asked again. */
export async function sourcesToAllow(): Promise<Source[]> {
  const sources = [...getSnap().sources.values()]
  const states = await Promise.all(
    sources.map((s) => s.handle.queryPermission({ mode: 'read' }).catch(() => 'granted')),
  )
  return sources.filter((_, i) => states[i] !== 'granted')
}

/** Check every linked folder. Returns how many files came in. `mayAsk` as in `checkSource`. */
export async function checkAllSources(mayAsk = false): Promise<number> {
  let count = 0
  for (const id of getSnap().sources.keys()) {
    const result = await checkSource(id, mayAsk).catch(() => null)
    if (result?.state === 'ok') count += result.added + result.updated
  }
  return count
}

async function openSource(
  handle: FileSystemDirectoryHandle,
  mayAsk: boolean,
): Promise<Entry[] | 'ask' | 'missing'> {
  try {
    let permission = await handle.queryPermission({ mode: 'read' })
    if (permission === 'prompt' && mayAsk) permission = await handle.requestPermission({ mode: 'read' })
    return permission === 'granted' ? await readFolder(handle) : 'ask'
  } catch (e) {
    return (e as Error).name === 'NotFoundError' ? 'missing' : 'ask'
  }
}

async function bringInChanges(folderId: string, mayAsk: boolean): Promise<Check> {
  const db = await dbPromise
  const source = (await db.get('kv', keyOf(folderId))) as Source | undefined
  if (!source || !(await db.get('items', folderId))) return { state: 'gone' }
  const entries = await openSource(source.handle, mayAsk)
  if (typeof entries === 'string') return { state: entries }

  const tree = await loadTree(folderId, source.dirs)
  const files = { ...source.files }
  const result = { state: 'ok' as const, added: 0, updated: 0 }

  for (const { file, path } of entries) {
    const key = [...path, file.name].join('/')
    const known = files[key]
    if (known && known.size === file.size && known.mtime === file.lastModified) continue

    const stamp = { size: file.size, mtime: file.lastModified }
    if (known) {
      const item = tree.items.find((i) => i.id === known.id)
      if (item && (await ensureHash(item)) !== (await hashOf(file))) {
        await saveOverFile(item.id, file)
        result.updated++
      }
      files[key] = { id: known.id, ...stamp }
      continue
    }

    const linkedIds = new Set(Object.values(files).map((f) => f.id))
    let item = await findCopy(tree, file, linkedIds)
    if (!item) {
      const dir = await ensureDir(tree, path)
      item = await saveNewFile(file, dir, numbered(file.name, nameTaken(tree, dir)), { fresh: true })
      tree.items.push(item)
      result.added++
    }
    files[key] = { id: item.id, ...stamp }
  }

  // It may have been unlinked while this was running
  if (await db.get('kv', keyOf(folderId)))
    await db.put(
      'kv',
      { ...source, files, dirs: tree.dirs, checkedAt: Date.now() } satisfies Source,
      keyOf(folderId),
    )
  await changed()
  return result
}

/** A file already in the collection with the same contents, preferring one with the same name. */
async function findCopy(tree: Tree, file: File, taken: Set<string>): Promise<Item | undefined> {
  const candidates = filesIn(tree)
    .filter((i) => i.size === file.size && !taken.has(i.id))
    .sort((a, b) => Number(b.name === file.name) - Number(a.name === file.name))
  for (const item of candidates) if ((await ensureHash(item)) === (await hashOf(file))) return item
  return undefined
}
