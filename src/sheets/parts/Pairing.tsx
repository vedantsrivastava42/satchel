import { useEffect, useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { isIOS, isInstalled } from '../../lib/device'
import { hostPairing, joinPairing, newCode, readCode, showCode } from '../../transfer/pairing'
import type { Device } from '../../types'
import { Qr } from './Qr'
import { Scanner } from './Scanner'

export function Pairing({ initial, onDone }: { initial?: string; onDone: (d: Device) => void }) {
  const [mode, setMode] = useState<'show' | 'enter'>(
    initial || matchMedia('(pointer: coarse)').matches ? 'enter' : 'show',
  )
  const [code] = useState(newCode)
  const [typed, setTyped] = useState(initial ? showCode(initial) : '')
  const [scan, setScan] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const stop = useRef<AbortController | null>(null)
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => (mode === 'show' ? hostPairing(code, (d) => done.current(d)) : undefined), [mode, code])
  useEffect(() => () => stop.current?.abort(), [])

  const connect = async (raw: string) => {
    const c = readCode(raw)
    if (!c || busy) return
    if (c === code)
      return setError("That is this device's own code. Enter the one shown on the other device.")
    setBusy(true)
    setError('')
    stop.current = new AbortController()
    try {
      done.current(await joinPairing(c, stop.current.signal))
    } catch (e) {
      if (!stop.current.signal.aborted) setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pairing">
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={mode === 'show'} onClick={() => setMode('show')}>
          Show a code
        </button>
        <button role="tab" aria-selected={mode === 'enter'} onClick={() => setMode('enter')}>
          Enter a code
        </button>
      </div>
      {mode === 'show' ? (
        <div className="show-code">
          <Qr text={`${location.origin}/#pair=${code}`} />
          <p className="code">{showCode(code)}</p>
          <p>
            On the other device, open Satchel and tap <b>Connect a device</b>, then scan this or type the
            code. Keep this open until it connects. Each code works once.
          </p>
        </div>
      ) : (
        <div className="enter-code">
          {isIOS && !isInstalled() && (
            <p className="notice">
              Add Satchel to your Home Screen first and pair from there. iPhone keeps the installed app's
              files separate from Safari's.
            </p>
          )}
          {scan ? (
            <Scanner
              onCode={(c) => {
                setScan(false)
                setTyped(showCode(c))
                void connect(c)
              }}
            />
          ) : (
            <button onClick={() => setScan(true)} disabled={busy}>
              <Camera size={18} />
              Scan the QR code
            </button>
          )}
          <label>
            Or type the code
            <input
              className="code-input"
              value={typed}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX"
              onChange={(e) => {
                setTyped(e.target.value)
                setError('')
              }}
              onKeyDown={(e) => e.key === 'Enter' && void connect(typed)}
            />
          </label>
          {error && (
            <p className="hint bad" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={!readCode(typed) || busy} onClick={() => void connect(typed)}>
            {busy ? 'Connecting…' : 'Connect'}
          </button>
        </div>
      )}
    </div>
  )
}
