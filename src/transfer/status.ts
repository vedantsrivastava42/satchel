import { useSyncExternalStore } from 'react'
import type { Item } from '../types'

export type Progress = { name: string; done: number; total: number }

export type LinkState = { online: boolean; sending?: Progress; receiving?: Progress; error?: string }

type NetState = { links: Record<string, LinkState>; elsewhere: boolean }

export let state: NetState = { links: {}, elsewhere: false }

const subs = new Set<() => void>()

export const setState = (s: NetState) => {
  state = s
  for (const f of subs) f()
}

export const setLink = (id: string, patch: Partial<LinkState>) =>
  setState({
    ...state,
    links: { ...state.links, [id]: { ...(state.links[id] ?? { online: false }), ...patch } },
  })

export const useNet = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => void subs.delete(f)),
    () => state,
  )

type Arrival = { device: string; item: Item }

export const arrivalSubs = new Set<(a: Arrival) => void>()

export const onArrival = (f: (a: Arrival) => void) => (arrivalSubs.add(f), () => void arrivalSubs.delete(f))
