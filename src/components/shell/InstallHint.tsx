import { useState } from 'react'
import { X } from 'lucide-react'
import { createStore } from '../../lib/createStore'
import { isIOS, isInstalled } from '../../lib/device'

type InstallEvent = Event & { prompt: () => Promise<unknown> }

/** Set when the browser offers to install the app. iPhones never do. */
const installEvent = createStore<InstallEvent | null>(null)

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installEvent.set(e as InstallEvent)
})

export function InstallHint() {
  const event = installEvent.use()
  const [hidden, setHidden] = useState(() => localStorage.getItem('install-hint') === 'off')
  if (hidden || isInstalled() || (!event && !isIOS)) return null

  const hide = () => {
    localStorage.setItem('install-hint', 'off')
    setHidden(true)
  }
  const install = async () => {
    await event!.prompt()
    installEvent.set(null)
    hide()
  }
  return (
    <div className="install">
      {event ? (
        <p>Install Satchel to open it like any other app.</p>
      ) : (
        <p>
          To install, tap <b>Share</b> in Safari, then <b>Add to Home Screen</b>. Do this before adding files.
        </p>
      )}
      {event && (
        <button className="primary" onClick={() => void install()}>
          Install
        </button>
      )}
      <button className="icon" aria-label="Dismiss" onClick={hide}>
        <X size={18} />
      </button>
    </div>
  )
}
