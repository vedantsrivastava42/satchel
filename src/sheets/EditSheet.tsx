import { useState } from 'react'
import { Download, ExternalLink, Send, Share2, Trash2 } from 'lucide-react'
import { canShare, openItem, saveCopy, shareFile } from '../actions/open'
import { Cover } from '../components/library/Cover'
import { Colors } from '../components/ui/Colors'
import { FolderSelect } from '../components/ui/FolderSelect'
import { Sheet } from '../components/ui/Sheet'
import { nameOf } from '../data/devices'
import { moveItems, patchItem } from '../data/items'
import { thisDevice } from '../lib/device'
import { formatDate, formatSize } from '../lib/format'
import { cleanUrl } from '../lib/url'
import type { Item } from '../types'
import type { OpenSheet } from './types'

export function EditSheet({ item, openSheet }: { item: Item; openSheet: OpenSheet }) {
  const [name, setName] = useState(item.name)
  const [note, setNote] = useState(item.note)
  const [url, setUrl] = useState(item.url ?? '')
  const [color, setColor] = useState(item.color)
  const [parent, setParent] = useState(item.parentId)
  const folder = item.kind === 'folder'
  const goodUrl = item.kind !== 'link' || !!cleanUrl(url)
  const save = async () => {
    await patchItem(item.id, {
      name: name.trim() || item.name,
      note: note.trim(),
      color,
      ...(item.kind === 'link' ? { url: cleanUrl(url)! } : {}),
    })
    if (parent !== item.parentId) await moveItems([item.id], parent)
    openSheet(null)
  }
  const kind = folder ? (item.parentId ? 'folder' : 'collection') : item.kind
  return (
    <Sheet
      title={`Edit ${kind}`}
      onClose={() => openSheet(null)}
      footer={
        <button className="primary" disabled={!goodUrl} onClick={() => void save()}>
          Save changes
        </button>
      }
    >
      <div className={`about ${folder ? '' : 'pictured'}`}>
        {!folder && <Cover item={item} />}
        <div className="quick">
          {!folder && (
            <button
              onClick={() => {
                openItem(item)
                openSheet(null)
              }}
            >
              <ExternalLink size={17} />
              Open
            </button>
          )}
          <button onClick={() => openSheet({ type: 'send', ids: [item.id] })}>
            <Send size={17} />
            Send
          </button>
          {item.kind === 'file' && (
            <button onClick={() => void saveCopy(item)}>
              <Download size={17} />
              Save to {thisDevice}
            </button>
          )}
          {item.kind === 'file' && canShare(item) && (
            <button onClick={() => void shareFile(item)}>
              <Share2 size={17} />
              Share
            </button>
          )}
          <button className="danger" onClick={() => openSheet({ type: 'delete', ids: [item.id] })}>
            <Trash2 size={17} />
            Delete
          </button>
        </div>
      </div>
      <label>
        Name
        <input value={name} maxLength={255} onChange={(e) => setName(e.target.value)} />
      </label>
      {item.kind === 'link' && (
        <label>
          Link
          <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
      )}
      <label>
        Description
        <textarea
          rows={folder ? 6 : 4}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={
            folder ? 'Notes about this collection. Headings, lists and **bold** work.' : 'What is this for?'
          }
        />
      </label>
      <label>
        Kept in
        <FolderSelect value={parent} onChange={setParent} without={folder ? [item.id] : undefined} />
      </label>
      {folder && parent === null && <Colors value={color} onChange={setColor} />}
      <p className="facts">
        {item.kind === 'file' && `${formatSize(item.size)}. `}Added {formatDate(item.createdAt)}
        {item.from && ` from ${item.from}`}.
        {Object.entries(item.sentTo ?? {}).map(
          ([d, at]) => ` ${at >= item.updatedAt ? 'On' : 'Older version on'} ${nameOf(d)}.`,
        )}
      </p>
    </Sheet>
  )
}
