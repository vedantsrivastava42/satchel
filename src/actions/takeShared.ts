import { cleanUrl } from '../lib/url'
import type { OpenSheet } from '../sheets/types'
import { newNote } from './newNote'

/** Pick up what "Share to Satchel" left for us (see public/sw.js). */
export async function takeShared(openSheet: OpenSheet) {
  const cache = await caches.open('satchel-shared')
  const files: File[] = []
  let text = { title: '', text: '', url: '' }
  for (const req of await cache.keys()) {
    const res = (await cache.match(req))!
    if (req.url.endsWith('/text')) text = await res.json()
    else
      files.push(
        new File([await res.blob()], decodeURIComponent(res.headers.get('x-name') ?? 'Shared file'), {
          type: res.headers.get('content-type') ?? '',
        }),
      )
    await cache.delete(req)
  }
  const url = cleanUrl(text.url) ?? cleanUrl(/https?:\/\/\S+/.exec(text.text)?.[0] ?? '')
  if (files.length)
    openSheet({ type: 'files', parentId: null, picked: files.map((file) => ({ file, path: [] })) })
  else if (url) openSheet({ type: 'link', parentId: null, url, title: text.title })
  else if (text.text) void newNote(null, openSheet, text.text, text.title)
}
