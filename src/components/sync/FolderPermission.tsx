import { useEffect, useState } from 'react'
import { FolderSync } from 'lucide-react'
import { checkAllSources, sourcesToAllow } from '../../data/linkedFolders'
import { useSnap } from '../../data/store'
import { plural } from '../../lib/format'
import type { Source } from '../../types'
import { showToast } from '../ui/Toaster'

/** Browsers drop folder permission on a refresh and need a tap to give it back. */
export function NeedsPermission({ names }: { names: string[] }) {
  return (
    <>
      Satchel needs permission to read {names.map((name) => `“${name}”`).join(' and ')} again. If the browser
      offers “Allow on every visit”, choose that and it won't ask again.
    </>
  )
}

/** Home page: linked folders waiting for permission. */
export function FolderPermission() {
  const { sources } = useSnap()
  const [waiting, setWaiting] = useState<Source[]>([])
  useEffect(() => {
    let live = true
    const look = async () => {
      const found = await sourcesToAllow()
      if (live) setWaiting(found)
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
    const stillWaiting = await sourcesToAllow()
    setWaiting(stillWaiting)
    if (count) showToast(`${plural(count, 'file')} came in from your linked folders`)
    else if (!stillWaiting.length) showToast('Your linked folders are up to date')
  }
  if (!waiting.length) return null
  return (
    <div className="sync-line">
      <FolderSync size={17} aria-hidden />
      <p>
        <NeedsPermission names={waiting.map((source) => source.name)} />
      </p>
      <button onClick={() => void allow()}>Allow</button>
    </div>
  )
}
