import { useMemo } from 'react'
import DOMPurify from 'dompurify'
import { marked } from 'marked'

DOMPurify.addHook('afterSanitizeAttributes', (n) => {
  if (n.tagName === 'A') {
    n.setAttribute('target', '_blank')
    n.setAttribute('rel', 'noopener noreferrer')
  }
})

export function Formatted({ text }: { text: string }) {
  const html = useMemo(
    () =>
      DOMPurify.sanitize(marked.parse(text, { gfm: true, breaks: true, async: false }), {
        FORBID_TAGS: ['style', 'form', 'button', 'textarea', 'select', 'iframe'],
        FORBID_ATTR: ['style', 'class', 'id'],
      }),
    [text],
  )
  return <div className="formatted" dangerouslySetInnerHTML={{ __html: html }} />
}

/** One plain line for lists: the same text without its formatting marks. */
export const plain = (t = '') =>
  t
    .replace(/<[^>]*>/g, ' ')
    .replace(/^[\s|:-]+$/gm, '')
    .replace(/\s*\|\s*/g, ' ')
    .replace(/^\s*(#{1,6}|[-*+]|\d+\.|>)\s+(\[[ x]\]\s*)?/gim, '')
    .replace(/[*_`~]{1,3}/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)
