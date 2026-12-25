import { showToast } from '../components/Toaster'
import type { Check } from '../data/linkedFolders'
import { plural } from './format'

/** Say what a linked-folder check found. `quiet` skips the message when there is nothing new. */
export function reportCheck(check: Check, name: string, quiet = false) {
  if (check.state !== 'ok') {
    if (quiet) return
    if (check.state === 'missing') showToast('The linked folder was moved or deleted. Link it again.')
    else showToast('Satchel needs permission to read that folder')
    return
  }
  const parts: string[] = []
  if (check.added) parts.push(`${plural(check.added, 'new file')} added`)
  if (check.updated) parts.push(`${check.updated} updated`)
  if (parts.length) showToast(`${name}: ${parts.join(', ')}`)
  else if (!quiet) showToast(`${name} is up to date`)
}
