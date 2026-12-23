# Rules, referee and judging

Owner: Agent 5. Code: `src/sim/match`. It runs first in every tick and is part of the deterministic simulation, so server and clients agree on every stoppage.

## Phases (`MatchState.phase`)
| Phase | Length | What happens |
|---|---|---|
| Intro | 17.2 s, only when `MatchConfig.intro` | Blue introduced, red introduced, both walk in, gloves touch, back to the marks |
| Fighting | the round | `stepCombat` or `stepGrapple` runs |
| RoundBreak | 60 s | If the bell caught them tied up they first come apart (`letGo` in `sim/grapple`): a man in the air lands, a submission is released, then both let go or get up, about 1.5 s; nothing in it counts. Corners, doctor, recovery applied at the end, walk out from 54 s |
| Stopped | 8 s | Wave-off. Both inputs are replaced by neutral ones in `sim/index.ts`, so nothing can start. Bodies settle |
| Decision | 11 s | Winner announced at 6 s |
| Over | | Final |

Lengths live in `timing.ts`; the HUD, camera and audio read them from there. A press of any strike button or Grapple says "ready" (`readyMask`) and both ready skips ahead. A skipped break still gives a full minute of recovery, so nobody is punished for saying yes. Presses in the first 1.5 s of a phase are ignored, so mashing at the horn skips nothing.

## Stoppages
- **KO**: `mode === Unconscious`. **Submission**: `Tapped`. **Technical submission**: unconscious while the opponent has a submission on.
- **TKO, intelligent defence** (`rules.worry`, 0..1 per fighter): each landed significant strike adds worry in proportion to its force and to how helpless the victim is (down, underneath, badly stunned). Striking back, a grappling move or submission attack of their own, or getting up drains it quickly (slowly if they are badly rocked and on the floor: flailing is not defence); covering drains it slowly; lying there barely drains it. At 0.62 the referee warns. At 1 he goes in: the fight stops when he reaches the fighter or after 0.6 s, so blows can still land while he is on his way.
- **TKO, leg**: knocked down on a leg that is completely gone. **TKO, body**: still down four seconds after a body-shot knockdown.
- **TKO, knocked down too often**: the fourth knockdown in one round ends it, however quickly he gets up.
- **Doctor**: looks at the worse marked of the two. Decided at the horn from cuts and swelling around the eyes and the bleeding rate, with a seeded roll; announced 9 s into the break.
- **Corner**: hold Disengage for two seconds during the break.
- **Forfeit, disconnect**: the server calls `endByForfeit`.

## Referee
Walks at human speed, re-reads the scene five times a second, picks the best of 16 spots around the fighters (on a diagonal about 50 degrees off their line, because the two players' cameras sit side-on, one on each side; inside the cage, not in the way, not far to walk) and goes round, never through. If they back into him he gives ground along the fence. He warns stalled grapplers (`Work`) after 9 s in the clinch or 12 s on the floor and acts on `refView().separate / standUp` with a movement of its own (`refereeBreak`: 0.7 s standing, 1.4 s from the floor, ends 1.6 m apart); nobody can strike or grapple in it. A standing clinch is broken after 32 s in open space or 48 s on the fence even when strikes are landing (`grapple.clinchT`).

## Judging
Three judges, 10-point must, `judges.ts`. Effective striking and grappling first: damage, knockdowns, time the opponent spent hurt, takedowns, submission danger, a little for volume and control. Only if that is level: aggression. Only then: control. Each judge weighs damage, volume and grappling a little differently and has a seeded error that shrinks as a round gets clearer. 10-8 needs dominance and impact; 10-7 needs two knockdowns and a beating. 10-10 only if nothing happened.
