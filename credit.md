# Credits

## Author & Maintainer

**Xvlovers**
- Author of XvBot base
- ViewOnce Bot (v1.2.0) — original codebase reference
- Bot WhatsApp base project, plugin architecture
- XvScraper — scraper collection (stalk, download, search, upload, other)

---

## Third-party Code

### crmstore
**by Nixel**

- Channel: https://whatsapp.com/channel/0029VbCV1ck8fewpdNb2TY2k
- Version: v1-b
- Source: `src/database/crmstore.js`
- Credit: extract `.crm` / `.insp` payload engine

### SPR Engine (Send Private Relay)
**by Nixel — NIXCODE / SPRNIXELV1**

- WhatsApp: https://wa.me/6285188349341
- Channel: https://whatsapp.com/channel/0029VbCV1ck8fewpdNb2TY2k
- Source: `src/engines/spr.js`
- Credit: selective message delivery engine — `sendPrivateRelay` / `sPR`,
  sender-key distribution hanya ke device target terpilih (mode include/exclude,
  device primary/secondary, LID/PN mapping, reporting token)
- Dipakai untuk: fitur verifikasi member baru (`.verify`) — pesan captcha SPR
  yang hanya bisa dilihat member yang baru bergabung
- Copyright (c) 2026 Nixel. Permission granted to use and modify for personal
  or commercial projects. Reuploading, reselling, relicensing, or
  redistributing as a standalone product is prohibited. Do not claim this
  project as your own original work.
- Adaptasi WaBase: import `@whiskeysockets/baileys`, tanpa `@hapi/boom`,
  helper `sendSprText` / `deleteSprMessage`

### XvScraper
**by XvLovers**

- Repo: https://github.com/xvlovers/XvScraper
- Version: 1.0.0 (scripts as-is)
- Source: `scrapers/`
- Scripts included:
  - `ssstik.js` — TikTok downloader (via ssstik.io)
  - `pinterest-search.js` — Pinterest search / home feed
  - `igstalk.js` — Instagram profile scraper
  - `ttstalk.js` — TikTok profile scraper
  - `robloxstalk.js` — Roblox profile scraper
  - `mcstalk.js` — Minecraft profile scraper
  - `catbox-upload.js` — catbox.moe uploader
  - `litterbox-upload.js` — litterbox.catbox.moe uploader
  - `tmpfiles-upload.js` — tmpfiles.org uploader
- Credit: all scraper features (`.ttdl`, `.igstalk`, `.ttstalk`, `.rb`, `.mc`, `.pin`, `.catbox`, `.litterbox`, `.tmpfiles`)

---

## Libraries

### Baileys
**WhiskeySockets**
- https://github.com/WhiskeySockets/Baileys
- WhatsApp Web API client
- License: MIT

### qrcode-terminal
**gtanner**
- https://github.com/gtanner/qrcode-terminal
- QR code renderer for terminal
- License: Apache-2.0

### p-queue
**sindresorhus**
- https://github.com/sindresorhus/p-queue
- Promise queue with concurrency control
- License: MIT

### lru-cache
**isaacs**
- https://github.com/isaacs/node-lru-cache
- LRU cache implementation
- License: ISC

### axios
**axios contributors**
- https://github.com/axios/axios
- HTTP client (dipakai XvScraper scripts)
- License: MIT

### form-data
**form-data contributors**
- https://github.com/form-data/form-data
- Multipart form uploads (dipakai XvScraper uploader scripts)
- License: MIT

### cheerio
**cheeriojs**
- https://github.com/cheeriojs/cheerio
- HTML parser (dipakai tmpfiles-upload.js untuk CSRF token)
- License: MIT

### ffmpeg-static
**eugeneware**
- https://github.com/eugeneware/ffmpeg-static
- Bundled ffmpeg binary untuk Linux/macOS/Windows
- Optional dependency — di Termux pakai `pkg install ffmpeg` (system binary)
- License: GPL-3.0 (ffmpeg sendiri) / MIT (wrapper)

### ffmpeg
**FFmpeg team**
- https://ffmpeg.org
- Media processor (sticker, audio convert, compress, thumbnail)
- Dipakai via `pkg install ffmpeg` di Termux atau `ffmpeg-static` di server
- License: GPL/LGPL (tergantung build)

### protobufjs
**protobufjs contributors**
- https://github.com/protobufjs/protobuf.js
- Proto encoding used by Baileys under the hood
- License: BSD-3-Clause

### node:sqlite
**Node.js built-in**
- https://nodejs.org/api/sqlite.html
- Built-in SQLite binding (Node ≥ 22.13)

---

## Inspirations

- **ViewOnce Bot** — reference for proto-level view-once capture, ClientPayload spoof, multi-layer recovery
- **WA Bot** — reference for SQLite CRM store, eval/exec/testfunc tooling

---

## Special Thanks

- Baileys community — docs, issue threads, workarounds
- WhatsApp bot developers — shared patterns for owner resolution, LID handling, reconnect strategy

---

## License

MIT — see `LICENSE` for details.

If you fork, remodify, or redistribute this project, keep this file and the `crmstore` + SPR Engine attributions intact.