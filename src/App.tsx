import { useEffect, useState } from 'react'
import { Dock } from './components/shell/Dock'
import { TransferBar } from './components/shell/TransferBar'
import { Toaster } from './components/ui/Toaster'
import { useSnap } from './data/store'
import { useArrivalMessages } from './hooks/useArrivalMessages'
import { useDropAndPaste } from './hooks/useDropAndPaste'
import { useLaunchActions } from './hooks/useLaunchActions'
import { useLinkedFolders } from './hooks/useLinkedFolders'
import { useUpdates } from './hooks/useUpdates'
import { useHash } from './lib/route'
import { FolderView } from './screens/FolderView'
import { Home } from './screens/Home'
import { NoteEditor } from './screens/NoteEditor'
import { Search } from './screens/Search'
import { Sheets } from './sheets/Sheets'
import type { SheetState } from './sheets/types'

export function App() {
  const snap = useSnap()
  const hash = useHash()
  const [sheet, openSheet] = useState<SheetState | null>(null)
  const [searching, setSearching] = useState(false)
  const [, , kind, id] = /^#\/((\w)\/([\w-]+))?/.exec(hash) ?? []
  const current = id ? snap.items.get(id) : undefined
  const folder = kind === 'f' && current?.kind === 'folder' ? current : undefined
  const note = kind === 'n' && current?.kind === 'note' ? current : undefined
  const parentId = folder?.id ?? note?.parentId ?? null

  useEffect(() => setSearching(false), [hash])
  useEffect(() => void scrollTo(0, 0), [id])

  useLaunchActions(openSheet)
  useArrivalMessages()
  useLinkedFolders()
  useUpdates()
  const dragging = useDropAndPaste(parentId, openSheet)

  if (!snap.ready) return null
  return (
    <div className="app">
      <main>
        <TransferBar />
        {note ? (
          <NoteEditor key={note.id} note={note} openSheet={openSheet} />
        ) : searching ? (
          <Search openSheet={openSheet} />
        ) : folder ? (
          <FolderView key={folder.id} folder={folder} openSheet={openSheet} />
        ) : (
          <Home openSheet={openSheet} />
        )}
      </main>
      {!note && (
        <Dock parentId={parentId} searching={searching} setSearching={setSearching} openSheet={openSheet} />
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
