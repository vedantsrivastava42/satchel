import { useEffect, useRef, useState } from 'react'
import { fromDrop, fromInput, handleFromDrop } from '../actions/pick'
import { showToast } from '../components/ui/Toaster'
import { cleanUrl } from '../lib/url'
import type { OpenSheet } from '../sheets/types'

const canTake = (e: DragEvent) =>
  !!e.dataTransfer?.types.some((type) => type === 'Files' || type === 'text/uri-list')

/** Add things by dropping or pasting them anywhere. True while something is being dragged. */
export function useDropAndPaste(parentId: string | null, openSheet: OpenSheet) {
  const [dragging, setDragging] = useState(false)
  const parent = useRef(parentId)
  parent.current = parentId

  useEffect(() => {
    const listeners = new AbortController()
    const { signal } = listeners
    let depth = 0 // dragenter and dragleave also fire for every child

    const onEnter = (e: DragEvent) => {
      if (!canTake(e)) return
      depth++
      setDragging(true)
    }
    const onLeave = (e: DragEvent) => {
      if (!canTake(e) || --depth > 0) return
      depth = 0
      setDragging(false)
    }
    const onOver = (e: DragEvent) => {
      if (canTake(e)) e.preventDefault()
    }
    const onDrop = async (e: DragEvent) => {
      if (!canTake(e)) return
      e.preventDefault()
      depth = 0
      setDragging(false)
      const data = e.dataTransfer!
      const url = cleanUrl(data.getData('text/uri-list').split('\n')[0])
      const [picked, handle] = await Promise.all([fromDrop(data), handleFromDrop(data)])
      if (picked.length) openSheet({ type: 'files', parentId: parent.current, picked, handle })
      else if (url) openSheet({ type: 'link', parentId: parent.current, url })
      else showToast('That folder is empty')
    }
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, dialog')) return
      const files = e.clipboardData?.files
      const url = cleanUrl(e.clipboardData?.getData('text') ?? '')
      if (files?.length) openSheet({ type: 'files', parentId: parent.current, picked: fromInput(files) })
      else if (url) openSheet({ type: 'link', parentId: parent.current, url })
    }

    addEventListener('dragenter', onEnter, { signal })
    addEventListener('dragleave', onLeave, { signal })
    addEventListener('dragover', onOver, { signal })
    addEventListener('drop', onDrop, { signal })
    addEventListener('paste', onPaste, { signal })
    return () => listeners.abort()
  }, [openSheet])

  return dragging
}
