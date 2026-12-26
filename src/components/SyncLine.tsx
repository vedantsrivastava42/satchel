import { useEffect, useState } from 'react'
import { FolderSync } from 'lucide-react'
import { type Check, checkSource, sourceFor } from '../data/linkedFolders'
import { getSnap, pathOf, useSnap } from '../data/store'
import { formatDate } from '../lib/format'
import { reportCheck } from '../lib/reportCheck'
import type { OpenSheet } from '../sheets/types'
import type { Item } from '../types'
import { NeedsPermission } from './FolderPermission'

/** Shown when this folder, or one it sits in, is linked or syncing. Opening it checks for new files. */
export function SyncLine({ folder, openSheet }: { folder: Item; openSheet: OpenSheet }) {
  const { devices } = useSnap()
  const source = sourceFor(folder.id)
  const root = source && getSnap().items.get(source.folderId)
  const [check, setCheck] = useState<Check | null>(null)
  const run = async (quiet: boolean) => {
    if (!source || !root) return
    setCheck(null)
    // The browser only shows its permission question right after a tap
    const r = await checkSource(source.folderId, !quiet || !!navigator.userActivation?.isActive).catch(
      () => null,
    )
    setCheck(r)
    if (r) reportCheck(r, root.name, quiet)
  }
  useEffect(() => void run(true), [source?.folderId])
  const holder = pathOf(folder.id)
    .reverse()
    .find((p) => p.syncTo?.length)
  const to = devices.filter((d) => holder?.syncTo?.includes(d.id)).map((d) => d.name)
  if (!source && !to.length) return null
  return (
    <div className="sync-line">
      <FolderSync size={17} aria-hidden />
      <p>
        {source &&
          (check?.state === 'ask' ? (
            <NeedsPermission names={[source.name]} />
          ) : check?.state === 'missing' ? (
            <>“{source.name}” was moved or deleted on this device.</>
          ) : (
            <>
              Linked to “{source.name}” on this device
              {source.checkedAt > 0 && `, checked ${formatDate(source.checkedAt)}`}.
            </>
          ))}
        {to.length > 0 && ` New files go to ${to.join(' and ')}.`}
      </p>
      {check?.state === 'ask' ? (
        <button onClick={() => void run(false)}>Allow</button>
      ) : check?.state === 'missing' && root ? (
        <button onClick={() => openSheet({ type: 'sync', id: root.id })}>Fix</button>
      ) : null}
    </div>
  )
}
