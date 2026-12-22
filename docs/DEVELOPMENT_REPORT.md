# HEADKICKED: development report, first release

Built in four phases: five Claude Opus 5.6 agents (systems), one Claude Fable 5.2 agent (integration), five Opus 5.6 agents (QA), five Opus 5.6 agents (realism and detail), with a lead reviewing and running regression between phases.

## What was implemented
- **Striking**: 45 strikes (31 standing, the rest in the clinch and on the ground), each with its own startup, recovery, range, weight transfer, stamina cost and price for missing. High and low guard, slips, rolls, ducks, pulls, parries, shin checks, kick catches.
- **Grappling**: 26 positions and about 230 moves in one shared table: clinch, takedowns, throws, sprawls, scrambles, guard work, passes, back control, get-ups. 13 submissions played as a reading and timing contest, not mashing.
- **Damage**: head, body, each arm and each leg; stuns, stumbles, knockdowns, KO and TKO, cuts, swelling, bruises, blood on bodies, kit, referee and canvas, stamina with a falling ceiling.
- **Fighters**: eight original fighters, four Lightweights and four Heavyweights, with their own bodies, kit, stance, rhythm, introductions and CPU style.
- **Match**: referee, three judges, rounds, corners, introductions, replays, decisions, results, rematch.
- **Play**: online rooms with a link or code, CPU at four levels, six lessons, open gym, keyboard and gamepad, rebinding.

## Systems
`src/sim` deterministic fight simulation (60 Hz), `src/render` three.js renderer and animation, `src/net` and `src/server` multiplayer, `src/audio` synthesised sound, `src/ui` and `src/app` the game around it. Start with `docs/ARCHITECTURE.md`.

## How multiplayer works
The server runs the real fight. Each player's computer runs the same simulation slightly ahead, using its own input at once and a guess for the opponent, and corrects itself when the server's result arrives. Data goes over WebRTC, or WebSocket if that is blocked. Marks, blood, falls and replays come from confirmed results, so both screens show the same ones. A dropped player has 20 seconds to return to the same fight. Details: `docs/NETWORKING.md`.

## Launch, invite a friend, controls
See `PLAY.md`: install Node, download the ZIP, double-click the launcher, send the one link. Developers: `README.md`. Full controls: `docs/CONTROLS.md`.

## Testing on the final tree
| Check | Result |
|---|---|
| Type check, production build | pass |
| Unit and integration tests | 370 of 370 |
| Two-player online match, rematch, back to select (two browser pages) | pass |
| Reload mid-fight, forfeit | pass |
| Two screens compared through a fight | pass: results and damage surfaces equal |
| CPU fight to the official result | pass |
| Drawn bodies and cloth, 408 views | **1 failure**: 7 cm2 of skin through Vaskelis's shorts in one turtle pose |
| Fresh download from GitHub, Linux launcher | game built and served; link printed (home network) |

All browser scripts passed at the end of phase 3. `player`, `robust`, `net`, `sizes`, `tour`, `hud`, `damage`, `host` and `lessons` were not all repeated on the final commit.

## Never tested
- The real internet. The public link was tested with a stand-in for `cloudflared`, never the real one. Render, Codespaces and Docker were never deployed.
- The Windows and Mac launchers.
- A real graphics card: every picture was drawn in software, so the frame rate is unknown.
- Firefox, Safari, a physical gamepad.
- A person playing it, watching it at full speed or listening to it. Difficulty, feel and sound are judged by measurement only.

## Known limitations
- About one grappling transition in ten still has a limb that turns too fast for one tick; large men on small ones overlap briefly in some throws.
- At 80 ms delay the two screens can draw feet in different steps (typically 20 cm at the worst joint) although the fight itself agrees.
- At 150 ms about 5% of blows change result after they are first shown.
- The CPU rarely checks or catches kicks. Balance was tuned on CPU fights only.
- Room state is in memory: restarting the server ends running fights.

The full list is in `docs/KNOWN_ISSUES.md`.
