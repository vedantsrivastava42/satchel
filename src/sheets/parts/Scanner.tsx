import { useEffect, useRef, useState } from 'react'
import { readCode } from '../../transfer/pairing'

export function Scanner({ onCode }: { onCode: (c: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')
  const cb = useRef(onCode)
  cb.current = onCode
  useEffect(() => {
    let live = true
    let stream: MediaStream | undefined
    void (async () => {
      try {
        const [s, { default: jsQR }] = await Promise.all([
          navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }),
          import('jsqr'),
        ])
        stream = s
        if (!live) return s.getTracks().forEach((t) => t.stop())
        const v = video.current!
        v.srcObject = s
        await v.play()
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        while (live) {
          const k = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight, 1))
          canvas.width = Math.round(v.videoWidth * k)
          canvas.height = Math.round(v.videoHeight * k)
          if (canvas.width && canvas.height) {
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height)
            const hit = jsQR(
              ctx.getImageData(0, 0, canvas.width, canvas.height).data,
              canvas.width,
              canvas.height,
            )
            const code = hit && readCode(hit.data)
            if (code) return cb.current(code)
          }
          await new Promise((r) => setTimeout(r, 150))
        }
      } catch (e) {
        if (live)
          setError(
            (e as Error).name === 'NotAllowedError'
              ? 'Camera access is off. Type the code instead.'
              : 'The camera could not start. Type the code instead.',
          )
      }
    })()
    return () => {
      live = false
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])
  return error ? (
    <p className="hint bad">{error}</p>
  ) : (
    <video ref={video} className="scanner" muted playsInline />
  )
}
