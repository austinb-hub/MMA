# CAGEWORK architecture

A browser game. Players open a link, share a room code, and fight. No install.

| Layer | Folder | Owner (phase 1) | Rule |
|---|---|---|---|
| Contracts | `src/shared` | lead | Additive changes only. Never renumber an enum. |
| Roster | `src/data` | lead, tuned by A1/A2 | Data only |
| Combat | `src/sim/combat` | A1 | Pure, deterministic |
| Grappling | `src/sim/grapple` | A2 | Pure, deterministic |
| Rules, referee, judges | `src/sim/match` | A5 | Pure, deterministic |
| CPU opponent | `src/sim/ai` | A5 | Produces `InputFrame`s only. Never touches state. |
| Rendering, animation, physics dressing | `src/render`, `tools/assets`, `public/assets` | A3 | Reads state. Never writes it. |
| Paired grappling poses (content) | `src/render/anim/grapple/poses` | A2 | Data in the `poseSpec.ts` format |
| Networking client | `src/net` | A4 | |
| Server | `src/server` | A4 | Authoritative |
| Audio | `src/audio` | A1 | Driven by `SimEvent`s and state |
| UI, input, app shell | `src/ui`, `src/input`, `src/app`, `index.html` | A5 | |

## The one idea everything hangs on
The fight is a **pure function**: `stepMatch(state, [inputA, inputB])`, 60 times a second, on flat numeric state.
- The **server** runs it with both real inputs. Its result is the truth.
- Each **client** runs the same function ahead of the server using its own inputs at once and a guess at the opponent's. When the server's state arrives and differs, the client restores it and re-simulates to now, inside one frame.
- Because grappling is a **single joint state machine** (`MatchState.grapple`), not two characters each with an opinion, the players can never disagree about who is on top. That is the entire answer to "how do you sync grappling".
- The **renderer** turns state into bodies. It may be as elaborate as it likes, because nothing depends on it.

### Flat State Rule
See `src/shared/state.ts`. All leaves are finite numbers; shape is fixed from tick 0. Clone, hash, diff and wire format are generic.

### Determinism
Only `+ - * /`, `Math.sqrt/abs/min/max/floor/round/trunc/sign/imul` and `shared/math` in `src/sim`. Randomness only from `shared/rng`. `tests/unit/foundation.test.ts` enforces this.

### Events vs state
Events are one tick long and a predicted one may be rolled back. Anything visible for longer must be derivable from state (`react`, `action`, `grapple`).

## Frames
Y up, metres. `yaw = 0` faces +Z and grows toward +X. In three.js, `object.rotation.y = yaw`; local +Z is forward and **local +X is the fighter's LEFT**. `rightX/rightZ` in `shared/math` give the fighter's right.
Cage: eight panels, apothem 4.57 m, `src/sim/cage.ts`.

## Combat <-> grappling boundary
- `stepMatch` calls `stepCombat` when `grapple.pos === None`, else `stepGrapple`. Exactly one owns the roots in any tick.
- Combat starts grappling only through `tryEnterGrapple(...)`. Grappling returns to standing by clearing `pos`, setting both modes and leaving both `x,z,yaw` valid and at least 0.65 m apart.
- While grappling, A2 must still keep `fighters[i].x/z/yaw` updated (body centre), because camera, referee and fence logic read them.
- Strikes in clinch/ground: A2 decides *when* one starts and whether it is available; damage always goes through A1's `applyStrike(...)` exported from `src/sim/combat`, so all damage has one implementation. Stamina changes go through A1's `spendStamina(...)`.

## Sim <-> renderer boundary
- `action.{t,startup,active,recovery}` is the clock for strike animation. The weapon must be on the target point `(tx,ty,tz)` at `t = startup`. The renderer warps animation to match; it never asks the sim to wait.
- `hx,hy,hz` displaces hurt volumes and the rendered head alike. What you see dodged was dodged.
- Grapple poses: `grapple.pos/top/side` give the base pair pose; `move/to/toTop/toSide/mt/mdur` give the transition and its progress (which may slow or run backwards when contested); `sub.*` drives the overlay.

## Networking summary
WebRTC data channel (unordered, no retransmit) when available, WebSocket otherwise, same protocol. See `docs/NETWORKING.md` (A4).

## Tooling
- `npm run dev` client + server with reload; `npm run build`; `npm start` serves game and sockets on one port (`PORT`, default 8080).
- `npm run check` typecheck + unit tests.
- Headless browser: only through `tools/browser-lock.sh` (2 cores, no GPU). Chromium lives at `/opt/pw-browsers/chromium`; launch via `playwright-core` with `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`.
