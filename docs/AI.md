# CPU opponent

Owner: Agent 5. Code: `src/sim/ai`. `createCpu(who, level, seed).think(state)` returns an `InputFrame`. It never writes state and has no access a player lacks, except that it reads the numbers a player reads from the picture. Same state history and seed, same inputs.

- **Late eyes** (`senses.ts`): everything about the opponent comes from a snapshot 12 to 22 ticks old (200 to 370 ms, by level). It feels its own body immediately. So a jab (9 ticks) is mostly beyond reacting to, and is met by habit: guard up in range, or covering for the cross after seeing the jab start.
- **Standing** (`standing.ts`, `combos.ts`): a home distance and rhythm from `StyleDef`, combinations weighted by style, attributes and range, a signature list for the eight known men and one put together from the style of anybody else (`SCHOOLS`), counters, feints (a pulled strike or a hard step), swarming a hurt opponent, retreating when hurt, cutting off the cage, leaving the fence sideways, pacing by fatigue and the clock.
- **Grappling** (`ground.ts`): options come only from `availableMoves()`. Each is valued by where it leads and what that leads to in turn (three steps, worked out once per fighter), the odds, the cost and the risk. He moves on from a pin that is being framed off, grows restless the longer nothing changes, takes a good chance even when tired, and avoids repeating his last seven choices.
- **Submissions**: about one attempt a fight, spaced by `subBias`. Steers the grip away from where the defence was seen, squeezes when it is set. Defending, it needs time to notice that the grip has moved (by level), points at it roughly, and explodes only when sure of the cover. A scripted person who answers late finishes 68, 39, 5 and 2% of attempts at levels 0 to 3 with an average fighter, 95, 77, 22 and 6% with the best attacker on the worst defender (before phase 3: 3, 0, 0, 0% and 68, 25, 6, 0%).

| Level | Delay | Learns | Character |
|---|---|---|---|
| Sparring | 24 ticks | hardly (0.12) | Covers up when hit, mostly light strikes, never swarms |
| Regional | 23 | 0.3 | Two-strike combinations, basic plan |
| Contender | 16 | 0.85 | Three-strike combinations; reads damage, the clock and stance |
| Champion | 11 | 1 | Four-strike combinations. Stronger mostly because it reads you, not because it hits more |

Stairs between the levels (24 December 2026, `wins.ts --habit forward,mixer --hand normal,good --n 80`, 320 fights a level, +-3): a scripted person wins 99, 54, 38 and 19% from sparring to champion; before 95, 41, 29 and 19%. Sparring itself was not touched. Measured before the last trims of Achterberg and the four middleweights.

Nothing looks at a weight class or a roster index: reach, mass, attributes and style come from the `FighterDef` (tested with a 2.25 m reach, a 1.60 m man of 125 kg, a pure grappler and a pure kicker, on both sides).

## Learning the other man (`model.ts`)
Built only from the late `Sight`s and from what its own body feels (did my strike land, did he fall).
- **What he throws**, by kind (14 kinds, sorted by what stops them): as an opener, after each other kind with its timing, after being hit, after a miss, at the fence, when tired, right after the bell. Also from how far, and how long he rests.
- **How he moves and defends**: way round, forward or back, hands high or low, ducking, backing up, pulled strikes, biting on feints; what has landed on him by kind.
- **On the floor**: which move he makes from top and from underneath, which submission.
- Every count is kept twice: one forgets within about five events, the other within about twenty-five. The first lets him change his game, the second is why the CPU is wrong for a while when he does. A minute in the corner makes it believe sooner.

| It expects | It does | What that costs it |
|---|---|---|
| Low kick | lifts the shin late in his startup, now and then before he has started | on one leg for about 26 ticks; anything off the same leg or behind a feint is open |
| A cross, an overhand, a hook | slip, parry, pull or duck at the measured moment, then hits back | walks into the other punch, into uppercuts and knees when wrong |
| The second of a combination | is ready for it by its usual timing | the slip or check happens even if nothing comes |
| The last of a combination | takes its turn at once | open if there is one more |
| Body work | hands low, stands further out | the head is open |
| A shot | hands low, sprawl on contact, now and then too early | open to uppercuts and knees |
| Somebody walking in | straight counters on the way in, off to the side with hands up, ties up or shoots if it is better at that | breath |
| A shell | body, legs, uppercuts, takedowns; works faster | |
| The same move on the floor | is already leaning into it | wrong guess: the wrong way for about 14 ticks |

**The price of expecting** is `fooled`: something that starts like the favourite (same leg, same side) is taken for it. The head kick of a man known for low kicks landed 40 to 48% in testing, that of a man who only throws head kicks about 11%. **It never gets to certainty**: `best` caps the right answer at 40, 65, 84 and 92% by level. Which defence stops what, and when it must begin, is measured by `tools/probe/answers.ts`.

**Attacks go where he is open** (`opening`): what has landed, where his hands are, which way he circles, whether he ducks or backs straight up.

**Hooks.** `cpu.remember()` gives everything learned as plain numbers (`{ v: 1, n: number[] }`, JSON). Give it back as the fourth argument, `createCpu(who, level, seed, learned)`: half of it counts. A wrong or old shape is ignored. `cpu.insight()` gives up to three `{ habit, sure, text }` for the person's own corner, best known first; above 0.5 it acts on it all the time. Both are pure.

### Why it did not learn before
The old `learn()` was there and made things worse. It moved the CPU to 1.0 m from a kicker, where he was always in range and stepping back was no longer possible. Switched off, low kicks landed on the champion 19% of the time from minute three on; switched on, 63%. The check had to begin 14 ticks before contact and was seldom still possible when he saw the kick. Slips were made before the punch had stopped following the head: 82 to 85% of punches at a slipping man landed.

### Measured (`tools/probe/habits.ts`, 23 Dec)
Scripted people, all 24 pairings twice, three rounds of two minutes. "Expert": 217 ms reactions, right defence most of the time. Landed: share of his strikes that got through in minute one, then from minute three. The error of a win rate from 48 fights is about 7 points. The old CPU was measured with the same people but other seeds.

| Expert who only ... | Regional: landed, wins (old) | Contender: landed, wins (old) | Champion: landed, wins (old) |
|---|---|---|---|
| **mixes sensibly** | 54 > 52, **88%** (79) | 38 > 41, **56%** (56) | 35 > 36, **43%** (39) |
| low kicks | 36 > 34, 56% (64) | 31 > 32, 4% (25) | 34 > 30, 4% (15) |
| overhands | 22 > 14, 4% | 22 > 18, 4% | 23 > 19, 6% |
| head kicks | 19 > 12, 4% | 13 > 11, 2% | 12 > 12, 8% |
| jab-cross | 45 > 44, 81% (83) | 36 > 34, 64% (58) | 34 > 29, 21% (51) |
| jab-cross-low kick | 51 > 39, 85% (90) | 36 > 31, 32% (63) | 31 > 26, 0% (42) |
| body shots of three kinds | 28 > 24, 69% (78) | 24 > 18, 36% (49) | 21 > 17, 25% (46) |
| walks in swinging | 53 > 60, 90% (94) | 31 > 52, 46% (79) | 28 > 48, 36% (76) |
| shells and counters | 44 > 40, 85% (82) | 35 > 31, 40% (56) | 31 > 30, 21% (38) |
| circles one way | 57 > 53, 94% | 41 > 37, 51% | 39 > 33, 32% |
| shoots | 26 > 22, 59% | 21 > 20, 22% | 18 > 14, 19% |

Low kicks checked by the contender: 36% in minute one, 43% later (old: 22 and 21%); the first four land 41%, later ones about 30%.
Changing at half time from the one-two to low kicks (96 fights): the first five land 54% and 57% (contender, champion), the next fifteen 37% and 33%; somebody who kicked low all along lands 32% and 29% in the same minutes. The other way round there is no such window, because the one-two is met with a high guard anyway.
On the floor, contender: the same sweep works 20%, then 7%; the same escape 67, then 41; the same pass 28, then 18; mixed ones stay within 10 points.

A normal person (350 ms, 65% three favourites, forgets to cover) wins 100, 72, 20 and 6% from sparring to champion (old: 94, 52, 8, 13, on other seeds and only eight pairings). Average length of those fights 5.5, 4.7, 3.6 and 3.3 of 6 minutes.
Ladder: regional beats sparring 83%, contender beats regional 84%, champion beats contender 69% (old 89, 80, 67; 64 fights each).

### Balance, contender against itself (600 fights a class, seeds 100 and 200, 25 each)
| | Before | Now |
|---|---|---|
| Achterberg, Quintanal, Varnhagen, Valadão | 58, 45, 50, 48 | 60, 42, 48, 52 |
| Obiora-Lund, Vaskelis, Rawhiti-Cole, Kobakhia | 52, 50, 52, 47 | 63, 55, 50, 34 |
| KO or TKO, light and heavy | 31%, 49% | 27%, 39% |

**Heavyweights are no longer even.** To be redone on the merged game. What moves what:
- `press`, the dash (`0.075 * ...explosiveness`): helps pressure and holding men (Kobakhia, Quintanal) against rangy ones.
- `myTurn` (`0.3 + 0.42 * counter`): higher hurts Quintanal and Kobakhia, helps counter fighters and kickers.
- `choose`, entries as a reply (`takedowns * 0.012`), and the cap in `worth` (1.6 for shots): wrestlers up, Quintanal down.
- `feet`, `+0.35` and `+0.55` outside a favourite's range: rangy men up, body punchers down.
- `ground.ts` `counter`, 0.6 and 0.7 on what it expects: higher hurts men with few moves (Kobakhia).
- `answers.ts` `sharp` (`0.2 + 1.05 * known`): the first number helps men with head movement (Obiora-Lund).
- Knockouts: `load` chances in `press`, `pace` and `punish`. How hard it is for somebody who mixes: `pace`, `punish`, `defend`. How hard for somebody who does not: `learn`, `best`. How much a change of plan pays: `fooled`.

Tests: `tests/unit/ai.test.ts`, `tests/unit/ai-learning.test.ts`. About 20 microseconds a tick, twice the old one.

## Pace, nights and the guard (23 December)
- **Pace** (`busy`): what he means to throw in a two-minute round, whatever the other man does. Measured against somebody who stands still, two-minute rounds: 44 to 47 strikes a round as played at regional and up, no round under 35. `tools/probe/pace.ts`, `ai-pace.test.ts`.
- **Heavy**: how often he puts everything into one and swarms.
- **Nights** (`NIGHT`): how sharp, busy and reckless he is is drawn once a fight from the seed. The same seed gives the same fight.
- **Guard**: he swarms a man whose guard is broken or battered, punches in flurries from on top, and (regional and up) steps out before his own guard goes. He covers less on his back once it is worn.

Won by scripted people, 23 December, final roster, 40 fights a cell unless noted (+-8):
| | Sparring | Regional | Contender | Champion |
|---|---|---|---|---|
| Ordinary hand, mixes | 80% | 40% | 24% | 15% |
| Expert hand, mixes | | | 46% | 33% (100 fights) |
| Expert, walks in swinging | | | 40% before combinations | 22% (200 fights) |
| Expert, one-two only | | | 8% | 3% |
| Expert, low kicks only | | | 0% | 0% |

## Measured before the learning (22 Dec, phase 3, level 2 against level 2)
`tools/probe/rates.ts`, fresh seeds, on the tree with grappling commit eccd60d and the final roster: 504 fights a division (lightweight seeds 51 to 53; heavyweight seeds 41, 42, 51). One set of 168 fights moves a fighter by up to 14 points, so never judge a change by one set.
| | Lightweight | Heavyweight |
|---|---|---|
| Finishes: KO or TKO, submission | 32%, 20% | 49%, 10% |
| Knockdowns a fight | 0.5 | 0.8 |
| Win rates | Achterberg 57, Varnhagen 52, Valadão 46, Quintanal 45 | Vaskelis 55, Kobakhia 54, Obiora-Lund 47, Rawhiti-Cole 44 |

Ladder (`duel.ts --ladder`, 64 fights a pair, before the last small roster and leg-damage changes): regional beats sparring 86%, contender beats regional 88%, champion beats contender 64%. A scripted newcomer (slow, one or two strikes at a time, 48 fights a level) wins 63% against sparring and 13 to 19% above it. No real person has tried any level.

Known gaps: see `docs/KNOWN_ISSUES.md`.
