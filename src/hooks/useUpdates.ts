import { useEffect } from 'react'
import { getNet } from '../transfer/status'

const BUILD = /\/assets\/index-[\w-]+\.js/

/** Switch to a newer version when the app comes back into view. */
export function useUpdates() {
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== 'visible') return
      const page = await fetch('/', { cache: 'no-store' }).then(
        (r) => (r.ok ? r.text() : ''),
        () => '', // offline
      )
      const latest = BUILD.exec(page)?.[0]
      const running = document.querySelector<HTMLScriptElement>('script[type=module]')?.src ?? ''
      if (!latest || running.endsWith(latest)) return
      // Just after a release, the page can be live before its files
      const complete = await fetch(latest).then(
        (r) => r.ok,
        () => false,
      )
      if (complete && !isBusy()) location.reload()
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])
}

const isBusy = () =>
  !!document.querySelector('dialog[open], input:focus, textarea') ||
  Object.values(getNet().links).some((link) => link.sending || link.receiving)
