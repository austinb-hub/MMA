# Grappling

Owner: Agent 2. Code: `src/sim/grapple`. Poses: `src/render/anim/grapple/poses`.
The option tables at the bottom are generated from the code: `npx tsx tools/grapple-doc.ts`.

## Controls: one scheme everywhere

Directions are relative to your opponent: **toward** them, **away** from them, or to the **side** (left or right).
While tied up or on the canvas the mapping is fixed on screen: right = toward, left = away, up/down = side.

| You press | It means |
|---|---|
| **Grapple** + toward | Advance. The direct route forward from here. No direction counts as toward. |
| **Grapple** + away | The safe or space-making option: posture up, hips back, recover guard. |
| **Grapple** + side | The option that goes round: trips, passes, sweeps, turning the corner. Up or down picks the side where it matters. |
| **Mod** + **Grapple** + direction | The alternate technique in that direction. |
| **Burst** + direction | The same option as Grapple, exploded: quicker and stronger, about twice the stamina, and it costs more position when it fails. |
| **Sub** + direction | Go for a submission (**Mod** for the alternate set). |
| **Disengage** | Get out: break the clinch, stand up, let them up, drop the leg. |
| **Guard** (hold) | Fight hands standing. Frames underneath. Settle your weight on top. Also covers your head; with **Body**, your ribs. |
| **Guard** + direction, while they are doing something | Stop it. **Answer like with like**: they advance, hold toward; they go round, hold side; they pull you, hold away. The one exception is a shot: hips **away**. |
| Punch and kick buttons | Strikes, where the position allows. **Mod** = elbow, **Body** = body, **Power** = load it up. |
| Stick alone | Standing: walk them about. On top: toward = weight on, away = posture up. Underneath: away = hips out, toward = hold them close. |

A command pressed slightly early is remembered for 14 ticks (0.23 s).

## How a move is decided

There is no dice roll at the end. A move has progress, and the two fighters push it back and forth.

1. When it starts, an advantage (`grapple.edge`) is fixed: attributes, `control`, `posture` and `pressure`, fatigue, damage, whether the opponent was mid-strike or just got hit, plus a seeded spread of +-0.3.
2. Every tick `grapple.contest` (-1..1) swings toward the side doing the right thing. Holding the move's direction helps the mover a little. Guard + the right direction helps the defender a lot. Guard + the wrong direction helps the mover.
3. `mt` runs forward when contest is above about -0.28, stalls near it, and runs backwards below it. Past 74% with the contest not lost, it is going through (`success = 1`). Back at zero, or stuck for 2.4 times its normal length, it has failed.
4. Failing costs position and a short cooldown. A failed throw gives up your back. A failed shot ends in a sprawl. Repeating a move that has just failed is 0.1 worse each time (up to 0.4) until you try something else or change position.

**Shots** read the defender at the instant they start (`tryEnterGrapple`): mid-kick is best, then mid-punch, just hit, off-angle, hands high, walking forward. Shooting from beyond 1.25 m with no set-up is much worse. While the shot is coming the defender can sprawl (Grapple + away, or Disengage), whizzer (Grapple + toward), take the neck (Sub), throw a knee (kick) or uppercut (punch), or just hold Guard + away.

## What stamina decides
Constants in `GT`, `contest.ts`. Tests: `tests/unit/guard-bar.test.ts`, `grapple.test.ts` ("nobody is ever stuck").
- Lying there costs both men all the time. Half a minute without doing anything: underneath a mount 22 points of 100, underneath in guard 11, on top 4. An empty man pays less, so that he can still afford an honest try now and then.
- A technique on the floor costs twice its table value, takedowns and shots 1.6 times, and half of that again when it fails. Submissions cost more to start, to squeeze and to lose.
- The fresher man has an edge (`fresherUp`, `fresherDown`, `fresher`), at most 0.22. It does not decide alone.
- A man on top who fails, or loses a submission, cannot start anything for about a second, and in that time the way up is easier (`opening`).
- Straight after going down a way to the feet is harder (`flat`, gone after 7 s). Held in one bad place, escapes get easier (`held`, from 4 s to 20 s). A man on top who does nothing loses control.
- A shot is worth more on a man who is punching or has just been hit, less from far out.

## The quantities on the ground

- `control` 0..1: how settled the top fighter is. Feeds every contest from the position.
- `pressure` 0..1: top's weight. 1 = chest to chest, 0 = postured up. High pressure smothers frames and strikes alike; low pressure gives punches room (up to 2x the power) and gives the bottom fighter room to move. Every punch thrown lowers pressure and control.
- `posture` -1..1: +1 the bottom fighter has frames and space, -1 they are flattened.

So escapes are earned in two steps: frame (Guard, stick away) until there is space, then move. And ground-and-pound is a trade: damage for position.

## The Thai clinch

`posture` works on the feet too, here only. The man with the plum breaks it with **Guard** (grip) and stick **away** (pulling); the other holds it up with **Guard** (frames) and stick **away** (hips back, chest up). Below -0.35 the head is down and **Power** + kick becomes a knee to the head. Above that the same button is a knee to the body. Broken posture also makes snap-downs and dumps easier; good posture makes every way out easier.

## The submission pad

**Setup.** The attacker is catching it (`sub.progress`). Defender: hold **Guard** to fight the hands (slows it by a quarter and builds the escape). A **Sub** or **Burst** tap in the first 45% is worth over a quarter of an escape; later it is worth little. Only one tap every 0.7 s counts, and a tap in the first 10 ticks is a guess: it does nothing and doubles the wait.

**Locked, then Finishing.** Both players have a marker on the same pad. `(ax, ay)` is the attacker's grip, `(dx, dy)` the defender's answer, both driven straight by the stick (`mx` = first axis, `mz` = second). Each marker moves at a limited speed.

- *Covered* means the markers are closer than 0.36.
- **Attacker:** steer away from the defender's marker, stop, and hold **Sub**. A squeeze only bites once the grip has been still for 5 ticks and is not covered. Squeezing while covered loosens the hold and burns double stamina. **Grapple** + direction changes to another submission; **Disengage** lets go. From guard, **Grapple** + side turns a locked submission into a sweep.
- **Defender:** steer onto the attacker's marker. While covering, the escape (`sub.defense`) builds. Tap **Sub** or **Burst** to explode: covered it is worth a fifth of the escape, uncovered it tightens the hold. Cooldown 42 ticks, so mashing loses. **Guard** strengthens the defence but slows the marker.
- `tightness` over 0.72 = Finishing: `danger` climbs, four times slower while covered. At 1 it is over. 14% of the time the fighter will not tap: chokes put them to sleep, joints do more damage.
- `tightness` 0 or `defense` 1 = out. From some positions a lost submission costs the position (an armbar from mount puts you on your back).

### Between two people

Scripted players who see the pad 20 to 30 ticks late (250 ms to react plus 80 to 150 ms of network), 240 attempts a row. The defender points at the grip and explodes once he has covered it.

| Attacker, defender | Finished |
|---|---|
| Anyone, against a man who does nothing or mashes | 99 to 100% |
| Holds Sub and never moves, against correct answers | 0% |
| Average on average, correct answers | 32% (triangle 23, rear naked choke 60, guillotine from guard near 0) |
| Best attacker on worst defender, correct answers | 65% (was 100% before phase 3) |

Latency from 20 to 30 ticks changed these by 3 points. No real person has tried it.

## For other systems

`src/sim/grapple/index.ts` exports: `stepGrapple`, `tryEnterGrapple`, `createGrappleState`, `availableMoves`, `controlYaw`, `forceStandUp`, `refView`, `moveFrames`, and the tables `POSITIONS`, `EDGES`, `MOVE_DEFS`, `SUB_DEFS`, `SUB_ENTRIES`.

- **Finish:** the loser's `mode` becomes `Tapped` or `Unconscious`; `grapple.sub` is left as it was.
- **Referee:** `refView(s)` gives `stall` (landed blows and progress take it down; pummelling barely does), `standUp` (after 15 to 25 s, longer in dominant positions), `separate` (11 s in the clinch), `unanswered[2]` and `busy`.
- **Leaving:** `pos` becomes None only once the fighters are 0.68 m apart. Being dropped in the clinch plays a 14-tick sag, then combat's `knockDown`.
- **Frame:** `moveFrames(s)` returns the frames at the two ends of a move. Conventions are at the top of `graph.ts`.
- `success = 2` marks the exit where the other fighter has been dropped.

- `slam` (event), damage and the `tdLanded` count come at 80% of a takedown (`LANDING`), when he meets the canvas, not at the end of the move. From that tick the takedown is certain.
- `HEADS` (`graph.ts`) is where each face is in each position, measured from the pose library with `tests/unit/grapplePoses.test.ts` as the guard. Strikes are aimed at it. Measure it again after changing a position's pose.

## Weight classes

Heavyweights: moves take 1.22x as long, cost 1.35x, scrambles and get-ups are harder (`WEIGHT_CLASSES.scramble`, `getUp`), and being underneath recovers less.

## Measured (22 December, phase 4, CPU level 2; re-run the tools after any change)

Phase 3 and phase 4 on the same fresh seeds, 720 fights a class each (`tools/balance.ts --ai --n=60`, seeds moved by 5,000,003), clinch and ground spells from 144 fights a class (`tools/grapple-cpu.ts 12 2`).

| What | Lightweight, before / now | Heavyweight, before / now |
|---|---|---|
| Win rates, lowest and highest | 39 to 58% / 44 to 56% | 43 to 55% / 44 to 54% |
| Finishes | 48 / 49% | 64 / 61% |
| Submissions, share of fights | 15 / 17% | 13 / 13% |
| Share of the fight spent grappling | 28 / 28% | 32 / 32% |
| Takedowns a fight | 4.8 / 5.0 | 1.5 / 1.6 |
| Mean clinch and ground spell | 4.7, 22.5 s / 4.8, 20.4 s | 12.6, 45.9 s / 12.6, 46.3 s |

The naked-shot figures from phase 1 (mean 21 to 27% ending on top) were not measured again.

Cost: `stepMatch` as a whole about 50 microseconds a tick with the CPU fight mostly on the floor; a 16-tick rollback 0.3 ms on average.

## Known weak spots

- Pose library: see `docs/KNOWN_ISSUES.md`. Numbers for any case: `npx tsx tools/grapple-audit.ts moves|fails|subs|strikes|entries|holds --pairs 2-0,5-7 [--only text]`; kinds also include `bells`; pictures of the same cases: `npx tsx tools/grapple-film.ts moves "HalfGuard>PassToSide" --views side,three,top`; films from the broadcast camera, also of CPU fights: `npx tsx tools/grapple-cinema.ts`.
- Lone shots by poor wrestlers against good ones land 0 to 10% of the time. That is intended, but nothing in the interface says so.
- Submission success is sensitive: small changes to `ST.escape` or `ST.commitGood` move the finish share by 10 points or more. Skill and position add up on a curve (`ST.attrBend`, `ST.bend`), so nobody is certain to finish and nobody is hopeless.

<!-- GENERATED -->
## Every position

### Collar tie

**Tied up** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Pummel inside | Over-under |
| Grapple away | Snap down | Front headlock, on top |
| Grapple side | Arm drag to the back | Standing back control, on top |
| Mod+Grapple toward | Double collar tie | Thai clinch, on top |
| Mod+Grapple away | Level change to the double | Double leg, on top |
| Mod+Grapple side | Snatch the single | Single leg, on top |
| Sub away | Pull guillotine | Closed guard, underneath |
| Disengage | Push off | Standing |

### Over-under

**Over-under** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Pummel to double underhooks | Double underhooks, on top |
| Grapple away | Snap down | Front headlock, on top |
| Grapple side | Outside trip | Half guard, on top |
| Mod+Grapple toward | Lock the hands | Body lock, on top |
| Mod+Grapple away | Lateral drop | Side control, on top |
| Mod+Grapple side | Hip throw | Side control, on top |
| Disengage | Break the clinch | Standing |

### Double underhooks

**Both underhooks** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Lock the hands | Body lock, on top |
| Grapple away | Slide to the back | Standing back control, on top |
| Grapple side | Inside trip | Half guard, on top |
| Mod+Grapple toward | Drop to the legs | Double leg, on top |
| Mod+Grapple side | Hip throw | Side control, on top |
| Disengage | Let go | Standing |

**Overhooking** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Pummel one back | Over-under |
| Grapple away | Frame and back out | Collar tie |
| Grapple side | Whizzer throw | Side control, on top |
| Mod+Grapple toward | Lateral drop | Side control, on top |
| Disengage | Break the grip | Standing |
| Sub toward | Guillotine | Submission |

### Body lock

**Hands locked** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Body lock takedown | Half guard, on top |
| Grapple away | Slide to the back | Standing back control, on top |
| Grapple side | Outside trip | Side control, on top |
| Mod+Grapple toward | Lift and slam | Side control, on top |
| Mod+Grapple side | Inside trip | Full guard, on top |
| Disengage | Let go | Standing |

**Locked up** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Dig an underhook | Over-under |
| Grapple away | Forearm frame, hips back | Collar tie |
| Grapple side | Whizzer throw | Side control, on top |
| Disengage | Peel the hands | Standing |

### Thai clinch

**Double collar tie** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Swim to over-under | Over-under |
| Grapple away | Snap down | Front headlock, on top |
| Grapple side | Turn and dump | Standing over the guard, on top |
| Disengage | Shove away | Standing |

**Head controlled** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Get under and lock the body | Body lock, on top |
| Grapple away | Swim inside | Collar tie |
| Grapple side | Pummel in | Over-under |
| Mod+Grapple toward | Duck to the legs | Double leg, on top |
| Disengage | Posture and break | Standing |

### Front headlock

**Has the head** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Drive to the mat | Turtle, on top |
| Grapple away | Pull up into the plum | Thai clinch, on top |
| Grapple side | Go behind | Standing back control, on top |
| Sub away | Guillotine to guard | Closed guard, underneath |
| Disengage | Let go | Standing |
| Sub toward | Guillotine | Submission |
| Sub side | D'Arce choke | Submission |
| Mod+Sub toward | Anaconda choke | Submission |

**Bent over**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Drive to the single | Single leg, on top |
| Grapple away | Posture out | Collar tie |
| Grapple side | Sit out | Scramble |
| Disengage | Pop the head free | Standing |

### Standing back control

**Behind** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Mat return | Turtle, on top |
| Grapple away | Drag down with hooks | Back control, on top |
| Grapple side | Trip from behind | Back mount, on top |
| Mod+Grapple toward | Suplex | Side control, on top |
| Disengage | Shove off | Standing |
| Sub toward | Rear naked choke | Submission |

**Back taken**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Turn in | Over-under |
| Grapple away | Peel the hands | Standing |
| Grapple side | Roll through | Scramble |
| Disengage | Peel the hands and run | Standing |
| Sub toward | Kimura | Submission |
| Sub side | Kneebar | Submission |

### Single leg

**Has the leg**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Dump to the mat | Full guard, on top |
| Grapple away | Step to the back | Standing back control, on top |
| Grapple side | Run the pipe | Side control, on top |
| Mod+Grapple toward | Switch to the double | Double leg, on top |
| Mod+Grapple away | Climb to the body lock | Body lock, on top |
| Mod+Grapple side | Sweep the standing leg | Standing over the guard, on top |
| Disengage | Drop the leg | Standing |

**On one leg** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Whizzer back to the clinch | Over-under |
| Grapple away | Kick the leg back | Sprawl, on top |
| Grapple side | Whizzer kick-over | Side control, on top |
| Sub away | Guillotine to guard | Closed guard, underneath |
| Disengage | Limp leg out | Standing |
| Sub toward | Guillotine | Submission |
| Sub side | Kimura | Submission |

### Clinch on the fence

**Pressing** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Drop to the double | Double leg, on top |
| Grapple away | Take the double collar tie | Thai clinch, on top |
| Grapple side | Trip off the fence | Half guard, on top |
| Mod+Grapple toward | Lock the hands | Body lock, on top |
| Mod+Grapple side | Slip to the back | Standing back control, on top |
| Disengage | Break and step off | Standing |

**Back to the fence** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Win the underhook | Over-under |
| Grapple away | Frame off | Collar tie |
| Grapple side | Turn them onto the fence | Clinch on the fence |
| Mod+Grapple side | Hip throw off the fence | Side control, on top |
| Disengage | Frame and circle out | Standing |
| Sub toward | Guillotine | Submission |

### Double leg

**In on the hips**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Drive through | Full guard, on top |
| Grapple away | Switch to the single | Single leg, on top |
| Grapple side | Turn the corner | Side control, on top |
| Mod+Grapple toward | Climb to the body lock | Body lock, on top |
| Mod+Grapple side | Hook the far leg | Half guard, on top |
| Disengage | Bail out | Standing |

**Defending** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Whizzer and lift | Over-under |
| Grapple away | Sprawl | Sprawl, on top |
| Grapple side | Circle out | Collar tie |
| Sub away | Jump guillotine | Closed guard, underneath |
| Disengage | Sprawl | Sprawl, on top |
| Sub toward | Guillotine | Submission |

### Single leg shot

**In on the leg**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Finish the entry | Single leg, on top |
| Disengage | Bail out | Standing |

**Defending** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Whizzer and lift | Over-under |
| Grapple away | Sprawl | Sprawl, on top |
| Sub away | Jump guillotine | Closed guard, underneath |
| Disengage | Sprawl | Sprawl, on top |

### Sprawl

**Sprawled on top** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Ride them down | Turtle, on top |
| Grapple away | Stand up with the head | Front headlock, on top |
| Grapple side | Spin to the back | Back control, on top |
| Sub away | Guillotine to guard | Closed guard, underneath |
| Disengage | Back away | Standing |
| Sub toward | Guillotine | Submission |
| Sub side | D'Arce choke | Submission |
| Mod+Sub toward | Anaconda choke | Submission |

**Shot stuffed**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Re-shoot | Single leg, on top |
| Grapple away | Fight up to the feet | Collar tie |
| Grapple side | Sit out | Scramble |
| Mod+Grapple toward | Roll to guard | Full guard, underneath |
| Disengage | Fight up to the feet | Collar tie |

### Scramble

**Scrambling**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Win the scramble: top | Side control, on top |
| Grapple side | Win the scramble: back | Turtle, on top |
| Grapple away | Get to your feet | Standing |
| Mod+Grapple toward | Shoot out of it | Double leg, on top |
| Disengage | Get to your feet | Standing |

### Full guard

**In the guard** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Knee through to half guard | Half guard, on top |
| Grapple away | Posture up | Full guard |
| Grapple side | Pass around the legs | Side control, on top |
| Disengage | Stand up | Standing over the guard, on top |
| Sub away | Heel hook | Submission |

**Playing guard** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Close the guard | Closed guard, underneath |
| Grapple away | Butterfly hooks | Butterfly guard, underneath |
| Grapple side | Scissor sweep | Mount, on top |
| Mod+Grapple away | Hip escape, make space | Full guard |
| Mod+Grapple side | Hip bump sweep | Mount, on top |
| Disengage (near fence) | Scoot to the fence | Seated on the fence, underneath |
| Disengage | Technical stand-up | Standing |
| Sub toward | Triangle choke | Submission |
| Sub side | Armbar | Submission |
| Sub away | Guillotine | Submission |
| Mod+Sub side | Kimura | Submission |
| Mod+Sub toward | Omoplata | Submission |

### Closed guard

**In closed guard** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Break the guard open | Full guard, on top |
| Grapple away | Posture up | Closed guard |
| Grapple side | Open and slide the knee | Half guard, on top |
| Disengage | Stand to open it | Standing over the guard, on top |

**Guard closed** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Arm drag to the back | Back control, on top |
| Grapple away | Open to butterfly | Butterfly guard, underneath |
| Grapple side | Scissor sweep | Mount, on top |
| Mod+Grapple away | Open and frame | Full guard, underneath |
| Mod+Grapple side | Hip bump sweep | Mount, on top |
| Disengage | Open and stand up | Standing |
| Sub toward | Triangle choke | Submission |
| Sub side | Armbar | Submission |
| Sub away | Guillotine | Submission |
| Mod+Sub side | Kimura | Submission |
| Mod+Sub toward | Omoplata | Submission |

### Half guard

**Half passed** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Step through to mount | Mount, on top |
| Grapple away | Posture up | Half guard |
| Grapple side | Free the knee: side control | Side control, on top |
| Mod+Grapple toward | Crossface, flatten them | Half guard |
| Disengage | Stand up | Standing over the guard, on top |
| Sub toward | Kimura | Submission |
| Sub side | D'Arce choke | Submission |
| Sub away | Arm triangle | Submission |
| Mod+Sub toward | Americana | Submission |

**Holding half guard** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Underhook, up to the leg | Single leg, on top |
| Grapple away | Recover full guard | Full guard, underneath |
| Grapple side | Half guard sweep | Half guard |
| Mod+Grapple toward | Deep half to the back | Back control, on top |
| Mod+Grapple away | Hip escape, make space | Half guard |
| Disengage (near fence) | Scoot to the fence | Seated on the fence, underneath |
| Disengage | Turn to the knees | Turtle, underneath |
| Sub toward | Kimura | Submission |
| Sub away | Guillotine | Submission |
| Sub side | Kneebar | Submission |

### Side control

**Across the body** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Knee across to mount | Mount, on top |
| Grapple away | Knee on belly | Knee on belly, on top |
| Grapple side | Walk to north-south | North-south, on top |
| Mod+Grapple toward | Crossface, settle the weight | Side control |
| Disengage | Stand up, let them up | Standing |
| Sub toward | Americana | Submission |
| Sub side | Kimura | Submission |
| Sub away | Arm triangle | Submission |
| Mod+Sub toward | Armbar | Submission |
| Mod+Sub side | D'Arce choke | Submission |

**Pinned**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Bridge and roll | Full guard, on top |
| Grapple away | Hip escape to guard | Full guard, underneath |
| Grapple side | Catch half guard | Half guard, underneath |
| Mod+Grapple away | Frame, make space | Side control |
| Mod+Grapple toward | Underhook out the back door | Single leg, on top |
| Mod+Grapple side | Granby roll | Scramble |
| Disengage (near fence) | Scoot to the fence | Seated on the fence, underneath |
| Disengage | Turn to the knees | Turtle, underneath |

### North-south

**Over the head** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Back to side control | Side control, on top |
| Grapple away | Knee on belly | Knee on belly, on top |
| Grapple side | Spin to mount | Mount, on top |
| Disengage | Stand up, let them up | Standing |
| Sub toward | North-south choke | Submission |
| Sub side | Kimura | Submission |
| Sub away | Armbar | Submission |

**Pinned**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Bridge and roll | Side control, on top |
| Grapple away | Swing the legs back to guard | Full guard, underneath |
| Grapple side | Roll out | Scramble |
| Disengage | Turn to the knees | Turtle, underneath |

### Knee on belly

**Knee on belly** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Slide to mount | Mount, on top |
| Grapple away | Posture up to strike | Knee on belly |
| Grapple side | Settle to side control | Side control, on top |
| Disengage | Stand up, let them up | Standing |
| Sub toward | Armbar | Submission |
| Sub side | Kimura | Submission |
| Sub away | Americana | Submission |

**Pinned**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Hook the leg, come up | Single leg, on top |
| Grapple away | Hip escape to guard | Full guard, underneath |
| Grapple side | Catch half guard | Half guard, underneath |
| Disengage | Turn to the knees | Turtle, underneath |

### Mount

**Mounted** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Climb high, settle | Mount |
| Grapple away | Posture up to strike | Mount |
| Grapple side | Take the back | Back control, on top |
| Mod+Grapple side | Back to side control | Side control, on top |
| Disengage | Stand up, let them up | Standing |
| Sub toward | Americana | Submission |
| Sub side | Armbar | Submission |
| Sub away | Triangle choke | Submission |
| Mod+Sub toward | Arm triangle | Submission |
| Mod+Sub side | Kimura | Submission |

**Under mount**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Bridge and roll | Full guard, on top |
| Grapple away | Elbow escape to guard | Full guard, underneath |
| Grapple side | Elbow escape to half guard | Half guard, underneath |
| Mod+Grapple away | Frame, make space | Mount |
| Disengage | Turn over (gives the back) | Back mount, underneath |

### Back control

**Hooks in** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Flatten them out | Back mount, on top |
| Grapple away | Give it up for side control | Side control, on top |
| Grapple side | Roll to mount | Mount, on top |
| Disengage | Unhook and stand | Standing |
| Sub toward | Rear naked choke | Submission |
| Sub side | Armbar | Submission |

**Back taken**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Turn in to their guard | Full guard, on top |
| Grapple away | Stand up with them on you | Standing back control, underneath |
| Grapple side | Slide the hips to the mat | Half guard, underneath |
| Disengage | Stand up with them on you | Standing back control, underneath |

### Back mount

**Flattened them** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Hips in, flatten | Back mount |
| Grapple away | Posture up to strike | Back mount |
| Grapple side | Slide off to side control | Side control, on top |
| Disengage | Stand up, let them up | Standing |
| Sub toward | Rear naked choke | Submission |
| Sub side | Armbar | Submission |

**Flattened out**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Turn to face them | Mount, underneath |
| Grapple away | Get to the knees | Turtle, underneath |
| Grapple side | Slide out to half guard | Half guard, underneath |
| Disengage | Get to the knees | Turtle, underneath |

### Turtle

**Riding** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Hooks in | Back control, on top |
| Grapple away | Spin to the head | Front headlock, on top |
| Grapple side | Roll them to their back | Side control, on top |
| Mod+Grapple toward | Flatten them out | Back mount, on top |
| Disengage | Stand up, let them up | Standing |
| Sub toward | Rear naked choke | Submission |
| Sub side | D'Arce choke | Submission |
| Mod+Sub toward | Anaconda choke | Submission |
| Sub away | Kimura | Submission |

**On hands and knees**

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Turn in on the leg | Single leg, on top |
| Grapple away | Stand up | Standing back control, underneath |
| Grapple side | Sit out | Scramble |
| Mod+Grapple side | Granby roll to guard | Full guard, underneath |
| Disengage | Stand up | Standing back control, underneath |
| Sub toward | Kneebar | Submission |
| Sub side | Kimura | Submission |

### Seated on the fence

**Pinning to the fence** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Drag down and mount | Mount, on top |
| Grapple away | Posture up to strike | Seated on the fence |
| Grapple side | Pull the legs out flat | Half guard, on top |
| Mod+Grapple side | Go round to the back | Turtle, on top |
| Disengage | Back off, let them up | Standing |

**Sat against the fence** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Underhook, slide up | Clinch on the fence, underneath |
| Grapple away | Wall walk | Clinch on the fence, underneath |
| Grapple side | Post and break away | Standing |
| Disengage | Wall walk | Clinch on the fence, underneath |
| Sub toward | Guillotine | Submission |
| Sub side | Kimura | Submission |

### Standing over the guard

**Standing over** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Drop into the guard | Full guard, on top |
| Grapple away | Back off, let them up | Standing |
| Grapple side | Throw the legs by | Side control, on top |
| Disengage | Back off, let them up | Standing |
| Sub toward | Heel hook | Submission |
| Sub side | Kneebar | Submission |

**On their back** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Sit up to butterfly | Butterfly guard, underneath |
| Grapple away | Technical stand-up | Standing |
| Grapple side | Tripod sweep | Full guard, on top |
| Disengage | Technical stand-up | Standing |
| Sub toward | Heel hook | Submission |
| Sub side | Kneebar | Submission |

### Butterfly guard

**In butterfly guard** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Flatten into half guard | Half guard, on top |
| Grapple away | Posture up | Butterfly guard |
| Grapple side | Pass around the hooks | Side control, on top |
| Disengage | Stand up | Standing over the guard, on top |
| Sub away | Heel hook | Submission |

**Hooks in** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple toward | Come up on the leg | Single leg, on top |
| Grapple away | Back to full guard | Full guard, underneath |
| Grapple side | Butterfly sweep | Half guard, on top |
| Mod+Grapple toward | Close the guard | Closed guard, underneath |
| Disengage | Technical stand-up | Standing |
| Sub toward | Guillotine | Submission |
| Sub side | Kimura | Submission |
| Sub away | Heel hook | Submission |

## The timed sprawl (`sprawl.ts`)

Against a shot from the outside (`entry` = 1, double or single) the defender has one try: `Disengage` once (`Grapple` + away does the same). His hips arrive `hipsTake` ticks later (4 fresh, up to 9.5 empty, 5 more when he was caught swinging or has just been hit). They must arrive inside `sprawlWindow`, in ticks since the two touched, which is 5 ticks after the shot begins: 10 to 17 against a fresh shooter, 12 to 32 against an empty one, a little wider or narrower by takedown defence against takedowns. In time it stops 96% (60% with his head ringing). Up to 5 ticks outside it still leans on the shot, further out it helps the shooter. Hips that were already back when the shot came are a guess and worth little, so holding or hammering the key is no defence. Bracing (`Guard` + direction), the whizzer and the neck work as before.

`grapple.hips` counts down to the arrival (-1: tried), `grapple.slow` is the delay, event `sprawl` carries how many ticks he was off. The CPU aims at the middle of the window from what it has seen, with an error by level (`Ground.sprawl`). In presses after the first movement of the shot (`tools/probe/sprawl.ts`): both fresh 12 to 18 ticks, tired shooter about 4 to 32, tired defender 8 to 14, both tired 8 to 26.
