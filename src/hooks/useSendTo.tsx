import { useState } from 'react'
import { useSnap } from '../data/store'

/** Which paired devices to send to. Remembers the last choice on this device. */
export function useSendTo() {
  const { devices } = useSnap()
  const [off, setOff] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('send-off') ?? '[]')
    } catch {
      return []
    }
  })
  const on = devices.filter((d) => !off.includes(d.id))
  const toggles = devices.length > 0 && (
    <fieldset className="toggles">
      <legend>Send a copy to</legend>
      {devices.map((d) => (
        <label key={d.id} className="toggle">
          <input
            type="checkbox"
            checked={!off.includes(d.id)}
            onChange={(e) => {
              const next = e.target.checked ? off.filter((x) => x !== d.id) : [...off, d.id]
              setOff(next)
              localStorage.setItem('send-off', JSON.stringify(next))
            }}
          />
          <span>{d.name}</span>
        </label>
      ))}
    </fieldset>
  )
  return { to: on.map((d) => d.id), toggles, verb: on.length ? 'Save and send' : 'Save' }
}
