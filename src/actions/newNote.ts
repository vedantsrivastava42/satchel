import { keepStorage, makeItem, putItem } from '../data/items'
import { navigate } from '../lib/route'
import type { OpenSheet } from '../sheets/types'

/** Create a note and open it. */
export async function newNote(parentId: string | null, openSheet: OpenSheet, body = '', name = '') {
  const item = makeItem({ kind: 'note', parentId, name, body })
  await putItem(item)
  keepStorage()
  openSheet(null)
  navigate(`/n/${item.id}`)
}
