import { showToast } from '../components/ui/Toaster'
import { type Picked } from '../data/items'
import { canLink } from '../data/linkedFolders'
import { isHidden } from '../lib/files'

/** Files from a file input. */
export function fromInput(files: FileList): Picked[] {
  return [...files]
    .map((file) => ({ file, rel: file.webkitRelativePath || file.name }))
    .filter((f) => !f.rel.split('/').some(isHidden))
    .map(({ file, rel }) => ({ file, path: rel.split('/').slice(0, -1) }))
}

/** The handle of a dropped folder, needed to keep it in sync. Call during the drop event. */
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

const fileOf = (entry: FileSystemFileEntry) =>
  new Promise<File>((resolve, reject) => entry.file(resolve, reject))

async function childrenOf(dir: FileSystemDirectoryEntry) {
  const reader = dir.createReader()
  const children: FileSystemEntry[] = []
  for (;;) {
    // Hands over about 100 at a time, then none
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    )
    if (!batch.length) return children
    children.push(...batch)
  }
}

/** Files from a drop, folders included. */
export async function fromDrop(dt: DataTransfer): Promise<Picked[]> {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e)
  if (!entries.length) return fromInput(dt.files)
  const picked: Picked[] = []
  const walk = async (entry: FileSystemEntry, path: string[]): Promise<void> => {
    if (isHidden(entry.name)) return
    if (entry.isFile) picked.push({ file: await fileOf(entry as FileSystemFileEntry), path })
    else
      for (const child of await childrenOf(entry as FileSystemDirectoryEntry))
        await walk(child, [...path, entry.name])
  }
  for (const entry of entries) await walk(entry, [])
  return picked
}

/** The browser's folder picker. Undefined if closed. */
export async function chooseFolder() {
  try {
    return await window.showDirectoryPicker!({ mode: 'read', id: 'satchel' })
  } catch (e) {
    if ((e as Error).name !== 'AbortError') showToast('That folder could not be opened')
    return undefined
  }
}
