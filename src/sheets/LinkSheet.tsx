import { useState } from 'react'
import { sendTo } from '../actions/send'
import { FolderSelect } from '../components/ui/FolderSelect'
import { Sheet } from '../components/ui/Sheet'
import { showToast } from '../components/ui/Toaster'
import { keepStorage, makeItem, putItem } from '../data/items'
import { useOnline } from '../hooks/useOnline'
import { useSendTo } from '../hooks/useSendTo'
import { cleanUrl, titleFromUrl } from '../lib/url'
import type { OpenSheet } from './types'

export function LinkSheet({
  parentId,
  url: url0 = '',
  title: title0 = '',
  openSheet,
}: {
  parentId: string | null
  url?: string
  title?: string
  openSheet: OpenSheet
}) {
  const [url, setUrl] = useState(url0)
  const [title, setTitle] = useState(title0)
  const [note, setNote] = useState('')
  const [dest, setDest] = useState(parentId)
  const online = useOnline()
  const { to, toggles, verb } = useSendTo()
  const good = cleanUrl(url)
  const save = async () => {
    if (!good) return
    const item = makeItem({
      kind: 'link',
      parentId: dest,
      name: title.trim() || titleFromUrl(good),
      url: good,
      note: note.trim(),
    })
    await putItem(item)
    keepStorage()
    openSheet(null)
    if (to.length) await sendTo([item.id], to, online)
    else showToast('Link saved')
  }
  return (
    <Sheet
      title="Add a link"
      onClose={() => openSheet(null)}
      footer={
        <button className="primary" disabled={!good} onClick={() => void save()}>
          {verb}
        </button>
      }
    >
      <label>
        Link
        <input
          type="url"
          inputMode="url"
          data-focus
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://claude.ai/…"
        />
        {url.trim() && !good && <em className="hint bad">This doesn't look like a web link</em>}
      </label>
      <label>
        Title
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={good ? titleFromUrl(good) : 'Optional'}
        />
      </label>
      <label>
        Description
        <textarea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What is this for? (optional)"
        />
      </label>
      <label>
        Put in
        <FolderSelect value={dest} onChange={setDest} />
      </label>
      {toggles}
    </Sheet>
  )
}
