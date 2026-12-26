import { createStore } from '../lib/createStore'
import type { Item } from '../types'

type Progress = { name: string; done: number; total: number }

type LinkState = { online: boolean; sending?: Progress; receiving?: Progress; error?: string }

/** `elsewhere`: another tab holds the connections. */
type NetState = { links: Record<string, LinkState>; elsewhere: boolean }

export const {
  get: getNet,
  set: setNet,
  use: useNet,
} = createStore<NetState>({ links: {}, elsewhere: false })

export function setLink(id: string, patch: Partial<LinkState>) {
  const net = getNet()
  const link = { ...(net.links[id] ?? { online: false }), ...patch }
  setNet({ ...net, links: { ...net.links, [id]: link } })
}

export function removeLink(id: string) {
  const { [id]: _removed, ...links } = getNet().links
  setNet({ ...getNet(), links })
}

type Arrival = { device: string; item: Item }

const arrivalListeners = new Set<(arrival: Arrival) => void>()

export const announceArrival = (arrival: Arrival) => {
  for (const listener of arrivalListeners) listener(arrival)
}

export const onArrival = (listener: (arrival: Arrival) => void) => {
  arrivalListeners.add(listener)
  return () => void arrivalListeners.delete(listener)
}
