# CPU opponent

Owner: Agent 5. Code: `src/sim/ai`. `createCpu(who, level, seed).think(state)` returns an `InputFrame`. It never writes state and has no access a player lacks, except that it reads the numbers a player reads from the picture. Same state history and seed, same inputs.

- **Late eyes** (`senses.ts`): everything about the opponent comes from a snapshot 12 to 22 ticks old (200 to 370 ms, by level). It feels its own body immediately. So a jab (9 ticks) is mostly beyond reacting to, and is met by habit: guard up in range, or covering for the cross after seeing the jab start.
- **Standing** (`standing.ts`, `combos.ts`): a home distance and rhythm from `StyleDef`, combinations weighted by style, attributes and range, a signature list per fighter, counters, feints (a pulled strike or a hard step), swarming a hurt opponent, retreating when hurt, cutting off the cage, leaving the fence sideways, pacing by fatigue and the clock.
- **Grappling** (`ground.ts`): options come only from `availableMoves()`. Each is valued by where it leads and what that leads to in turn (three steps, worked out once per fighter), the odds, the cost and the risk. He moves on from a pin that is being framed off, grows restless the longer nothing changes, takes a good chance even when tired, and avoids repeating his last seven choices.
- **Submissions**: about one attempt a fight, spaced by `subBias`. Steers the grip away from where the defence was seen, squeezes when it is set. Defending, it needs time to notice that the grip has moved (by level), points at it roughly, and explodes only when sure of the cover. A scripted person who answers late finishes 68, 39, 5 and 2% of attempts at levels 0 to 3 with an average fighter, 95, 77, 22 and 6% with the best attacker on the worst defender (before phase 3: 3, 0, 0, 0% and 68, 25, 6, 0%).

| Level | Delay | Character |
|---|---|---|
| Sparring | 24 ticks | Covers up when hit, mostly light strikes, never swarms |
| Regional | 20 | Two-strike combinations, basic plan |
| Contender | 14 | Three-strike combinations; reads damage, the clock and stance; learns favourites |
| Champion | 12 | Four-strike combinations, parries, punishes every big miss it can reach |

All levels above sparring learn what the other man leans on (`learn`): they expect it, stand where it does not work, and lift a shin on a guess against a leg kicker. Crowded, they use elbows, uppercuts and knees, and when tired they tie up or get out.

Tests: `tests/unit/ai.test.ts`.

## Measured (22 Dec, phase 3, level 2 against level 2)
`tools/probe/rates.ts`, fresh seeds, on the tree with grappling commit eccd60d and the final roster: 504 fights a division (lightweight seeds 51 to 53; heavyweight seeds 41, 42, 51). One set of 168 fights moves a fighter by up to 14 points, so never judge a change by one set.
| | Lightweight | Heavyweight |
|---|---|---|
| Finishes: KO or TKO, submission | 32%, 20% | 49%, 10% |
| Knockdowns a fight | 0.5 | 0.8 |
| Win rates | Achterberg 57, Varnhagen 52, Valadão 46, Quintanal 45 | Vaskelis 55, Kobakhia 54, Obiora-Lund 47, Rawhiti-Cole 44 |

Ladder (`duel.ts --ladder`, 64 fights a pair, before the last small roster and leg-damage changes): regional beats sparring 86%, contender beats regional 88%, champion beats contender 64%. A scripted newcomer (slow, one or two strikes at a time, 48 fights a level) wins 63% against sparring and 13 to 19% above it. No real person has tried any level.

Known gaps: champion over contender is the narrowest step. Checks, parries and catches are still about 3% of contacts between CPUs. The CPU never uses the standing sprawl or switches stance by choice.
