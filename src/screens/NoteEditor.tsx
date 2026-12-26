import { useEffect, useRef, useState } from 'react'
import { Ellipsis, Send } from 'lucide-react'
import { sendTo } from '../actions/send'
import { Crumbs } from '../components/ui/Crumbs'
import { FolderSelect } from '../components/ui/FolderSelect'
import { Formatted } from '../components/ui/Formatted'
import { moveItems, patchItem, removeItems } from '../data/items'
import { getSnap, useSnap } from '../data/store'
import { useOnline } from '../hooks/useOnline'
import { plainText } from '../lib/plainText'
import type { OpenSheet } from '../sheets/types'
import type { Item } from '../types'

const textOf = (name: string, body = '') => `${name}\0${body}`

export function NoteEditor({ note, openSheet }: { note: Item; openSheet: OpenSheet }) {
  const { devices } = useSnap()
  const online = useOnline()
  const [name, setName] = useState(note.name)
  const [body, setBody] = useState(note.body ?? '')
  const [editing, setEditing] = useState(!note.body)
  /** saved: what was typed at the last save. stored: what that save wrote. */
  const original = textOf(note.name, note.body)
  const latest = useRef({ name, body, saved: original, stored: original })
  latest.current.name = name
  latest.current.body = body

  const save = async () => {
    const draft = latest.current
    const typed = textOf(draft.name, draft.body)
    if (typed === draft.saved) return
    draft.saved = typed
    const title = draft.name.trim() || plainText(draft.body).slice(0, 60)
    draft.stored = textOf(title, draft.body)
    await patchItem(note.id, { name: title, body: draft.body })
  }
  useEffect(() => {
    const t = setTimeout(() => void save(), 500)
    return () => clearTimeout(t)
  }, [name, body])
  useEffect(() => {
    const saveNow = () => void save()
    document.addEventListener('visibilitychange', saveNow)
    return () => {
      document.removeEventListener('visibilitychange', saveNow)
      const empty = !latest.current.name.trim() && !latest.current.body.trim()
      if (empty && getSnap().items.has(note.id)) void removeItems([note.id])
      else void save()
    }
  }, [])
  // Show a newer copy that arrives while reading
  useEffect(() => {
    const incoming = textOf(note.name, note.body)
    if (editing || incoming === latest.current.stored) return
    setName(note.name)
    setBody(note.body ?? '')
    latest.current.saved = latest.current.stored = incoming
  }, [note.updatedAt])
  const send = async () => {
    await save()
    if (devices.length === 1) await sendTo([note.id], [devices[0].id], online)
    else openSheet({ type: 'send', ids: [note.id] })
  }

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
          <button onClick={() => void send()}>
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
