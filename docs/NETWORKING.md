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
The server sends a hash of its state every 6 ticks. A client whose `conf` disagrees asks for a snapshot over the reliable channel and continues from it. This is a safety net: no unforced divergence occurred in any test below. The handshake also compares `simFingerprint()`, the hash of a short scripted fight, so an outdated cached client, or a browser engine that computes differently, is refused with `version-mismatch` and not left to desync.

### Secret dice
The random state is part of `MatchState`, so a modified client could foresee every knockout roll. Every 15 ticks the server mixes a secret random number ("salt") into it, announced 32 ticks ahead: later than a cheat could use it to plan the fight, earlier than any honest client needs it. Foresight is limited to about 0.8 s and honest clients never roll back because of it.

## What the player sees
- **Positions** glide: when a correction moves a fighter, the picture keeps the old spot and closes the gap with a 90 ms time constant (45 ms for the head). Clocks (`action.t`, `grapple.mt`, `react.t`) are never smoothed. Errors above 1.2 m are shown at once.
- **Falls, taps and stoppages wait for the server** (`src/net/verdicts.ts`). On 150 to 250 ms links 7 of 46 predicted knockdowns were wrong when measured. Until confirmed, a predicted fall is drawn as a hard hit. The fall then starts from its beginning and catches up.
- **Sounds happen once** (`src/net/ledger.ts`). Strikes, contacts, fence, slams and the start of grapples and submissions play immediately. Knockdown, rocked, referee, bell, finish and the outcomes of grapples and submissions wait for the server. A wrongly predicted thud is a "false sound" in the table.
- `view()` returns buffers that are reused on every call.

## Transport and protocol
| Channel | Carries |
|---|---|
| WebSocket `/ws`, text | JSON: lobby, WebRTC signalling, match start, snapshots |
| WebRTC data channel (unordered, no retransmission) | binary fight packets |
| WebSocket, binary | the same fight packets whenever WebRTC is not working |

The server offers WebRTC through `node-datachannel`. A channel is trusted while something arrived on it in the last 150 ms; up to 500 ms packets go both ways; after that over the WebSocket only, until probes are answered again. Without the native module, or where UDP is blocked, everything runs over the WebSocket. `?rtc=0` forces that.

Every fight packet is cumulative: it repeats everything the other side has not acknowledged, run-length coded. Losing, duplicating or reordering packets costs nothing but time. Layouts: `src/net/protocol.ts`. Payloads are about 25 to 60 bytes, 60 per second each way; with 93 bytes of assumed IP/UDP/DTLS/SCTP headers per packet that is about 7 kB/s up and 8 to 9 kB/s down per player. Snapshots (`stateWire.ts`) are exact to the bit and encoded against `createMatch(config)`: about 1.3 kB.

## Rooms
Stages: `waiting` -> `select` -> `confirm` -> `fighting` -> `results` -> (`fighting` | `select`).
Both lock in a fighter, then both accept the match-up. The host is always seat 0 and alone sets weight class, rounds and length. Rematch needs both players; going back to select needs one.
Codes have 5 characters from 25 that cannot be confused (no 0 O 1 I L 2 Z 5 S 8 B).

### Disconnects
| Situation | Result |
|---|---|
| Socket closes, or 1.2 s without a packet | fight pauses at that exact tick |
| Player returns (reconnect or page refresh) | 3 s countdown, same fight continues |
| Not back within 20 s | loses by Disconnect |
| Pauses add up to 45 s, or more than 8 | no further grace |
| Leaves the room | loses by Forfeit |
| Page itself frozen for over 1.2 s (very slow machine) | the same as a silent connection |
| Tab hidden | no pause: a worker timer keeps it connected and the fighter stands still |
| Never finishes loading | after 30 s the grace period starts |

The seat is a random token in `sessionStorage`, with a copy in `localStorage` that is only honoured when the seat is empty. So a refresh resumes, and two tabs of one browser can play each other.

### Limits
Per address: 16 connections, 6 rooms, 20 join attempts then one every 2 s. Server: 400 rooms. Per connection: 160 binary packets/s, 15 text messages/s, 1200 bytes binary, 16 kB text; repeated violations disconnect. Empty lobby seats are held 60 s; rooms without activity close after 15 min.

**Not prevented:** bots and input macros; reading the opponent's exact stamina and damage from memory (both clients simulate the whole fight, so it cannot be hidden); pausing up to eight times by pulling the plug.

## Running
| Command | What |
|---|---|
| `npm run dev` | Vite on `PORT` (5150) and the game server on `CAGEWORK_SERVER_PORT` (8080). Saving server or sim code restarts the server and closes its rooms. |
| `npm run build`, `npm start` | production, one port: `PORT`, default 8080 |
| `npm run host` | build, serve, print addresses, public link through `cloudflared` if installed. `-- --port 9000 --no-build --no-tunnel` |

Environment: `PORT`, `HOST`, `CAGEWORK_PUBLIC_URL` (address used in invites), `TRUST_PROXY=1` (take player addresses from proxy headers; set it only behind a proxy), `CAGEWORK_STUN` (comma-separated, empty for none; default is Google's public STUN server), `CAGEWORK_UDP_PORTS=50000-50100`, `CAGEWORK_RTC=0`, `CAGEWORK_DEV=1` (rounds down to 10 s, 4 s of silence tolerated, no pause limits).

### Hosting
Rooms live in memory: run exactly **one** instance. A restart ends all fights.
- **Render** (free): New > Blueprint > this repository. `render.yaml` does the rest. A free instance sleeps when idle, so the first visit is slow.
- **Fly.io**: `fly launch --copy-config --now`, then `fly scale count 1`.
- **Any Docker host**: `docker build -t cagework . && docker run -p 8080:8080 cagework`.
- **Own computer**: `npm run host`.

Hosts that only pass HTTPS work over the WebSocket. Choose a region near both players: distance to the server is what they feel.

## Measurements
`npm run net:report 6`: 6 fights per row in virtual time, real client and server code, the hardest CPU level on both sides seeing only its own client's prediction. Loss applies to each direction. Jitter is RTT/20 unless noted. "Rollback" counts only frames where a guess was wrong. "Press to picture" is the time from sampling an input to simulating its tick; the display adds up to two frames.

| RTT, loss | identical | desyncs | late inputs | delay (ticks) | press to picture | ticks ahead p50/p95 | rollback p50/p95/max | corrections >1 cm /min | p95 / max cm | false sounds | kB/s up/down | heal ms |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 ms, 0% | 6/6 | 0 | 0.01% | 1 | 17 ms | 0/0 | 0/0/0 | 3 | 2.4 / 3.1 | 0.0% | 6.8/7.6 | 60 |
| 0 ms, 2% | 6/6 | 0 | 1.97% | 1 | 17 ms | 0/1 | 0/0/0 | 15 | 2.7 / 3.0 | 0.0% | 6.8/7.6 | 60 |
| 0 ms, 5% | 6/6 | 0 | 3.71% | 1 | 17 ms | 0/1 | 0/0/0 | 35 | 2.0 / 3.1 | 0.0% | 6.8/7.6 | 60 |
| 0 ms, 10% | 6/6 | 0 | 1.32% | 1 | 17 ms | 1/2 | 0/1/2 | 182 | 2.1 / 6.6 | 0.3% | 6.8/7.6 | 220 |
| 30 ms, 0% | 6/6 | 0 | 0.06% | 1 | 17 ms | 2/3 | 1/2/3 | 108 | 3.1 / 21.9 | 0.5% | 6.9/7.8 | 65 |
| 30 ms, 2% | 6/6 | 0 | 0.25% | 1 | 17 ms | 3/4 | 2/3/9 | 151 | 4.3 / 25.4 | 0.2% | 6.9/7.8 | 65 |
| 30 ms, 5% | 6/6 | 0 | 0.25% | 1 | 17 ms | 3/4 | 2/3/3 | 174 | 4.3 / 11.3 | 0.3% | 6.9/7.8 | 70 |
| 30 ms, 10% | 6/6 | 0 | 0.52% | 1 | 17 ms | 4/5 | 2/3/4 | 121 | 4.8 / 20.3 | 0.2% | 6.9/7.8 | 70 |
| 80 ms, 0% | 6/6 | 0 | 0.09% | 2 | 33 ms | 5/6 | 4/5/6 | 231 | 7.5 / 14.8 | 0.4% | 7.1/8.1 | 150 |
| 80 ms, 2% | 6/6 | 0 | 0.24% | 2 | 33 ms | 5/6 | 4/5/6 | 219 | 7.4 / 30.3 | 0.7% | 7.1/8.1 | 160 |
| 80 ms, 5% | 6/6 | 0 | 0.36% | 2 | 33 ms | 6/7 | 5/5/6 | 266 | 8.1 / 24.0 | 0.4% | 7.1/8.1 | 125 |
| 80 ms, 10% | 6/6 | 0 | 0.43% | 2 | 33 ms | 6/7 | 5/6/7 | 231 | 10.0 / 22.4 | 0.4% | 7.1/8.1 | 155 |
| 150 ms, 0% | 6/6 | 0 | 0.15% | 3 | 50 ms | 9/10 | 8/9/10 | 323 | 15.3 / 40.7 | 2.3% | 7.4/8.6 | 175 |
| 150 ms, 2% | 6/6 | 0 | 0.17% | 3 | 50 ms | 9/10 | 8/9/11 | 243 | 16.8 / 33.9 | 1.5% | 7.3/8.4 | 180 |
| 150 ms, 5% | 6/6 | 0 | 0.38% | 3 | 50 ms | 9/11 | 8/9/11 | 394 | 16.7 / 38.4 | 2.4% | 7.4/8.6 | 175 |
| 150 ms, 10% | 6/6 | 0 | 0.36% | 3 | 50 ms | 10/11 | 9/10/11 | 326 | 17.5 / 53.4 | 1.2% | 7.4/8.6 | 185 |
| 250 ms, 0% | 6/6 | 0 | 0.19% | 3 | 50 ms | 16/17 | 15/16/19 | 352 | 39.1 / 65.7 | 4.0% | 7.6/9.0 | 265 |
| 250 ms, 2% | 6/6 | 0 | 0.25% | 3 | 50 ms | 16/17 | 15/16/19 | 538 | 34.9 / 69.9 | 3.7% | 8.0/9.4 | 270 |
| 250 ms, 5% | 6/6 | 0 | 0.31% | 3 | 50 ms | 16/18 | 15/16/20 | 554 | 33.6 / 65.4 | 3.7% | 8.1/9.5 | 270 |
| 250 ms, 10% | 6/6 | 0 | 0.37% | 3 | 50 ms | 17/18 | 15/17/18 | 393 | 37.8 / 61.8 | 4.6% | 7.7/9.1 | 335 |
| 80 ms, 2%, over WebSocket | 6/6 | 0 | 2.52% | 3 | 40 ms | 12/17 | 10/16/20 | 383 | 22.4 / 58.6 | 1.7% | 7.1/8.3 | 165 |
| 80 ms, jitter 30 | 6/6 | 0 | 0.26% | 3 | 50 ms | 8/10 | 6/8/11 | 237 | 14.2 / 36.0 | 1.2% | 7.2/8.2 | 170 |
| 60 ms, 250 ms bursts | 6/6 | 0 | 4.37% | 2 | 33 ms | 4/6 | 3/4/7 | 213 | 6.0 / 43.1 | 1.2% | 7.0/8.1 | 80 |

Server load (`npx tsx tests/integration/net/load.ts`, production bundle, real WebSockets, on a shared 2-core build machine):

| Fights | CPU (one core = 100%) | Per fight | Memory |
|---|---|---|---|
| 1 | 2.8% | 2.8% | 78 MB |
| 10 | 6.1% | 0.61% | 92 MB |
| 40 | 14.7% | 0.37% | 119 MB |

More than 40 has not been measured. Extrapolating gives on the order of 200 fights per core over WebSocket; WebRTC costs more per connection and has not been load tested.

## Tests
- `tests/integration/net.test.ts`: 69 tests in virtual time. Codecs and garbage input; identical end state for RTT 0/30/80/150/250 ms x loss 0/2/5/10%, bursts, reordering, duplicates, narrow and asymmetric links, TCP head-of-line blocking; simultaneous strikes and takedowns; events exactly once; refresh, reset and pulled cable at nine moments of a fight including mid-transition and mid-submission; rematches; limits and malicious packets; stalled server; one crashing fight beside another; slow renderer.
- `npm run test:browser`: two pages in headless Chromium against the real server, over WebRTC, over WebSocket, with UDP failing mid-fight and with UDP blocked from the start. Bare page, no renderer.
- `tools/browser-lock.sh xvfb-run -a npx tsx tests/integration/net/hiddenTab.ts`: two tabs of one window, one truly hidden.
