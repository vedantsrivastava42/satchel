import { useEffect, useRef, useState } from 'react'
import { showToast } from '../components/Toaster'
import { fromDrop, fromInput, handleFromDrop } from '../lib/pick'
import { cleanUrl } from '../lib/url'
import type { OpenSheet } from '../sheets/types'

export function useDropAndPaste(parentId: string | null, openSheet: OpenSheet) {
  const [dragging, setDragging] = useState(false)
  const parent = useRef(parentId)
  parent.current = parentId
  useEffect(() => {
    let depth = 0
    const has = (e: DragEvent) =>
      [...(e.dataTransfer?.types ?? [])].some((t) => t === 'Files' || t === 'text/uri-list')
    const enter = (e: DragEvent) => has(e) && (depth++, setDragging(true))
    const leave = (e: DragEvent) => has(e) && --depth <= 0 && ((depth = 0), setDragging(false))
    const over = (e: DragEvent) => has(e) && e.preventDefault()
    const drop = async (e: DragEvent) => {
      if (!has(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      const link = cleanUrl(e.dataTransfer!.getData('text/uri-list').split('\n')[0] ?? '')
      const [picked, handle] = await Promise.all([fromDrop(e.dataTransfer!), handleFromDrop(e.dataTransfer!)])
      if (picked.length) openSheet({ type: 'files', parentId: parent.current, picked, handle })
      else if (link) openSheet({ type: 'link', parentId: parent.current, url: link })
      else showToast('That folder is empty')
    }
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, dialog')) return
      const files = e.clipboardData?.files
      const url = cleanUrl(e.clipboardData?.getData('text') ?? '')
      if (files?.length) openSheet({ type: 'files', parentId: parent.current, picked: fromInput(files) })
      else if (url) openSheet({ type: 'link', parentId: parent.current, url })
    }
    addEventListener('dragenter', enter)
    addEventListener('dragleave', leave)
    addEventListener('dragover', over)
    addEventListener('drop', drop)
    addEventListener('paste', paste)
    return () => {
      removeEventListener('dragenter', enter)
      removeEventListener('dragleave', leave)
      removeEventListener('dragover', over)
      removeEventListener('drop', drop)
      removeEventListener('paste', paste)
    }
  }, [openSheet])
  return dragging
}
