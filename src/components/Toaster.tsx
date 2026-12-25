import { useEffect, useRef, useSyncExternalStore } from 'react'

type Toast = { text: string; action?: { label: string; run: () => void } }

let toast: (Toast & { n: number }) | null = null

let toastN = 0

const toastSubs = new Set<() => void>()

export function showToast(text: string, action?: Toast['action']) {
  const n = ++toastN
  toast = { text, action, n }
  for (const f of toastSubs) f()
  setTimeout(
    () => {
      if (toast?.n !== n) return
      toast = null
      for (const f of toastSubs) f()
    },
    action ? 7000 : 4000,
  )
}

export function Toaster() {
  const t = useSyncExternalStore(
    (f) => (toastSubs.add(f), () => void toastSubs.delete(f)),
    () => toast,
  )
  const box = useRef<HTMLDivElement>(null)
  // A popover sits above open sheets; re-opening it moves it back to the front
  useEffect(() => {
    box.current?.hidePopover()
    if (t) box.current?.showPopover()
  }, [t])
  return (
    <div className="toaster" role="status" ref={box} popover="manual">
      {t && (
        <div className="toast" key={t.n}>
          <span>{t.text}</span>
          {t.action && <button onClick={t.action.run}>{t.action.label}</button>}
        </div>
      )}
    </div>
  )
}
