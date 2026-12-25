import { showToast } from '../components/Toaster'
import { type Picked } from '../data/items'
import { canLink } from '../data/linkedFolders'
import { isHidden } from './files'

export function fromInput(files: FileList): Picked[] {
  return [...files]
    .map((file) => ({ file, rel: file.webkitRelativePath || file.name }))
    .filter((f) => !f.rel.split('/').some(isHidden))
    .map(({ file, rel }) => ({ file, path: rel.split('/').slice(0, -1) }))
}

/** A dropped folder also gives a handle, which lets it be kept in sync. Must be called while the drop is being handled. */
export function handleFromDrop(dt: DataTransfer): Promise<FileSystemDirectoryHandle | undefined> {
  const item = dt.items[0] as DataTransferItem & {
    getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>
  }
  if (dt.items.length !== 1 || !canLink() || !item?.getAsFileSystemHandle) return Promise.resolve(undefined)
  return item.getAsFileSystemHandle().then(
    (h) => (h?.kind === 'directory' ? (h as FileSystemDirectoryHandle) : undefined),
    () => undefined,
  )
}

export async function fromDrop(dt: DataTransfer): Promise<Picked[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e)
  if (!entries.length) return fromInput(dt.files)
  const out: Picked[] = []
  const walk = async (e: FileSystemEntry, path: string[]): Promise<void> => {
    if (isHidden(e.name)) return
    if (e.isFile) {
      const file = await new Promise<File>((ok, no) => (e as FileSystemFileEntry).file(ok, no))
      out.push({ file, path })
      return
    }
    const reader = (e as FileSystemDirectoryEntry).createReader()
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no))
      if (!batch.length) break
      for (const c of batch) await walk(c, [...path, e.name])
    }
  }
  for (const e of entries) await walk(e, [])
  return out
}

/** The browser's own folder picker. Undefined if it was closed. */
export async function chooseFolder() {
  try {
    return await window.showDirectoryPicker!({ mode: 'read', id: 'satchel' })
  } catch (e) {
    if ((e as Error).name !== 'AbortError') showToast('That folder could not be opened')
    return undefined
  }
}
