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
- **TKO, intelligent defence** (`rules.worry`, 0..1 per fighter): each landed significant strike adds worry in proportion to its force and to how helpless the victim is (down, underneath, badly stunned). Striking back, a grappling move or submission attack of their own, or getting up drains it quickly (slowly if they are badly rocked and on the floor: flailing is not defence); covering drains it slowly; lying there barely drains it. At 0.7 the referee warns. At 1 he goes in: the fight stops when he reaches the fighter or after 0.6 s, so blows can still land while he is on his way.
- **TKO, unanswered strikes** (`fighter.taken`): counts what lands on a man since he last answered: 1 for the head, 0.7 body, 0.35 legs, half for taps, 0.2 for what his arms take, more when he is hurt, down or underneath (`UNANSWERED`, `combat/condition.ts`). At 7.5 it is stopped, which is seven to ten clean strikes; nobody has to be hurt first. Throwing anything or a grappling move of his own sets it to 0 (hurt men only wear it down), a parry, check or catch takes 3 off, moving takes off 0.35 a second, covering 0.05, standing there nothing (`ANSWER`, `match/index.ts`). Underneath on the canvas it also has to come in a rush (`storm` at least 4.2): being held down and tapped is not a beating. Every strike in the count also makes the next one to the head up to 35% worse: he is not defending himself. With both on their feet at the end the winner backs off and the referee goes between them. Lessons and the gym keep the count at 0. `tests/unit/unanswered.test.ts`, `tools/probe/idle.ts` (somebody who does nothing), `endings.ts` (how fights end).
- **TKO, fighting back but losing it** (`STORM`, `match/index.ts`): swinging back does not save a man who is only being hit. The referee weighs the barrage of the last seconds (`fighter.storm`, halves every 6 s) and the beating of the whole fight (`fighter.beaten`; `beating()` 0..1). Both go up by every strike that lands on him and down only by what he lands himself, never by what he throws. A fresh man in an even fight may take a barrage of 9; a beating takes up to 2.2 off that, being badly hurt 1.6 and up to 3.2 more if he was already beaten up, being down 1; never below 2.4. It is always a landed blow that ends it. The minute in the corner gives back 15%. Between rounds the doctor also looks at a man with `beating` over 0.8 and stops him up to 22% of the time.
- **What that is measured on** (`tools/probe/stoppages.ts` prints the same figures for ours): in 844 UFC fights the loser of a TKO took 18.5 strikes on average in the last 30 seconds, 92% to the head, and usually 5 to 10 to the head in the last 10 (University of Toronto). Gaethje v Ferguson: hurt by one jab after five one-sided rounds, on his feet and still trying. O'Malley v Moutinho: on his feet, still throwing, 230 strikes to 70. Goddard and Dean, both referees: can he still change the outcome, do his eyes and hands still follow. Heart does not count.
- **The warning** ("Show me something") comes at 70% of any of these, at most once every 25 seconds.
- **TKO, leg**: knocked down on a leg that is completely gone. **TKO, body**: still down four seconds after a body-shot knockdown.
- **TKO, knocked down too often**: the fourth knockdown in one round ends it, however quickly he gets up.
- **Doctor**: looks at the worse marked of the two. Decided at the horn from cuts and swelling around the eyes and the bleeding rate, with a seeded roll; announced 9 s into the break.
- **Corner**: hold Disengage for two seconds during the break.
- **Forfeit, disconnect**: the server calls `endByForfeit`.

## Referee
Walks at human speed, re-reads the scene five times a second, picks the best of 16 spots around the fighters (on a diagonal about 50 degrees off their line, because the two players' cameras sit side-on, one on each side; inside the cage, not in the way, not far to walk) and goes round, never through. If they back into him he gives ground along the fence. He warns stalled grapplers (`Work`) after 9 s in the clinch or 12 s on the floor and acts on `refView().separate / standUp` with a movement of its own (`refereeBreak`: 0.7 s standing, 1.4 s from the floor, ends 1.6 m apart); nobody can strike or grapple in it. A standing clinch is broken after 32 s in open space or 48 s on the fence even when strikes are landing (`grapple.clinchT`).

## Judging
Three judges, 10-point must, `judges.ts`. Effective striking and grappling first: damage, knockdowns, time the opponent spent hurt, takedowns, submission danger, a little for volume and control. Only if that is level: aggression. Only then: control. Each judge weighs damage, volume and grappling a little differently and has a seeded error that shrinks as a round gets clearer. 10-8 needs dominance and impact; 10-7 needs two knockdowns and a beating. 10-10 only if nothing happened.
