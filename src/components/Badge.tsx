import { extOf } from '../lib/files'
import { hostOf } from '../lib/url'
import type { Item } from '../types'

const TONE: Record<string, string> = {
  pdf: 'red',
  doc: 'blue',
  docx: 'blue',
  txt: 'grey',
  md: 'grey',
  xls: 'green',
  xlsx: 'green',
  csv: 'green',
  ppt: 'orange',
  pptx: 'orange',
  png: 'purple',
  jpg: 'purple',
  jpeg: 'purple',
  webp: 'purple',
  heic: 'purple',
  html: 'orange',
}

export function Badge({ item }: { item: Item }) {
  if (item.kind === 'folder')
    return <span className={`badge mini-folder ${item.color ?? 'plain'}`} aria-hidden />
  const label =
    item.kind === 'link'
      ? (hostOf(item.url)[0] ?? '?').toUpperCase()
      : item.kind === 'note'
        ? 'Note'
        : (extOf(item.name) || 'file').slice(0, 4).toUpperCase()
  const tone =
    item.kind === 'link' ? 'link' : item.kind === 'note' ? 'note' : (TONE[extOf(item.name)] ?? 'grey')
  return (
    <span className={`badge tone-${tone}`} aria-hidden>
      {label}
    </span>
  )
}
