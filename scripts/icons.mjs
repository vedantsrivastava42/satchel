// Draws the app icons from public/satchel.svg with the installed Chrome: node scripts/icons.mjs
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const art = Buffer.from(readFileSync('public/satchel.svg')).toString('base64')
const icons = [
  // name, size, how much of the icon the drawing fills, corner radius
  ['icon-192', 192, 0.84, 0.22],
  ['icon-512', 512, 0.84, 0.22],
  ['icon-maskable', 512, 0.64, 0],
  ['icon-180', 180, 0.78, 0],
]

const browser = await chromium.launch({ channel: 'chrome' })
for (const [name, size, fill, radius] of icons) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`
    <body style="margin: 0; background: transparent">
      <div style="height: 100vh; display: grid; place-items: center; background: #3a1c20; border-radius: ${radius * size}px">
        <img width="${fill * size}" src="data:image/svg+xml;base64,${art}">
      </div>`)
  await page.screenshot({ path: `public/${name}.png`, omitBackground: true })
}
await browser.close()
