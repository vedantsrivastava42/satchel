import { useState } from 'react'
import { FolderSync, RefreshCw } from 'lucide-react'
import { BraveHelp } from '../components/BraveHelp'
import { Sheet } from '../components/Sheet'
import { patchItem } from '../data/items'
import { canLink, checkSource, linkFolder, unlinkFolder } from '../data/linkedFolders'
import { useSnap } from '../data/store'
import { isBraveLaptop } from '../lib/device'
import { chooseFolder } from '../lib/pick'
import { reportCheck } from '../lib/reportCheck'
import type { OpenSheet } from './types'
import type { Item } from '../types'

export function SyncSheet({ item, openSheet }: { item: Item; openSheet: OpenSheet }) {
  const { sources, devices } = useSnap()
  const [busy, setBusy] = useState(false)
  const source = sources.get(item.id)
  const link = async () => {
    const handle = await chooseFolder()
    if (!handle) return
    setBusy(true)
    try {
      reportCheck(await linkFolder(item.id, handle), item.name)
    } finally {
      setBusy(false)
    }
  }
  const check = async () => {
    setBusy(true)
    try {
      reportCheck(await checkSource(item.id, true), item.name)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet title={`Sync ${item.name}`} onClose={() => openSheet(null)}>
      <fieldset className="block">
        <legend>Folder on this device</legend>
        {!canLink() && isBraveLaptop ? (
          <BraveHelp />
        ) : !canLink() ? (
          <p>
            Linking a folder works in Chrome or Edge on a laptop. Set it up there and new files can still sync
            to this device.
          </p>
        ) : source ? (
          <>
            <p>
              Linked to <b>{source.name}</b>. New and changed files come in when you open Satchel. Files you
              delete there stay here.
            </p>
            <div className="row-actions">
              <button disabled={busy} onClick={() => void check()}>
                <RefreshCw size={16} />
                {busy ? 'Checking…' : 'Check now'}
              </button>
              <button disabled={busy} onClick={() => void unlinkFolder(item.id)}>
                Unlink
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              Choose the same folder on this device. Files that are already here won't be copied again, and
              new ones come in whenever you open it.
            </p>
            <div className="row-actions">
              <button disabled={busy} onClick={() => void link()}>
                <FolderSync size={17} />
                {busy ? 'Comparing…' : 'Choose folder'}
              </button>
            </div>
          </>
        )}
      </fieldset>
      <fieldset className="toggles">
        <legend>Send anything new to</legend>
        {devices.length ? (
          devices.map((d) => (
            <label key={d.id} className="toggle">
              <input
                type="checkbox"
                checked={!!item.syncTo?.includes(d.id)}
                onChange={(e) => {
                  const rest = (item.syncTo ?? []).filter((x) => x !== d.id)
                  void patchItem(item.id, { syncTo: e.target.checked ? [...rest, d.id] : rest }, false)
                }}
              />
              <span>{d.name}</span>
            </label>
          ))
        ) : (
          <p>No devices connected yet.</p>
        )}
      </fieldset>
    </Sheet>
  )
}
