import { useEffect, useRef, useState } from 'react'
import { Ellipsis, Send } from 'lucide-react'
import { Crumbs } from '../components/Crumbs'
import { FolderSelect } from '../components/FolderSelect'
import { Formatted, plain } from '../components/Formatted'
import { moveItems, patchItem, removeItems } from '../data/items'
import { getSnap, useSnap } from '../data/store'
import { sendTo, useOnline } from '../lib/send'
import type { OpenSheet } from '../sheets/types'
import type { Item } from '../types'

export function NoteEditor({ note, openSheet }: { note: Item; openSheet: OpenSheet }) {
  const { devices } = useSnap()
  const online = useOnline()
  const [name, setName] = useState(note.name)
  const [body, setBody] = useState(note.body ?? '')
  const [editing, setEditing] = useState(!note.body)
  const latest = useRef({
    name,
    body,
    saved: `${note.name}\0${note.body ?? ''}`,
    stored: `${note.name}\0${note.body ?? ''}`,
  })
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
      if (!l.name.trim() && !l.body.trim() && getSnap().items.has(note.id))
        void removeItems([note.id]) // never written in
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
        <input
          className="note-title"
          aria-label="Title"
          placeholder="Title"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <div className="row-actions">
          <button onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Edit'}</button>
          <button
            onClick={() =>
              void save().then(() =>
                devices.length === 1
                  ? sendTo([note.id], [devices[0].id], online)
                  : openSheet({ type: 'send', ids: [note.id] }),
              )
            }
          >
            <Send size={17} />
            Send
          </button>
          <button
            className="icon"
            aria-label="More"
            onClick={() => void save().then(() => openSheet({ type: 'edit', id: note.id }))}
          >
            <Ellipsis size={20} />
          </button>
        </div>
      </div>
      <div className="note-where">
        In <FolderSelect value={note.parentId} onChange={(p) => void moveItems([note.id], p)} />
      </div>
      {editing ? (
        <textarea
          className="note-body"
          aria-label="Note"
          autoFocus={!!note.name}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={
            'Write or paste here.\n\n# Heading\n- list item\n- [ ] to do\n**bold**, tables and links work too'
          }
        />
      ) : (
        <Formatted text={body} />
      )}
    </article>
  )
}
