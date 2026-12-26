# Animation, bodies and picture

Owner: Agent 3. Code in `src/render`, asset pipeline in `tools/assets`, output in `public/assets`. Public surface: `src/render/index.ts` (`createRenderer`, `createStudio`; `gfx/preview.ts` is for the tools).

## Principles
1. **The state is the clock.** Everything important is a function of `MatchState`: `action.t/startup`, `react.t`, `grapple.mt/mdur`, `sub.stage/progress`. The renderer keeps memory only for cosmetic things: which spot each foot is standing on, falling bodies, smoothing.
2. **Goals, not joint angles** (`anim/goals.ts`). Every layer describes a pose as places: pelvis here, ribcage facing there, this hand at that point with its elbow that way. One analytic solver (`anim/solver.ts`) dresses it on any body. Blending goals keeps feet on the floor and gloves on targets, and carries between a 1.70 m and a 1.97 m man.
3. **Seams are hidden by inertialisation** (`anim/inertia.ts`). When what the state asks for jumps, the difference becomes an offset that dies away in about 0.15 s, starting with the speed the body really had. The target is never delayed. A limb that is striking (`solver.loose`) is exempt from seam detection: however fast it goes, that is the technique. Before integration clinch and ground blows tripped the detector and arrived a tenth of a second after they had landed.
4. `src/render/anim`, `core` and `body` have no DOM or WebGL in them, so all of it runs in Node (tests, audits, film strips).

## Layers for one tick (`anim/match.ts`)
Bodies are solved once per tick of the simulation, never per picture; a picture is a blend of the last two finished poses (`Pose.between`, `FighterAnim.drawn`). So steps, springs and blinks do not know how fast a machine draws, and both screens show the same men (`tests/unit/stride.test.ts`). A man's steps begin on a rhythm of his own taken from the fight clock (`stepBeat` in `feet.ts`): that is what brings two screens back into one stride after a late start or a wrong guess.

| Who owns the body | File | Notes |
|---|---|---|
| Standing, striking, defending, blow reactions | `anim/fighter.ts` | stance and footwork, captured trunk and limb, head where the sim hurts it, guard, weapon onto the target, breath and fatigue |
| Footwork | `anim/feet.ts` | each foot is nailed by the ball until a trained man would step; heel lift and pivots turn about the ball |
| Kicks and knees from the feet | `anim/kick.ts` | whole-body keys, see below |
| Strikes | `anim/strikeSpecs.ts`, `anim/clips.ts` | one row per technique: capture, striking surface, extra hip and shoulder turn, pivots, folds, spins. Elbows and knees are landed by moving the body (`aimJoint`) |
| Grappling | `anim/grapple/layer.ts`, `anim/pair.ts` | plays the pair poses and transitions in the start/end frames of `moveFrames`, re-aims grips at the live bodies; coming together and letting go begin and end with the standing layer's own pose; see "Two bodies in one place" |
| On the canvas | `anim/grapple/track.ts`, `mat.ts`, `struggle.ts`, `weave.ts`, `ways.ts` | every movement is laid out beforehand for the two bodies in question, over a detour (`ways.ts`) that keeps them out of each other; `struggle.ts` puts the weight into it: both lean where the dot is, a hand goes to the canvas, hands and feet that stand stay where they stand. Another movement begins from the position he is in, joint by joint (`depart`, `goOver` in `fighter.ts`); hands let go and take hold with a fade (`slack` in `mat.ts`). The detours are searched on a machine with many cores: `tools/pc` |
| Submissions | `anim/grapple/poses/holdsArm.ts`, `holdsLeg.ts`, `holdsNeck.ts`, `squeeze.ts`, `steady.ts` | every hold is a movement of its own: steps on the way in (`enter`), caught, locked, the end; grips are closed by the Loom (`close` in `track.ts`), also on his own wrist. `squeeze.ts` makes it live: depth from the state with a speed of its own, pulls with the whole body, the answer, strain, three slaps with the free hand (`tap`), the grip let go. While it is closed the overlap stage moves trunks by 5 cm at most (`tight` in `flesh.ts`), and `steady.ts` lets no limb turn faster than one can. To look: `tools/sub-lab.ts` (poses, numbers), `sub-raw.ts` (a key as written and as settled), `sub-live.ts` (as a fight draws it) |
| Clinch and floor blows | `anim/grapple/blows.ts` | one row per technique: chamber, elbow or knee, which side of the target, trunk turn and drop. Lands on the other man as drawn; elbows and knees aim for a place exactly one upper arm or thigh away |
| Falling, lying, getting up | `anim/ragdoll.ts`, `anim/fall.ts`, `anim/solo.ts`, `lies`, `swing`, `rise` in `anim/fighter.ts` | 17 masses, Verlet at 120 Hz, canvas, fence and opponent collisions; out: four ways to go down (below); awake: masses until he catches himself, then key poses; see Falls |
| Referee | `anim/referee.ts` | same footwork at a stroll; hips turned to where he goes, eyes on the fight, arms hang and swing against the legs, hands on his thighs when it is on the floor; one gesture per `RefSignal`; his shirt is taken in when it is loaded (`fitShirt`, `gfx/assets.ts`) |

**Jumps and turns (`anim/feats.ts`).** Flying knee, switch knee, superman punch, tornado kick and everything that spins are not a limb thrown by a man who stands, so they are written down for all of him: keys for hips, chest, head, legs and hands, and a list of when each foot is off the canvas and where it goes (`Flight`). `featFeet`, `featHips` and `featLimbs` in `fighter.ts` play them. While he does it the feet belong to this and not to the footwork: whatever the stick does, a foot that stands stands. `Hop` is a body in free fall and the legs that catch it; the small hops behind a hook or an overhand use it too. In a turn the head is round first, the chest lags behind the hips and overtakes them as they brake, and nothing has stopped when the blow lands. Broken off in the middle he comes round the short way (`wind`). `tools/probe/leap.ts` films and measures them (air time, fall in m/s2, turn of each part), `tools/probe/mess.ts` throws them into brawls.

**Kicks and knees from the feet (`anim/kick.ts`).** Sixteen techniques, each written down for all of him along the line of the kick: hips, chest, both hands, thigh and shin, the foot he stands on. Times -1..0 are the share of the startup, above 0 ticks after contact; after it one way for a kick that landed (stops in him, comes softly out of it at about half the speed it had, knee first, chambered after 11-14 ticks, down after 21-26: `heavy`) and one for a miss (carries him round, the foot comes down across, then home). `round`, `thrust` and `drive` hold what a family has in common, `late` puts a kick into the last part of a long startup. `Kicker` plays them through the same three doors as the feats (`feat.kick` in `featFeet`, `featHips`, `featLimbs`). Order in every one: the standing foot steps out and turns, hips, thigh, shin.
- Distance is made by the standing foot and by the hips, never by stretching the leg: `aim` solves the step so that the leg as written ends on the target. Only the last 1.5 ticks are pulled exactly onto the skin. Too near: he steps back and lands higher up the shin. Out of reach (the target of the simulation stops at his reach, so the rest of the way to the man says how far): it passes in front of him, and he does not step after it.
- The chest leans so that the head stays near where the simulation can hit it (`lean`). `ebb` lets hips and chest come back by themselves when a kick is broken off or gone on from.
- `brace` and `shield` are the other side: a kick checked with the shin.
- Spinning and jumping kicks stay in `feats.ts`; they too arrive on the way they were written (`wrote` in `fighter.ts`) and do not wait at the target.

Contact: `landOn` (`anim/fighter.ts`) moves the landing point from the simulation's simplified man onto the skin that is drawn, or onto the arms that stopped the blow. A man out of reach steps in (`stepIn`): the lead foot with a punch, the standing foot with a kick; the back foot is dragged up when the hips outrun it. Repeated strikes differ a little (`vary`), drawn from the number thrown, so both players see the same. A blow that the simulation is not going to count (`onCourse`) goes the other way: `passBy` keeps it off his skin, so a miss is seen to miss.

`anim/face.ts` runs last, whoever posed the body, and owns lids, brows, mouth, jaw and eyes. Expressions are read from state; blinks and darting eyes are remembered. `MatchAnim.others` lists who else a falling man can land on.

**Falls.** How he goes is read from the record of the fall by `sim/combat/falling.ts`, for picture and simulation alike: `stiff` (locks up in the shape of `LOCK` and goes over as one piece), `drop` (legs first), `spin` (a hook turns him), `face` (forward over his knees); with less than 2 m to the fence nobody goes stiff, and with his back to it he goes over along it. An unconscious man is moved by nothing but the blow, gravity and a weak pull to where the simulation takes his root (`landsAway`). Rules that keep him dead: hips and trunk only sink, limbs that lie do not rise by themselves, a caught limb may roll him but not sit him up, he does not wheel round or slide along his own length (`lie`), and everything comes to rest by 2.1 s (`calm`). His head is laid on the canvas (`layHead`). A man who is awake pulls himself into the shape of his catch with muscles that push against each other (`muscles`), so they cannot lift him; his arms are asked for, not simulated (`reach`). After that he goes through poses with times (`CATCH`): sat on his hands, on an elbow, on his back, or on his knees and over onto his side after a body shot. Legs that stay folded while the trunk rolls over them are carried joint by joint (`swing`), because feet and knees as goals would have to find a way round. Getting up (`rise`) takes as long as `getUpTicks` says. Followed down (`falling`), he finishes his fall while the other one comes.

Blow reactions (`anim/shock.ts`) are a chain of masses on springs, head on neck on trunk on hips, arms and knees, stepped once a tick. A blow is a push at the spot it hit, so jab, hook, uppercut and overhand differ by themselves and blows add up; on top comes what the man does about it: folding over a body shot, covering the place, taking weight off a kicked leg. They are laid over the finished posture, after `placeHead`, or the solver would correct them away, and `Inertia.jolt` tells the seam detector that a head may really be accelerated that hard. Only a really big body shot folds a man over (`folds`: liver and pit of the stomach need less); every other one moves him as a whole and brings his elbow to the place. `tools/probe/hunch.ts` measures it.

**Weight (`anim/live.ts`).** While he stands, a man is also eleven masses (hips, waist, neck, head, shoulders, elbows, hands) joined by his bones. The layers above give the pose his muscles *want*; the masses are pulled towards it. A blow is momentum put in where it landed and passed on through the links to hips and feet; the hitter's arm is stopped by what it hits; a clean blow takes strength out of the muscles for a moment, so the guard drops; his own gloves stop at his own face; the other man's trunk, neck and head are in the way, and what one is pushed back by the other goes on moving with; arms and head lag behind changes of speed; when the hips are carried more than a hand's breadth off the feet he takes a step. It works on the *difference* from the wanted pose, which dies away, so an undisturbed technique is the authored one and two screens agree again a moment later. `steady()` limits how fast a hand can gain speed and an elbow or wrist can turn, except in the ticks in which the blow lands. It changes pictures only: where a man is, and how far a blow drives him back, is the simulation's (`combat/weight.ts`).

**Getting about (`feet.ts`, `ride.ts`).** A fighter does not walk, he pushes off the far foot, the near one goes, the far one is brought after it at once, and he is in his stance again (`GLIDE`). Looked at frame by frame: Cory Sandhagen teaching it, Adesanya and Whittaker doing it (watched only, nothing of it is in the game). The foot on the side he travels to goes first; the second leaves before the first is down when he is fast, after it when he is slow, heavy (`glide`, from bounce and `flat` in `identity.ts`) or tired, and at the latest when his feet are about 30 cm further apart than they stand. Both are where they belong at the same moment, so the stance stays a stance: 0.80 to 1.65 of its width, where one foot going past the other gave 0.47 to 1.88. Feet skim, 2 to 4 cm. While he strikes it is one foot at a time (`hits`). People who stroll (`stroll` 1: referee, walk-ons) walk as people walk (`STRIDE`). `ride.ts` is what the steps do to the man above them: he sinks to push, comes up with it, is caught by his knees; hips go with the foot that goes, shoulders after the hips, gloves after the shoulders; he leans into where he is going and against it when he brakes; hips go in over the front leg when there is room (`room`: nothing of it chest to chest, where a longer stance put legs into the other man). None of it in a strike, and in the clinch he steps one foot at a time. `tools/probe/gait.ts` prints all of it and films it; `tests/unit/walk.test.ts` holds the stance and the time off the canvas (under 8 ticks).

**Balance in punches (`fighter.ts`: `stepIn`, `overFeet`, `follow`).** Out of range the front foot steps in with the punch, the hips go no further than about 63-68% of the way from back foot to front foot, the back heel comes up, and the back foot slides up under him, no further than where he will stand afterwards. What is still missing falls short. `tools/probe/balance.ts` prints hips, stance width and trunk pitch tick by tick. References: lead foot steps with the jab and the back foot follows by the same amount; no falling onto the front leg; about 60/40 front/rear ground force in a cross (PMC7739747); about 0.4 s for a whole jab (Stanley et al.). `strikeTime` in `roster.ts` sets the pace of every blow: 1.28 for lightweights, 1.44 for heavyweights.

**What legs can push (`anim/ground.ts`).** The layers say where a technique wants the hips. How they get there is limited to what the canvas gives back: about 0.8 g while moving, more behind a blow, softly on the way back. Before, hips darted at up to 5 m/s and 74 m/s2 (captured boxers: 1.2 and 13), arrived three to ten ticks before the blow and stood still while it landed. Now they set off at the press, spread the way over the time that is left (`push.left`, `push.far`), are under way at contact and are stopped by the front leg or carried on. It is kept as an offset from the wanted pose, in `Live`, so a movement legs can make is drawn exactly and without delay. `AHEAD`: shoulders may lead hips that are still coming. `hold`: a standing foot is never dragged along; the leg pulls the hips instead. Speed that somebody else gives him comes in as `push.hit`.

**Blows arrive with speed (`drive.ts`).** `filmed(…, whip)`, `windUp(u, from, end)`: hands stay at home, drawn back a little, while the body is already on its way, and do most of their way in the last tenth of a second. Fists land at 5 to 8 m/s (3 to 5 before), shins at 12 to 16 (some had slowed to 1). Round kicks and knees have the hips going through (`go`). `homeward`: a hand that has hit is on its way back at once. `fistTurn`: knuckles in line with the forearm (they were bent by up to 30 degrees whenever the forearm sloped). Measure with `tools/probe/arrive.ts`.

**The last hand's breadth.** Hips, seams and muscles all come a little late, so a fist can be short when it is due. A hand that has far to go leaves sooner (`leave` in `fighter.ts`, `HAND` is the fastest it gets), and near contact the arm stretches out by what is missing, 15 cm at most, with the trunk leaning in behind it, 9 cm at most (`leanIn` in `live.ts`). Measure with `tools/probe/contact.ts --where standing --n 1 --from 1` and more than 300 blows: 146 were too few and hid this.

**Being hit.** The picture of the contact shows the fist on the skin and the head still where it was; from the next tick it goes. Order: head and chin, shoulders, trunk, hips, then a step. The turning of head and chest by a blow (`Live.snap`, `twist`) is put on after `Inertia`: before, every hit hard enough to change his action was taken for a seam and smoothed, so the head came late: after three ticks a clean cross had tipped it 10 to 15 degrees, now 37 to 39 (most: 26 and 36 at tick ten, now 42 at tick six; 70 and 120 kg). Out is quick, back is slow (`QUICK`, `SLOW`, `Sprung.back`). Size: strength of the blow, his own mass (`Shock.gives`), how tired, hurt and off balance he is. A low kick takes the foot from under him (`Feet.knock`), a missed power punch carries trunk and head over the front knee (`stepPosture` in the simulation, `over` here).

**Measured against real people.** `tools/probe/style.py` puts our fighters and the CMU boxing takes under one yardstick (steps, stance, punches, elbows, shake); `trace.ts` writes the input, `flail.ts` lists limbs that move fast without a job. A fixed-camera kickboxing bout and two MMA bouts (archive.org, Creative Commons / public domain, looked at only, nothing of them is in the game) gave pace and style: sideways hip speed median 0.35 m/s, nearly still a quarter of the time, guard glued to the head, kicking-side arm swings straight down. From that: the computer moves in phrases and then sets its feet (`standing.ts`), a step takes 0.2 to 0.35 s by its length, hips are carried over by the steps instead of gliding ahead of them (`carried`), a hand is home about a third of a second after it landed, habits are rare, `bring()` takes guard and swinging arm along when the hips drive into a kick or a knee (without it the guard hand ended up inside its own shoulder and the arm wound itself round him).

Between blows (`anim/idle.ts`) each fighter has slow drifts and small habits with odds of his own (`MANNERS`), drawn from the fight clock and his seed. Tempo never depends on fatigue: multiplied by a large clock the smallest change would jump. His head rides on it only while nobody is throwing at him.

Strike timing is in `anim/drive.ts`: a blow is still speeding up when it lands. In a fall the head is hit harder than the rest and the body goes with the momentum of the blow (`FallState.vx, vz`); sound and camera wait until he lands (`fallTime`: 0.42 s awake, 0.52 s out). A fall is computed from `FighterState.fall` alone (`anim/fall.ts`). Introductions, corners, winning and losing are in `anim/stage.ts`; no hand goes above the chin there and no elbow above the shoulder, because these shoulders do not carry raised arms well (`tests/unit/stage.test.ts`).

### Solver
Spine bend and twist are shared over five joints and limited (75 and 50 degrees). The shoulder girdle follows the hand. Arms and legs are two-bone IK with an elbow/knee direction ("pole") that swings round bodies (capsules), stays above the canvas, and cannot turn faster than a person's (30 and 20 rad/s) except on the striking limb. While two men hold each other (`close`) elbows and knees are not solved outright: each angle runs downhill on one cost (overlap, shoulder range, canvas, authored direction), because two men pushing each other's limbs aside never settle otherwise. Limits: shoulder roll 105 degrees, wrist 62, forearm twist 95/85, ankle 32 up and 55 down. A planted foot keeps its ball exactly; if the ankle runs out of range the heel moves.

### Two bodies in one place (`anim/grapple`)
Order for one tick: key poses (solved once per couple, `poseStore.ts`) are blended in `pair.ts`; `effort.ts` adds work; `press.ts` moves both bodies until neither is inside the other; limbs are solved; `blows.ts` puts a strike on top; `seam.ts` hides jumps; `contact.ts` reports who touches whom.
- **Blending.** The chest is carried by the hips and the head by the chest (`spine` in `pair.ts`). Blended in the world, a man who turns about is for a moment more than half a turn from his own hips, and a joint stopped at its limit then flips from one side to the other. Hands, feet, elbows and knees that go to an opposite direction go by one fixed way (`between`): shortest is ambiguous there and would change every tick.
- **Press.** Hips, ribcages, heads and limbs of both men as capsules, a few passes, starting from the authored pose every tick: no memory, so both screens agree. Every key records on which side of every trunk volume each limb lies (`sides`), and the way out of an overlap turns from the one to the other during the move; that is what takes a thigh round a man and not through him. Lying men are heavy and rest on the canvas, a man on the fence rests on the fence, nobody hangs in the air. The correction is eased (42 per second).
- **Load.** Who drives a clinch leans in low behind it with his legs far back, who is driven is stood up and gives way step by step (`effort.ts`, `load`), from `grapple.driveV` and the share each has of the weight of both. The man who shoots stays down on his way in (`FighterAnim.shot`).
- **Effort.** Hand fighting, base shifts, bridges, breath, shaking and hanging heads, from pressure, contest, stamina and an integer hash of the fight clock: never the same twice, the same on both screens.
- **Seam.** A held limb turns about its own shoulder or hip as a whole. Offsets are rotations and are composed as such.
- **Landing.** The last key of a takedown is at `LANDING` (0.8 of the move), where the simulation has him land; he falls there with acceleration (`ease: 'fall'`), then both bodies react (`impact`).
- **Contact data.** `MatchAnim.contacts`: point, normal, depth, pressure per touching pair, used by the skin.
- To see a case: `tools/grapple-cinema.ts` (films and strips from the broadcast camera, no browser); to measure it: `tools/grapple-audit.ts`; how alive a hold is: `tools/grapple-alive.ts`.

### Grapple pose conventions
See the header of `anim/grapple/poseSpec.ts`. `at` for a hand is the palm centre, for a foot the ankle joint. Offsets are in the bone's bind frame.

## From one thing to the next, and two men in one place
Last in every tick, for whoever is drawn (`MatchAnim.weigh`): pose with its weight -> joints -> muscles -> flesh -> joints once more.

**Muscles (`anim/muscle.ts`).** An action that follows another changes the plan in one tick. Smoothing the *hand's* way through space takes it in a straight line through his own body, and the arm winds itself round him to follow. So a limb is held as the seven numbers its joints have (where the upper bone points, on a map drawn round the middle of its reach; roll; hinge; forearm and wrist, or foot) and each is brought to what is wanted with the acceleration a man has, never faster than he can brake. A movement he could make is made without delay; a limb that is landing a blow is helped onto its target; a foot that stands is nailed and only its knee is smoothed; one that has come down a little beside its mark stays there and the footwork goes on from it.

**Two bodies are two solid things.** Four steps, each takes what the one before leaves:
1. *The simulation* keeps the men `MIN_SEPARATION` apart (`sim/combat/move.ts`). Leaning on a man walks him back; running into him faster than 1 m/s knocks both back, the lighter one further.
2. *Solids* (`anim/solid.ts`, `anim/skins.ts`): 33 parts of each man (forearm, fingers, small of the back, a ball round each big joint) carry a block of distances to his own skin, made when he is loaded (about 0.3 s), so it fits created fighters too. A few millimetres out where he is straight, up to 2 cm in the crease of a joint bent double. Where a part ends inside the body it stays as deep as the body is.
3. *Flesh* turns limbs out of the other man, moves trunks apart (both by half; nobody into the canvas; who lies under the other is not lifted; who has been knocked down lies where he fell on every screen; who is landing a blow stands his ground) and closes fingers until they touch.
4. *Skin* (`anim/dent.ts`): every point of the drawn skin near the other man is posed on the processor and pressed out of the other's triangles, the softer part gives more, up to 8 cm at the belly and 1.5 at the skull. Pressed in at once, back out slowly. The shifts go to the graphics card as one small texture (`DentTexture`, `dent()` in `gfx/dqs.ts`); skin, kit, hair and eyes know which point they belong to (`aPt`). About 10 ms on one slow server core while they are in a hold, nothing when they are apart. Not used by the light picture.

`npx tsx tools/probe/skin.ts --by cpu|mash` measures it with its own test of what is inside. Points of skin more than 3 mm inside the other man, a picture (of 26,000): clinch 1,100 to 1,500 before, 5 to 10 now; ground 600 to 1,100 before, 1 to 9 now; standing 16 to 77, now 0 to 3. Pictures with anything more than 2 cm deep: clinch and ground 9 in 10 before, about 1 in 20 now; 1 cm: about 1 in 7.

**Flesh (`anim/flesh.ts`).** On his feet a man plans his limbs without looking at the other man (`solver.alone`): a way round somebody has several answers, and changing between them from tick to tick was most of the flicker in close fights. Afterwards both bodies are parted: trunks give way a little, heads turn aside on their necks, limbs are turned out at the root and the hinge, inside the socket, by the smallest push that does it, remembered from tick to tick. Two parts keep to the side of each other they came from. A landing blow has the right of way over arms and stops at the skin; it stops on a leg somebody stands on.

**Joints have the last word**, also over the canvas.

`tools/probe/body.ts` measures all three on people who mash (`tools/probe/masher.ts`) and on the computer. Look at mashers first: the computer keeps its distance and hides everything. `tools/assets/combo.ts` draws strips of combinations or of any moment the probe names.

## The smooth road: what is drawn in the end
All layers above decide where a body should be, and each of them can change its mind from one tick to the next. Measured (`tools/probe/jumps.ts`), some place on a man went more than 3 cm off its way for a single picture and came back 2.7 times a second against the computer and 6.8 times when somebody mashes: a quarter each from the plan, the muscles and the push of the other body. So none of them is drawn. `anim/road.ts` takes the finished pose of every tick and draws the smooth road through where he is wanted now and in the next `AHEAD` (2) ticks, going on from how he was moving: joint by joint, the way with the least jerk, first step of it drawn, the rest thrown away. 0.2 and 0.45 a second are left, nearly all of them fists and shins that go out and come back.
- **Blows and feet.** A limb that is landing counts sixty times as much, a foot that stands twelve times, and both are put where they belong in the world afterwards (`bring`). Off by about 1 cm at contact.
- **Top speeds** (`TOPS`): a limb that is not striking turns no faster than a person's; what is held back is made up afterwards. Striking limbs have three times as much.
- **Cuts** stay cuts: nothing is drawn between the last picture before and the first after.
- **Two ticks late.** Everything that has to meet the picture is as late: `shared/lag.ts` gives sound, sparks, camera, blood and the referee's face the state the picture has got to (`FightView.late`). The simulation, input, HUD and network know nothing of it. `FighterAnim.solver.pose` is what is wanted now, `MatchAnim.pose(i)` what is drawn: layers feed on the first, pictures on the second.
- The referee goes the same way (`RefAnim.draw`), worked out once a tick like the fighters.
- More weight for the trunk or a limit on its acceleration were tried here and make it chase its road and overshoot, two ticks are too few to brake in. Hips and heads that go too far have to be put right where they are planned: who hits downwards stays low between two blows (`stoop` in `grapple/blows.ts`), a blow on its way keeps to what it goes for (`steer` in `fighter.ts`).
- Tuning: `npx tsx tools/probe/road.ts --record`, then with other costs. `tests/unit/road.test.ts` holds it.

## Joints
`anim/anatomy.ts` is the one table of what a human joint can do, and reads a drawn body in the same terms (flexion, abduction, rotation). The solver keeps to it with soft stops, the falling body has hinges for elbows and knees and end stops for shoulders and hips, and `anim/joints.ts` runs after every other layer on both fighters as the last net: it moves the neighbours (blade, trunk, pelvis, foot) before it gives up the hand or foot. The referee does not pass through it. `npx tsx tools/probe/joints.ts` measures everything the bodies ever do, `tests/unit/joints.test.ts` a sample.

Degrees. "Norms" are what the sources give for ordinary healthy adults; "here" is what a fighter does by himself; "forced" is what another man or the canvas may add.

| Joint | Norms | Here | Forced |
|---|---|---|---|
| Neck bend / back / side / turn | 45-60 / 45-75 / 45 / 80 | 60 / 60 / 45 / 80 | +8 |
| Trunk bend / back / side / turn | 90 / 25-30 / 25-30 / 30 | 85 / 32 / 38 / 48 (spine and hips read together) | +8 |
| Shoulder raise, in / out rotation | 150-180, 40-90 / 90 | 180, depends on where the arm points | +10 roll |
| Elbow bend / over-stretch | 140-150 / 0 | 148 / 4 | +5 |
| Forearm palm down / up | 80 / 80 | 85 / 90 | +8 |
| Wrist bend / back / thumb side / little finger side | 60 / 60 / 20 / 20-30 | 75 / 68 / 22 / 34 | +6 |
| Hip bend / back / out / across | 100 / 30 / 40 / 20 | 132 (115 with a straight knee) / 28 / 55 (78 bent) / 28 (42 bent) | +8 |
| Hip roll in / out | 40 / 50 | 42 / 52 (72 bent) | +8 |
| Knee bend / over-stretch | 150 / 0 | 145 / 3 | +7 |
| Ankle toes up / down, sole in / out | 20-30 / 40, 30 / 20 | 20 (34 with a bent knee) / 55, 32 / 18 | +6 |

Norms: CDC joint range of motion study (archive.cdc.gov/www_cdc_gov/ncbddd/jointrom), Australian DVA table 3.5.1 (clik.dva.gov.au), PMC9218764 table 1, Physiopedia "Range of Motion Normative Values". Where we allow more, mostly at the hip, it is a judgement for people who kick heads for a living, not a measured figure.

## Bodies
`tools/assets` rebuilds rig and motion from the CC0 MakeHuman files and CMU takes, in this order:
```
export HEADKICKED_TMP=<own folder>
python3 tools/assets/bodies.py   # the rig and the points bodies push each other with (public/assets/contact)
python3 tools/assets/clips.py    # strikes cut from motion capture
```
`MH_DATA` and `CMU_DATA` point at the sources. One shared topology (26,756 triangles, 65 bones). Skinning is dual-quaternion (`gfx/dqs.ts`).

**Since 25 December 2026 the people are those of the MMAnager package** (`docs/PEOPLE.md`): fighters, referee and corner teams. Of our own bodies what is left is the rig, the shared skin (used to push bodies apart, not drawn), kept in `public/assets/contact`; `codeOf(i)` (`data/presets.ts`) gives the code of anybody on the roster.
### Scenes
Everything around the fighting: `anim/stage.ts` (what a man does), `MatchAnim.stage` (when), `anim/referee.ts`, `gfx/crewPose.ts` (corners), `Operator.script` in `gfx/camera.ts` (pictures). All of it goes by the phase clock, so both screens show the same.
- **Standing easy** is standing up straight: chest open, shoulders down, arms hanging all but straight (`relax` in `fighter.ts`). `mood.set` brings his stance back.
- **The talk in the middle**: three men, then red over blue's shoulder, blue over red's, then a cut back to all three before the gloves (`TALK`).
- **The corner**: the coach kneels in front with a hand on his leg, the cutman has one hand behind his head and the other on the brow, the third holds ice to his neck and gives him water (`drinking`). Where hands go is read from the resting man as he is drawn (`Grab`), so they are on him.
- **A stoppage**: while the replays run the winner gets up and turns to the hall (`apart` in `sim/match`), and celebrates when the picture comes back (`WINS`).
- **The cards**: all three face the same side (`lineUp`), the referee has both by the wrist, and the winner's arm goes up.
- `npx tsx tools/probe/scene.ts --phase intro|break|stopped|decision` shows any of it as grey figures through the game's own camera, in seconds.

### Skin, hair, cloth (phase 4)
| File | What |
|---|---|
| `people/wounds.ts` | cuts, bruises, grazes and stains, drawn by the package from a list of at most twelve per man |
| `gfx/swell.ts` | swelling as height and leaning normals, sent only when a level changes; beard and brows ride on it |
| `gfx/softShadow.ts` | shadow edge without three's per-pixel noise (that was the dotted pattern on torsos) |
| `tools/assets/bodies.py` | `vault` and `head_size` (skulls), `lifted` (corrective for raised arms, computed in the raised pose `raise.json`) |

**What the fight leaves** is in `src/sim/night/wear.ts`: blows with place, strike and time, trails of blood with the direction that was down, stains on gloves, chest, arms and shorts, canvas burn, blood on the referee. Night steps it on confirmed ticks, encodes it for a player who comes back, and nothing in the simulation reads it. The state's per-spot levels say how bad a place is, the record says which blows made it and when. Ages move in steps of ten seconds and everything is rounded before painting, so the picture depends on the moment and not on when it was last painted.

Tests: `tests/unit/wear.test.ts`; `tests/e2e/damage.mjs` (who watched and who joined: same paint to the bit; rematch clean; blood off); `tests/e2e/bodies.mjs` (nobody drawn far outside his skeleton at the worst damage; no skin through the shorts in any grappling position).

## Tools
| | |
|---|---|
| `npx tsx tools/assets/strip.ts Jab RearLowKick --views side,front --fighters 0,1` | film strip of any strike or movement through `stepMatch`, no browser |
| `npx tsx tools/probe/kicks.ts RearLowKick [--move 127,0] [--miss] [--air] [--trace] [--film x.png]` | a kick in numbers: hips (turn, speed, how long before the foot), foot, tilt, knee, slide of the standing foot, how near the skin, head against the simulation's; and a film |
| `npx tsx tools/probe/check.ts --kick RearLowKick --film x.png` | the same for the man who checks it |
| `npx tsx tools/assets/posesheet.ts Mount` | contact sheet of pair poses |
| `npx tsx tools/assets/check.ts all --fighters 0,5` | per-strike numbers: contact error, foot slide, floor, overlaps, jumps, limits |
| `npx tsx tools/assets/fight.ts audit --fighters 2,3` | CPU fight, worst moments with tick numbers; `film --at <tick>` shows one; `moves` lists grapples |
| `npx tsx tools/assets/silhouettes.ts` | body shapes |
| `tools/browser-lock.sh node tools/assets/shot.mjs plan.mjs --sheet out.png` | the real renderer in any situation; `lab('cpu', ticks)` plays a CPU fight with the app's camera cuts |
| `npx tsx tools/probe/framing.ts` | does the camera keep both men clear of the graphics, over CPU fights |
| `npx tsx tools/probe/falls.ts --film out.png` | every man knocked down and out from every side |
| `npx tsx tools/probe/drop.ts --cases cross,liverDown --film out.png` | falls from real blows: when he touches down, slide, turning, rest, depth, jumps; `--fence 1`, `--follow 45` (followed down), `--then 60` (knocked out where he lies), `--sum` |
| `npx tsx tools/probe/refwalk.ts` | the referee's feet: crossed legs by direction, sliding, leaps |
| `npx tsx tools/probe/reactions.ts --set head --out out.png` | every kind of blow on a standing man, drawn over time, with angles and travel |
| `npx tsx tools/probe/smooth.ts --hz 60,144` | turning speed, acceleration, jerk and one-frame spikes of every joint over CPU fights |
| `npx tsx tools/probe/transfer.ts` | hip travel and turn per strike against the motion capture |
| `npx tsx tools/probe/contact.ts` | at every contact in CPU fights: drawn weapon to drawn body, by technique |
| `npx tsx tools/assets/weigh.ts cross bodyKick --fighters 6,7 --out x.png` | one blow, miss, push or fall from a camera that stands still: who goes where |
| `npx tsx tools/probe/weight.ts cross bodyKick` | the same in numbers: root and centre of mass of both, speeds, steps, balance |
| `npx tsx tools/probe/arrive.ts` | speed of the striking surface and of the hips, tick by tick round the contact |
| `python3 tools/probe/forces.py a.json` | traces from `trace.ts` against the CMU boxers: what the canvas would have to push with |
| `npx tsx tools/probe/latency.ts` | ticks from a press to visible movement |

## Camera
`gfx/camera.ts`. Broadcast keeps the local fighter on screen-left and side-on, also when one man is down; tied up on the floor it puts the longest body across the picture from whichever side it is already on. When the two have changed places it cuts to the other side instead of swinging round (`tools/probe/sides.ts`). Distance and centre are solved from the projected joints so that both men stay inside `SAFE_AREA` (`src/shared/renderer.ts`); the bottom edge is a hard limit. The referee is faded with real transparency (his depth is laid down first), shadow kept, whenever he stands between the lens and the fight. Everything outside the rounds is a running order: `docs/ARENA.md`.

## Quality levels
`LEVELS` in `gfx/renderer.ts`; what the arena does at each is in `docs/ARENA.md`. The renderer steps down by itself when frames take longer than 1/48 s for a while, then lowers resolution. It never steps back up by itself, except when stepping down did not help.

