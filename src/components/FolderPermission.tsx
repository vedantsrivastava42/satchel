import { useEffect, useState } from 'react'
import { FolderSync } from 'lucide-react'
import { checkAllSources, sourcesToAllow } from '../data/linkedFolders'
import { useSnap } from '../data/store'
import { plural } from '../lib/format'
import { showToast } from './Toaster'

/** Browsers take back permission to read a linked folder on a refresh, and only return it after a tap. */
export function NeedsPermission({ names }: { names: string[] }) {
  return (
    <>
      Satchel needs permission to read {names.map((n) => `“${n}”`).join(' and ')} again. If the browser offers
      “Allow on every visit”, choose that and it won't ask again.
    </>
  )
}

/** On the home page: linked folders that can't be checked until the browser is told it's fine. */
export function FolderPermission() {
  const { sources } = useSnap()
  const [names, setNames] = useState<string[]>([])
  useEffect(() => {
    let live = true
    const look = async () => {
      const waiting = await sourcesToAllow()
      if (live) setNames(waiting.map((s) => s.name))
    }
    void look()
    addEventListener('focus', look)
    return () => {
      live = false
      removeEventListener('focus', look)
    }
  }, [sources])
  const allow = async () => {
    const count = await checkAllSources(true)
    const waiting = await sourcesToAllow()
    setNames(waiting.map((s) => s.name))
    if (count) showToast(`${plural(count, 'file')} came in from your linked folders`)
    else if (!waiting.length) showToast('Your linked folders are up to date')
  }
  if (!names.length) return null
  return (
    <div className="sync-line">
      <FolderSync size={17} aria-hidden />
      <p>
        <NeedsPermission names={names} />
      </p>
      <button onClick={() => void allow()}>Allow</button>
    </div>
  )
}
