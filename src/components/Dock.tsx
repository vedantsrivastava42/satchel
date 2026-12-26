import { useEffect } from 'react'
import { LayoutGrid, Plus, Search } from 'lucide-react'
import { useSnap } from '../data/store'
import { useOnline } from '../lib/send'
import type { OpenSheet } from '../sheets/types'

type Props = {
  /** Where new things go: the folder on screen, or null for the top level. */
  parentId: string | null
  searching: boolean
  setSearching: (on: boolean) => void
  openSheet: OpenSheet
}

/** The tray of tools at the bottom of every page. */
export function Dock({ parentId, searching, setSearching, openSheet }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, select, dialog')
      if (typing || !(e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey)))) return
      e.preventDefault()
      setSearching(true)
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])
  const home = !searching && parentId === null
  return (
    <nav className="dock" aria-label="Main">
      <a
        className={`icon ${home ? 'on' : ''}`}
        href="#/"
        aria-label="Library"
        title="Library"
        onClick={() => setSearching(false)}
      >
        <LayoutGrid size={21} />
      </a>
      <button
        className={`icon ${searching ? 'on' : ''}`}
        aria-label="Search"
        title="Search"
        aria-pressed={searching}
        onClick={() => setSearching(!searching)}
      >
        <Search size={21} />
      </button>
      <DeviceButton openSheet={openSheet} />
      <button className="primary add" onClick={() => openSheet({ type: 'add', parentId })}>
        <Plus size={20} />
        Add
      </button>
    </nav>
  )
}

function DeviceButton({ openSheet }: { openSheet: OpenSheet }) {
  const { devices } = useSnap()
  const online = useOnline()
  const connected = devices.filter((d) => online(d.id)).map((d) => d.name)
  const label = devices.length ? 'Not connected' : 'Connect a device'
  return (
    <button className="device-button" onClick={() => openSheet({ type: 'devices' })}>
      <i className={`dot ${connected.length ? 'on' : ''}`} />
      <span>{connected.join(', ') || label}</span>
    </button>
  )
}
