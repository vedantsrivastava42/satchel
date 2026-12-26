import { showToast } from '../components/ui/Toaster'
import type { Check } from '../data/linkedFolders'
import { plural } from '../lib/format'

/** Say what a folder check found. `quiet` only speaks up for new files. */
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
