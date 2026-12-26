import { showToast } from '../components/ui/Toaster'
import { nameOf, queueSend } from '../data/devices'
import { retry } from '../transfer/connections'

/** Queue things for devices and say what happens next. */
export async function sendTo(
  ids: string[],
  deviceIds: string[],
  online: (id: string) => boolean,
  onlyNew = false,
) {
  if (!deviceIds.length || !ids.length) return
  let queued = 0
  for (const deviceId of deviceIds) {
    queued += await queueSend(ids, deviceId, onlyNew)
    retry(deviceId)
  }
  if (!queued)
    return showToast(`Nothing new to send. ${deviceIds.map(nameOf).join(' and ')} already has it all.`)
  const waiting = deviceIds.filter((id) => !online(id))
  showToast(
    waiting.length
      ? `Waiting for ${waiting.map(nameOf).join(' and ')}. It sends when Satchel is open there.`
      : `Sending to ${deviceIds.map(nameOf).join(' and ')}`,
  )
}
