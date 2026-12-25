/** Only http(s) links are ever stored, so a link can never run code inside the app. */
export function cleanUrl(raw: string): string | null {
  const s = raw.trim()
  if (!s || /\s/.test(s)) return null
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`)
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : null
  } catch {
    return null
  }
}

export const hostOf = (url = '') => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export function titleFromUrl(url: string) {
  const host = hostOf(url)
  if (host === 'claude.ai') return 'Claude document'
  if (host === 'docs.google.com') return 'Google document'
  const last = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() ?? '').replace(
    /[-_]+/g,
    ' ',
  )
  return last && last.length > 3 && last.length < 80 && !/^[0-9a-f ]{16,}$/i.test(last)
    ? `${last} (${host})`
    : host
}
