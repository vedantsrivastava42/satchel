import { useNet } from '../transfer/status'

/** Tells whether a paired device is connected right now. */
export function useOnline() {
  const { links } = useNet()
  return (deviceId: string) => !!links[deviceId]?.online
}
