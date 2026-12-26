# Satchel

Keep PDFs, links and notes in proper folders, and send them straight from laptop to phone with the folders intact. An installable web app (PWA) with no accounts, no database and no file storage.

## How it works

- **Storage:** everything lives in the browser's own storage (IndexedDB) on each device. The server only delivers the app's static files.
- **Updates:** when the app comes back into view it checks for a newer build and reloads, unless something is open or being sent (`src/hooks/useUpdates.ts`).
- **Pairing:** one device shows a QR or 12-character code that works once. Over that connection the two devices agree on a random 256-bit secret, which is what identifies them to each other from then on.
- **Sending:** files go directly between devices over WebRTC ([Trystero](https://github.com/dmotz/trystero)). Public Nostr relays carry only the encrypted introduction. Items wait in a queue until the other device is open, and a file that is interrupted resumes where it stopped.
- **Same files again:** files carry a fingerprint of their contents. Adding a folder that is already here offers to add only what's new, replace it or keep both, and a device never receives contents it already holds.
- **Linked folders:** in Chrome or Edge, a collection can be linked to a folder on the computer. New and changed files come in when Satchel is opened, and can go on to other devices by themselves. Deletions are never carried over. Browsers ask for permission again after a refresh unless "Allow on every visit" is chosen. Brave has folder linking off by default; it needs `brave://flags/#file-system-access-api` set to Enabled.
- **Privacy:** a paired device can hand you things, but there is no message for listing or fetching what you have.
- **Covers:** the first page of a PDF is drawn once with pdf.js, loaded only when needed, and kept on that device as a small picture. Covers are never sent.
- **Opening files:** the service worker serves a saved file at `/open/<id>/<name>` and the device's own viewer shows it. Saved web pages run in a sandbox, away from the app's data.

## Limits

- Both devices need Satchel open while sending.
- There is no TURN relay, so some mobile or office networks will block the direct connection. The same Wi-Fi or a phone hotspot works.
- Clearing the browser's site data deletes that device's library.

## Develop

```sh
npm install
npm run dev
npm run build
npm run format
node scripts/icons.mjs   # redraw the icons, needs Chrome
```

| Folder | What it holds |
| --- | --- |
| `src/data` | The local database, and everything that reads or changes the library |
| `src/transfer` | Pairing, connections, sending and receiving |
| `src/screens`, `src/sheets`, `src/components`, `src/hooks` | Interface: pages, dialogs, shared pieces |
| `src/lib` | Small helpers |
| `src/styles` | One stylesheet per area. Colours are set at the top of `base.css`. Greys for the interface; colour only ever says which collection something belongs to |
| `public/sw.js` | Offline use, opening files, Android share target |
| `vercel.json` | Security headers |

Run `npm run format` before committing. Pushing to `main` deploys.
