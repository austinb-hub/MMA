# CPU opponent

Owner: Agent 5. Code: `src/sim/ai`. `createCpu(who, level, seed).think(state)` returns an `InputFrame`. It never writes state and has no access a player lacks, except that it reads the numbers a player reads from the picture. Same state history and seed, same inputs.

- **Late eyes** (`senses.ts`): everything about the opponent comes from a snapshot 12 to 22 ticks old (200 to 370 ms, by level). It feels its own body immediately. So a jab (9 ticks) is mostly beyond reacting to, and is met by habit: guard up in range, or covering for the cross after seeing the jab start.
- **Standing** (`standing.ts`, `combos.ts`): a home distance and rhythm from `StyleDef`, combinations weighted by style, attributes and range, a signature list per fighter, counters, feints (a pulled strike or a hard step), swarming a hurt opponent, retreating when hurt, cutting off the cage, leaving the fence sideways, pacing by fatigue and the clock.
- **Grappling** (`ground.ts`): options come only from `availableMoves()`. Each is valued by where it leads (`EDGES`), how much this fighter likes that position, the odds, the cost and the risk.
- **Submissions**: steers the grip away from where the defence was seen, squeezes when it is set. Defending, it follows the grip as it was a moment ago and explodes when covering.

| Level | Delay | Character |
|---|---|---|
| Sparring | 22 ticks | Two-strike combinations, rarely punishes, guesses in grappling |
| Regional | 17 | Three-strike combinations, basic plan |
| Contender | 13 | Reads damage, the clock and stance; sets up shots |
| Champion | 12 | Four-strike combinations, parries, punishes almost every big miss |

Tests: `tests/unit/ai.test.ts`.

## Measured (22 Dec, after integration, level 2 against level 2)
`npx tsx tools/balance.ts --ai --n=12` (144 fights a division) for the table; win rates are the mean of four other seed sets of 192 fights each (`npx tsx tools/probe/tune.ts --wc=0 --iters=0 --n=16 --seed=5`, 9, 13, 17; heavyweight 5, 9, 13), because one set of this size moves a fighter by 8 points either way.
| | Lightweight | Heavyweight |
|---|---|---|
| Time grappling | 32% | 41% |
| Landed per fighter-minute, accuracy | 6.8, 49% | 6.2, 55% |
| Finishes: KO, TKO, submission | 16%, 15%, 20% | 24%, 26%, 13% |
| Knockdowns a fight | 1.7 | 1.6 |
| Win rates | Varnhagen 57, Achterberg 52, Valadão 47, Quintanal 45 | Kobakhia 56, Vaskelis 50, Rawhiti-Cole 47, Obiora-Lund 47 |

Before integration the win rates ran from 21 to 74, lightweights were knocked out cold in 58% of fights and the referee stopped 2%.

The ladder of levels (champion over contender and so on) was not measured again after the attribute changes; `tests/unit/ai.test.ts` still shows a champion beating a sparring partner with the same body.

Known gaps: knockdowns are about three times as frequent as in the sport; output is above 3 to 6 landed a minute; checks, parries and catches together are about 3% of contacts. The CPU never throws a spinning or flying strike, a lead head kick or a roll, never goes to north-south or knee on belly, and never uses the sweeps and guard changes listed by `npx tsx tools/probe/coverage.ts`. A player can do all of them.
