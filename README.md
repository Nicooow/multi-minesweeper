# 💣 Démineur Multijoueur

The classic Minesweeper, played with several people on the **same board in real time**.
Create a lobby, share the link or code, and dig together — with per-player colored
flags, shared live cursors and an integrated chat.

## Features

- **Shared real-time board** — everyone plays on the same grid; every reveal, flag
  or mistake is broadcast instantly to all players.
- **Colored flags** — each player has their own color; a cell shows who flagged it.
- **Shared cursors** — see other players' cursors (with their name) moving on the page.
- **Integrated chat** — talk with your teammates, plus system messages
  (joins, leaves, results).
- **Lobbies** — 5-character room codes, invite links (`/?lobby=CODE`), up to
  8 players per lobby, optional **password protection** (🔒 shown next to the
  room code).
- **Open lobby list** — the home screen shows every active lobby with its player
  count and settings (auto-refreshed); join any of them in one click.
- **Difficulty presets** — Beginner 9×9 · 10 mines, Intermediate 16×16 · 40,
  Expert 30×16 · 99, or fully custom (5–30 × 5–24). Settings are changeable by the
  host between rounds.
- **Score tracking** — wins are counted per player (🏆) across rounds.
- **Automatic rounds** — when a grid ends (won or lost), a fresh one starts
  automatically after a few seconds.
- **Bilingual interface** — French and English, auto-detected from the browser and
  switchable at any time with the FR/EN toggle.
- **Light & dark themes** — follows the system preference by default, with a
  ☀️/🌙 toggle to switch manually.
- **Resilient client** — automatic reconnection after a network drop, and the
  pseudonym is remembered between sessions.
- **Works behind restrictive networks** — powered by Socket.IO: connections
  start over HTTP long-polling and upgrade to WebSockets when available, so the
  game keeps working on VPNs or corporate proxies where raw WebSockets are
  blocked.

## Gameplay rules

- The board is generated on the **first reveal**, guaranteeing a safe first click
  (the clicked cell and its neighbours never contain a mine).
- Revealing all non-mine cells wins the round; hitting a mine loses it and reveals
  the full board (wrongly flagged cells are marked with an ✕).
- When the round is won, remaining mines are auto-flagged and every player earns a win.

### Controls

| Action | Mouse | Touch |
| --- | --- | --- |
| Reveal a cell | Left click | Tap |
| Toggle a flag | Right click | Long press (~0.4 s) |
| Chord (open neighbours of a satisfied number) | Click / middle click on a revealed number | — |

## Getting started

Requirements: [Node.js](https://nodejs.org) ≥ 18.

```bash
npm install
npm start
```

The server prints the reachable URLs (localhost + LAN addresses) — share one with
your friends on the same network:

```
💣 Démineur multijoueur démarré :
   http://localhost:3000
   http://192.168.x.x:3000
```

### Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP listen port (Socket.IO shares it) |

## Run the tests

An end-to-end smoke test drives two simulated players through lobby creation,
chat, cursors, flags, settings and a full round over real Socket.IO connections
— including one client pinned to HTTP long-polling only, proving the fallback
works when WebSockets are unavailable:

```bash
npm test
```

## Project structure

```
├── server.js          # HTTP server (Express) + Socket.IO hub: lobbies, game logic
├── public/
│   ├── index.html     # Single-page UI (home screen, board, side panels)
│   ├── js/client.js   # Real-time client: rendering, input, cursors, chat
│   ├── js/i18n.js     # FR/EN dictionaries + translation engine (t())
│   ├── js/theme.js    # Light/dark theme toggle
│   └── css/style.css  # Styling (CSS variables, dark + light palettes)
└── test/smoke.js      # End-to-end smoke test
```

## Technical notes

- **Stack**: Node.js, Express (static hosting), Socket.IO (real-time transport
  with WebSocket upgrade and HTTP long-polling fallback), vanilla JS on the
  front end — no build step.
- **Protocol**: typed JSON payloads exchanged as Socket.IO events on the
  default `/socket.io` endpoint (`create`, `join`, `list`, `reveal`, `flag`,
  `chord`, `settings`, `chat`, `cursor`, …); the server pushes full state
  snapshots (`init`/`sync`) after every action. The browser client is served by
  the app itself (`/socket.io/socket.io.js`), so LAN play needs no internet or
  CDN. Connections start over HTTP long-polling and automatically upgrade to
  WebSockets when possible — on networks where WebSockets are blocked (some
  corporate VPNs), everything keeps flowing over long-polling with no extra
  configuration. Server-originated strings (errors, system chat) travel as
  translation codes and are rendered in each client's own language, so players
  with different languages share the same lobby comfortably.
- **i18n**: dictionaries live in `public/js/i18n.js`; static HTML is annotated
  with `data-i18n*` attributes and dynamic strings go through `t(key, params)`
  with `{param}` interpolation. The choice is persisted in `localStorage`.
- **Theming**: all colors are CSS custom properties; a tiny inline script sets
  `data-theme` on `<html>` before first paint (no flash), defaulting to the
  system preference, overridable via the ☀️/🌙 button (`localStorage`).
- **Passwords**: lobby passwords are never stored in clear — only a salted
  SHA-256 hash lives in memory, compared in constant time on join. The shared
  state only exposes a `hasPassword` flag; join attempts without/with a bad
  password get distinct error codes (`passwordRequired` / `wrongPassword`).
- **State** lives in memory (lobbies map): no database. Empty lobbies are garbage
  collected after ~2 minutes; dead connections are reaped by Socket.IO's
  built-in heartbeat.
- **Board scaling**: the cell size adapts so the whole grid fits the viewport,
  from Beginner up to Expert on mobile.
