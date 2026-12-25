const PIECE = 8 * 1024 * 1024

export const hex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, '0')).join('')

const seen = new WeakMap<Blob, Promise<string>>()

/** A fingerprint of the contents. Works piece by piece, so large files never sit in memory whole. */
export function hashOf(blob: Blob): Promise<string> {
  let p = seen.get(blob)
  if (!p) {
    p = (async () => {
      const parts: ArrayBuffer[] = []
      for (let at = 0; at === 0 || at < blob.size; at += PIECE)
        parts.push(await crypto.subtle.digest('SHA-256', await blob.slice(at, at + PIECE).arrayBuffer()))
      return hex(await crypto.subtle.digest('SHA-256', await new Blob(parts).arrayBuffer()))
    })()
    seen.set(blob, p)
    p.catch(() => seen.delete(blob))
  }
  return p
}
