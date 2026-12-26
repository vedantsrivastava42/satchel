import { useRef } from 'react'
import { File as FileIcon, FolderPlus, FolderUp, Link2, NotebookPen } from 'lucide-react'
import { newNote } from '../actions/newNote'
import { chooseFolder, fromInput } from '../actions/pick'
import { Sheet } from '../components/ui/Sheet'
import { showToast } from '../components/ui/Toaster'
import { canLink, pickedFrom } from '../data/linkedFolders'
import type { OpenSheet } from './types'

export function AddSheet({ parentId, openSheet }: { parentId: string | null; openSheet: OpenSheet }) {
  const files = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const canFolder = 'webkitdirectory' in HTMLInputElement.prototype
  const picked = (l: FileList | null) => {
    const p = l ? fromInput(l) : []
    if (p.length) openSheet({ type: 'files', parentId, picked: p })
    else showToast('Nothing to add there')
  }
  const inside = parentId !== null
  const pickFolder = async () => {
    if (!canLink()) return folder.current!.click()
    const handle = await chooseFolder()
    if (!handle) return
    const p = await pickedFrom(handle)
    if (p.length) openSheet({ type: 'files', parentId, picked: p, handle })
    else showToast('That folder is empty')
  }
  return (
    <Sheet title="Add" onClose={() => openSheet(null)}>
      <div className="choices">
        <button onClick={() => files.current!.click()}>
          <FileIcon />
          <span>
            <b>Files</b>PDFs, documents, images, anything
          </span>
        </button>
        {canFolder && (
          <button onClick={() => void pickFolder()}>
            <FolderUp />
            <span>
              <b>A whole folder</b>Keeps its sub-folders as they are
            </span>
          </button>
        )}
        <button onClick={() => openSheet({ type: 'link', parentId })}>
          <Link2 />
          <span>
            <b>Link</b>A Claude document or any web page
          </span>
        </button>
        <button onClick={() => void newNote(parentId, openSheet)}>
          <NotebookPen />
          <span>
            <b>Note</b>Write or paste formatted text
          </span>
        </button>
        <button onClick={() => openSheet({ type: 'folder', parentId })}>
          <FolderPlus />
          <span>
            <b>{inside ? 'New folder' : 'New collection'}</b>
            {inside ? 'Inside this one' : 'A home for one topic'}
          </span>
        </button>
      </div>
      <input ref={files} type="file" multiple hidden onChange={(e) => picked(e.target.files)} />
      <input
        ref={(el) => {
          folder.current = el
          el?.setAttribute('webkitdirectory', '')
        }}
        type="file"
        multiple
        hidden
        onChange={(e) => picked(e.target.files)}
      />
    </Sheet>
  )
}
