import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { descendants, pathOf } from '../../data/store'
import { canDraw, loadThumbnail, readyThumbnail } from '../../data/thumbnails'
import { extOf } from '../../lib/files'
import { plainText } from '../../lib/plainText'
import { hostOf } from '../../lib/url'
import type { Item } from '../../types'

/** What an item looks like: its first page, its own words, or its address. */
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
        {plainText(item.body)}
      </span>
    </span>
  )
}

/** Draws the picture only when it's about to be seen. */
function FileCover({ item }: { item: Item }) {
  const box = useRef<HTMLSpanElement>(null)
  const [src, setSrc] = useState(() => readyThumbnail(item))
  useEffect(() => {
    if (!canDraw(item) || !box.current) return
    let live = true
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        observer.disconnect()
        void loadThumbnail(item).then((url) => live && setSrc(url))
      },
      { rootMargin: '300px', scrollMargin: '300px' },
    )
    observer.observe(box.current)
    return () => {
      live = false
      observer.disconnect()
    }
  }, [item.id, item.hash])
  if (src) return <img className="cover" src={src} alt="" />
  return (
    <span className="cover file-cover" ref={box} aria-hidden>
      <b>{(extOf(item.name) || 'file').toUpperCase()}</b>
    </span>
  )
}

/** A folder as a pocket, with the first few things showing. */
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
