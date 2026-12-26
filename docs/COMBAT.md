# Combat (Agent 1)

Code: `src/sim/combat`. Audio: `src/audio`. Harness: `tools/balance.ts`.

## STRIKE MAP

Four strike buttons, four modifiers, one idea each:

| Hold | Idea |
|---|---|
| `Body` | go to the body |
| `Mod` | bend the limb: hooks and elbows, teeps and knees |
| `Power` | commit: more damage, slower, dearer, worse when it misses |
| `Mod`+`Power` | spin, or leave your feet. On a controller both shoulder buttons. The second and third finger may be 4 ticks late (`LATE` in `fight.ts`) |
| `Burst` | the loaded hook, the front kick to the face |

**Distance picks the tool.** `Mod`+punch is a hook at arm's length and an elbow in the pocket. `Mod`+kick is a teep at range and a knee up close. The plain rear low kick becomes a calf kick from the outside.

| Hold | LeadPunch | RearPunch | LeadKick | RearKick |
|---|---|---|---|---|
| nothing | Jab | Cross | Inside low kick | Low kick (far: **Calf kick**) |
| `Mod` | Lead hook (close: **Lead elbow**) | Rear hook (close: **Rear elbow**) | Lead teep (close: **Lead knee**) | Rear teep (close: **Rear knee**) |
| `Body` | Body jab | Body cross | Lead body kick | Rear body kick |
| `Body`+`Mod` | Lead body hook | Rear body hook | as `Mod` | as `Mod` |
| `Power` | Lead uppercut | Overhand | Lead head kick | Rear head kick |
| `Power`+`Body` | Lead uppercut | Rear uppercut | loaded body kick | loaded body kick |
| `Power`+`Mod` | Spinning backfist (close: **Spinning elbow**) | Superman punch | Flying knee | Spinning heel kick |
| `Power`+`Body`+`Mod` | loaded body hook | loaded body hook | Flying knee | Spinning back kick |
| `Burst` | loaded lead hook | loaded rear hook | Front kick to the face (close: loaded lead knee) | Front kick to the face (close: loaded rear knee) |

- Plain punches thrown out of a **duck** are uppercuts.
- `Burst` has to be held when the strike button goes down. A strike thrown out of a dash that has already started is the plain strike, so stepping in behind a jab never turns into something else.
- Switch distances (centre to centre, average fighter, scaled by reach or leg length): elbow < 0.84 m, spinning elbow < 0.95 m, knee < 1.00 m, calf kick > 1.30 m.
- The table is data: `STRIKE_MAP` in `strikemap.ts`. UI, AI and tests read it; nobody copies it.

## DEFENCE MAP

| Input | Result |
|---|---|
| hold `Guard` | High guard. Stops straights and hooks, leaks uppercuts and front kicks, elbows cover some of the body, nothing for the legs |
| hold `Guard`+`Body` | Low guard. Stops body shots, leaves the head open |
| `Guard` pressed up to 7 ticks before a jab, cross or superman punch to the head lands | **Parry.** Attacker stuck and turned. Needs 34 ticks since the last press, so mashing never parries |
| `Guard`+`Body` pressed the same way against a body kick, teep or front kick to the body | **Catch.** Grappling takes over (`caughtKick`) |
| `Guard`+`LeadKick` or `RearKick` | **Shin check.** Up from tick 3 to 19. The kicker's shin takes the damage |
| `Head`+sideways | Slip |
| `Head`+back | Pull (short with the fence behind you) |
| `Head`+forward, or no direction | Duck. Under hooks and head kicks, into knees and uppercuts |
| `Head`+forward diagonal | Roll |
| `Disengage` during the first 60% of your own startup | Feint: the strike is pulled |
| `Burst`+direction | Dash, 10 driving ticks and 9 recovering. No direction: a feint on the spot (`action.dir = FEINT_DIR`) |
| `Disengage` while free | **Sprawl**: hips back, chest down, about half a second, the hips take longer the more tired he is. Against a shot it is all timing: see GRAPPLING.md, The timed sprawl. Open to knees and uppercuts |
| `SwitchStance` | About 18 ticks; the stance flips halfway |

Clinch entries while standing: `Grapple` ties up in close and shoots a double from range or with the stick forward; +`Body` double; +`Body`+`Mod` single; +`Mod` Thai clinch; `Sub` guillotine. Combat shows a 5-tick reach or level change, then calls `tryEnterGrapple`; `false` is a whiff.

Knocked down: hold `Guard` to cover, kick to upkick, move or `Disengage` to get up once `downT` is 0. The standing man punches down (`Body` body shot, `Mod` hammerfist), kicks the legs, or presses `Grapple` to follow.

## HOW A STRIKE WORKS

1. **Press.** Starts on the same tick if he is free, else it waits in a 13-tick buffer (pressing `Guard` afterwards cancels it). `Guard` itself works from 35 to 75% of a strike's recovery on, sooner after small strikes. Out of a strike's recovery it starts at the *flow point* if the two go together (below): 30% for the other hand, 36% into the opposite leg, about 60% otherwise. A chained strike starts 13% faster. During a strike two presses wait in line (`buffer`, `next`), so a one-two-three typed fast comes out as one.
2. **Startup.** The target point follows the opponent for 60% of startup, then locks with an aim error (accuracy, fatigue, blood and swelling in the eyes, being rocked). Leaving the line after the lock beats it.
3. **Active.** The weapon is swept along `weaponPath` against capsules for head, torso, shoulders, thighs and shins. Those follow `hx, hy, hz`. The capsules sit where the drawn body is (`trunkForward`, measured with `tools/probe/hitbox.ts`): on guard the trunk is 8 cm behind the middle of the stance, behind a blow it comes over it. What goes well into him always counts for something (`worth`), and `onCourse` tells the picture beforehand whether a blow is going to land. `tools/probe/reach.ts` lists for every strike from where it counts and from where it touches in the picture: the two must agree.
4. **Contact.** What counts is what it hits, not what it was thrown at: a head that has come down in front of a body kick, a teep, a knee or a low kick is what they hit, anywhere along the shin (`inTheWay`). Quality = how central x range falloff x repetition. Under 0.17 it is a miss. Multipliers: the speed at which they meet (below), counters (scaled by what the other man had committed), unseen angles beyond 66 degrees, ducking into something rising, fence behind.
5. **Defence.** Check, parry, catch, then arm coverage. The remainder goes to `applyStrike`.
6. **Miss.** Extra recovery, lost balance and carried rotation, all scaled by `commit`.

**How hard (`impact.ts`).** damage = what the strike is worth (table) x (speed at which they meet / its usual speed)² x quality x power, freshness and health of the man who throws x what his arms do not take.
- Usual speeds: punches 7 to 11 m/s, round kicks 12 to 16.5, turning kicks 18, knees 8 (`speedOf`). Hand and kick speed of the fighter move them by up to a tenth.
- Speed at which they meet: the strike's, plus how fast the part it hits is coming towards it (or getting away), plus half of what the thrower walks in with beyond a step. A duck counts with the speed of the whole movement until just after its end. Limits 0.6 and 1.6 times, so 0.36 to 2.6 times the damage.
- `bite`: the table is written for the part a strike usually goes to. On a head a shin meant for the ribs counts 1.8 times as much, and a head kick that finds the ribs that much less.
- Measured, 300 each: rear head kick on a man standing still: rocked 45%, down 35, out 19 (before: 13, 1, 0). Body kick into a head that ducks into it: every one of them hurts, more than half end on the canvas (before: none). On a high guard a head kick still rocks one in four and drops one in a hundred. In CPU fights the speed term is 1.0 on average, so ordinary punches do what they did.

`applyStrike` is the only place damage happens. Head impact is divided by chin, multiplied by trauma, stun and fatigue, spread by +-13%, and compared with five thresholds (`TUNE.buzz / rock / wobble / drop / ko`). Between `wobble` and `drop` the legs go but he stays up (`ActionKind.Stumble`), carried the way he was hit. A clean shot has a small chance to find the button (x1.6): 1.5 to 6.5% cold, up to about 25% on a well-timed counter.

Other consequences: legs lose mobility, kick power and balance, and at 1.0 the leg is gone; body shots drain both stamina pools, and a hard liver or solar shot folds him 10 to 24 ticks later; blocking damages arms and wears the guard (below); cuts bleed into the eyes; swelling follows bruising over minutes.

**The guard bar.** `guardWear` runs from 0 (full) to 1 (broken); constants in `GUARD`, `condition.ts`. Every blow the raised arms take adds wear by its weight, never more than 0.3 for one, more on a tired man, double underneath somebody on the floor, less with good `blocking`. Parries and slips add nothing. At 1 it breaks: event `guardBreak`, `guardOut` counts 58 to 74 ticks in which holding Guard does nothing and blows land clean, then it is back half full. It refills 45 ticks after the last blow: 0.3 a second with the arms down, 0.08 behind them, 0.03 covering on the floor. A one-two never breaks it. `tests/unit/guard-bar.test.ts`.

**A tired chin.** An empty tank adds up to about half to every blow on the head (`TUNE.tiredChin` 0.45 x `fatigueOf`). The five thresholds went up by about 4.5% at the same time, and the upper three by another 5% when kicks to the head became what they are, so that fights did not all get shorter.

**High kicks.** A round or turning kick at the head ends on forearm and glove, so a high guard takes nearly all of it (0.93 before skill, tiredness and wear; it used to count as something that comes from below, 0.55), it wears the guard little, and who has had it blocked stands on one leg for longer. It is the slowest thing in the book (27 and 31 ticks before `strikeTime`) and shows itself: he sinks, turns away and the arm swings back (`load`, `dip` in `strikeSpecs.ts`). The computer answers it more often than anything else (`high` in `SKILLS`), and remembers it for about half a minute (`kicked` in `standing.ts`): hands up, from further off, until somebody works on his body. `npx tsx tools/probe/headkick.ts`: walking up and doing nothing else won 58, 33, 29 and 33% against the four levels, now 13, 8, 4 and 4. Set up with the hands (`--mix 1`) one in four to one in ten still gets through, and two in three of those rock or drop him.

**Momentum (`weight.ts`).** Every blow has Newton seconds: weapon, technique, the thrower's mass (to the power 0.6), his power, how much is loaded. A cross of a 70 kg man carries about 26 to 30 Ns (measured: 2.9 kg at 9.1 m/s, Walilko et al. 2005), a body kick about 60 (estimate; no agreed figure exists), a teep about 90. It goes into whoever stops it, on the chin or on the gloves: a block takes 15% of the push and most of the damage. What it does to him is divided by his own mass, more when he is tired or off balance. `kx, kz` in the state is the part of his velocity that came from blows: he works it off with his legs in under a second, and his own walking is unaffected, so controls answer as before. Hooks and round kicks push to the side. The kicker gets 40% back, the puncher 25%. A miss carries a man on by what he had put into it, and after a power punch his head and shoulders are over his front knee for a third of a second (`stepPosture`). A man who is knocked down or out goes with the blow.
Nothing in it knows weight classes: mass comes from the `FighterDef`, any body from 57 to 120 kg.

Clinch: both push with their strength and their share of the weight of both; two bodies take time to get going and do not stop when the stick is let go (`driveFrame`). Who breaks away pushes himself off, the lighter one goes further. A takedown slides on for a hand or two (`slide`).

**Combinations (`comboBook.ts`, `chain.ts`).** One rule, no list (until 24 December 2026 there were 59 recipes, and people found them confusing):
- The other side every time: left, right, left, right, hand or foot. On top of that a kick of either leg goes behind any punch, and the lead hand may go twice once.
- Four strikes at most, five with a double. Whoever goes on pressing stands there for 54 ticks (`SPENT`).
- Plain buttons are enough: behind a strike of the rear side the lead hand comes round as a hook by itself (`inCombination` in `fight.ts`). Modifiers still choose.
- From the third strike on Commit is the special end. Four buttons times three (alone, with Aim low, with Technique) are the twelve `FINISHERS`; the table is `ENDINGS`. Each is thrown by the limb whose button it is.

`goesOn(seq, limb)` is the rule, `follow` asks it about a strike. `COMBO_BOOK` only gives names and what the CPU practises; nothing depends on being in it. Finishers belong to every fighter; the CPU picks by style (`specials` in `ai/combos.ts`), where it can remember three beats.
What breaks the rule costs him his rhythm: the strike before it comes all the way back, then `offbeat` (18 ticks) in which he can cover, move and grab but not strike; the line under the bars says why. Pressed in the last 7 ticks of the recovery it is simply a new attack. A press behind a miss waits 13 ticks and is forgotten. Blows at a man who is down are exempt.
On the screen (`strikePad` in `ui/hints.ts`) the four buttons keep their places and say what each gives now; white goes on, dim does not, gold is a special end.
Measured with scripts against the CPU (60 fights each, medium, won by the script, before and after): four buttons at random 40 to 5%, one-two hammered 32 to 50, jab hammered 73 to 55, a clean one-two-hook-kick with pauses 75 to 65, a combination with a special end 60 to 73. On hard no hammering wins more than 7%. Nobody who covers is held longer than 1 s (`helpless.ts --book`).

Anti-stunlock: `stagger` shortens each successive hit reaction, stumble and fold (by up to 88, 65 and 60%), and a man still reeling from one body shot is harder to fold with the next. Searched with `tools/probe/helpless.ts` (3,000 loops of one to three blows on men who cover, step out, dash, run or swing back, in the open and at the fence, up to the creator's most unequal bodies): nobody who covers or gets out is held longer than 0.8 s by somebody who tires, 1.0 s by somebody who never does, and there is no loop without a way out. Timed defence pays: after a slip, parry, check or catch the other man's next strike starts 20% faster and lands harder.

Anti-spam: `remember` keeps a man's two favourites (`repeatId/N`, `repeatId2/N2`). A count rises with each repeat (to 8 for a single favourite, to 3 when there are two), both fall with anything that is neither and by one every 9 seconds. So a one-two over and over is read as well as a low kick over and over, and three things in turn are not read at all. What it does is weighted by commitment (less quality, easier to cover, wider parry window), stamina escalation inside a combination, `evade` for head movement.

Twenty points of cardio make every action 7% cheaper and breath come back 5% faster (it was 16 and 13%: then cardio alone decided 27 of 100 fights). Stamina has a short pool (`stamina`) and a ceiling (`staminaMax`) that falls with everything spent, faster when already empty. `recoverBetweenRounds(s, who, seconds)` gives part of it back. At rest breath comes back from 10 to 90 in 12 s (`TUNE.regen`; until 24 December 2026 it took 37), walking in 14. Work takes away nearly all of it (`TUNE.work`, `effortOf`): striking and the 50 ticks behind a strike (`CATCH`, or hammering would pay), shooting, exploding, slipping without a pause, and everything while tied up or on the floor, which therefore costs what it did.

Division physics (`WEIGHT_CLASSES` in `src/data/roster.ts`) is the only place a weight class is special-cased: speed, power, costs, and how much more it takes to hurt and turn a bigger man. How far a blow moves somebody follows from his mass, not from his class. The referee's patience is `WORRY` in `src/sim/match`.

What damage takes away: arms slow punches and open the guard; the back leg takes power from punches and kicks; body damage slows recovery of breath and makes everything dearer; head trauma makes the next clean shot worse, slows head movement and shortens the parry window; a swollen eye leaves that side less covered. An empty tank (under 12%) costs far more than a tired one. Measure with `tools/probe/hurt.ts`.

Marks (`bruises`, `cuts`, `swelling`): a blocked blow marks the forearm, what leaks through marks what is behind it, straights mark where they strayed to, hooks the side they came round, a checked kick the kicker's shin. Bruises build ever more slowly, so they do not saturate.

## API (`src/sim/combat`)

`stepCombat`, `createFighterState`, `applyStrike`, `StrikeOutcome`, `StrikeOpts`, `spendStamina`, `stepCondition`, `recoverBetweenRounds`, `resolveStrikeTiming`, `knockDown`, `clearAction`, `strikePoint`, `strikeFor`, `mapStrike`, `STRIKES`, `STRIKE_MAP`, `STANDING_STRIKES`, `neutralHeadY`, `neutralHeadForward`, `rangeScale`, `fatigueOf`, `mobility`, `vision`, `legDamage`, `legGone`, `fenceGap`, `TUNE`. `body.ts` also has `weaponPath`, `limbSide` for the renderer.

## TOOLS

- `tools/probe/rates.ts` win rates on every core, `--try 'id.field:value,...;...'` compares roster changes. `duel.ts` adversarial players (`exploits.ts`) and `--ladder`. `matrix.ts` every strike by every fighter, range, movement, stance and defence, checked against anatomy. `damage.ts` condition round by round. `defence.ts` what men are doing when they are hit. `skills.ts` what each CPU skill is worth. Run them through `tools/heavy-lock.sh`.

- `npx tsx tools/balance.ts` striking only, scripted bots. `--ai` CPU v CPU, whole game. `--ai --standing` CPU with takedowns taped over. `--spam` degenerate strategies. `--n=`, `--level=`, `--pace=`, `--set=ko:3,rock:1.5`.
- `npx tsx tools/balance-lab.ts` every standing strike at fifteen distances.
- `tools/browser-lock.sh node tools/audio-check/run.mjs out.png` renders every sound offline, prints level, centroid and decay, draws spectrograms, then plays a live fight through `createAudio()`.
