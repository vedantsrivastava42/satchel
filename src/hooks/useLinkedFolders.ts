import { useEffect } from 'react'
import { showToast } from '../components/ui/Toaster'
import { checkAllSources } from '../data/linkedFolders'
import { getSnap, useSnap } from '../data/store'
import { plural } from '../lib/format'

/** Check linked folders when the app opens or comes back into view. */
export function useLinkedFolders() {
  const { ready } = useSnap()
  useEffect(() => {
    if (!ready) return
    const look = async () => {
      if (document.hidden || !getSnap().sources.size) return
      const count = await checkAllSources()
      if (count) showToast(`${plural(count, 'file')} came in from your linked folders`)
    }
    void look()
    document.addEventListener('visibilitychange', look)
    addEventListener('focus', look)
    return () => {
      document.removeEventListener('visibilitychange', look)
      removeEventListener('focus', look)
    }
  }, [ready])
}
