import { Copy } from 'lucide-react'
import { showToast } from './Toaster'

const setting = 'brave://flags/#file-system-access-api'

/** Brave ships with folder linking switched off, and a web page can't open Brave's settings itself. */
export function BraveHelp() {
  const copy = async () => {
    await navigator.clipboard.writeText(setting)
    showToast('Copied. Paste it into the address bar.')
  }
  return (
    <>
      <p>
        Brave turns folder syncing off, so new files won't come in by themselves. To turn it on, open the
        address below in a new tab, set it to <b>Enabled</b> and relaunch Brave. Then link the folder here.
      </p>
      <div className="row-actions">
        <button type="button" onClick={() => void copy()}>
          <Copy size={16} />
          {setting}
        </button>
      </div>
    </>
  )
}
