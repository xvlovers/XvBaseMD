<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&height=180&color=0:0d1117,50:14532d,100:22c55e&text=XvBot&fontSize=72&fontColor=ffffff&fontAlignY=38&desc=WHATSAPP%20BOT%20FRAMEWORK%20%C2%B7%20v1.1.0&descSize=16&descAlignY=62&animation=fadeIn" width="100%" alt="XvBot"/>

<br/>

<img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=700&size=18&duration=2600&pause=900&color=22C55E&center=true&vCenter=true&width=640&lines=Play+music+in+voice+chat+%F0%9F%8E%B5;Group+guards+%2B+member+verify+%F0%9F%9B%A1%EF%B8%8F;Plugin+system%2C+menu+auto-generated+%F0%9F%A7%A9;Termux+%C2%B7+VPS+%C2%B7+Pterodactyl+%F0%9F%9A%80" alt="typing"/>

<br/><br/>

<img src="https://img.shields.io/badge/Node.js-%E2%89%A522.13-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node"/>
<img src="https://img.shields.io/badge/Baileys-7.3.1-25D366?style=for-the-badge&logo=whatsapp&logoColor=white" alt="Baileys"/>
<img src="https://img.shields.io/badge/ESM-Native-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black" alt="ESM"/>
<img src="https://img.shields.io/badge/Version-1.1.0-22c55e?style=for-the-badge" alt="Version"/>
<img src="https://img.shields.io/badge/License-MIT-blue?style=for-the-badge" alt="MIT"/>

<br/><br/>

<a href="https://github.com/xvlovers/XvBaseMD"><img src="https://img.shields.io/badge/GitHub-xvlovers%2FXvBaseMD-181717?style=flat-square&logo=github&logoColor=white" alt="Repo"/></a>
<img src="https://img.shields.io/badge/Author-Xvlovers-22c55e?style=flat-square" alt="Author"/>

</div>

---

<div align="center">

### ✨ Highlight v1.1.0

<table>
<tr>
<td align="center" width="25%">🎵<br/><b>.play</b><br/>10 hasil + tombol<br/>Pilih Lagu</td>
<td align="center" width="25%">📞<br/><b>.playcall</b><br/>Musik di voice chat<br/>panel kontrol</td>
<td align="center" width="25%">🛡️<br/><b>Group Guards</b><br/>anti-forward, mention,<br/>spam stiker, hidetag</td>
<td align="center" width="25%">🔑<br/><b>Akses Member</b><br/>addakses / delakses<br/>playcall pribadi</td>
</tr>
</table>

</div>

---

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

· Author — Xvlovers
· crmstore — Nixel (channel)
· XvScraper — Xvlovers

Full list in CREDITS.md.

---

License

MIT — see LICENSE.
