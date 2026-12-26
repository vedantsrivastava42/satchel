import { showToast } from '../components/Toaster'
import { getFile, patchItem } from '../data/items'
import { isIOS } from './device'
import { canPreview } from './files'
import { navigate } from './route'
import type { Item } from '../types'

/** Put a copy in the device's own Downloads. */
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

/** Browsers only share some kinds of file, and some browsers share none. */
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

export function openItem(item: Item) {
  if (item.kind === 'folder') return navigate(`/f/${item.id}`)
  void patchItem(item.id, { fresh: false, activeAt: Date.now() }, false)
  if (item.kind === 'note') return navigate(`/n/${item.id}`)
  if (item.kind === 'link') return void window.open(item.url, '_blank', 'noopener,noreferrer')
  // The service worker serves the saved file at this address, and the device's own viewer shows it.
  if (navigator.serviceWorker?.controller && (canPreview(item.mime) || !isIOS))
    return void window.open(`/open/${item.id}/${encodeURIComponent(item.name)}`, '_blank')
  void (canShare(item) ? shareFile(item) : saveCopy(item))
}
