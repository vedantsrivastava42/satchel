import type { Item } from '../types'
import { dbPromise } from './db'
import { makeItem } from './items'

/** A working copy of the library while many files are being filed under one folder. */
export type Tree = {
  rootId: string
  items: Item[]
  /** Folder ids by path below the root, such as "Week 1/Day 2". The root itself is "". */
  dirs: Record<string, string>
}

export async function loadTree(rootId: string, dirs: Record<string, string> = {}): Promise<Tree> {
  return { rootId, items: await (await dbPromise).getAll('items'), dirs: { ...dirs, '': rootId } }
}

/** The id of the sub-folder at this path, creating whatever is missing. */
export async function ensureDir(tree: Tree, path: string[]): Promise<string> {
  let parentId = tree.rootId
  for (const [depth, name] of path.entries()) {
    const key = path.slice(0, depth + 1).join('/')
    let dir =
      tree.items.find((i) => i.id === tree.dirs[key]) ??
      tree.items.find((i) => i.kind === 'folder' && i.parentId === parentId && i.name === name)
    if (!dir) {
      dir = makeItem({ kind: 'folder', parentId, name })
      await (await dbPromise).put('items', dir)
      tree.items.push(dir)
    }
    tree.dirs[key] = dir.id
    parentId = dir.id
  }
  return parentId
}

/** Every file under the root, at any depth. */
export function filesIn(tree: Tree): Item[] {
  const inside = new Set([tree.rootId])
  let before = 0
  while (inside.size !== before) {
    before = inside.size
    for (const i of tree.items)
      if (i.kind === 'folder' && i.parentId && inside.has(i.parentId)) inside.add(i.id)
  }
  return tree.items.filter((i) => i.kind === 'file' && i.parentId && inside.has(i.parentId))
}

export const nameTaken = (tree: Tree, parentId: string) => (name: string) =>
  tree.items.some((i) => i.parentId === parentId && i.name === name)
