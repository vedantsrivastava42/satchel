import { ChevronRight, HardDrive } from 'lucide-react'
import { useSnap } from '../../data/store'
import { thisDevice } from '../../lib/device'
import { formatSize, plural } from '../../lib/format'
import type { OpenSheet } from '../../sheets/types'

export function StorageLine({ openSheet }: { openSheet: OpenSheet }) {
  const files = [...useSnap().items.values()].filter((i) => i.kind === 'file')
  const size = files.reduce((n, f) => n + (f.size ?? 0), 0)
  return (
    <button className="storage-line" onClick={() => openSheet({ type: 'storage' })}>
      <HardDrive size={18} />
      <span>
        <b>Saved on this {thisDevice} only</b>
        {files.length > 0 && ` ${plural(files.length, 'file')}, ${formatSize(size)}`}
      </span>
      <ChevronRight size={18} />
    </button>
  )
}
