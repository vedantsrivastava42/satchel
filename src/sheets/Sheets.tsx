import { useSnap } from '../data/store'
import { AddSheet } from './AddSheet'
import { DeleteSheet } from './DeleteSheet'
import { DevicesSheet } from './DevicesSheet'
import { EditSheet } from './EditSheet'
import { FilesSheet } from './FilesSheet'
import { FolderSheet } from './FolderSheet'
import { LinkSheet } from './LinkSheet'
import { MoveSheet } from './MoveSheet'
import { SendSheet } from './SendSheet'
import { StorageSheet } from './StorageSheet'
import { SyncSheet } from './SyncSheet'
import type { OpenSheet, SheetState } from './types'

export function Sheets({ sheet, openSheet }: { sheet: SheetState | null; openSheet: OpenSheet }) {
  const snap = useSnap()
  if (!sheet) return null
  switch (sheet.type) {
    case 'add':
      return <AddSheet {...sheet} openSheet={openSheet} />
    case 'files':
      return <FilesSheet {...sheet} openSheet={openSheet} />
    case 'link':
      return <LinkSheet {...sheet} openSheet={openSheet} />
    case 'folder':
      return <FolderSheet {...sheet} openSheet={openSheet} />
    case 'move':
      return <MoveSheet {...sheet} openSheet={openSheet} />
    case 'send':
      return <SendSheet {...sheet} openSheet={openSheet} />
    case 'delete':
      return <DeleteSheet {...sheet} openSheet={openSheet} />
    case 'devices':
      return <DevicesSheet {...sheet} openSheet={openSheet} />
    case 'storage':
      return <StorageSheet openSheet={openSheet} />
    case 'sync': {
      const item = snap.items.get(sheet.id)
      return item ? <SyncSheet item={item} openSheet={openSheet} /> : null
    }
    case 'edit': {
      const item = snap.items.get(sheet.id)
      return item ? <EditSheet key={item.id} item={item} openSheet={openSheet} /> : null
    }
  }
}
