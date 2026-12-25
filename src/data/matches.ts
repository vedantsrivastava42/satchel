/** Working out whether a folder being added is already here, by contents rather than by name. */
import type { Item } from '../types'
import { hashOf } from './hash'
import { ensureHash, type Picked } from './items'
import { descendants, getSnap, pathOf } from './store'

/** A file on its way in, with the sub-folders it sits in below the folder that was picked. */
export type Entry = { file: File; path: string[] }

/** What to do with a folder that is already here. */
export type Choice = 'merge' | 'replace' | 'both'

export type Match = {
  /** Name of the folder being added. */
  name: string
  /** The folder that is already here. */
  folder: Item
  same: number
  added: number
  /** Same name, different contents. */
  changed: number
  /** Files in the existing folder that the new one doesn't have. */
  extra: number
}

export function entriesByFolder(picked: Picked[]) {
  const folders = new Map<string, Entry[]>()
  for (const { file, path } of picked) {
    const [name, ...rest] = path
    if (name === undefined) continue
    folders.set(name, [...(folders.get(name) ?? []), { file, path: rest }])
  }
  return folders
}

const filesUnder = (folderId: string) => descendants(folderId).filter((i) => i.kind === 'file')

/** "Week 1/notes.pdf" for a file somewhere inside the folder. */
function pathBelow(item: Item, folderId: string) {
  const path = pathOf(item.id)
  const start = path.findIndex((p) => p.id === folderId) + 1
  return path
    .slice(start)
    .map((p) => p.name)
    .join('/')
}
const pathOfEntry = (e: Entry) => [...e.path, e.file.name].join('/')

/** For each entry, the files already here with the same contents. Only files of equal size are read. */
async function findCopies(entries: Entry[]) {
  const files = [...getSnap().items.values()].filter((i) => i.kind === 'file')
  const copies = new Map<Entry, Item[]>()
  for (const entry of entries) {
    const found: Item[] = []
    for (const item of files)
      if (item.size === entry.file.size && (await ensureHash(item)) === (await hashOf(entry.file)))
        found.push(item)
    copies.set(entry, found)
  }
  return copies
}

/** The folder that shares the most with these entries, if they share at least half of either side. */
function closestFolder(entries: Entry[], copies: Map<Entry, Item[]>) {
  const scores = new Map<string, { same: number; samePlace: number }>()
  for (const entry of entries) {
    const holders = new Map<string, boolean>() // folder id -> is the copy at the same path in it?
    for (const copy of copies.get(entry)!)
      for (const { id } of pathOf(copy.parentId))
        holders.set(id, holders.get(id) || pathBelow(copy, id) === pathOfEntry(entry))
    for (const [id, samePlace] of holders) {
      const score = scores.get(id) ?? { same: 0, samePlace: 0 }
      scores.set(id, { same: score.same + 1, samePlace: score.samePlace + Number(samePlace) })
    }
  }
  const [best] = [...scores]
    .map(([id, score]) => ({ id, ...score, size: filesUnder(id).length }))
    .filter((c) => c.same * 2 >= Math.min(entries.length, c.size))
    .sort((a, b) => b.samePlace - a.samePlace || b.same - a.same || a.size - b.size)
  return best && getSnap().items.get(best.id)
}

function compare(name: string, folder: Item, entries: Entry[], copies: Map<Entry, Item[]>): Match {
  const existing = filesUnder(folder.id)
  const byPath = new Map(existing.map((i) => [pathBelow(i, folder.id), i]))
  const matched = new Set<Item>()
  const match: Match = { name, folder, same: 0, added: 0, changed: 0, extra: 0 }
  for (const entry of entries) {
    const copy = copies.get(entry)!.find((c) => existing.includes(c))
    const namesake = byPath.get(pathOfEntry(entry))
    if (copy) match.same++
    else if (namesake) match.changed++
    else match.added++
    if (copy) matched.add(copy)
    if (namesake) matched.add(namesake)
  }
  match.extra = existing.length - matched.size
  return match
}

/** Find picked folders that are already here: anywhere with the same contents, or by name in this parent. */
export async function findMatches(picked: Picked[], parentId: string | null): Promise<Match[]> {
  const matches: Match[] = []
  for (const [name, entries] of entriesByFolder(picked)) {
    const copies = await findCopies(entries)
    const siblings = getSnap().children.get(parentId) ?? []
    const folder =
      closestFolder(entries, copies) ?? siblings.find((i) => i.kind === 'folder' && i.name === name)
    if (folder) matches.push(compare(name, folder, entries, copies))
  }
  return matches
}
