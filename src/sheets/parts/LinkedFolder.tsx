import { useState } from 'react'
import { FolderSync, RefreshCw } from 'lucide-react'
import { chooseFolder } from '../../actions/pick'
import { reportCheck } from '../../actions/reportCheck'
import { type Check, canLink, checkSource, linkFolder, unlinkFolder } from '../../data/linkedFolders'
import { useSnap } from '../../data/store'
import type { Item } from '../../types'

/** Link a collection to a folder on this computer, check it or unlink it. */
export function LinkedFolder({ item }: { item: Item }) {
  const source = useSnap().sources.get(item.id)
  const [busy, setBusy] = useState(false)

  const run = async (job: Promise<Check>) => {
    setBusy(true)
    try {
      reportCheck(await job, item.name)
    } finally {
      setBusy(false)
    }
  }
  const link = async () => {
    const handle = await chooseFolder()
    if (handle) await run(linkFolder(item.id, handle))
  }

  if (!canLink()) return <SyncNeedsChrome />
  if (!source)
    return (
      <>
        <p>
          Choose the same folder on this device. Files that are already here won't be copied again, and new
          ones come in whenever you open it.
        </p>
        <div className="row-actions">
          <button disabled={busy} onClick={() => void link()}>
            <FolderSync size={17} />
            {busy ? 'Comparing…' : 'Choose folder'}
          </button>
        </div>
      </>
    )
  return (
    <>
      <p>
        Linked to <b>{source.name}</b>. New and changed files come in when you open Satchel. Files you delete
        there stay here.
      </p>
      <div className="row-actions">
        <button disabled={busy} onClick={() => void run(checkSource(item.id, true))}>
          <RefreshCw size={16} />
          {busy ? 'Checking…' : 'Check now'}
        </button>
        <button disabled={busy} onClick={() => void unlinkFolder(item.id)}>
          Unlink
        </button>
      </div>
    </>
  )
}

export const SyncNeedsChrome = () => <p>Keeping a folder in sync needs Chrome or Edge on a laptop.</p>
