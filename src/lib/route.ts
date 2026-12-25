import { useSyncExternalStore } from 'react'

const onHash = (f: () => void) => (
  addEventListener('hashchange', f),
  () => removeEventListener('hashchange', f)
)

export const useHash = () => useSyncExternalStore(onHash, () => location.hash)

export const navigate = (to: string) => void (location.hash = to)
