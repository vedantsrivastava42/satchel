import { useEffect } from 'react'
import { state as net } from '../transfer/status'

const BUILD = /\/assets\/index-[\w-]+\.js/

/** An installed app can stay open for days, so look for a newer version whenever it comes back into view. */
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
      // For a few seconds after a release the page can be out before the files it needs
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
  Object.values(net.links).some((l) => l.sending || l.receiving)
