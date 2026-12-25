# Grappling

Owner: Agent 2. Code: `src/sim/grapple`. Poses: `src/render/anim/grapple/poses`.
The option tables at the bottom are generated from the code: `npx tsx tools/grapple-doc.ts`.

## On the canvas: the weight

One idea carries the whole ground game (`weight.ts`): **where the weight of the two of them lies**, a point in a square, the same for both.

- Both sticks push it. It has mass (`WT`): it builds up speed, comes home when nobody pushes, and a tired man pushes less. Pushing one way and then the other is how it is got moving.
- Every position gives each man **four moves**, one a direction: right, left, up, down (`graph.ts`; tables at the end). A move works when the weight already lies its way and fails when it lies the other way. Sub + direction is a submission by the same rule.
- **Stopping one**: push straight back. That holds it up, and it carries the weight to the other side, where the next move is open: he can **switch** (Grapple + direction in the middle of his own move; up to `GT.links` in a row).
- **Countering one**: go along with it. Once the weight has gone over, Grapple + that direction takes it over from him.
- **Guard** covers head and body and pushes weakly. **Disengage** stands up, or lets go.
- Directions are the same for both on one screen: right is toward the head of the man underneath for whoever is on top, and forward for the one below. The camera stands so that right on the stick is right on the screen. In a direction and a button the order does not matter; Grapple alone takes the way the weight lies.

So nobody wins by pressing faster: a man who mashes pushes into nothing or into the counter (`tools/ground-lab.ts 40 3 3 mash`).

**Submissions** are the same square. Catching it: the weight has to stay in the middle while he sinks it in. Then the one who holds keeps it in the middle (`ST.held`) and squeezes with Sub; the one who is caught gets it to the rim (`ST.out`) and is out. Grapple or Sub + direction goes over into another one when the weight lies that way.

`pad.ts` works out what is open, half open, shut or his to stop, and is read by the display (`ui/groundPad.ts`), the hints, the lessons and the CPU, so that what is shown is what is true. State: `g.wx, g.wz, g.wvx, g.wvz` (seen by the man on top), `g.lane`, `g.aim`, `g.links`, `g.open`, `g.mv`.

Measured, CPU 3 against CPU 3 (`tools/ground-lab.ts`): 24 moves a minute, 37% of them work, 4.6 switches, 6.8 counters, nothing going on 15% of the time.

What follows is the clinch, which works by directions and Guard as before; "How a move is decided" holds for both, with the weight in the place of Guard + direction on the canvas.

## Controls: tied up on the feet

Directions are relative to your opponent: **toward** them, **away** from them, or to the **side** (left or right).
While tied up the mapping is fixed on screen: right = toward, left = away, up/down = side.

| You press | It means |
|---|---|
| **Grapple** + toward | Advance. The direct route forward from here. No direction counts as toward. |
| **Grapple** + away | The safe or space-making option: posture up, hips back, recover guard. |
| **Grapple** + side | The option that goes round: trips, passes, sweeps, turning the corner. Up or down picks the side where it matters. |
| **Mod** + **Grapple** + direction | The alternate technique in that direction. |
| **Burst** + direction | The same option as Grapple, exploded: quicker and stronger, about twice the stamina, and it costs more position when it fails. |
| **Sub** + direction | Go for a submission (**Mod** for the alternate set). |
| **Disengage** | Get out: break the clinch, stand up, let them up, drop the leg. |
| **Guard** (hold) | Fight hands. Also covers your head; with **Body**, your ribs. |
| **Guard** + direction, while they are doing something | Stop it. **Answer like with like**: they advance, hold toward; they go round, hold side; they pull you, hold away. The one exception is a shot: hips **away**. |
| Punch and kick buttons | Strikes, where the position allows. **Mod** = elbow, **Body** = body, **Power** = load it up. |
| Stick alone | Walk them about. |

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

Ground-and-pound is a trade: damage for position.

## The Thai clinch

`posture` works on the feet too, here only. The man with the plum breaks it with **Guard** (grip) and stick **away** (pulling); the other holds it up with **Guard** (frames) and stick **away** (hips back, chest up). Below -0.35 the head is down and **Power** + kick becomes a knee to the head. Above that the same button is a knee to the body. Broken posture also makes snap-downs and dumps easier; good posture makes every way out easier.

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
| Grapple right | Ride him down | Turtle, on top |
| Grapple left | Stand up with the head | Front headlock, on top |
| Grapple up or down | Spin to the back | Back control, on top |
| Disengage | Back away | Standing |
| Sub right | Guillotine | Submission |
| Sub up | D'Arce choke | Submission |
| Sub down | Anaconda choke | Submission |

**Shot stuffed**

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Drive back in | Single leg, on top |
| Grapple left | Fight up to the feet | Collar tie |
| Grapple up | Sit out | Scramble |
| Grapple down | Roll to guard | Full guard, underneath |
| Disengage | Fight up to the feet | Collar tie |

### Scramble

**Scrambling**

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Get on top | Side control, on top |
| Grapple left | Get to your feet | Standing |
| Grapple up | Go behind | Turtle, on top |
| Grapple down | Shoot out of it | Double leg, on top |
| Disengage | Get to your feet | Standing |

### Full guard

**In the guard** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Knee through | Half guard, on top |
| Grapple left | Stand up | Standing over the guard, on top |
| Grapple up or down | Pass round the legs | Side control, on top |
| Disengage | Stand up | Standing over the guard, on top |
| Sub left | Heel hook | Submission |

**Playing guard** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Close the guard | Closed guard, underneath |
| Grapple left | Butterfly hooks | Butterfly guard, underneath |
| Grapple up or down | Scissor sweep | Mount, on top |
| Disengage (near fence) | Scoot to the fence | Seated on the fence, underneath |
| Disengage | Stand up | Standing |
| Sub left | Guillotine | Submission |
| Sub right | Triangle choke | Submission |
| Sub up | Armbar | Submission |
| Sub down | Kimura | Submission |

### Closed guard

**In closed guard** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Break it open | Full guard, on top |
| Grapple left | Stand to open it | Standing over the guard, on top |
| Grapple up or down | Slide the knee | Half guard, on top |
| Disengage | Stand to open it | Standing over the guard, on top |

**Guard closed** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Hip bump sweep | Mount, on top |
| Grapple left | Open to butterfly | Butterfly guard, underneath |
| Grapple up | Scissor sweep | Mount, on top |
| Grapple down | Arm drag to the back | Back control, on top |
| Disengage | Open and stand up | Standing |
| Sub left | Guillotine | Submission |
| Sub right | Triangle choke | Submission |
| Sub up | Armbar | Submission |
| Sub down | Omoplata | Submission |

### Half guard

**Half passed** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Step to mount | Mount, on top |
| Grapple left | Stand up | Standing over the guard, on top |
| Grapple up | Free the knee | Side control, on top |
| Grapple down | Slice the knee across | Knee on belly, on top |
| Disengage | Stand up | Standing over the guard, on top |
| Sub right | Arm triangle | Submission |
| Sub left | Americana | Submission |
| Sub up | D'Arce choke | Submission |
| Sub down | Kimura | Submission |

**Holding half guard** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Underhook, up to the leg | Single leg, on top |
| Grapple left | Recover the guard | Full guard, underneath |
| Grapple up | Half guard sweep | Half guard |
| Grapple down | Deep half to the back | Back control, on top |
| Disengage (near fence) | Scoot to the fence | Seated on the fence, underneath |
| Disengage | Turn to the knees | Turtle, underneath |
| Sub left | Guillotine | Submission |
| Sub right | Kneebar | Submission |
| Sub up or down | Kimura | Submission |

### Side control

**Across the body** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Knee across to mount | Mount, on top |
| Grapple left | Knee on belly | Knee on belly, on top |
| Grapple up | Walk to north-south | North-south, on top |
| Grapple down | Turn him to his knees | Turtle, on top |
| Disengage | Stand up | Standing |
| Sub right | Americana | Submission |
| Sub left | Arm triangle | Submission |
| Sub up | Kimura | Submission |
| Sub down | Armbar | Submission |

**Pinned**

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Out the back door | Single leg, on top |
| Grapple left | Bridge and roll | Full guard, on top |
| Grapple up | Catch half guard | Half guard, underneath |
| Grapple down | Hip escape to guard | Full guard, underneath |
| Disengage (near fence) | Scoot to the fence | Seated on the fence, underneath |
| Disengage | Turn to the knees | Turtle, underneath |

### North-south

**Over the head** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Back to side control | Side control, on top |
| Grapple left | Knee on belly | Knee on belly, on top |
| Grapple up or down | Spin to mount | Mount, on top |
| Disengage | Stand up | Standing |
| Sub right | North-south choke | Submission |
| Sub left | Armbar | Submission |
| Sub up or down | Kimura | Submission |

**Pinned**

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Swing the legs to guard | Full guard, underneath |
| Grapple left | Bridge and roll | Side control, on top |
| Grapple up or down | Roll out | Scramble |
| Disengage | Turn to the knees | Turtle, underneath |

### Knee on belly

**Knee on belly** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Slide to mount | Mount, on top |
| Grapple left | Settle to side control | Side control, on top |
| Grapple up or down | Spin round the head | North-south, on top |
| Disengage | Stand up | Standing |
| Sub right | Americana | Submission |
| Sub left | Kimura | Submission |
| Sub up or down | Armbar | Submission |

**Pinned**

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Hook the leg, come up | Single leg, on top |
| Grapple left | Catch half guard | Half guard, underneath |
| Grapple up or down | Hip escape to guard | Full guard, underneath |
| Disengage | Turn to the knees | Turtle, underneath |

### Mount

**Mounted** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Climb high | Mount |
| Grapple left | Back to side control | Side control, on top |
| Grapple up or down | Take the back | Back control, on top |
| Disengage | Stand up | Standing |
| Sub right | Arm triangle | Submission |
| Sub left | Triangle choke | Submission |
| Sub up | Armbar | Submission |
| Sub down | Americana | Submission |

**Under mount**

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Elbow escape to guard | Full guard, underneath |
| Grapple left | Bridge and roll | Full guard, on top |
| Grapple up or down | Elbow escape to half | Half guard, underneath |
| Disengage | Turn over | Back mount, underneath |

### Back control

**Hooks in** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Flatten him out | Back mount, on top |
| Grapple left | Drop to side control | Side control, on top |
| Grapple up or down | Roll to mount | Mount, on top |
| Disengage | Unhook and stand | Standing |
| Sub right | Rear naked choke | Submission |
| Sub left | Rear naked choke | Submission |
| Sub up or down | Armbar | Submission |

**Back taken**

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Turn into his guard | Full guard, on top |
| Grapple left | Stand up with him on you | Standing back control, underneath |
| Grapple up or down | Slide the hips out | Half guard, underneath |
| Disengage | Stand up with him on you | Standing back control, underneath |

### Back mount

**Flattened them** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Hips in | Back mount |
| Grapple left | Slide off to side control | Side control, on top |
| Grapple up or down | Roll with the hooks in | Back control, on top |
| Disengage | Stand up | Standing |
| Sub right | Rear naked choke | Submission |
| Sub left | Rear naked choke | Submission |
| Sub up or down | Armbar | Submission |

**Flattened out**

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Turn to face him | Mount, underneath |
| Grapple left | Get to the knees | Turtle, underneath |
| Grapple up or down | Slide out to half guard | Half guard, underneath |
| Disengage | Get to the knees | Turtle, underneath |

### Turtle

**Riding** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Hooks in | Back control, on top |
| Grapple left | Spin to the head | Front headlock, on top |
| Grapple up | Roll him over | Side control, on top |
| Grapple down | Flatten him out | Back mount, on top |
| Disengage | Stand up | Standing |
| Sub right | Rear naked choke | Submission |
| Sub left | Anaconda choke | Submission |
| Sub up | D'Arce choke | Submission |
| Sub down | Kimura | Submission |

**On hands and knees**

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Turn in on the leg | Single leg, on top |
| Grapple left | Stand up | Standing back control, underneath |
| Grapple up | Sit out | Scramble |
| Grapple down | Roll to guard | Full guard, underneath |
| Disengage | Stand up | Standing back control, underneath |
| Sub right | Kneebar | Submission |
| Sub up or down | Kimura | Submission |

### Seated on the fence

**Pinning to the fence** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Drag down and mount | Mount, on top |
| Grapple left | Pull the legs out flat | Half guard, on top |
| Grapple up or down | Go round to the back | Turtle, on top |
| Disengage | Back off | Standing |

**Sat against the fence** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Underhook, slide up | Clinch on the fence, underneath |
| Grapple left | Wall walk | Clinch on the fence, underneath |
| Grapple up or down | Post and break away | Standing |
| Disengage | Wall walk | Clinch on the fence, underneath |
| Sub left | Guillotine | Submission |
| Sub up or down | Kimura | Submission |

### Standing over the guard

**Standing over** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Drop into the guard | Full guard, on top |
| Grapple left | Back off | Standing |
| Grapple up or down | Throw the legs by | Side control, on top |
| Disengage | Back off | Standing |
| Sub left | Heel hook | Submission |
| Sub up or down | Kneebar | Submission |

**On their back** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Sit up to butterfly | Butterfly guard, underneath |
| Grapple left | Stand up | Standing |
| Grapple up or down | Tripod sweep | Full guard, on top |
| Disengage | Stand up | Standing |
| Sub right | Heel hook | Submission |
| Sub up or down | Kneebar | Submission |

### Butterfly guard

**In butterfly guard** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Flatten him | Half guard, on top |
| Grapple left | Stand up | Standing over the guard, on top |
| Grapple up or down | Pass round the hooks | Side control, on top |
| Disengage | Stand up | Standing over the guard, on top |
| Sub left | Heel hook | Submission |

**Hooks in** (can strike)

| Input | Option | Leads to |
|---|---|---|
| Grapple right | Come up on the leg | Single leg, on top |
| Grapple left | Back to full guard | Full guard, underneath |
| Grapple up or down | Butterfly sweep | Half guard, on top |
| Disengage | Stand up | Standing |
| Sub left | Guillotine | Submission |
| Sub right | Heel hook | Submission |
| Sub up or down | Kimura | Submission |
