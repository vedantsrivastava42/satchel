export const isIOS =
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

export const isAndroid = /Android/.test(navigator.userAgent)

export const isPhone = isIOS || isAndroid

/** Brave on a laptop has folder linking, but behind a setting that is off by default. */
export const isBraveLaptop = 'brave' in navigator && !isPhone

export const thisDevice = isPhone ? 'phone' : 'laptop'

export const isInstalled = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true

export function guessDeviceName() {
  const ua = navigator.userAgent
  if (/iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) return 'iPad'
  if (/iPhone/.test(ua)) return 'iPhone'
  if (isAndroid) return 'Android phone'
  if (/Mac/.test(ua)) return 'MacBook'
  if (/Windows/.test(ua)) return 'Windows laptop'
  return 'Laptop'
}
