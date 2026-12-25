// Three jobs: work offline, open saved files at /open/<id>/<name>, and receive "Share to Satchel" on Android.
const SHELL = 'satchel-shell-v1'
const SHARED = 'satchel-shared'

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL)
      const res = await fetch('/', { cache: 'reload' })
      const html = await res.clone().text()
      await cache.put('/', res)
      const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1])
      await cache.addAll([...assets, '/manifest.webmanifest', '/icon-192.png'])
      await self.skipWaiting()
    })(),
  )
})
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (url.origin !== location.origin) return
  if (url.pathname === '/share' && e.request.method === 'POST') return e.respondWith(takeShare(e.request))
  if (e.request.method !== 'GET') return
  if (url.pathname.startsWith('/open/')) return e.respondWith(openFile(e.request, url))
  if (url.pathname.startsWith('/assets/')) return e.respondWith(cacheFirst(e.request))
  if (e.request.mode === 'navigate' && url.pathname === '/') return e.respondWith(pageFirst(e.request))
})

async function cacheFirst(req) {
  const cache = await caches.open(SHELL)
  const hit = await cache.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok) await cache.put(req, res.clone())
  return res
}

async function pageFirst(req) {
  const cache = await caches.open(SHELL)
  try {
    const res = await fetch(req)
    if (!res.ok) return (await cache.match('/')) ?? res
    const html = await res.clone().text()
    await cache.put('/', res.clone())
    // Forget builds the current page no longer uses, except files it loads later on.
    const keep = new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))
    const old = (await cache.keys()).filter((r) => {
      const p = new URL(r.url).pathname
      return p.startsWith('/assets/index-') && !keep.has(p)
    })
    await Promise.all(old.map((r) => cache.delete(r)))
    return res
  } catch {
    return (await cache.match('/')) ?? Response.error()
  }
}

async function takeShare(req) {
  const form = await req.formData()
  const cache = await caches.open(SHARED)
  for (const k of await cache.keys()) await cache.delete(k)
  const files = form.getAll('files').filter((f) => typeof f !== 'string')
  await Promise.all(
    files.map((f, i) =>
      cache.put(
        `/shared/${i}`,
        new Response(f, {
          headers: {
            'content-type': f.type || 'application/octet-stream',
            'x-name': encodeURIComponent(f.name),
          },
        }),
      ),
    ),
  )
  const text = Object.fromEntries(['title', 'text', 'url'].map((k) => [k, String(form.get(k) ?? '')]))
  await cache.put('/shared/text', Response.json(text))
  return Response.redirect('/?shared=1', 303)
}

function read(id) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('satchel')
    open.onupgradeneeded = () => open.transaction.abort() // nothing saved yet: do not create an empty database
    open.onerror = () => resolve([])
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction(['items', 'blobs'])
      const item = tx.objectStore('items').get(id)
      const blob = tx.objectStore('blobs').get(id)
      tx.oncomplete = () => (db.close(), resolve([item.result, blob.result]))
      tx.onerror = () => (db.close(), reject(tx.error))
    }
  })
}

async function openFile(req, url) {
  const [item, blob] = await read(url.pathname.split('/')[2])
  if (!item || !blob) return fetch('/open.html')
  let type = item.mime || 'application/octet-stream'
  if (/^text\/(?!html|plain)/.test(type) || type === 'application/json') type = 'text/plain'
  if (type.startsWith('text/')) type += '; charset=utf-8'
  const inline = /^(application\/pdf$|image\/|text\/|audio\/|video\/)/.test(type)
  const headers = {
    'content-type': type,
    'content-disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(item.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16))}`,
    'x-content-type-options': 'nosniff',
    'accept-ranges': 'bytes',
    'cache-control': 'no-store',
  }
  // A saved web page may run its own scripts, but walled off from this app's storage.
  // The browser's PDF viewer does not work inside a sandbox and does not need one.
  if (type !== 'application/pdf')
    headers['content-security-policy'] = 'sandbox allow-scripts allow-popups allow-forms allow-modals'

  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get('range') ?? '')
  if (range) {
    const start = Number(range[1])
    const end = Math.min(range[2] ? Number(range[2]) : blob.size - 1, blob.size - 1)
    if (start > end)
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${blob.size}` } })
    return new Response(blob.slice(start, end + 1), {
      status: 206,
      headers: {
        ...headers,
        'content-range': `bytes ${start}-${end}/${blob.size}`,
        'content-length': String(end - start + 1),
      },
    })
  }
  return new Response(blob, { headers: { ...headers, 'content-length': String(blob.size) } })
}
