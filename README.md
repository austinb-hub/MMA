# HEADKICKED

One-on-one mixed martial arts in the browser. Striking, clinch, wrestling, ground and submissions are one continuous simulation, not separate mini-games, and two people on two computers fight in the same one. Eight fictional fighters in two divisions, three judges, a referee who has to walk over before he can stop it. Nothing to install: one person opens a room, the other opens the link.

## The game

### Against a friend
1. **Play a friend**. The room is open and its link is already copied.
2. Paste it to your friend. They open it and are in; nobody types anything.
3. Choose fighters, both press **Ready**. Afterwards: **Rematch**, or **Change fighters**.

If a connection drops the fight pauses and waits. Reloading the page brings you back into it.

You both need a computer with a keyboard or a gamepad and a browser with WebGL 2. The game is tested in Chromium (Chrome, Edge). Firefox and Safari should work but nobody has tried them; see `docs/KNOWN_ISSUES.md`.

### On your own
- **Learn to fight**: six short lessons that teach the whole game. Start here.
- **Fight now**: one click, and you are in the cage against the computer. **Choose fighters** sets both men, the level and the length.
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

## Put it on the web: free, no server

The game is a plain website. Whoever opens a room runs the match in his own browser, and his friend's browser connects straight to it. So any host for static files will do, and the finished site is in the branch `site` of this repository, ready for GitHub Pages:

1. On GitHub: **Settings**, **Pages**. Under **Source** choose **Deploy from a branch**, branch **site**, folder **/ (root)**, **Save**.
2. A minute later it is at `https://austinb-hub.github.io/MMA/`. That is the address to send people.
3. Your own domain: enter it on the same page under **Custom domain**, and add the DNS record [GitHub describes](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site). The domain is the only thing that costs money.

The domain in use is headkicked.com (`npm run site -- --domain=…` sets another). `npm run site` builds the current source and puts it into that branch. How it works, and what it gives up compared with a server, is in `docs/NETWORKING.md`, "Without a server".

## Play it from your own computer

**[PLAY.md](PLAY.md)** is the one-page guide: double-click a file, send one link.

From a terminal, with Node 20.19 or later in the 20 line, or 22.12 or later:

```
npm run host
```

It needs nothing but Node. It installs the packages, builds the game, serves it, opens a public address and prints one link. The address comes from [a Cloudflare quick tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/): free, no account, a new address every time, and no promise that it is always up. The program for it, `cloudflared`, is downloaded from Cloudflare's own releases after you agree, checked against its published checksum and kept in `.cache/`. Options: `--port 9000`, `--no-tunnel`, `--no-open`, `--yes`.

## With a server of its own

A referee neither player owns: nobody can cheat by changing his own copy, and it also works between networks that allow no direct connection.

### Render, free

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/austinb-hub/MMA)

1. Press the button and sign in to Render (GitHub, Google or an email address).
2. It reads `render.yaml` and shows one web service, "headkicked", on the **Free** plan. Approve it.
3. The first build takes a few minutes. When it says **Live**, open the address at the top, `https://headkicked-….onrender.com`.
4. **Play a friend**, send the link. The address stays the same for good.

- **Cost**: nothing. The free plan includes [750 hours a month](https://render.com/docs/free) for all your free services together and [5 GB of traffic](https://render.com/pricing). A fight is about 1 MB a minute for two players; the first visit of each player is the big one (about 5 MB). Without a payment method on file Render suspends the service when the allowance is used up; with one it charges for the extra traffic.
- **The first visit after a quiet spell is slow.** After 15 minutes without visitors the server goes to sleep, and [the next one waits about a minute](https://render.com/docs/free) in front of Render's own loading page. Open the address a minute before you invite somebody. An open room keeps it awake.
- Render may restart a free service at any time. That ends the fight, and the game says so.
- **Distance**: it runs in Oregon, USA. If you both live in Europe, copy the repository to your own account (**Fork**), change `region:` in `render.yaml` to `frankfurt`, and deploy your copy with **New**, **Blueprint** in the Render dashboard.
- To get a newer version later: **Manual Deploy** in the dashboard.

### GitHub Codespaces

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/austinb-hub/MMA)

A computer in the cloud for an evening, with a GitHub account. Press the button, **Create codespace**, wait for the terminal at the bottom, press Enter when it asks about `cloudflared`, and send the link it prints; you open the same link. Personal accounts get [120 compute hours a month](https://docs.github.com/en/billing/concepts/product-billing/github-codespaces) free, which is 60 hours on the two-core machine this uses. Keep the browser tab open while you play and stop the codespace afterwards at [github.com/codespaces](https://github.com/codespaces). If no public address can be opened, the **Ports** tab can make port 8080 public instead.

### Elsewhere

`Dockerfile` and `fly.toml` are included; `docs/NETWORKING.md`, "Hosting", says how. Run exactly one instance: rooms live in memory.

None of these has been deployed by the people who wrote this: the build machine had no accounts and could not be reached from outside. What was tried instead is listed in `docs/KNOWN_ISSUES.md`.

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
| `src/data` | The twenty fighters, and numbers for the ones people make |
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
