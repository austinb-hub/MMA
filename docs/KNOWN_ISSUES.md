# Known issues

## Networking
- Never tried over the real internet: all latency and loss is simulated, on one machine. The Docker image was not built (no Docker daemon here). `render.yaml`, `fly.toml` and the dev container were never deployed; Render's exact commands and environment were run from a clean clone, and their documents were read on 22 December 2026. That Render and Fly.io set `CF-Connecting-IP` and `Fly-Client-IP` as assumed is unchecked; if not, players share per-address limits or can dodge them, nothing else.
- `npm run host`: the real `cloudflared` was never downloaded or run (this machine may not reach it). Everything around it was tested with a stand-in that prints the same lines: `tests/e2e/host.mjs`. The names of its files, the digests and the option names come from GitHub's release page and Cloudflare's documents. What to do when it fails is printed in every case.
- `play-windows.bat` was never run on Windows and `play-mac.command` never on a Mac; both were read line by line, and the second was started with bash on Linux. Windows may show SmartScreen, macOS asks for "Open Anyway": both are in `PLAY.md`.
- A quick tunnel comes without any promise from Cloudflare, and its address dies with the window. When it is lost during a fight the fight is lost for the friend, who needs the new link.
- WebRTC through home routers (STUN) and phone networks is untested. If it fails, play continues over the WebSocket, which stutters more under packet loss.
- Tested in Chromium only. Safari and Firefox have not been opened.
- No spectators, no matchmaking. A server restart ends every fight; both players are told.
- Above about 150 ms round trip, fast strikes appear on the opponent's screen with little time left to react, the opponent is drawn up to 35 cm from where he is (p95), about one in ten blows changes its result after it was shown (5% at 150 ms, most of them from blocked to landed), and a defence is occasionally overturned (1 of 235 and 3 of 240 blows at 250 ms, none at 150 ms or below). Single corrections still reach 60 to 130 cm at 250 ms when the opponent dashes; they glide at 4 m/s.
- 2 to 5% of predicted sounds at 250 ms are for something that did not happen.
- About 30% of your own blows are felt in two parts on a slow link: the touch at once, the snap 5 ticks later at 80 ms and 9 at 150 (`src/net/doubts.ts`). Nobody has felt whether that is better than being told wrong now and then.
- With delay the two screens still put feet down at different moments: at 80 ms the worst joint is 20 cm apart half of the time and 40 cm at p95, nearly always a foot or shin. Nothing in the fight depends on it.
- The last full pass of the browser scripts was cut short: `lessons` passed; `online` failed its "somebody lands a blow" check because the first pictures took longer than the 20 s round on a busy machine (rounds are 45 s now, not run again); `sizes` and `host` passed on earlier trees; `player`, `robust`, `dropout`, `net`, `cpu-fight` and `tour` were not run after phase 4.
- A player who reloads in the five seconds before a stoppage gets a shorter replay: the server keeps no old states for him.
- On a tenth of a core, somebody loading the game costs a running fight a gap of about 0.1 s.
- Up to 8 pauses and 45 s in total can be had by pulling the plug, also from inside a submission. State is frozen meanwhile, so it buys thinking time only.
- A player whose page freezes stands still and can be hit. That is deliberate: the alternative stops the fight for the other one.
- A sleeping free host answers the very first visit with its own waiting page, which the game cannot influence.

## Match flow, CPU, input, UI
- No person has played it. Lessons, hints and submission coaching were followed to the letter by a script, which shows they are true and sufficient, not that they are pleasant or that people read them in time.
- Everything was run in headless Chromium with software rendering, mostly at reduced picture size and rate. **Frame rate on a real GPU is unmeasured.** The step-down in quality was tested only against simulated machines.
- **Firefox and Safari were never opened.** Reviewed by reading and prepared for: key names without a layout API, `createImageBitmap` without options, no `keyboard.lock`, prefixed audio, 30 Hz low-power mode. Needed at least: Safari 16 (CSS subgrid), Firefox 114 (module workers; without them poses are solved on the drawing thread) and, for the layout of the gym's pause menu, Firefox 121 (`:has`). Known difference: older Safari has no blur in 2D canvases, so the crowd is drawn sharp. A pad that Firefox does not report with the standard mapping will have its buttons in the wrong places until rebound.
- Two players on one screen were tested with simulated controllers and keys, never with real ones or on a real phone. Many keyboards cannot report more than a few keys held at once, which two people on one keyboard will notice.
- Controllers were tested with a simulated standard pad, never real hardware. A browser shows a controller to a page only after a button has been pressed, and allows sound only after a click or a key, so a game started with a controller alone is silent until then.
- Alt-tab, context loss and a hidden tab were provoked by script (events and `WEBGL_lose_context`), not by a real window manager or driver. Silence in a hidden tab was checked by reading only, and so was full screen.
- Graphics can still cover part of a fighter while tied up in narrow windows (4:3 and smaller): the side strips are then more than half of the picture.
- Between rounds the panel hides the resting fighter from the ribs down.
- Text contrast was calculated for the palette (soft text 5.3:1 or better on every light ground). Colour-blind safety is by design (shape, position, light-to-dark damage) and was not simulated. No screen-reader pass.
- Judging, doctor and referee thresholds were set by reasoning and CPU fights, not compared with real scorecards.

## Animation and picture (A3)
Brought up to date by animation QA (phase 3). Numbers: `tools/assets/check.ts`, `tools/probe/contact.ts`, `falls.ts`, `framing.ts`, `transfer.ts`.
- Frame rate on a real GPU is unmeasured, and nothing was seen moving: all judgement is from numbers, stills and film strips in headless Chromium or Node with software rendering. Counts at medium: 41 to 42 draw calls and 196,000 to 213,000 triangles (two pairs, standing).
- Standing blows: 2 of 300 contacts in CPU fights are more than 10 cm from the body as drawn, up to 12.5 cm (body punches and teeps at the end of their range); tied up and on the floor 5 of 114, up to 16 cm.
- Spinning elbows overlap the opponent by up to 13.5 cm and the striker's own body by up to 12; a rear knee into a man who is already folding by up to 16. In the first ticks of a combination a hand or forearm can still turn 30 to 45 degrees in one tick.
- Hips travel 24 to 40 cm into a round kick; the motion capture has about 45. Lead-hand punches add less turn than the capture because our men start more side-on; where the shoulders end up agrees with it. A lead hook covers its first 10 cm two ticks later than before phase 4: it speeds up into the target.
- Two screens at 80 ms still differ in the feet of standing men (worst joint typically 26 cm, measured before the last change of cadence): each wrong guess about the other player costs up to a second and a half until the strides agree again.
- Falls (December 2026, `tools/probe/drop.ts`): away from the fence 84 knockouts: 90% slide less than 19 cm and turn less than 12 degrees once they lie; one limb jumped 55 degrees in a tick. At the fence (54) up to 64 cm, 64 degrees and 37 degrees; a man who slid down it can still be slumping over two seconds after the blow. His hips come down up to 57 cm (typically 17) from where the simulation has him, at the fence up to 61. A falling body goes up to 7 cm into the winner. The same blow at the same tick gives much the same fall.
- Followed to the canvas, the man below brings one leg round the other fast at the end of the entry (35 to 52 degrees in a tick) with 14 cm of thigh in thigh.
- Referee: his feet are crossed in 6% of the time he walks (13.5% before), mostly when he turns about at speed.
- Reactions, idle habits and individual rhythm were judged from strips and numbers and a few films, not by anybody who fights.
- Faces do not talk.

### Bodies and damage (phase 4)
- All judged from stills in headless Chromium with software rendering. Nobody has seen skin, cloth or hair move on a real screen, and the cost of the new skin shader on a graphics card is unmeasured.
- Skin has no real subsurface scattering: a wrapped, tinted light and a warm shadow edge stand in for it. Ears do not glow against the light.
- Inside the head: teeth and guard are simple shapes, there is no tongue.
- Cloth is not simulated: loose shorts hang, sag under a raised thigh and trail a moving knee, but do not touch the other man or the canvas.
- Blood trails follow the way he was lying when they ran (five directions from the grappling position), not the exact angle of the head. Trails are not drawn over hair or beard.
- Bruises go from red to purple. They do not reach the green and yellow of the days after, because a fight is too short.
- At most 40 blows a man are remembered; later weak ones only deepen what is on their spot.
- The knee sleeve's upper edge is slightly uneven in a bent leg.
- After a hard third round most men look out of half-closed eyes, because swelling, tiredness and daze all lower the lids; the very deepest cuts show a pale rim close up.
- Triangles on high: 310,000 in a standing fight (288,000 on medium, where the limit of 300,000 applies).

## Arena, light, camera, sound (phase 4)
- Frame rate on a real GPU is still unmeasured. Counts at medium, every pass included: 39 draw calls and 400,000 triangles in a standing fight; 94 calls and 750,000 triangles between rounds, when both corner teams (six whole people) are there. Building nine people adds about a second to loading on a usual computer (estimated; 10 s here, where the processor also paints).
- **Nobody has listened to it.** All sound was made and balanced by measurement (loudness, spectra, envelopes). The voices of the corners and the referee are the likeliest to sound artificial.
- Making the sounds takes about 13 s of one slow core after the first click. Whoever starts a fight sooner hears the hall fill up.
- Corner teams move and reach live, but they do not walk in, and the cutman works on the same spot whatever is cut. Seven people take turns. No doctor and no ring announcer.
- Nobody walks down the ramp: the fighters are introduced where the menu shows them, in the middle.
- People in the crowd change between four still pictures; in the crowd shots it shows that they are cards.
- Prints and smears follow the simulation's idea of feet and backs, not the drawn ones: a print can lie a few centimetres beside the sole that made it. Blood that reaches the fence stays on the canvas in front of it.
- Creases after falls are hard to see from the broadcast camera. Fence flex was seen in stills only.
- When the camera stands outside the cage, the panel it looks through is taken away. At the edge of the picture that can leave a gap where fence should be.
- Tied up on the floor the camera still turns by over 100 degrees now and then (52 times in 16 fights), at walking pace: 46 degrees a second at most.

## Found or left open at integration (phase 2)
Numbers are from `tools/probe` and `tools/assets/fight.ts audit` on 22 December.

### Combat
Phase 3 fixed the knockdown rate, the duck, the feint whoosh, `Stumble`, `Sprawl` and clean-miss events (see `docs/QA_LOG.md`). Still open:
- Walking a man down with hooks (`fenceTrap` in `tools/probe/exploits.ts`) wins 47% against a contender, more than any other single idea. It is a real style, but it needs no skill. Repeated body kicks win 40%.
- Kicks at the very end of their range still reach up to about 26 cm further than the leg (was 38), jabs thrown while backing up up to 22 cm. The renderer steps the man in.
- A head kick takes 4 ticks to show. The other commands measured show within 2.
- Champion beats contender only 64%.
- `CatchKick` and `Taunt` are reserved numbers that nothing sets.
- All of this is CPU against CPU or scripts. Nobody has played it, and nobody has listened to the new swing timing.

### Grappling
Figures: `tools/grapple-audit.ts` on phase 4's code. All 24 pairings, both sides and roles, for moves (15,072 cases), entries (6,912) and holds (3,168); blows and submissions on the eight most mismatched pairings, one side. "Was" is phase 3 on the same cases.
- Limbs still turn too fast for a single tick in about one transition in ten: arm over 40 degrees in 11%, leg over 32 in 10%. That is fewer than before (arm 1,895 to 1,169 and leg 1,305 to 1,076 of 9,920), but the extreme tail of the arm grew: over 75 degrees 185, was 67. Nearly always a limb folded against its own shoulder or hip. Worst: bridge and roll from side control, north-south to side control, outside trip from behind, letting go of the back, sit-out from the sprawl.
- Trunks press more than 15 cm into each other for a moment in 122 of 9,920 transitions (was 238), but 8 to 15 cm is more common than it was. Worst: the suplex from behind, the hip throw, back control to side control, big man on small man. Hips move over 8 cm in a tick in 19% (was 14%).
- Limbs overlap the other man's trunk volume by more than 9 cm at some moment of nearly half of all transitions; it lasts half as long as it did. Capsules, not skin; the skin gives way there (`grapple/contact.ts`).
- Submissions sit tighter and pay for it: trunk overlap over 8 cm in 46 of 544, was 9 (armbar from back mount, north-south choke). When a leg lock is escaped early the free leg comes back in a jump of up to 1 m a tick.
- 12% of blows on the floor stop more than 5 cm short of the skin: knees from the sprawl up to 38 cm, elbows from knee on belly and turtle up to 34, punches standing over a guard 12 to 20.
- An escape that leaves both men in the same position (back choke, kimura from the side, front headlock) only looks like a grip coming loose.
- Seen from the broadcast camera, on eight pairings, as strips and films: the 40 most frequent transitions, every takedown, all 68 submissions to the tap and escaped, blows from 14 top positions, 65 ways up, the bell, five CPU exchanges. In the plain film renderer; not all of it in the finished arena with skin and light.
- Double underhooks and what follows from them are almost never reached by the CPU.
- Submissions were tuned with scripted people (250 ms to react, 80 to 150 ms of network). No real person has tried them. Against the champion CPU an average fighter still finishes only 2% of attempts.

### Overall and performance
- Animation costs about 1 ms of processor time a tick while grappling and 0.3 standing (`tools/perf/anim.ts --ahead`, busy machine). Frame rate on a GPU is still unmeasured.
- Balance was fitted with a search (`tools/probe/tune.ts`) on CPU-against-CPU results. It says nothing about how the fighters feel in a person's hands, and small attribute changes move win rates by ten points.
- Jiu-jitsu specialist Valadão was given serviceable kickboxing and a hunger for the clinch to reach 47%; he still wins almost only by submission.
- `git stash` was used once by the integrator against the working rules (to read an old file); nothing was lost.

## Picture levels and the website (December 2026)

- The picture used to be chosen by counting processor cores, and rebuilt at the same level after the graphics driver had stopped it. On a Windows computer the browser then refused 3D altogether. Now (`src/app/graphics.ts`) it starts at Low, times the card while loading, climbs only if that is easy, and goes one level lighter after any failure, for good. New level `lite` (`src/render/gfx/lite.ts`): no shadows, simpler light, painted bruises and blood replaced by simple marks. In software it takes a sixth of the work of the others. **None of this has been seen on the computer that had the problem, or on any real graphics card.**
- The website was played by two browsers on one machine, over the public relays too. **Two homes with two routers were tried once, on 2026-12-24, and no direct line opened.** The relay (docs/NETWORKING.md) is for that; it has been tried on one machine with direct lines blocked, not yet between two homes.
- First report from a real computer (AMD Radeon 740M, Windows, Edge 159, D3D11): the driver goes down at the end of loading, at every level, while the fighters on the menu draw fine. Cause not known yet. `src/render/gfx/probe.ts` now draws one thing at a time on a card that has not proved itself, names the one that stopped the driver in the graphics report, and leaves it out from then on. The browser blocks 3D after each such stop, so each one costs a restart of the browser.

## Weight and form (December 2026)

- The mass layer (`live.ts`) and the footing limit in it (`ground.ts`) work standing only. Clinch and ground have the mass of both men in the push (`grapple/bodies.ts`) and a driver who leans, no more.
- A rear uppercut thrown from under about 0.7 m still flicks the upper arm or the hand for a frame now and then: the fist has no room and the solver finds two answers.
- Blows are about 30% slower than before. Balance was checked CPU against CPU (192 fights per class: win rates within noise, same number landed per minute). Defence windows were left as they were, so parries and slips are a little easier for people. How it feels in the hands is untested.
- Knees still shake about twice as much as those of captured boxers while stepping, and elbows rise higher in hooks and overhands (p90 14 cm over the shoulder against 4). A quick hand comes home a little faster than theirs (0.23 s against 0.32).
- Steps no longer land on exactly the same spot on both players' screens after a disturbance: median about 4 cm apart. Hits are not affected.

## Weight of blows (December 2026)
Method and numbers: `docs/ANIMATION.md` and `docs/COMBAT.md`; probes `tools/probe/weight.ts`, `arrive.ts`, `forces.py`.
- The momentum of a blow (`sim/combat/weight.ts`) is an estimate for kicks, knees and elbows: published measurements give speeds of the foot but no impulse. Only punches lean on a measured effective mass.
- Hips behind punches still speed up about twice as hard as those of filmed boxers (17 to 23 m/s2 against 9.6 at p99; it was 29 to 36).
- After a hard head shot the hands of the man hit float out in front of him for about a quarter of a second.
- The entry and the finish of a double leg are still upright and slow for the weight that is moved. The canvas does not give under a falling body.
- Lightweights: Achterberg wins 61%, the others 46 to 48% (600 fights, plus or minus 3). Heavyweights 46 to 54%. Knockouts 33% and 51%, submissions 17% and 10%.
- Impact sound now follows mass and falls sound when the body lands. Measured only: nobody has listened to it.

## Joints, transitions and contact (December 2026)
Ranges, sources and method: `docs/ANIMATION.md`, "Joints" and "From one thing to the next". Measured with `tools/probe/body.ts` on two "mashers" (people who press attack after attack from as close as they can get) and on the computer against itself; held by `tests/unit/body.test.ts` and `joints.test.ts`.
- Joints: outside a range in 0.01% of drawn men standing, 0.05% in holds, 0.04% in falls, never by more than about 6 degrees.
- Overlap that is left (docs/ANIMATION.md, Two bodies): in about 1 clinch or ground picture in 20 some fingers, a forearm or a knee are still 2 to 6 cm inside the other man, for a few ticks, mostly in fast changes of position and in collar ties (the skull hardly gives). The numbers by capsules below are older and coarser than the skin.
- Arms in a hold change direction about a fifth more often than before the men were solid (tools/probe/body.ts: 273 against 236 in 1000, two mashers).
- Two mashers standing: some part more than 5 cm inside the other man in about 2% of the time (25% before), mostly legs in kicks and knees thrown chest to chest. In clinch and ground about 10% (78% before): arms trapped between two bodies, a leg wound round a leg. The volumes are capsules; skin is up to 2 cm off them.
- The free arm of the top man waves about when the man under him gets up with an underhook.
- A foot stomp and a knee from the collar tie can still end 10 to 20 cm short. Standing, 2.8% of blows end more than 10 cm from what they hit (9 of 320 in CPU fights, up to 19 cm); it was 1.9% (14 of 732, up to 24 cm) before blows got weight. Mostly jabs and crosses thrown while he is still closing the distance: his legs may only push so hard and he comes 8 to 20 cm late. Letting him push harder closes the gap (2.2%) but throws his hips about again when he misses (`weight.test.ts`).
- Limbs stop hard in one tick when a blow lands, harder since blows arrive at speed instead of slowing down first. The jump count of the probe is therefore up: about 270 per 1000 for mashers (223 before that change, 510 long before), 51 for the computer (40).
- Two men on their feet cannot get closer than 76 cm, middle to middle (62 before). `pocket` in `sim/combat/move.ts` keeps what a blow from there is worth as it was. 600 fights a class: win rates 44 to 59%, knockouts 31% and 49% (35% and 58% before).
- The fold under the buttock is still sharp in high kicks.

## Creator and own fighters (December 2026)
- The eight are still drawn from their own files. The same man out of the creator is the same man to look at, but not to the pixel: skin 0.5 to 1.0 mm apart in the middle (up to 5 mm at nine in ten points), Quintanal's band across the chest is a little lower, Vaskelis' beard greyer.
- Breath decides far more than anything else when the computer fights itself: twenty points of cardio are worth about 28 of 100 fights, twenty of an ordinary skill four. The creator prices it accordingly. The cause is in the combat numbers and was not touched.
- Prices were measured with the computer on both sides (contender). What people make of a build is not known. Blocking and head movement hardly help the computer; they may help people more than they cost.
- An own fighter costs more to load the first time: up to 1.4 MB once, and about a second of building. The painting is done by the graphics card; here it is imitated by the processor, so what it takes on a real one is unmeasured. In a fight he costs the same.
- The creator is begun while the list of fighters is on screen. Whoever opens it at once waits: 3 to 6 s on the test machine after a look at the list, up to 15 s without one and with other work going on. That shaders are compiled side by side on a real card (`KHR_parallel_shader_compile`) could not be measured here either.
- Muay Thai and board shorts stand off a very thin thigh, and from low at the side one can look into the leg of a man who lifts it. Words that cross the hip crease with it in a deep stance. Very deep bellies fold a little at the waistband in crouches.
- The hall's light and the creator's differ: skin looks a touch lighter in the workshop.
- Fighters live in one browser. Clearing its data deletes them; the code is the only backup. Names are checked against a short list of slurs; whoever wants to offend will find a way.
- An own fighter's wins and losses are counted in this browser only. They are not part of his code, so the other player online sees none. A fighter who is changed keeps them.
- The longest neck on the narrowest shoulders looks like nobody alive. It is allowed.
- A saved fighter made under older prices may have to be changed before he can fight. The list says so.
## The computer opponent learns (December 2026)
Tables: `docs/AI.md`. All people are scripts; nobody has played it.
- Mixing does not beat every single habit yet. Contender: the plain one-two wins 64% against 56% for the mixer, walking in swinging 46%. Regional learns slowly, and walking in (90%), circling (94%) and the one-two (81%) do as well as mixing (88%). Champion: mixing (43%) is ahead of everything, walking in (36%) is within the error.
- Walking in swinging still lands more in minute three (48 to 52%) than in minute one: guards and lungs give out before he does. He wins far less with it than before (79 to 46%, 76 to 36%).
- Low kicks: he is checked more but lands about the same share per minute from the first minute on, because most of the learning is over within ten kicks.
- A normal person at champion is stopped in 35 of 48 fights, after 3.3 of 6 minutes on average.

## Stamina, guard bar and classes (23 December 2026)
All people are scripts; measured with `tools/probe/ground.ts`, `habits.ts`, `rates.ts`. Since then breath comes back three times as fast at rest (24 December); looked at again only in 160 fights CPU against CPU: strikes per man and five minutes 92 to 97, finishes 84 to 87, takedowns a fight 1.9 to 2.2, time under a quarter of the tank 20 to 14%.
- Champion: mixing wins 37% and walking in swinging 19 to 25% (200 fights each) since strikes only chain as combinations; before that they were level.
- The CPU's takedowns on an ordinary hand still work 90 to 100% of the time.
- A person who only covers under the CPU breaks his guard rarely, because the CPU punches in short bursts.
- Classes are within 45 to 57% at contender, but single pairings are not even: up to 78 to 22. At the other levels the classes were not measured on this roster.
- Creator prices were measured before the CPU's pace, the stamina rules and the guard bar. The prices have not been measured again. A first look at the creator's twelve styles against the four of each division (24 fights each, +-10) gave 29 to 92% won; before it was 39 to 72. Strongest: pressure boxer and Muay Thai specialist at middleweight (92 each), Muay Thai specialist at heavyweight (83), jiu-jitsu specialist at light heavyweight (79). Weakest: explosive counter striker (29 at middleweight and light heavyweight).

## Whole-game check (24 December 2026)
- Balance of the 20 at contender, 540 to 720 fights a division: heavyweight 40 to 56%, middleweight 45 to 55, lightweight 42 to 58, welterweight 43 to 56, light heavyweight 46 to 54. At the other levels style decides more and single men are far from even: regional Ferreira-Lobo 82, Reinholt 75, Callaghan 21, Tupuola 27; champion Petkov 72, Tupuola 68, Ferreira-Lobo 24, Reinholt 27.
- Two screens, 80 ms and 2% loss: a man knocked down can lie with an arm or a leg up to 41 cm apart on the two screens for the moment he lands (`duo.mjs --seed=4`, also on older versions: 28 cm at seed 12). Who won, positions, blood and stains agree. The `duo` script reports it as a failure.
- Skin through the shorts: up to 7.9 cm2 at the fold of the hip in two or three holds (limit in `bodies.mjs`: 9), and 27 cm2 in knee on belly, where the shin pushes a fold of belly over the waistband.
- The CPU practically never throws the suplex, the butterfly sweep, the north-south choke and the tornado kick.

## Look of skin, light and cloth (24 December 2026)
- Outlines of shoulders and heads are still straight-edged in close shots: the skin has 13,380 points. Relief changes the light on it, not the outline.
- Time on a real graphics card was not measured (none on the build machine). Texture reads and lamps per pixel of skin are what they were; cloth reads two more where it hangs loose and three more once it is wet.
- Hair is shells and ribbons: single dark hairs can be seen on the forehead below a short cut in close shots.
- The first download of a fight grew by about 0.3 MB.

## Realism polish (24 December 2026, stopped early at the owner's word)
Two branches (`polish-motion`, `polish-look`) merged. How a man carries himself comes from `src/render/anim/identity.ts`; muscle relief from `tools/assets/muscles.py`. New probes: `stance`, `soles`, `spread`, `land`, `look`.
- Both heels are still off the canvas in 26% of the time during punches (45% before). Between exchanges one sole is flat 93 to 96% of the time.
- The tight shadow under a foot lies slightly to the side of it at broadcast distance, so feet can still look a little lifted.
- Shoulders have corners close up (mesh). Single dark hairs under short hairlines. The referee's shirt is still wide. Petkov's lead knee lands about 12 cm off, Varnhagen's spinning elbow 9 cm.
- Not looked at: created fighters with the new stances in the real renderer, lite graphics after the last fixes, two clients side by side, damage over a whole normal fight. Frame time on a real graphics card is unmeasured. Standing on medium: 35 draw calls and about 264,000 triangles (259,000 before); fighter files for one fight 3.6 MB (3.3 before).
