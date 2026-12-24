# HEADKICKED architecture

A browser game. Players open a link, share a room code, and fight. No install.

| Layer | Folder | Owner (phase 1) | Rule |
|---|---|---|---|
| Contracts | `src/shared` | lead | Additive changes only. Never renumber an enum. |
| Roster | `src/data` | lead, tuned by A1/A2 | Data only. `ROSTER[n]` answers for everybody who can be in a match; who is who beyond the first twenty is in `registry.ts` |
| Own fighters | `src/shared/custom*.ts`, `src/app/stable.ts`, `src/ui/creator`, `src/render/body/shape.ts`, `src/render/gfx/own*.ts`, `studio.ts` | Creator | Settings are whole numbers. Same settings, same man, everywhere |
| Combat | `src/sim/combat` | A1 | Pure, deterministic |
| Grappling | `src/sim/grapple` | A2 | Pure, deterministic |
| Rules, referee, judges | `src/sim/match` | A5 | Pure, deterministic |
| CPU opponent | `src/sim/ai` | A5 | Produces `InputFrame`s only. Never touches state. |
| Rendering, animation, physics dressing | `src/render`, `tools/assets`, `public/assets` | A3 | Reads state. Never writes it. |
| Paired grappling poses (content) | `src/render/anim/grapple/poses` | A2 | Data in the `poseSpec.ts` format |
| Networking client | `src/net` | A4 | |
| Server | `src/server` | A4 | Authoritative |
| Arena, light, camera, sound | `src/render/gfx`, `src/audio` | Arena (phase 4) | `docs/ARENA.md`. Driven by state, `SimEvent`s and `Night` |
| What the night leaves behind | `src/sim/night` | Arena, `wear.ts` Fighters | Pure, deterministic, confirmed ticks only |
| UI, input, app shell | `src/ui`, `src/input`, `src/app`, `index.html` | A5 | Reads state. Writes it only in practice, between ticks |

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
- `stepMatch` calls `stepRules`, then `stepCombat` when `grapple.pos === None`, else `stepGrapple`. Exactly one owns the roots in any tick; during Intro, RoundBreak and Decision that is `sim/match`, with both in `Mode.Walkout`.
- Combat starts grappling only through `tryEnterGrapple(...)`. Grappling returns to standing by clearing `pos`, setting both modes and leaving both `x,z,yaw` valid and at least 0.65 m apart.
- While grappling, A2 must still keep `fighters[i].x/z/yaw` updated (body centre), because camera, referee and fence logic read them.
- Strikes in clinch/ground: A2 decides *when* one starts and whether it is available; damage always goes through A1's `applyStrike(...)` exported from `src/sim/combat`, so all damage has one implementation. Stamina changes go through A1's `spendStamina(...)`.

## Sim <-> renderer boundary
- `action.{t,startup,active,recovery}` is the clock for strike animation. The weapon must be on the target point `(tx,ty,tz)` at `t = startup`. The renderer warps animation to match; it never asks the sim to wait.
- `hx,hy,hz` displaces hurt volumes and the rendered head alike. What you see dodged was dodged.
- Grapple poses: `grapple.pos/top/side` give the base pair pose; `move/to/toTop/toSide/mt/mdur` give the transition and its progress (which may slow or run backwards when contested); `sub.*` drives the overlay.

## Match flow, practice and the shell
- `src/sim/match` runs first in every tick and owns phases, clock, referee, judges and every ending (`docs/RULES.md`). It is the only code that sets `finish` and `winner`. Combat and grappling report through `mode` (Unconscious, Tapped) and never end a fight themselves. During `Stopped`, `sim/index.ts` feeds neutral input to both.
- Real matches are created with `intro: true`. Tests and practice start at the bell.
- `src/app/app.ts` shows one `Screen` at a time and disposes the last. `FightRunner` (`src/app/fight.ts`) is the only place that ties a `MatchSession`, the renderer and the sound together, whichever session it is. There is one renderer for everything, kept by `src/app/cage.ts`: it is behind every menu, and a fight begins in it.
- **Menus and the cage.** A `Screen` names the shot it wants (`shot`: `top`, `face`, `blue`, `red`, defined once in `shared/menuShots.ts`) and the camera glides there. `cage.put(slot, index | null)` says who stands in which corner; `MatchRenderer.put` swaps one man while the other goes on moving, and online the friend's man is put there with every view of the room. What is painted on the mat is a plain element with class `floor`, drawn at 300 px a metre, and gets the camera's matrix every frame (`matMatrix`); before there is a picture the same matrix comes from the shot itself (`shotMatrix`). Under it lies `src/ui/img/mat.webp`, the same view as a picture.
- **From the menu into the fight nothing cuts.** `idle()` draws tick 0 of an introduction: two men at `HOME_Z`. Locking in adds the class `locked` (the text leaves the mat), `cage.ready()` loads what only a fight needs (`rest()`: the corner teams) while the wheel turns in the corner, and the first `frame()` goes on from the same pose and the same camera (`Operator.move`, `point`). Online the wheel stays until both are there. A skipped introduction moves nobody either.
- After a fight `linger()` draws the end of it beside the results. The creator has the graphics card to itself (`cage.park`).
- No taglines and no explanations in menus: a label, or nothing.
- Practice changes state only from outside the simulation, between ticks, through `LocalSession.replace` and `afterTick` (`src/app/situations.ts`). Online sessions have no such door.
- The CPU (`src/sim/ai`, `docs/AI.md`) is an input source like a player. It never runs online.

- The fight does not depend on the picture. When the graphics context is lost, `runFight` in `app.ts` builds a new renderer on a new canvas while the session goes on (a fight against the CPU waits). Losing focus pauses local fights and silences a hidden page; an online fight goes on.
- `SAFE_AREA` (`src/shared/renderer.ts`) divides the picture between camera and graphics. The camera frames to it, the HUD is laid out to it, `tests/e2e/sizes.mjs` checks it at seven window sizes.
- What the screen says comes from the simulation: strikes from `strikeFor`, grappling from `availableMoves`, the referee's countdown from `breakIn`, submission coaching from `subAdvice` (`src/ui/subPad.ts`), results from `announce` (`src/ui/announce.ts`).

## Loading and frame time
- `gfx/download.ts` counts bytes, retries three times and gives up on a line silent for 12 s. File sizes are written in at build time.
- The roughly 1,600 pair poses of a couple are solved in a worker (`anim/grapple/poseWorker.ts`) while the fight loads and kept for the replay and the rematch (`poseStore.ts`, last two couples). A pose that is not there yet is solved on the spot. A pose the grapple layer can ask for must be reachable from `poseJobs()`; a test checks it.
- `app/graphics.ts` remembers what this card has managed and picks the level to start with; `gfx/lite.ts` is the lightest one, built from cheaper materials, so a renderer cannot switch into or out of it.
- `gfx/governor.ts` lowers the quality when frames come slower than 48 a second, and takes it back if that did not help.
- Decoded textures of every fighter seen stay in memory: 246 MB when all eight and the referee have been loaded, none of it on the JavaScript heap.
- A fighter from the creator is built in the browser when he is needed: files under `public/assets/creator` (shape 794 KB, kit 152 KB, skin layers and inks, and only the hair and beard he wears), body in 30 to 70 ms, skin and cloth painted once on the graphics card. After that he is a fighter like the others: same mesh, same materials, same number of draw calls (40 against 39), no shader made after the first picture. The code for it (`own`, `studio`, `sections`, `stable`) is loaded only when somebody needs it. The creator's own picture (`openBench` in `app.ts`) is begun while the list of fighters is on screen and lives until somebody leaves both; `StudioView.progress` drives its bar. Only garments he wears are fitted (`rack` in `own.ts`).

## Own fighters: who has which number
`src/data/registry.ts`: 0 to 7 the eight, 8 to 19 the twelve, 31 the one in the creator, 32 to 79 the ones saved in this browser, 96 on given out by whoever runs an online match. `putFighter` and `dropFighter` are the only ways in and out. Code that lists fighters to choose from uses `fightersIn(class)` (the twenty only); code that needs somebody's habits, walk-on or signature moves uses `likeOf`, `moves`, `manner`, `stage`, because those belong to the eight.

## Input
`src/input` turns keys and pads into `InputFrame`s, once per simulation tick. Standing, screen directions are converted with `renderer.cameraYaw`. While `mode === Grappling` the frame is fixed (right = toward, down = own right), because "toward the opponent" flips when bodies roll. UI hints and the controls screen read `STRIKE_MAP` and `availableMoves()`; there is no second copy of the control scheme.

## Networking summary
WebRTC data channel (unordered, no retransmit) when available, WebSocket otherwise, same protocol. See `docs/NETWORKING.md` (A4).

## Tooling
- `npm run dev` client + server with reload; `npm run build`; `npm start` serves game and sockets on one port (`PORT`, default 8080).
- `npm run check` typecheck + unit and integration tests. `tests/integration/game.test.ts` covers behaviour no single folder owns; its whole fights run through `tests/bundled/run.ts`, compiled and in worker threads, because the test runner makes a fight several times slower than it is in the game. Test processes and workers are capped by memory (`vitest.config.ts`): two of each on 4 GB.
- `npm run test:e2e` every browser script in `tests/e2e`, one after another (`all.mjs`; `-- --only=lessons,robust`, `--jobs=3` on a bigger machine). Each script builds the current source into `node_modules/.cache/headkicked-e2e/<source hash>` (never `dist/`; an unchanged tree is built once) and serves it on a free port; `--base=URL` tests a server that is already running. `npm run test:browser` is the two-browser network test. For the creator: `creator`, `creator-keys` (keyboard and gamepad alone, no room left), `creator-online`; `versions` lets an old and a new page meet, both ways round.
- `tools/perf`: `page.mjs` (JavaScript per frame in the real page, every shader and texture made after the bell, `--profile=1` for a call profile), `load.mjs` (first visit on a given line), `anim.ts` (processor time of the animation layer, with a pose checksum).
- `tools/film/run.mjs`: MP4 of any stretch of a CPU fight, with its sound. `tools/audio-check/bank.ts`: every sound measured.
- `tools/probe`: `sides.ts` (own man on the left?), `coverage.ts` (what CPU fights actually use), `contact.ts`, `latency.ts`, `tune.ts` (balance search).
- Address options (`cpu`, `auto`, `level`, `speed`, `seed`, `secs`, `rounds`, `intro`, `res`, `drawms`) are read in `src/app/debug.ts` and nowhere else, and only when the page comes from localhost. Anywhere else the address carries a room code and nothing more. `secs` and `rounds` are requests that the server limits unless started with `HEADKICKED_DEV=1`. `?rtc=0` (`src/net`) works everywhere and only picks the transport. `tests/unit/debug.test.ts` holds this.
- Headless browser: only through `tools/browser-lock.sh` (2 cores, no GPU). Chromium lives at `/opt/pw-browsers/chromium`; launch via `playwright-core` with `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader`.
