import { showToast } from '../components/ui/Toaster'
import { getFile, patchItem } from '../data/items'
import { isIOS } from '../lib/device'
import { canPreview } from '../lib/files'
import { navigate } from '../lib/route'
import type { Item } from '../types'

/** Save a copy to Downloads. */
export async function saveCopy(item: Item) {
  const file = await getFile(item)
  if (!file) return showToast('This file is missing on this device')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = item.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
  showToast(`Downloading “${item.name}”`)
}

/** Some browsers can't share, or only some file types. */
export const canShare = (item: Item) =>
  !!navigator.canShare?.({ files: [new File([], item.name, { type: item.mime })] })

export async function shareFile(item: Item) {
  const file = await getFile(item)
  if (!file) return showToast('This file is missing on this device')
  try {
    await navigator.share({ files: [file] })
  } catch (e) {
    if ((e as Error).name !== 'AbortError') showToast('Could not share this file. Try saving it instead.')
  }
}

/** Open an item the way its kind needs. */
export function openItem(item: Item) {
  if (item.kind === 'folder') return navigate(`/f/${item.id}`)
  void patchItem(item.id, { fresh: false, activeAt: Date.now() }, false)
  if (item.kind === 'note') return navigate(`/n/${item.id}`)
  if (item.kind === 'link') return void window.open(item.url, '_blank', 'noopener,noreferrer')
  // The service worker serves the file here, and the device's own viewer shows it
  if (navigator.serviceWorker?.controller && (canPreview(item.mime) || !isIOS))
    return void window.open(`/open/${item.id}/${encodeURIComponent(item.name)}`, '_blank')
  void (canShare(item) ? shareFile(item) : saveCopy(item))
}
