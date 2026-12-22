# CAGEWORK

One-on-one mixed martial arts in the browser. Striking, clinch, wrestling, ground and submissions are one continuous simulation, not separate mini-games, and two people on two computers fight in the same one. Eight fictional fighters in two divisions, three judges, a referee who has to walk over before he can stop it. Nothing to install: one person opens a room, the other opens the link.

## Play

### Against a friend
1. On the main menu choose **Play a friend**, type your name, **Create a room**.
2. Press **Copy invite link** and send it. Your friend opens it and is in the room. The five-character code works too.
3. Pick fighters, **Lock in**, look at the tale of the tape, **Accept the fight**.
4. Afterwards: **Rematch**, or **Change fighters**.

If a connection drops the fight pauses and waits. Reloading the page brings you back into it.

You both need a computer with a keyboard or a gamepad and a browser with WebGL 2. The game is tested in Chromium (Chrome, Edge). Firefox and Safari should work but nobody has tried them; see `docs/KNOWN_ISSUES.md`.

### On your own
- **Learn to fight**: six short lessons that teach the whole game. Start here.
- **Fight the CPU**: four levels.
- **Open gym**: a partner who does what you ask, from any position, without a clock.

### Controls
The screen shows what you can do at every moment, with your own keys. This is the short version; everything is in `docs/CONTROLS.md` and under **Controls** in the game, where every key can be changed.

| Left hand | | Right hand | |
|---|---|---|---|
| `W` `A` `S` `D` | Move | `J` / `K` | Lead / rear punch |
| `Space` (hold) | Guard; tap to parry | `U` / `I` | Lead / rear kick |
| `Shift` + direction | Slip, pull, duck | `L` (hold) | Aim at the body |
| `Q` (hold) | More power, more risk | `;` (hold) | Bend it: hook, elbow, teep, knee |
| `E` | Explode | `H` | Tie up, take down, advance |
| `F` | Sprawl, let go, stand up | `Y` | Submission |
| `R` | Switch stance | `Esc` | Pause |

`L` + `H` shoots for the legs. On the floor and in the clinch, right means forward and left means back out. In a submission the display on the right says what to do and lights the keys to press.

## Run it yourself
Needs Node 20.19 or later in the 20 line, or 22.12 or later.

```
npm install
npm run host
```

That builds the game, serves it and prints the addresses that work: this computer, your home network, and a public link if [`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) is installed. Send your friend one of those, or open one and invite from inside the game.

To put it on the internet for good, `render.yaml`, `fly.toml` and a `Dockerfile` are included; `docs/NETWORKING.md`, "Hosting", says how. None of the three has been deployed yet. Run exactly one instance: rooms live in memory.

## Work on it

```
npm run dev          # page with hot reload on 5150, game server on 8080
npm run check        # types, unit and integration tests
npm run test:e2e     # the real page in headless Chromium, through every screen
npm run build && npm start
```

Read `docs/ARCHITECTURE.md` first. The whole design hangs on one idea: `stepMatch(state, [inputA, inputB])` is a pure function run 60 times a second. The server runs it and is right; each browser runs it ahead of the server and corrects itself.

| Folder | |
|---|---|
| `src/sim` | The fight: combat, grappling, rules and referee, CPU opponent. Deterministic; no `Math.sin`, no clocks, no `Math.random` |
| `src/shared` | Contracts between everything else |
| `src/data` | The eight fighters |
| `src/render` | three.js, animation, cage. Reads state, never writes it |
| `src/net`, `src/server` | Prediction and rollback; rooms and authority |
| `src/ui`, `src/input`, `src/app`, `src/audio` | Screens and HUD, keys and pads, the shell, sound |
| `tests` | `unit`, `integration` (whole systems, bad networks in virtual time), `bundled` (whole fights, compiled and in parallel), `e2e` (browser) |
| `tools` | Balance and measuring tools; `tools/perf` for frame cost and load time; `tools/assets` bakes the bodies |

| Document | |
|---|---|
| `docs/COMBAT.md`, `GRAPPLING.md`, `RULES.md` | How the fight works |
| `docs/FIGHTERS.md`, `AI.md` | Who is in it, and how the CPU plays them |
| `docs/ANIMATION.md`, `NETWORKING.md` | How it moves and how it stays in step |
| `docs/CONTROLS.md` | Every control |
| `docs/KNOWN_ISSUES.md`, `QA_LOG.md` | What is wrong with it, and what was |
| `docs/CREDITS.md` | MakeHuman bodies (CC0), CMU motion capture, the Archivo typeface |

On `localhost`, and only there, the address takes options for testing: `?cpu=0,1&auto&speed=8&secs=60` puts two CPU fighters straight into the cage. The list is at the top of `src/app/debug.ts`.
