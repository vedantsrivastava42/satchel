import { useEffect } from 'react'
import { showToast } from '../components/Toaster'
import { getSnap } from '../data/store'
import { plural } from '../lib/format'
import { navigate } from '../lib/route'
import { onArrival } from '../transfer/status'
import type { Item } from '../types'

/** Say what arrived from another device. Things come one by one, so they are reported together. */
export function useArrivalMessages() {
  useEffect(() => {
    let batch: Item[] = []
    let timer = 0
    const report = (device: string) => {
      const [first] = batch
      const what = batch.length === 1 ? `“${first.name || 'Untitled note'}”` : plural(batch.length, 'item')
      const parentId = getSnap().items.get(first.id)?.parentId
      showToast(`${what} arrived from ${device}`, {
        label: 'Show',
        run: () => navigate(parentId ? `/f/${parentId}` : '/'),
      })
      batch = []
    }
    return onArrival(({ device, item }) => {
      batch.push(item)
      clearTimeout(timer)
      timer = window.setTimeout(() => report(device), 1200)
    })
  }, [])
}
