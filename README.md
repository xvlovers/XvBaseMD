
<div align="center">

<svg width="520" height="140" viewBox="0 0 520 140" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="titleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#e5e7eb"/>
      <stop offset="50%" stop-color="#22c55e"/>
      <stop offset="100%" stop-color="#e5e7eb"/>
      <animate attributeName="x1" values="0%;100%;0%" dur="8s" repeatCount="indefinite"/>
      <animate attributeName="x2" values="100%;0%;100%" dur="8s" repeatCount="indefinite"/>
    </linearGradient>
  </defs>
  <text x="260" y="82" text-anchor="middle" font-family="JetBrains Mono, ui-monospace, monospace" font-size="60" font-weight="800" fill="url(#titleGrad)" letter-spacing="-2">XvBot</text>
  <text x="260" y="110" text-anchor="middle" font-family="JetBrains Mono, ui-monospace, monospace" font-size="11" fill="#6b7280" letter-spacing="4">WHATSAPP BOT FRAMEWORK</text>
  <line x1="160" y1="128" x2="360" y2="128" stroke="#22c55e" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="0 200">
    <animate attributeName="stroke-dasharray" from="0 200" to="200 0" dur="2s" fill="freeze"/>
  </line>
</svg>

<br/>

<svg width="480" height="26" viewBox="0 0 480 26" xmlns="http://www.w3.org/2000/svg">
  <g font-family="JetBrains Mono, ui-monospace, monospace" font-size="10" fill="#c9d1d9">
    <rect x="0" y="0" width="118" height="26" rx="13" fill="#0d1117" stroke="#30363d"/>
    <circle cx="13" cy="13" r="3" fill="#22c55e"><animate attributeName="opacity" values="1;0.3;1" dur="1.6s" repeatCount="indefinite"/></circle>
    <text x="22" y="16">node 22.13+</text>
    <rect x="126" y="0" width="118" height="26" rx="13" fill="#0d1117" stroke="#30363d"/>
    <circle cx="139" cy="13" r="3" fill="#22c55e"><animate attributeName="opacity" values="1;0.3;1" dur="1.6s" begin="0.3s" repeatCount="indefinite"/></circle>
    <text x="148" y="16">baileys 7.3</text>
    <rect x="252" y="0" width="100" height="26" rx="13" fill="#0d1117" stroke="#30363d"/>
    <circle cx="265" cy="13" r="3" fill="#22c55e"><animate attributeName="opacity" values="1;0.3;1" dur="1.6s" begin="0.6s" repeatCount="indefinite"/></circle>
    <text x="274" y="16">esm native</text>
    <rect x="360" y="0" width="112" height="26" rx="13" fill="#0d1117" stroke="#30363d"/>
    <circle cx="373" cy="13" r="3" fill="#22c55e"><animate attributeName="opacity" values="1;0.3;1" dur="1.6s" begin="0.9s" repeatCount="indefinite"/></circle>
    <text x="382" y="16">MIT license</text>
  </g>
</svg>

</div>

<div align="center">
<svg width="600" height="2" viewBox="0 0 600 2" xmlns="http://www.w3.org/2000/svg">
  <line x1="0" y1="1" x2="600" y2="1" stroke="#30363d" stroke-width="1" stroke-dasharray="2 4"/>
  <line x1="0" y1="1" x2="600" y2="1" stroke="#22c55e" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="0 600">
    <animate attributeName="stroke-dasharray" from="0 600" to="600 0" dur="2s" fill="freeze"/>
  </line>
</svg>
</div>

## Overview

Version **1.1.0**

XvBot is a WhatsApp bot framework built on [Baileys](https://github.com/WhiskeySockets/Baileys). Every command is a plugin file in `plugins/<category>/` — the menu generates itself from folder structure. Owner resolution runs through a candidate set so LID and `participantAlt` work correctly. Text replies are wrapped in a fake vCard quote.

Two access modes:

- **self** — only owner is processed, non-owners silently ignored
- **public** — anyone is processed, permissions checked per plugin

---

## Features

### Commands

| Category | Commands |
| --- | --- |
| **main** | `menu` · `allmenu` · `ping` · `sys` · `restart` |
| **owner** | `crm` · `insp` · `relay` · `lastchat` · `run` · `sh` · `eval` · `mode` · `autodisapper` · `cekbot` · `addakses` · `delakses` · `listakses` |
| **group** | `promote` · `demote` · `kick` · `add` · `listadmin` · `listmember` · `groupinfo` · `linkgroup` · `revokelink` · `setdesc` · `setname` · `tagall` · `hidetag` · `antilink*` · `antiforward` · `antimention` · `antispamstc` · `antiht` · `verify` · `ban` · `unban` |
| **media** | `sticker` · `tomp3` · `tovoice` · `compress` · `thumbnail` · `rvo` |
| **download** | `play` · `playcall` · `sesi` · `stopcall` · `pausecall` · `resumecall` · `skipcall` · `queuecall` · `volcall` · `anticall` · `ttdl` |
| **scraper** | `ttdl` · `igstalk` · `ttstalk` · `robloxstalk` · `mcstalk` · `pinterest` · `catbox` · `litterbox` · `tmpfiles` |
| **tools** | `idch` · `getpp` · `ceknomor` |
| **plugin** | `addplugin` · `getplugin` · `listplugin` · `delplugin` |

### Engines

- `crmstore` — SQLite message + node store via native `node:sqlite`. Backs `.crm`, `.insp`, `.relay`, `.lastchat`
- `rvo-hook` — Proto-level view-once capture. Patches `proto.Message.decode` and `ClientPayload.encode` to preserve media before Baileys strips it
- `media-cache` — LRU cache of uploaded `imageMessage` protos. Warmup runs 1 s after connect
- `media-engine` — ffmpeg wrapper: sticker, tomp3, tovoice, compress, thumbnail
- `scraper` — Subprocess runner for `scrapers/*.js` (CommonJS). Auto-detects JSON format, 5 min cache
- `connection` — Timeout/retry, session validation, reconnect backoff+jitter, heartbeat + stale watchdog, health stats
- `logger` — Timestamp/level/scope, secret redaction, rotating file log
- `queue` — `p-queue` for parallel message routing
- `spr` — Selective message delivery (`sendPrivateRelay`, by Nixel). Powers `.verify` captcha and `.antiht` warning, visible only to the target member
- `ytdlp` — Auto-installs yt-dlp at bot start (official binary on Linux VPS/Pterodactyl, Python zipapp + pkg/pip fallback on Termux). Powers `.play` / `.playcall`
- `call` — Voice call engine via `baileys-voip` + `node-datachannel` (auto-installed at start). Group voice chat or DM call, queue, pause/skip/volume, idle-wait, anti-reconnect hold during calls

### UI

- **Menu** — auto-generated from plugin categories. Interactive message with `single_select` dropdown, fake vCard quote, promo banner, bottom sheet
- **Reply** — every text reply wrapped in vCard quote (Meta AI default)
- **Auto-disappear** — optional `afterReadDuration` on text replies
- **Antilink** — per-group link detection for channel, group, YouTube, TikTok, Instagram, Facebook, Twitter, Reddit, or all. V2 mode kicks after delete
- **Group guards** — `antiforward` (channel forwards), `antimention` (status mentions), `antispamstc` (sticker spam, default 5), `antiht` (hidetag from non-admins). All per-group, default OFF, enabled only in the group where the command is typed
- **Verify** — new members get a 30-second SPR captcha only they can see; timeout = auto-kick
- **Play** — `.play <query>` sends top thumbnail + up to 10 results with Pilih Lagu / Play Teratas / YouTube buttons
- **Playcall** — `.playcall <query>` plays music into a group voice chat or DM call with a control panel (pause/resume/skip/queue/stop). Song end keeps the call connected and waits for the next request (auto-end after 10 min idle). Regular members: group only. Owner and `.addakses` members: DM allowed
- **Ban group** — `.ban` makes the bot fully silent in that group for everyone except owner, even in public mode. `.unban` restores
- **Akses** — `.addakses` / `.delakses` / `.listakses` (owner) grant members special access, e.g. playcall in DM
- **Cekbot** — `.cekbot` (owner) one-command health check: session, yt-dlp, ffmpeg, call dependencies, mode, guards

---

## Requirements

- **Node.js** ≥ 22.13 (native `node:sqlite`)
- **ffmpeg** — `pkg install ffmpeg` on Termux, or auto via `ffmpeg-static` on Linux x64
- A WhatsApp account (regular number — VoIP or virtual numbers are more likely to be flagged)

---

## Installation

### Termux

bash
pkg update && pkg upgrade -y
pkg install -y nodejs ffmpeg git

cd "/storage/emulated/0/My folder Bot/WaBase"
tar cf - --exclude=node_modules --exclude=session --exclude='data/crmdb*' . | \
  (mkdir -p ~/WaBase && cd ~/WaBase && tar xf -)

cd ~/WaBase
npm install

cp .env.example .env
nano .env

npm start


Pterodactyl / VPS

bash
cd /home/container
npm install
cp .env.example .env
nano .env
npm start


ffmpeg-static downloads a Linux x64 binary on install — no apt install ffmpeg required.

---

Configuration

.env:

```env
BOT_NAME=XvBot
BOT_PREFIX=.
AUTH_MODE=pairing
BOT_PHONE_NUMBER=628xxx
BOT_OWNER=

SESSION_DIR=session
DB_FILE=data/database.json
MAX_MEDIA_MB=50
```

Key Description
BOT_NAME Display name in menu
BOT_PREFIX Command prefix (1–3 chars, no whitespace)
AUTH_MODE pairing (code) or qr (scan)
BOT_PHONE_NUMBER Required for pairing mode
BOT_OWNER Comma-separated owner phones
SESSION_DIR Auth session directory
DB_FILE JSON database path
MAX_MEDIA_MB Media size limit (1–200)

Note — use BOT_PREFIX, not PREFIX. Termux sets PREFIX to its own usr path and it overrides config.

---

Plugin System

Format

js
export default {
  name: 'example',
  command: ['example', 'ex'],
  noPrefix: [],
  owner: false,
  admin: false,
  group: false,
  run: async (ctx) => {
    await ctx.reply('hello');
  },
};


Context

ctx provides:

· sock — Baileys socket
· m — raw message
· jid — chat JID
· text — extracted text
· args, command, raw — parsed command
· isOwnerUser — boolean
· mode — self / public
· db, config, plugins, store
· reply(t) — send reply with vCard quote
· replyPlain(t) — send reply without vCard

Permissions

Flag Effect
owner: true Owner only (bot phone, env BOT_OWNER, db owners)
admin: true Group admin or owner
group: true Group chats only

Hooks

Hook When Purpose
onMessage(ctx) Every group message, before command dispatch Antilink
warmup({ sock, config, db }) 1 s after connection opens Pre-upload menu image

---

Structure

```
WaBase/
├── index.js
├── package.json
├── .env.example
├── src/
│   ├── core/        bot.js · router.js · config.js
│   ├── plugin/      loader.js · manager.js
│   ├── identity/    identity.js
│   ├── database/    database.js · crmstore.js · store.js
│   ├── media/       media.js · download.js · rvo-hook.js
│   ├── group/       group.js · group-tricks.js
│   ├── owner/       eval.js · exec.js · sysinfo.js
│   ├── ui/          ui.js · vcard.js
│   ├── utils/       helper.js
│   └── engines/     connection.js · logger.js · ffmpeg.js · scraper.js
│                    queue.js · cache.js · media-cache.js · keepalive.js · index.js
│                    spr.js · ytdlp.js · call.js
├── plugins/
│   ├── main/
│   ├── owner/
│   ├── group/
│   ├── media/
│   ├── download/
│   ├── search/
│   ├── stalk/
│   ├── tools/
│   └── plugin/
├── scrapers/        CommonJS scraper scripts
├── scripts/
│   └── check.js
├── data/            runtime: database.json · crmdb.db · tmp/
├── session/         runtime: auth credentials
├── logs/            runtime: bot.log (rotating)
└── media/
    └── menu.jpg
```

---

Deploy

Background

bash
nohup npm start > bot.log 2>&1 &
tail -f bot.log


Session backup

session/ holds auth credentials. Back it up:

bash
tar czf session-$(date +%Y%m%d).tar.gz session/


Restore the archive to skip re-pairing after a reset.



Credits

· Author — XvLovers
· crmstore — Nixel (channel)
· XvScraper — XvLovers

Full list in CREDITS.md.

---

License

MIT — see LICENSE.
