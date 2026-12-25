# Networking (Agent 4)

Code: `src/net` (client), `src/server`, `src/shared/lobby.ts` and `src/shared/session.ts` (contracts), `tests/integration` (simulated networks, real browsers, load).

## The model
- **The server decides.** It runs `stepMatch` at 60 Hz of its own clock. Tick n is due at `start + n * 16.667 ms`, so lateness never accumulates. Whatever inputs have arrived when a tick is due are what it uses. It waits for nobody.
- **Clients send inputs and nothing else**, tagged with the tick they are for.
- **Clients run ahead** of the server by just enough for their inputs to arrive in time, apply their own inputs at once and guess the opponent's. Every tick the server returns the inputs it really used, for both players.
- **Rollback.** A client keeps two copies of the fight: `conf`, stepped only with the server's records, and `pred`, stepped to the displayed tick. If a record contradicts a guess, `pred` is rebuilt from `conf` in the same frame (`src/net/rollback.ts`). No per-tick save states are needed.
- Grappling is one joint state in the simulation, so there is nothing extra to synchronise: a correction can change who is on top, but the two players can never settle on different answers.

### Guessing the opponent
`guessInput` in `src/net/authority.ts`: repeat the last known input; release taps after 6 ticks, stop walking after 24, release guard and modifiers after 60. Repeating a held button cannot start a new action, because actions start on the press edge. The server uses the same function for a player whose input is late.

### Clock (`src/net/clock.ts`)
The server reports how early or late each input arrived. From that the client measures real travel time, including asymmetry, jitter, loss and its own frame rate, and runs ahead by the 98.5th percentile plus one frame. The picture is sped up or slowed by at most 5% to follow; it jumps only beyond 14 ticks of error.
Input delay is 1 tick below about 50 ms RTT, 2 up to about 115 ms, 3 above. It changes at most every 5 s.

### Late inputs and fairness
- An input that arrives after its tick was played cannot change the past. If the player pressed a button inside that gap (up to 8 ticks), the press happens on the next tick instead.
- There is **no lag compensation by rewinding**. Nobody is ever hit because of what an opponent with a slow connection saw a moment ago. The cost of a slow link falls on its owner: they see the opponent's actions later and get more corrections. The other player's rollback depth depends only on their own link.
- Consequence: at 150 ms RTT an opponent's strike appears on your screen about 8 ticks into its startup. Fast jabs are then hard to react to.
- First write wins: an input cannot be revised after it was sent. Inputs more than 48 ticks ahead are ignored.

### Self-repair
The server sends a hash of its state every 6 ticks. A client whose `conf` disagrees asks for a snapshot over the reliable channel and continues from it. This is a safety net: no unforced divergence occurred in any test below. The handshake also compares `simFingerprint()`, the hash of a short scripted fight, together with the creator's price list, so an outdated cached client, or a browser engine that computes differently, is refused with `version-mismatch` and not left to desync.

### Secret dice
The random state is part of `MatchState`, so a modified client could foresee every knockout roll. Every 15 ticks the server mixes a secret random number ("salt") into it, announced 32 ticks ahead: later than a cheat could use it to plan the fight, earlier than any honest client needs it. Foresight is limited to about 0.8 s and honest clients never roll back because of it.

## What the player sees
- **Positions** glide: when a correction moves a fighter, the picture keeps the old spot and closes the gap with a 90 ms time constant (45 ms for the head), but never faster than 4 m/s. Clocks (`action.t`, `grapple.mt`, `react.t`) are never smoothed. Errors above 2.2 m are shown at once.
- **Falls, taps and stoppages wait for the server** (`src/net/verdicts.ts`). On 150 to 250 ms links 7 of 46 predicted knockdowns were wrong when measured. Until confirmed, a predicted fall is drawn as a hard hit. The fall then starts from its beginning and catches up.
- **A hit answers at once; its full force only when it cannot be taken back** (`src/net/doubts.ts`). When a blow of yours lands on the prediction, the client asks: could a guard he has raised since I last heard from him have stopped this (`Rollback.whatIf`: the same ticks again with his guard up, high and low)? If not, everything is shown. If so, about 30% of your blows, only what is true either way comes at once, a dull touch with a small reaction. The snap, the crack and the flash follow when the answer is no: 3 ticks later at 30 ms, 5 at 80, 9 at 150. A blow that was guessed as blocked and was not is played in full when that is known (it used to be swallowed). The second event carries `late: true`. No input waits for any of this.
- **Sounds happen once** (`src/net/ledger.ts`). Strikes, contacts, fence, slams and the start of grapples and submissions play immediately. Knockdown, rocked, referee, bell, finish and the outcomes of grapples and submissions wait for the server. A wrongly predicted thud is a "false sound" in the table.
- **Seams in the pose** (another move than predicted, a blow that arrives half thrown) are hidden by `render/anim/inertia.ts`.
- The prediction is repaired at most once per picture, however many packets were waiting.
- `view()` returns buffers that are reused on every call.

### The two screens compared
`tests/e2e/duo.mjs`: two real clients (session, renderer, HUD) and the real server in one page and in virtual time, 2% loss, compared at the same moment of the fight. In every run the results, the stains (`Night`, byte for byte), clock, round and statistics were the same, and the replay showed the same moment (0.00 ticks apart). That includes a player who reloaded at tick 200 and lost the connection at 300.

| Measured on | Situation | Worst of 15 joints apart, cm, p50 / p95 / max |
|---|---|---|
| before phase 4 | standing, no delay, 60 and 60 fps | 17 / 34 / 58 |
| 0f25300 | the same | 0.2 / 3.1 / 3.2 |
| 0f25300 | tied up, no delay, 60 and 60 fps | 0.1 / 0.9 / 20.6 |
| 7e85325 | standing, 80 ms, 30 and 144 fps | 22.6 / 39.9 / 57.5, nearly all of it feet in another step |
| 7e85325 | replay, 80 ms, 30 and 144 fps, reload included | 0.0 / 0.1 / 0.6 in the worst fight with a reload |
| 7e85325 | where a knocked-out man comes to rest | 0.0 |
| 7e85325 | where a man who is down but awake lies | 2.4 to 5.1 |

At 150 ms the browser comparison was not run on the final tree. Bones only, in Node (`views.ts`, 8 fights a row), p95 at 30 / 80 / 150 ms: head 4.5 / 9.8 / 20 cm, feet 29 / 37 / 47 cm.

## Transport and protocol
| Channel | Carries |
|---|---|
| WebSocket `/ws`, text | JSON: lobby, WebRTC signalling, match start, snapshots |
| WebRTC data channel (unordered, no retransmission) | binary fight packets |
| WebSocket, binary | the same fight packets whenever WebRTC is not working |

The WebSocket lives in a worker (`openSocket` in `src/net/browser.ts`). While the page is busy for more than 350 ms, compiling shaders or drawing on a slow machine, the worker sends `Alive` packets, so the server can tell a busy page from a dead line. Without workers the page owns the socket.

The server offers WebRTC through `node-datachannel`. A channel is trusted while something arrived on it in the last 150 ms; up to 500 ms packets go both ways; after that over the WebSocket only, until probes are answered again. Without the native module, or where UDP is blocked, everything runs over the WebSocket. `?rtc=0` forces that.

Every fight packet is cumulative: it repeats everything the other side has not acknowledged, run-length coded. Losing, duplicating or reordering packets costs nothing but time. Layouts: `src/net/protocol.ts`. Payloads are about 25 to 60 bytes, 60 per second each way; with 93 bytes of assumed IP/UDP/DTLS/SCTP headers per packet that is about 7 kB/s up and 8 to 9 kB/s down per player. Snapshots (`stateWire.ts`) are exact to the bit and encoded against `createMatch(config)`: about 1.3 kB, plus the Night (below), 1.5 to 17 kB.

## Rooms
Stages: `waiting` -> `select` -> `confirm` -> `fighting` -> `results` -> (`fighting` | `select`).
Both lock in a fighter, then both accept the match-up. The host is always seat 0 and alone sets weight class, rounds and length. Rematch needs both players; going back to select needs one.
Codes have 5 characters from 25 that cannot be confused (no 0 O 1 I L 2 Z 5 S 8 B).

### Own fighters
`pick` carries either a roster number or `custom`, the code of a fighter from the creator. Whoever runs the match (server, or the host's browser on the website) reads the code itself: length, checksum, every range, names, points, division of the room (`readCustom`). Nobody is asked what his fighter can do; everybody works it out from the code. A refusal comes back as `refused` with the reason, and the screen shows it in words. The choice before stays.

An accepted fighter gets a number from 96 on (`src/data/registry.ts`), one per room and seat, freed when he is replaced or the room closes. `match` tells both players which codes belong to which numbers (`customs`), before the first tick, and again to somebody who comes back. The state and its hash hold the number only. The fingerprint both sides compare at the start includes two built creator fighters, so two versions that would build different men do not play each other. Protocol version 5: an older page gets the message that it has to be reloaded.

Tests: `tests/integration/custom-online.test.ts` (identical hashes, rematch, rejoin, forged codes, wrong division, dishonest host), `tests/e2e/creator-online.mjs` (two browsers, website and `--server=1`).

### Disconnects
| Situation | Result |
|---|---|
| Socket closes, or 1.2 s without a packet | fight pauses at that exact tick |
| Player returns (reconnect or page refresh) | 3 s countdown, same fight continues |
| Not back within 20 s | loses by Disconnect |
| Pauses add up to 45 s, or more than 8 | no further grace |
| Leaves the room | loses by Forfeit |
| Page frozen or very slow, connection alive | no pause: the fighter stands still. After 10 s without any input it counts as gone |
| Back, but still loading the fight | 15 s on top of the 20 |
| Server restarted | both are told so and can open a new room; the fight is lost |
| Tab hidden | no pause: a worker timer keeps it connected and the fighter stands still |
| Never finishes loading | after 30 s the grace period starts |

The seat is a random token in `sessionStorage`, with a copy in `localStorage` that is only honoured when the seat is empty. So a refresh resumes, and two tabs of one browser can play each other.

### Limits
Per address (IPv6: per /64 network): 32 connections, 40 new connections then one a second, 6 rooms (a deserted one makes way for a new one), 20 join attempts then one every 2 s, 24 WebRTC offers then one every 2 s. Server: 400 rooms. Per connection: 160 binary packets/s, 15 text messages/s, 1200 bytes binary, 16 kB text; 50 violations in a short time disconnect. A client that lets 1 MB pile up unread is dropped. A connection without a room is closed after 60 s; the client closes its own when it leaves a room. Empty seats are held 60 s, or 10 min for a host still waiting for their friend; rooms without activity close after 15 min, or 60 min while waiting for a friend.

Player addresses come from `src/server/address.ts`: a header that the host's own proxy is expected to overwrite (`HEADKICKED_IP_HEADER`; set by itself on Fly.io, Render and `npm run host`), else the last public address in `X-Forwarded-For`. The first address in that list is whatever the client claims. Names lose control and direction characters and stacks of accents, and are only ever put into the page as text.

**Not prevented:** bots and input macros; reading the opponent's exact stamina and damage from memory (both clients simulate the whole fight, so it cannot be hidden); pausing up to eight times by pulling the plug.

## Running
| Command | What |
|---|---|
| `npm run dev` | Vite on `PORT` (5150) and the game server on `HEADKICKED_SERVER_PORT` (8080). Saving server or sim code restarts the server and closes its rooms. |
| `npm run build`, `npm start` | production, one port: `PORT`, default 8080 |
| `npm run host` | needs only Node: installs, builds, serves, opens a public address, prints one link. `-- --port 9000 --no-build --no-tunnel --no-open --yes` |

Environment: `PORT`, `HOST`, `HEADKICKED_PUBLIC_URL` (address used in invites), `TRUST_PROXY=1` (take player addresses from proxy headers; set it only behind a proxy; not needed when the proxy connects from a private address), `HEADKICKED_IP_HEADER`, `HEADKICKED_STUN` (comma-separated, empty for none; default is Google's public STUN server), `HEADKICKED_UDP_PORTS=50000-50100`, `HEADKICKED_RTC=0`, `HEADKICKED_DEV=1` (rounds down to 10 s, 4 s of silence tolerated, no pause limits).

### Hosting
Rooms live in memory: run exactly **one** instance. A restart ends all fights.
- **Render** (free): the button in `README.md`, or New > Blueprint > this repository. `render.yaml` does the rest; steps, cost and the slow first visit are in `README.md`. A player whose tab outlived the server sees "Waking the server up" and gets in when it answers (up to 90 s). Render passes no UDP, so play runs over the WebSocket.
- **GitHub Codespaces**: `.devcontainer/devcontainer.json` installs, and `tools/host.mjs` opens the public address from inside, so nobody has to change the visibility of a port.
- **Fly.io**: `fly launch --copy-config --now`, then `fly scale count 1`.
- **Any Docker host**: `docker build -t headkicked . && docker run -p 8080:8080 headkicked`.
- **Own computer**: `npm run host`, or a double click on `play-windows.bat`, `play-mac.command` or `play-linux.sh`.

How `npm run host` works (`tools/host.mjs`, plain JavaScript because it runs before anything is installed): packages and build are redone only when `package-lock.json` or the sources changed. `cloudflared` is used if installed, else fetched after a question from the newest release at github.com/cloudflare/cloudflared into `.cache/host`, and run only if its SHA-256 equals the digest GitHub gives for that file. (The checksum list in Cloudflare's release notes is a second choice: for the macOS archives of 2026.10.7 it did not match the published files.) It opens a [quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/), waits until the new name exists at Cloudflare's resolver, because asking the computer's own too early makes it remember "no such name", then until the game answers on it, and only then prints the link. If the first way out is blocked it tries `--protocol http2`; if the tunnel is lost it opens another, up to three times. The link carries the code of a house room (`GameServerOptions.house`) that is opened whenever somebody asks for it, so one link serves host and friend for the whole evening.

`npm run build` also compresses the client (`tools/precompress.mjs`), so that the host does not have to. Building and serving were tried with Node 20.19 and 22.24; the tests need 22.12 or later. If `node-datachannel` is missing or broken, the server says so and uses the WebSocket only.

Hosts that only pass HTTPS work over the WebSocket. Choose a region near both players: distance to the server is what they feel.

## Measurements
`npm run net:report 6`: 6 fights per row in virtual time, real client and server code, the hardest CPU level on both sides seeing only its own client's prediction. Loss applies to each direction. Jitter is RTT/20 unless noted. "Rollback" counts only frames where a guess was wrong. "Press to picture" is the time from sampling an input to simulating its tick; the display adds up to two frames.

| RTT, loss | identical | desyncs | late inputs | delay (ticks) | press to picture | ticks ahead p50/p95 | rollback p50/p95/max | corrections >1 cm /min | p95 / max cm | false sounds | kB/s up/down | heal ms |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 ms, 0% | 6/6 | 0 | 0.01% | 1 | 17 ms | 0/0 | 0/0/0 | 2 | 3.0 / 3.1 | 0.0% | 6.8/7.6 | 65 |
| 0 ms, 2% | 6/6 | 0 | 1.98% | 1 | 17 ms | 0/1 | 0/0/0 | 19 | 2.6 / 3.7 | 0.0% | 6.8/7.6 | 65 |
| 0 ms, 5% | 6/6 | 0 | 3.86% | 1 | 17 ms | 0/1 | 0/0/0 | 59 | 2.3 / 3.1 | 0.0% | 6.8/7.6 | 60 |
| 0 ms, 10% | 6/6 | 0 | 1.30% | 1 | 17 ms | 1/2 | 0/1/2 | 292 | 2.1 / 21.0 | 0.0% | 6.8/7.6 | 65 |
| 30 ms, 0% | 6/6 | 0 | 0.05% | 1 | 17 ms | 2/3 | 1/2/2 | 115 | 2.9 / 6.9 | 0.0% | 7.0/7.9 | 65 |
| 30 ms, 2% | 6/6 | 0 | 0.26% | 1 | 17 ms | 3/3 | 2/2/3 | 128 | 3.8 / 23.6 | 0.4% | 6.9/7.8 | 65 |
| 30 ms, 5% | 6/6 | 0 | 0.25% | 1 | 17 ms | 3/4 | 2/3/3 | 251 | 4.2 / 9.8 | 0.3% | 6.9/7.9 | 65 |
| 30 ms, 10% | 6/6 | 0 | 0.52% | 1 | 17 ms | 4/5 | 2/3/4 | 214 | 4.9 / 20.1 | 1.5% | 6.9/7.8 | 80 |
| 80 ms, 0% | 6/6 | 0 | 0.10% | 2 | 33 ms | 5/6 | 4/5/5 | 389 | 7.4 / 25.3 | 0.3% | 7.3/8.3 | 155 |
| 80 ms, 2% | 6/6 | 0 | 0.25% | 2 | 33 ms | 5/6 | 4/5/6 | 342 | 8.6 / 21.4 | 1.2% | 7.2/8.2 | 135 |
| 80 ms, 5% | 6/6 | 0 | 0.34% | 2 | 33 ms | 6/7 | 5/5/11 | 310 | 9.0 / 20.3 | 1.1% | 7.2/8.2 | 160 |
| 80 ms, 10% | 6/6 | 0 | 0.43% | 2 | 33 ms | 6/7 | 5/6/11 | 314 | 11.3 / 23.6 | 0.9% | 7.2/8.2 | 360 |
| 150 ms, 0% | 6/6 | 0 | 0.17% | 3 | 50 ms | 9/10 | 8/9/10 | 389 | 17.6 / 37.7 | 2.1% | 7.5/8.6 | 180 |
| 150 ms, 2% | 6/6 | 0 | 0.17% | 3 | 50 ms | 9/10 | 8/9/10 | 430 | 16.6 / 36.6 | 2.8% | 7.6/8.7 | 185 |
| 150 ms, 5% | 6/6 | 0 | 0.38% | 3 | 50 ms | 9/11 | 8/9/10 | 513 | 19.4 / 44.4 | 1.0% | 7.6/8.8 | 240 |
| 150 ms, 10% | 6/6 | 0 | 0.36% | 3 | 50 ms | 10/11 | 9/9/11 | 372 | 19.9 / 35.6 | 1.8% | 7.5/8.6 | 250 |
| 250 ms, 0% | 6/6 | 0 | 0.14% | 3 | 50 ms | 16/17 | 15/16/18 | 486 | 39.0 / 65.5 | 3.7% | 7.9/9.3 | 305 |
| 250 ms, 2% | 6/6 | 0 | 0.25% | 3 | 50 ms | 16/17 | 15/16/19 | 535 | 38.3 / 69.6 | 5.1% | 8.0/9.5 | 370 |
| 250 ms, 5% | 6/6 | 0 | 0.31% | 3 | 50 ms | 16/18 | 15/16/19 | 583 | 44.7 / 89.8 | 2.4% | 8.1/9.5 | 320 |
| 250 ms, 10% | 6/6 | 0 | 0.37% | 3 | 50 ms | 17/18 | 15/16/22 | 379 | 40.3 / 68.3 | 3.5% | 7.7/9.1 | 565 |
| 80 ms, 2%, over WebSocket | 6/6 | 0 | 2.28% | 3 | 40 ms | 12/17 | 10/12/19 | 540 | 27.0 / 64.8 | 0.9% | 7.3/8.5 | 160 |
| 80 ms, jitter 30 | 6/6 | 0 | 0.26% | 3 | 50 ms | 8/10 | 6/8/11 | 475 | 14.8 / 49.3 | 0.9% | 7.5/8.5 | 160 |
| 60 ms, 250 ms bursts | 6/6 | 0 | 4.46% | 2 | 33 ms | 4/6 | 3/4/16 | 287 | 6.0 / 48.3 | 1.0% | 7.2/8.2 | 155 |

Server load (`npx tsx tests/integration/net/load.ts`, production bundle, real WebSockets, on a shared 2-core build machine):

| Fights | CPU (one core = 100%) | Per fight | Memory | Packet spacing p50 / p99 / max |
|---|---|---|---|---|
| 1, WebSocket | 3.4% | 3.4% | 84 MB | 17 / 24 / 69 ms |
| 40, WebSocket | 17.6% | 0.44% | 124 MB | 17 / 32 / 102 ms |
| 1, WebRTC | 4.6% | 4.6% | 95 MB | 17 / 28 / 33 ms |
| 10, WebRTC | 14.4% | 1.44% | 107 MB | 17 / 28 / 41 ms |
| 20, WebRTC | 19.1% | 0.95% | 106 MB | 17 / 33 / 69 ms |

At 40 fights over WebRTC packets arrived 45 ms apart; the 80 simulated players shared one process on the same machine, so this does not show whose limit it was.

Held to a tenth of a core and 512 MB by the kernel (`CPU=0.1 MB=512 VISITORS=1 npx tsx tests/integration/net/load.ts 1`), our assumption for a free host:

| | before | now |
|---|---|---|
| process start to first answer | 3.0 s | 2.2 to 2.6 s |
| first visitor has the whole game (about 4.2 MB) | 10.6 s | 0.5 s |
| memory after that, with one fight | 306 MB | 77 MB (88 over WebRTC) |
| one fight, packet spacing p99 / max | 27 / 46 ms | 27 / 69 ms |
| one fight while somebody loads the game | 60 / 121 ms | 78 / 102 ms (89 / 107 over WebRTC) |

So the wait and the memory are gone, but a visitor who loads the game still costs a running fight a gap of about 0.1 s.

Uneven machines (`npx tsx tests/integration/net/machines.ts`, 60 ms RTT, one fight per row): 20, 30, 60, 120 and 144 frames a second, stutters of 300 and 900 ms and clocks 0.05% fast or 1% slow. The other player's depth, correction size and late inputs stay the same in every row, nobody is paused, all end identical. A 900 ms stutter every 3 s costs its owner 29% late inputs.

Cost of catching up in the real page (`node tests/e2e/net-cost.mjs --rtt=250`, CPU profile): repairing the prediction took 4 to 5% of the time, the renderer's frame code 16 to 20%. Milliseconds from that run are not quoted: the machine was shared by five agents and drew in software.

## Tests
- `tests/integration/net-qa.test.ts`: connections given back, sleeping and restarted servers, frozen pages, waiting rooms, addresses, names, limits, static files.
- `tests/e2e/duo.mjs`: the two screens compared, see above. `tests/integration/net/blows.ts`: blows whose result changed after it was shown (`PLAIN=1` for how it was).
- `tests/e2e/host.mjs`: `npm run host` on a copy of the game with stand-ins for GitHub's release page and for `cloudflared`: asks before it downloads, refuses a file that is not the published one, one link for two people, every failure.
- `tests/e2e/net.mjs`: the same through the real page with production timing, behind a TLS proxy that delays, holds and drops (`tests/e2e/proxy.mjs`).
- `tests/integration/net.test.ts`: 69 tests in virtual time. Codecs and garbage input; identical end state for RTT 0/30/80/150/250 ms x loss 0/2/5/10%, bursts, reordering, duplicates, narrow and asymmetric links, TCP head-of-line blocking; simultaneous strikes and takedowns; events exactly once; refresh, reset and pulled cable at nine moments of a fight including mid-transition and mid-submission; rematches; limits and malicious packets; stalled server; one crashing fight beside another; slow renderer.
- `npm run test:browser`: two pages in headless Chromium against the real server, over WebRTC, over WebSocket, with UDP failing mid-fight and with UDP blocked from the start. Bare page, no renderer.
- `tools/browser-lock.sh xvfb-run -a npx tsx tests/integration/net/hiddenTab.ts`: two tabs of one window, one truly hidden.

## Without a server

`npm run build:site` makes a plain website (`vite build --mode site`, relative addresses, `dist/site`). Whoever opens a room is the server: `net/p2p/hostWorker.ts` runs the same `GameServer` as `src/server`, in a worker of his page, so a page that is busy or hidden does not stop the match's clock.

| Piece | |
|---|---|
| `p2p/meet.ts` | Introduces the two browsers. Each leaves notes under the room code on several public Nostr relays (library: trystero); the notes are encrypted with the code. Then a direct WebRTC connection, STUN from Google and Cloudflare, with two channels: `cw-text` (all of it, in order) and `cw-fast` (unordered, never repeated) |
| `p2p/relay.ts` | The way round when no direct line opens: the same lines over `relay.headkicked.com`. |
| `p2p/index.ts` | `PeerLobby`, a `NetLobby` whose connection is either the worker next door (host) or the line to the host (guest). Lobby, prediction and rollback know nothing about it |
| `p2p/hostWorker.ts` | Rooms and authority. The host's own packets are held back by half the friend's round trip, at most 40 ms, so he does not see everything first |

A channel opens on one side a moment before the other and what is said then is lost, so a guest knocks every 250 ms until the host answers. Before that, half of all joins took 21 s; since, 40 of 40 took 1.0 to 2.6 s on one machine, 20 of them over the public relays.

What it gives up:

- **The host can cheat** with a changed page, and ends the room by closing his tab. Reloading it brings the room back, but not a fight in progress.
- **Some pairs of networks allow no direct connection** (many routers, and strict company, school and mobile networks). Then the relay takes over: `relay/`, a Cloudflare Worker with one Durable Object per room at `relay.headkicked.com`, which passes on what one browser says to the other. Both sides connect to it at once; the guest knocks on the direct line first and on the relay after 3.5 s (0.9 s when a line has just broken). The relay sees a hash of the room code and the messages, and keeps nothing. WebSocket, so a lost packet holds up the ones behind it: the fight feels it more than a direct line on a bad connection. If the relay cannot be reached either, both sides ask for it every 3 s and the room stays open: the guest keeps trying for 15 minutes. Setting it up: `relay/README.md`. Test: `tests/e2e/site.mjs --relay=ws://127.0.0.1:8799`, and with `--direct` as well that it is left alone when it is not needed.
- It depends on public relays and STUN servers nobody here runs.

On localhost `?p2p` does the same against a development page. Test: `tests/e2e/site.mjs`, two browsers and no server; `--real` uses the public relays.
