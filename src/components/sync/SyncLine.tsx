import { useEffect, useState } from 'react'
import { FolderSync } from 'lucide-react'
import { reportCheck } from '../../actions/reportCheck'
import { type Check, checkSource, sourceFor } from '../../data/linkedFolders'
import { getSnap, pathOf, useSnap } from '../../data/store'
import { formatDate } from '../../lib/format'
import type { OpenSheet } from '../../sheets/types'
import type { Item } from '../../types'
import { NeedsPermission } from './FolderPermission'

/** Sync status of the open folder. Checks for new files when shown. */
export function SyncLine({ folder, openSheet }: { folder: Item; openSheet: OpenSheet }) {
  const { devices } = useSnap()
  const source = sourceFor(folder.id)
  const root = source && getSnap().items.get(source.folderId)
  const [check, setCheck] = useState<Check | null>(null)
  const run = async (quiet: boolean) => {
    if (!source || !root) return
    setCheck(null)
    // Browsers only ask for permission right after a tap
    const mayAsk = !quiet || !!navigator.userActivation?.isActive
    const result = await checkSource(source.folderId, mayAsk).catch(() => null)
    setCheck(result)
    if (result) reportCheck(result, root.name, quiet)
  }
  useEffect(() => void run(true), [source?.folderId])
  const synced = pathOf(folder.id).findLast((f) => f.syncTo?.length)
  const to = devices.filter((d) => synced?.syncTo?.includes(d.id)).map((d) => d.name)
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
