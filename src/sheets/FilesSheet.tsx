import { useEffect, useState } from 'react'
import { sendTo } from '../actions/send'
import { FolderSelect } from '../components/ui/FolderSelect'
import { Sheet } from '../components/ui/Sheet'
import { showToast } from '../components/ui/Toaster'
import { addFolders } from '../data/addFolders'
import { nameOf } from '../data/devices'
import { type Picked, addFiles, patchItem } from '../data/items'
import { canLink, linkFolder } from '../data/linkedFolders'
import { type Choice, type Match, findMatches } from '../data/matches'
import { pathOf } from '../data/store'
import { useOnline } from '../hooks/useOnline'
import { useSendTo } from '../hooks/useSendTo'
import { isPhone, thisDevice } from '../lib/device'
import { plural } from '../lib/format'
import { navigate } from '../lib/route'
import { AlreadyHere } from './parts/AlreadyHere'
import { SyncNeedsChrome } from './parts/LinkedFolder'
import { PickedList } from './parts/PickedList'
import type { OpenSheet } from './types'

export function FilesSheet({
  parentId,
  picked,
  handle,
  openSheet,
}: {
  parentId: string | null
  picked: Picked[]
  handle?: FileSystemDirectoryHandle
  openSheet: OpenSheet
}) {
  const [dest, setDest] = useState(parentId)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [matches, setMatches] = useState<Match[] | null>(null)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [keep, setKeep] = useState(true)
  const online = useOnline()
  const { to, toggles, verb } = useSendTo()
  /** Files that aren't in a picked folder. */
  const loose = picked.filter((p) => !p.path.length).map((p) => p.file)
  const single = picked.length === 1 && loose.length === 1
  /** Names of the picked folders. */
  const tops = new Set(picked.filter((p) => p.path.length).map((p) => p.path[0]))
  // Files merged into an existing folder don't need a place
  const needsPlace =
    loose.length > 0 || [...tops].some((t) => !matches?.some((m) => m.name === t) || choices[t] === 'both')

  useEffect(() => {
    let live = true
    setMatches(null)
    findMatches(picked, dest).then(
      (m) => live && setMatches(m),
      () => live && setMatches([]),
    )
    return () => void (live = false)
  }, [picked, dest])

  const choose = (m: Match, c: Choice) => {
    setChoices({ ...choices, [m.name]: c })
    // A second copy goes beside the first, not inside it
    if (c === 'both' && pathOf(dest).some((p) => p.id === m.folder.id)) setDest(m.folder.parentId)
  }

  const savedMessage = () => {
    const updated = (matches ?? []).filter((m) => choices[m.name] !== 'both')
    if (loose.length || !updated.length) return `${plural(picked.length, 'file')} saved on this ${thisDevice}`
    const nothingNew = updated.every((m) => choices[m.name] !== 'replace' && !m.added && !m.changed)
    return nothingNew && updated.length === tops.size ? 'Already up to date' : 'Folder updated'
  }

  const save = async () => {
    setBusy(true)
    try {
      const ids = loose.length ? await addFiles(loose, dest, single ? note.trim() : '') : []
      const folders = await addFolders(picked, dest, matches ?? [], choices)
      const roots = Object.values(folders)
      if (handle && keep && roots.length === 1) {
        await patchItem(roots[0], { syncTo: to }, false)
        await linkFolder(roots[0], handle)
      }
      openSheet(null)
      if (to.length) await sendTo([...ids, ...roots], to, online, true)
      else showToast(savedMessage())
      const show = roots.length === 1 && !loose.length ? roots[0] : dest
      if (show) navigate(`/f/${show}`)
    } catch (e) {
      setBusy(false)
      showToast(
        (e as Error).name === 'QuotaExceededError'
          ? 'Not enough space on this device'
          : `Could not save: ${(e as Error).message}`,
      )
    }
  }
  return (
    <Sheet
      title={`Add ${picked.length === 1 ? '1 file' : `${picked.length} files`}`}
      onClose={() => openSheet(null)}
      footer={
        <button className="primary" disabled={busy || !matches} onClick={() => void save()}>
          {busy ? 'Saving…' : matches ? verb : 'Checking for copies…'}
        </button>
      }
    >
      <PickedList picked={picked} />
      {matches?.map((m) => (
        <AlreadyHere
          key={m.name}
          match={m}
          choice={choices[m.name] ?? 'merge'}
          onChange={(c) => choose(m, c)}
        />
      ))}
      {needsPlace && (
        <label>
          Put in
          <FolderSelect value={dest} onChange={setDest} />
        </label>
      )}
      {single && (
        <label>
          Description
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What is this for? (optional)"
          />
        </label>
      )}
      {toggles}
      {tops.size > 0 && !canLink() && !isPhone && (
        <div className="block">
          <SyncNeedsChrome />
        </div>
      )}
      {handle && (
        <label className="toggle tall">
          <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          <span>
            <b>Keep in sync</b>Files you add to “{handle.name}” on this device later show up here when you
            open it{to.length ? `, and go to ${to.map(nameOf).join(' and ')} too` : ''}.
          </span>
        </label>
      )}
    </Sheet>
  )
}
