import { useEffect, useRef } from 'react'
import { createStore } from '../../lib/createStore'

type Action = { label: string; run: () => void }

const toast = createStore<{ id: number; text: string; action?: Action } | null>(null)

let lastId = 0

/** A short message at the bottom of the screen. */
export function showToast(text: string, action?: Action) {
  const id = ++lastId
  toast.set({ id, text, action })
  const hide = () => {
    if (toast.get()?.id === id) toast.set(null)
  }
  setTimeout(hide, action ? 7000 : 4000)
}

export function Toaster() {
  const current = toast.use()
  const box = useRef<HTMLDivElement>(null)
  // Re-opening the popover keeps it above open sheets
  useEffect(() => {
    box.current?.hidePopover()
    if (current) box.current?.showPopover()
  }, [current])
  return (
    <div className="toaster" role="status" ref={box} popover="manual">
      {current && (
        <div className="toast" key={current.id}>
          <span>{current.text}</span>
          {current.action && <button onClick={current.action.run}>{current.action.label}</button>}
        </div>
      )}
    </div>
  )
}
