import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { isIOS, isInstalled } from '../lib/device'

type InstallEvent = Event & { prompt: () => Promise<unknown> }

let installEvent: InstallEvent | null = null

const installSubs = new Set<() => void>()

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installEvent = e as InstallEvent
  for (const f of installSubs) f()
})

export function InstallHint() {
  const [, tick] = useState(0)
  const [gone, setGone] = useState(() => localStorage.getItem('install-hint') === 'off')
  useEffect(() => {
    const f = () => tick((n) => n + 1)
    installSubs.add(f)
    return () => void installSubs.delete(f)
  }, [])
  if (gone || isInstalled() || (!installEvent && !isIOS)) return null
  const hide = () => (localStorage.setItem('install-hint', 'off'), setGone(true))
  return (
    <div className="install">
      <p>
        {installEvent ? (
          'Install Satchel to open it like any other app.'
        ) : (
          <>
            To install, tap <b>Share</b> in Safari, then <b>Add to Home Screen</b>. Do this before adding
            files.
          </>
        )}
      </p>
      {installEvent && (
        <button
          className="primary"
          onClick={() => void installEvent!.prompt().then(() => ((installEvent = null), hide()))}
        >
          Install
        </button>
      )}
      <button className="icon" aria-label="Dismiss" onClick={hide}>
        <X size={18} />
      </button>
    </div>
  )
}
