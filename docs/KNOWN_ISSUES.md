# Known issues

## Networking (A4)
- Never tried over the real internet: all latency and loss is simulated, and browser tests ran on one machine. The Docker image was not built (no Docker daemon here), `render.yaml` and `fly.toml` were not deployed, and `npm run host` was tested with a stand-in for `cloudflared`, not a real tunnel.
- WebRTC through home routers (STUN) is untested. If it fails, play continues over the WebSocket, which stutters more under packet loss.
- Tested in Chromium only. Safari and Firefox run the same standard APIs but have not been opened.
- No TURN relay, no spectators, no matchmaking. A server restart ends every fight.
- Above about 150 ms round trip, fast strikes appear on the opponent's screen with little time left to react, and corrections of 15 to 40 cm become common (smoothed over about 0.1 s).
- A page that freezes for over 1.2 s pauses the fight as if the connection had dropped.
- WebRTC server load was not measured; the load figures are for WebSocket, up to 40 fights.

## Match flow, CPU, input, UI (A5)
- CPU balance misses its target: at level 2, win rates run from 21% (Obiora-Lund) to 74% (Quintanal) against a goal of 38 to 62%. Figures in `docs/AI.md`. The levels rank correctly, but champion over contender is only 29 of 48.
- Nobody has played it. All tuning is CPU against CPU; the difficulty names are guesses about how it feels to a person.
- The gamepad was tested with an emulated standard pad, never real hardware. Only Xbox button names are shown.
- Browser tests ran in headless Chromium with software rendering at reduced picture size and rate (`res`, `drawms`). Frame rate on a real GPU, and how the HUD reads over smooth motion, are unmeasured.
- Lessons: every step can be done with the keys it shows (unit test, scripted partner); in the browser only the first two steps of lesson one were played.
- Sound is wired up and silent failures are logged, but nobody has listened to it in the game.
- Forfeit, reload during a fight and the disconnect overlays have not been driven through the UI by `tests/e2e`; A4 tests the network side.
- Text contrast was calculated for the palette (soft text 5.3:1 or better on every light ground). Colour-blind safety is by design (shape, position, light-to-dark damage) and was not simulated. No screen-reader pass.
- Judging, doctor and referee thresholds were set by reasoning and CPU fights, not compared with real scorecards.
- `?cpu=`, `speed`, `secs`, `rounds`, `res`, `drawms` in the address are test options that also work in production. `speed` is local only and the server refuses short rounds unless started with `CAGEWORK_DEV=1`.
