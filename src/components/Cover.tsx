import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { plain } from './Formatted'
import { descendants, pathOf } from '../data/store'
import { canDraw, loadThumbnail, readyThumbnail } from '../data/thumbnails'
import { extOf } from '../lib/files'
import { hostOf } from '../lib/url'
import type { Item } from '../types'

/** How a thing looks lying on the table: a real first page, the note's own words, or the link's address. */
export function Cover({ item }: { item: Item }) {
  if (item.kind === 'folder') return <Stack folder={item} />
  if (item.kind === 'file') return <FileCover item={item} />
  const color = pathOf(item.id)[0]?.color ?? 'plain'
  if (item.kind === 'link')
    return (
      <span className={`cover link ${color}`} aria-hidden>
        <ArrowUpRight />
        <b>{hostOf(item.url)}</b>
      </span>
    )
  return (
    <span className={`cover note-cover ${color}`} aria-hidden>
      <span>
        <b>{item.name}</b>
        {plain(item.body)}
      </span>
    </span>
  )
}

function FileCover({ item }: { item: Item }) {
  const box = useRef<HTMLSpanElement>(null)
  const [src, setSrc] = useState(() => readyThumbnail(item))
  useEffect(() => {
    if (!canDraw(item) || !box.current) return
    let live = true
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        seen.disconnect()
        void loadThumbnail(item).then((url) => live && setSrc(url))
      },
      { rootMargin: '300px', scrollMargin: '300px' },
    )
    seen.observe(box.current)
    return () => {
      live = false
      seen.disconnect()
    }
  }, [item.id, item.hash])
  if (src) return <img className="cover" src={src} alt="" />
  return (
    <span className="cover file-cover" ref={box} aria-hidden>
      <b>{(extOf(item.name) || 'file').toUpperCase()}</b>
    </span>
  )
}

/** A folder is a pocket in its collection's colour, with the first few things inside it showing. */
function Stack({ folder }: { folder: Item }) {
  const color = pathOf(folder.id)[0]?.color ?? 'plain'
  const inside = descendants(folder.id).filter((i) => i.kind !== 'folder')
  return (
    <span className={`stack ${color}`} aria-hidden>
      {inside.slice(0, 3).map((i) => (
        <Cover key={i.id} item={i} />
      ))}
    </span>
  )
}
