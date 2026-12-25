import { Plus, Search } from 'lucide-react'
import { useSnap } from '../data/store'
import { useOnline } from '../lib/send'
import type { OpenSheet } from '../sheets/types'

type Props = {
  query: string
  setQuery: (query: string) => void
  /** Where new things go: the folder on screen, or null for the top level. */
  parentId: string | null
  openSheet: OpenSheet
}

export function TopBar({ query, setQuery, parentId, openSheet }: Props) {
  return (
    <div className={`topbar ${parentId ? 'inside' : ''}`}>
      <a className="brand" href="#/">
        <img src="/icon-192.png" alt="" width={32} height={32} />
        Satchel
      </a>
      <label className="search">
        <Search size={18} aria-hidden />
        <input
          type="search"
          aria-label="Search"
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <DeviceButton openSheet={openSheet} />
      <button className="primary add" onClick={() => openSheet({ type: 'add', parentId })}>
        <Plus size={20} />
        Add
      </button>
    </div>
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
