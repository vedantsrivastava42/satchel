import { useEffect, useState } from 'react'
import { Sheet } from '../components/ui/Sheet'
import { isPhone, thisDevice } from '../lib/device'
import type { OpenSheet } from './types'

export function StorageSheet({ openSheet }: { openSheet: OpenSheet }) {
  const [kept, setKept] = useState(false)
  useEffect(() => void navigator.storage?.persisted?.().then(setKept), [])
  return (
    <Sheet title="Where your files are" onClose={() => openSheet(null)}>
      <dl className="where">
        <dt>On this {thisDevice}, inside Satchel</dt>
        <dd>
          Adding a file puts a copy in Satchel's own storage in this browser. The original stays where it was.
          Nothing is uploaded to a server.
        </dd>
        <dt>Not in {isPhone ? 'your Files or Downloads' : 'Finder or Downloads'}</dt>
        <dd>
          To put a copy there, {isPhone ? 'tap' : 'click'} <b>⋯</b> next to a file, then{' '}
          <b>Save to {thisDevice}</b>.
        </dd>
        <dt>Deleted if you clear this browser's data</dt>
        <dd>
          Removing the installed app can delete them too, so keep the originals of anything important.
          {kept && ' The browser has agreed not to clear them by itself when space runs low.'}
        </dd>
      </dl>
    </Sheet>
  )
}
