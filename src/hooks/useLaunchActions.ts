import { useEffect } from 'react'
import { useSnap } from '../data/store'
import { useHash } from '../lib/route'
import { takeShared } from '../lib/takeShared'
import type { OpenSheet } from '../sheets/types'
import { readCode } from '../transfer/pairing'

/** Handle being opened by a pairing link, or by "Share to Satchel" in another Android app. */
export function useLaunchActions(openSheet: OpenSheet) {
  const { ready } = useSnap()
  const hash = useHash()
  useEffect(() => {
    if (!ready) return
    const code = hash.startsWith('#pair=') && readCode(hash)
    if (code) {
      history.replaceState(null, '', '/')
      openSheet({ type: 'devices', code })
    }
    if (new URLSearchParams(location.search).has('shared')) {
      history.replaceState(null, '', '/')
      void takeShared(openSheet)
    }
  }, [ready, hash])
}
