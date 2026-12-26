import { useSyncExternalStore } from 'react'

/** A value shared outside React. `use` re-renders when it changes. */
export function createStore<T>(value: T) {
  const listeners = new Set<() => void>()
  const get = () => value
  const set = (next: T) => {
    value = next
    for (const listener of listeners) listener()
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => void listeners.delete(listener)
  }
  const use = () => useSyncExternalStore(subscribe, get)
  return { get, set, subscribe, use }
}
