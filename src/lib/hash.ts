const PIECE = 8 * 1024 * 1024

export const hex = (bytes: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('')

const sha256 = (data: BufferSource) => crypto.subtle.digest('SHA-256', data)

const known = new WeakMap<Blob, Promise<string>>()

/** A fingerprint of the contents, remembered per file. */
export function hashOf(blob: Blob): Promise<string> {
  let hash = known.get(blob)
  if (!hash) {
    hash = hashInPieces(blob)
    known.set(blob, hash)
    hash.catch(() => known.delete(blob))
  }
  return hash
}

/** Large files never sit in memory whole. */
async function hashInPieces(blob: Blob) {
  const hashes: ArrayBuffer[] = []
  for (let start = 0; start === 0 || start < blob.size; start += PIECE)
    hashes.push(await sha256(await blob.slice(start, start + PIECE).arrayBuffer()))
  return hex(await sha256(await new Blob(hashes).arrayBuffer()))
}
