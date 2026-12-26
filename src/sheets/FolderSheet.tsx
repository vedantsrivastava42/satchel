import { useState } from 'react'
import { Colors } from '../components/ui/Colors'
import { Sheet } from '../components/ui/Sheet'
import { makeItem, nextColor, putItem } from '../data/items'
import { navigate } from '../lib/route'
import type { OpenSheet } from './types'

export function FolderSheet({ parentId, openSheet }: { parentId: string | null; openSheet: OpenSheet }) {
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [color, setColor] = useState<string>(nextColor)
  const top = parentId === null
  const save = async () => {
    const item = makeItem({
      kind: 'folder',
      parentId,
      name: name.trim(),
      note: note.trim(),
      color: top ? color : undefined,
    })
    await putItem(item)
    openSheet(null)
    navigate(`/f/${item.id}`)
  }
  return (
    <Sheet
      title={top ? 'New collection' : 'New folder'}
      onClose={() => openSheet(null)}
      footer={
        <button className="primary" disabled={!name.trim()} onClick={() => void save()}>
          Create
        </button>
      }
    >
      <label>
        Name
        <input
          data-focus
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && name.trim() && void save()}
          placeholder={top ? 'Interview prep' : 'Week 1'}
        />
      </label>
      <label>
        Description
        <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
      </label>
      {top && <Colors value={color} onChange={setColor} />}
    </Sheet>
  )
}
