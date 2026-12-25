export const extOf = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? '').toLowerCase()

const EXT_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  md: 'text/plain',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  html: 'text/html',
  htm: 'text/html',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

export const mimeFor = (name: string, given?: string) =>
  given || EXT_MIME[extOf(name)] || 'application/octet-stream'

/** Types a browser can show by itself. Everything else goes to the device's own apps. */
export const canPreview = (mime = '') =>
  mime === 'application/pdf' || mime === 'application/json' || /^(image|text|audio|video)\//.test(mime)

/** Leftovers such as .DS_Store that nobody means to add. */
export const isHidden = (name: string) => name.startsWith('.') || name === '__MACOSX'

/** "report.pdf" becomes "report (2).pdf" if the name is taken. */
export function numbered(name: string, taken: (name: string) => boolean) {
  let result = name
  for (let n = 2; taken(result); n++) result = name.replace(/(\.[^.]+)?$/, ` (${n})$1`)
  return result
}
