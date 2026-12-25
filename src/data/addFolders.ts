import { numbered } from '../lib/files'
import type { Item } from '../types'
import { dbPromise } from './db'
import { hashOf } from './hash'
import {
  ensureHash,
  keepStorage,
  makeItem,
  nextColor,
  removeItems,
  saveNewFile,
  saveOverFile,
  type Picked,
} from './items'
import { entriesByFolder, type Choice, type Entry, type Match } from './matches'
import { changed, descendants, getSnap } from './store'
import { ensureDir, filesIn, loadTree, nameTaken } from './tree'

/**
 * Save picked folders. A folder that was already here follows the choice made for it.
 * Returns the id each picked folder ended up as, by name.
 */
export async function addFolders(
  picked: Picked[],
  parentId: string | null,
  matches: Match[],
  choices: Record<string, Choice>,
): Promise<Record<string, string>> {
  const ids: Record<string, string> = {}
  for (const [name, entries] of entriesByFolder(picked)) {
    const match = matches.find((m) => m.name === name)
    const choice = choices[name] ?? 'merge'
    if (match && choice === 'merge') await mergeInto(match.folder.id, entries)
    if (match && choice === 'replace') await replaceWith(match.folder.id, entries)
    ids[name] = match && choice !== 'both' ? match.folder.id : await addNewFolder(name, parentId, entries)
  }
  keepStorage()
  await changed()
  return ids
}

async function addNewFolder(wanted: string, parentId: string | null, entries: Entry[]) {
  const siblings = getSnap().children.get(parentId) ?? []
  const name = numbered(wanted, (n) => siblings.some((i) => i.kind === 'folder' && i.name === n))
  const folder = makeItem({
    kind: 'folder',
    parentId,
    name,
    color: parentId === null ? nextColor() : undefined,
  })
  await (await dbPromise).put('items', folder)
  await saveAll(folder.id, entries)
  await changed()
  return folder.id
}

/** Save every entry as a new file. A name that is taken gets a number. */
async function saveAll(rootId: string, entries: Entry[]) {
  const tree = await loadTree(rootId)
  for (const { file, path } of entries) {
    const dir = await ensureDir(tree, path)
    tree.items.push(await saveNewFile(file, dir, numbered(file.name, nameTaken(tree, dir))))
  }
}

const sameContents = async (item: Item, file: File) =>
  item.size === file.size && (await ensureHash(item)) === (await hashOf(file))

/** Add only the files whose contents aren't in the folder yet. */
async function mergeInto(rootId: string, entries: Entry[]) {
  const existing = filesIn(await loadTree(rootId))
  const missing: Entry[] = []
  for (const entry of entries) {
    let found = false
    for (const item of existing) found ||= await sameContents(item, entry.file)
    if (!found) missing.push(entry)
  }
  await saveAll(rootId, missing)
}

/** Make the folder hold exactly these files, reusing every copy that is already in it. */
async function replaceWith(rootId: string, entries: Entry[]) {
  const tree = await loadTree(rootId)
  const existing = filesIn(tree)
  const kept = new Set<string>()
  const itemAt = (dir: string, name: string) =>
    existing.find((i) => i.parentId === dir && i.name === name && !kept.has(i.id))

  // Files that haven't changed keep their item first, so an identical copy elsewhere can't take it
  const rest: (Entry & { dir: string })[] = []
  for (const entry of entries) {
    const dir = await ensureDir(tree, entry.path)
    const item = itemAt(dir, entry.file.name)
    if (item && (await sameContents(item, entry.file))) kept.add(item.id)
    else rest.push({ ...entry, dir })
  }

  for (const { file, dir } of rest) {
    const moved = await findUnused(existing, kept, file)
    const outdated = itemAt(dir, file.name)
    if (moved) {
      kept.add(moved.id)
      const renamed = {
        ...moved,
        hash: await hashOf(file),
        parentId: dir,
        name: file.name,
        updatedAt: Date.now(),
      }
      await (await dbPromise).put('items', renamed)
    } else if (outdated) {
      kept.add(outdated.id)
      await saveOverFile(outdated.id, file)
    } else {
      await saveNewFile(file, dir, file.name)
    }
  }

  await changed()
  await removeItems(existing.filter((i) => !kept.has(i.id)).map((i) => i.id))
  await removeEmptyFolders(rootId)
}

async function findUnused(items: Item[], used: Set<string>, file: File) {
  for (const item of items) if (!used.has(item.id) && (await sameContents(item, file))) return item
  return undefined
}

async function removeEmptyFolders(rootId: string) {
  const deepestFirst = descendants(rootId)
    .filter((i) => i.kind === 'folder')
    .reverse()
  for (const folder of deepestFirst)
    if (!getSnap().children.get(folder.id)?.length) await removeItems([folder.id])
}
