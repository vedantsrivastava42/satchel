import { useMemo } from 'react'
import qrcode from 'qrcode-generator'

export function Qr({ text }: { text: string }) {
  const { d, n } = useMemo(() => {
    const q = qrcode(0, 'M')
    q.addData(text)
    q.make()
    const n = q.getModuleCount()
    let d = ''
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
    return { d, n }
  }, [text])
  return (
    <svg
      className="qr"
      viewBox={`-3 -3 ${n + 6} ${n + 6}`}
      role="img"
      aria-label="Pairing QR code"
      shapeRendering="crispEdges"
    >
      <path d={d} />
    </svg>
  )
}
