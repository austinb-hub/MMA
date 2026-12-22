# Known issues

## Networking
- Never tried over the real internet: all latency and loss is simulated, on one machine. The Docker image was not built (no Docker daemon here), `render.yaml` and `fly.toml` were not deployed, and `npm run host` never opened a real tunnel. That Render and Fly.io set `CF-Connecting-IP` and `Fly-Client-IP` as assumed is unchecked; if not, players share per-address limits or can dodge them, nothing else.
- WebRTC through home routers (STUN) and phone networks is untested. If it fails, play continues over the WebSocket, which stutters more under packet loss.
- Tested in Chromium only. Safari and Firefox have not been opened.
- No TURN relay, no spectators, no matchmaking. A server restart ends every fight; both players are told.
- Above about 150 ms round trip, fast strikes appear on the opponent's screen with little time left to react, the opponent is drawn up to 35 cm from where he is (p95), about a fifth of blows change their result after they were shown, and a defence is occasionally overturned (1 of 235 and 3 of 240 blows at 250 ms, none at 150 ms or below). Single corrections still reach 60 to 130 cm at 250 ms when the opponent dashes; they glide at 4 m/s.
- 2 to 5% of predicted sounds at 250 ms are for something that did not happen.
- Feet are placed by each screen for itself and can be in the middle of different steps.
- On a tenth of a core, somebody loading the game costs a running fight a gap of about 0.1 s.
- Up to 8 pauses and 45 s in total can be had by pulling the plug, also from inside a submission. State is frozen meanwhile, so it buys thinking time only.
- A player whose page freezes stands still and can be hit. That is deliberate: the alternative stops the fight for the other one.
- A sleeping free host answers the very first visit with its own waiting page, which the game cannot influence.

## Match flow, CPU, input, UI
- No person has played it. Lessons, hints and submission coaching were followed to the letter by a script, which shows they are true and sufficient, not that they are pleasant or that people read them in time.
- Everything was run in headless Chromium with software rendering, mostly at reduced picture size and rate. **Frame rate on a real GPU is unmeasured.** The step-down in quality was tested only against simulated machines.
- **Firefox and Safari were never opened.** Reviewed by reading and prepared for: key names without a layout API, `createImageBitmap` without options, no `keyboard.lock`, prefixed audio, 30 Hz low-power mode. Needed at least: Safari 16 (CSS subgrid), Firefox 114 (module workers; without them poses are solved on the drawing thread) and, for the layout of the gym's pause menu, Firefox 121 (`:has`). Known difference: older Safari has no blur in 2D canvases, so the crowd is drawn sharp. A pad that Firefox does not report with the standard mapping will have its buttons in the wrong places until rebound.
- The gamepad was tested with an emulated standard pad, never real hardware. Only Xbox button names are shown.
- Alt-tab, context loss and a hidden tab were provoked by script (events and `WEBGL_lose_context`), not by a real window manager or driver. Silence in a hidden tab was checked by reading only, and so was full screen.
- Nobody has listened to the game.
- Graphics can still cover part of a fighter while tied up in narrow windows (4:3 and smaller): the side strips are then more than half of the picture.
- Between rounds the panel hides the resting fighter from the ribs down.
- The CPU presses "ready" at once, so against it every introduction and break is skipped by one press; two CPUs skip them all.
- Text contrast was calculated for the palette (soft text 5.3:1 or better on every light ground). Colour-blind safety is by design (shape, position, light-to-dark damage) and was not simulated. No screen-reader pass.
- Judging, doctor and referee thresholds were set by reasoning and CPU fights, not compared with real scorecards.

## Animation and picture (A3)
- Frame rate on a real GPU is unmeasured: every picture came from headless Chromium with software rendering. The budget was held by counts only (45 to 56 draw calls and about 240,000 to 266,000 triangles at medium).
- Weapon to target at contact: under 1 cm for 188 of 248 fighter and strike pairs. The worst are spinning backfists and elbows (up to 11 cm) and Kobakhia's lead knee (9 cm).
- Spinning strikes push the striker's own limbs into each other by up to 17 cm, and spinning elbows overlap the opponent by up to 17 cm.
- Fast limb snaps remain: an arm up to 68 and a leg up to 93 degrees in one tick in the strike audit (Vaskelis's spinning heel kick), a leg up to 87 degrees in half guard and kneebar changes.
- Body overlap in grapple transitions reaches about 16 cm (half guard to side control is the worst seen).
- Faces do not talk or change expression beyond jaw, lids, brow and lips, and eyes look staring from straight in front.
- Close up, hair edges show a dot pattern and long shorts have slightly ragged hems. Cornrows merge into one dark cap at broadcast distance.
- A knocked-out body passes through some contorted shapes in the first half second of the fall. It is not solved against the winner or the referee, who can stand inside its legs.
- The crowd is painted cards. Nobody but the referee is in the cage: no cornermen, doctor or ring announcer is modelled.
- `tests/unit/render-anim.test.ts` now holds what was reached (10 cm, 12.5 cm spinning, 32 degrees of trunk a tick), which still guards against regressions, not against ugliness.

## Found or left open at integration (phase 2)
Numbers are from `tools/probe` and `tools/assets/fight.ts audit` on 22 December.

### Combat
- Knockdowns: 1.6 to 1.7 a fight in CPU fights, several times the real rate. Flash knockdowns are common and most are survived.
- A duck drops the head 44 cm in five ticks (about 5 m/s). It has to beat a nine-tick jab, but it reads as a snap.
- The whoosh of a strike is scheduled from the technique's nominal startup, not the resolved one, and still sounds when the strike is feinted.
- `ActionKind.CatchKick`, `Sprawl` and `Taunt` are never set by any code, and `Stumble` did not occur once in 144 CPU fights.
- Checks, parries and catches are 3% of contacts; `Miss` never appears as a contact event (a clean miss emits nothing), so nothing but the swing is heard for it.

### Grappling
- Ground strikes look improvised: the top man in mount sits bolt upright with the idle arm raised, and hooks and elbows on the floor still turn the upper arm 130 to 177 degrees in one tick (`GnpHook` in the sprawl, `GnpElbow` in turtle, half guard and mount). Straight and body punches were fixed.
- Leg and trunk snaps in transitions remain: knee to the body from side control 142 degrees, half guard to side control 99, rear trip to back mount 81 (leg) and 32 (trunk), take the back from half guard 77.
- Bodies overlap by 17 to 20 cm in half guard to back control, scramble to side control, the omoplata, and underhook get-ups.
- The CPU does not use a third of the position graph (see `docs/AI.md`); those routes are covered only by the scripted unit tests.

### Animation and picture
- Drawn weapon to drawn body at contact, CPU fights: median 2.6 cm standing and under 1 cm in the clinch and on the floor, but 7% of standing and 12% of grappling contacts are still more than 10 cm apart. Worst: teeps at the end of their range (hips still jump on the landing frame when the target is over 1.45 m away), knees to the thigh in the clinch, elbows on the floor, body hooks and body jabs (11 to 12 cm typical).
- The referee is still inside one of the two side-on camera lines 14% of standing time; the renderer then fades him with a screen-door pattern, which is visible as a pattern.
- With both arms raised the shoulders still deform badly; the celebration pose was lowered to arms wide to hide it.
- When the fight is over (`Over`) the broadcast camera can end up outside the fence. The results screen covers it in the game.
- Switching stance does not move a foot for 8 to 10 ticks after the press.
- Nothing here was seen moving: every judgement of animation is from film strips and stills at 1 to 15 tick intervals, software-rendered.

### Overall and performance
- Animation costs about 1 ms of processor time a frame while grappling and 0.2 standing (`tools/perf/anim.ts --ahead`, busy machine). Frame rate on a GPU is still unmeasured.
- Balance was fitted with a search (`tools/probe/tune.ts`) on CPU-against-CPU results. It says nothing about how the fighters feel in a person's hands, and small attribute changes move win rates by ten points.
- Jiu-jitsu specialist Valadão was given serviceable kickboxing and a hunger for the clinch to reach 47%; he still wins almost only by submission.
- `git stash` was used once by the integrator against the working rules (to read an old file); nothing was lost.
