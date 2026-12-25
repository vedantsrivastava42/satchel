import type { Item } from '../types'

export const SORTS = {
  activity: 'Recent activity',
  name: 'Name, A to Z',
  nameDesc: 'Name, Z to A',
  added: 'Newest added',
} as const

export type Sort = keyof typeof SORTS

/** Folders always come before files; within each, the chosen order. */
export function sorter(sort: Sort, activity: Map<string, number>) {
  const name = (a: Item, b: Item) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  const by: Record<Sort, (a: Item, b: Item) => number> = {
    activity: (a, b) => (activity.get(b.id) ?? 0) - (activity.get(a.id) ?? 0),
    name,
    nameDesc: (a, b) => name(b, a),
    added: (a, b) => b.createdAt - a.createdAt,
  }
  return (a: Item, b: Item) =>
    Number(b.kind === 'folder') - Number(a.kind === 'folder') || by[sort](a, b) || name(a, b)
}
