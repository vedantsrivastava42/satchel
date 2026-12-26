import { useMemo } from 'react'
import DOMPurify from 'dompurify'
import { marked } from 'marked'

// Links in notes open in a new tab
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer')
  }
})

/** Markdown text, made safe to show. */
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
