import { showToast } from '../components/Toaster'
import { nameOf, queueSend } from '../data/devices'
import { retry } from '../transfer/connections'
import { useNet } from '../transfer/status'

export async function sendTo(
  ids: string[],
  deviceIds: string[],
  online: (id: string) => boolean,
  onlyNew = false,
) {
  if (!deviceIds.length || !ids.length) return
  let queued = 0
  for (const d of deviceIds) {
    queued += await queueSend(ids, d, onlyNew)
    retry(d)
  }
  if (!queued)
    return showToast(`Nothing new to send. ${deviceIds.map(nameOf).join(' and ')} already has it all.`)
  const waiting = deviceIds.filter((d) => !online(d))
  showToast(
    waiting.length
      ? `Waiting for ${waiting.map(nameOf).join(' and ')}. It sends when Satchel is open there.`
      : `Sending to ${deviceIds.map(nameOf).join(' and ')}`,
  )
}

export const useOnline = () => {
  const net = useNet()
  return (id: string) => !!net.links[id]?.online
}
