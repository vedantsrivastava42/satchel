import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { Sidebar } from './components/Sidebar'
import { Toaster } from './components/Toaster'
import { TransferBar } from './components/TransferBar'
import { useSnap } from './data/store'
import { useHash } from './lib/route'
import { useArrivalMessages } from './hooks/useArrivalMessages'
import { useDropAndPaste } from './hooks/useDropAndPaste'
import { useLaunchActions } from './hooks/useLaunchActions'
import { useLinkedFolders } from './hooks/useLinkedFolders'
import { FolderView } from './screens/FolderView'
import { Home } from './screens/Home'
import { NoteEditor } from './screens/NoteEditor'
import { Results } from './screens/Results'
import { Sheets } from './sheets/Sheets'
import type { SheetState } from './sheets/types'

export function App() {
  const snap = useSnap()
  const hash = useHash()
  const [sheet, openSheet] = useState<SheetState | null>(null)
  const [query, setQuery] = useState('')
  const [, , kind, id] = /^#\/((\w)\/([\w-]+))?/.exec(hash) ?? []
  const current = id ? snap.items.get(id) : undefined
  const folder = kind === 'f' && current?.kind === 'folder' ? current : undefined
  const note = kind === 'n' && current?.kind === 'note' ? current : undefined
  const parentId = folder?.id ?? note?.parentId ?? null

  useEffect(() => setQuery(''), [hash])
  useEffect(() => void scrollTo(0, 0), [id])

  useLaunchActions(openSheet)
  useArrivalMessages()
  useLinkedFolders()
  const dragging = useDropAndPaste(parentId, openSheet)

  if (!snap.ready) return null
  return (
    <div className="app">
      <Sidebar active={parentId} openSheet={openSheet} />
      <main>
        <TransferBar />
        {note ? (
          <NoteEditor key={note.id} note={note} openSheet={openSheet} />
        ) : query ? (
          <Results query={query} setQuery={setQuery} openSheet={openSheet} />
        ) : folder ? (
          <FolderView key={folder.id} folder={folder} openSheet={openSheet} />
        ) : (
          <Home openSheet={openSheet} setQuery={setQuery} />
        )}
      </main>
      {!note && (
        <button className="fab" onClick={() => openSheet({ type: 'add', parentId })}>
          <Plus size={22} />
          Add
        </button>
      )}
      <Sheets sheet={sheet} openSheet={openSheet} />
      {dragging && (
        <div className="dropzone">
          <p>Drop to add{folder ? ` to ${folder.name}` : ''}</p>
        </div>
      )}
      <Toaster />
    </div>
  )
}
