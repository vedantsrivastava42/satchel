// Draws the app icons with the installed Chrome: node scripts/icons.mjs
import { chromium } from 'playwright-core'
const art = (
  pad,
  r,
) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%" style="display:block">
<rect width="512" height="512" rx="${r}" fill="#14573f"/>
<g transform="translate(256 256) scale(${pad}) translate(-256 -256)">
<path d="M96 172a28 28 0 0 1 28-28h92a28 28 0 0 1 24 14l14 24h134a28 28 0 0 1 28 28v160H96z" fill="#c8923a"/>
<path d="M132 190h236a10 10 0 0 1 10 10v120H122V200a10 10 0 0 1 10-10z" fill="#fff" transform="rotate(-2 256 256)"/>
<path d="M84 246a26 26 0 0 1 26-26h292a26 26 0 0 1 26 26v112a42 42 0 0 1-42 42H126a42 42 0 0 1-42-42z" fill="#f2be5c"/>
<path d="M232 220h48v82a24 24 0 0 1-48 0z" fill="#14573f"/><circle cx="256" cy="298" r="9" fill="#f2be5c"/>
</g></svg>`
const b = await chromium.launch({ channel: 'chrome' })
for (const [name, size, pad, r] of [
  ['icon-192', 192, 1.08, 112],
  ['icon-512', 512, 1.08, 112],
  ['icon-maskable', 512, 0.86, 0],
  ['icon-180', 180, 1, 0],
]) {
  const p = await b.newPage({ viewport: { width: size, height: size } })
  await p.setContent(`<body style="margin:0;background:transparent">${art(pad, r)}`)
  await p.screenshot({ path: `public/${name}.png`, omitBackground: true })
}
await b.close()
