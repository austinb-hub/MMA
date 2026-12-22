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

## Measured (21 Dec, level 2 against level 2, `npx tsx tools/balance.ts --ai --n=12`, 144 fights a division)
| | Lightweight | Heavyweight |
|---|---|---|
| Time grappling | 38% | 44% |
| Landed per fighter-minute, accuracy | 7.4, 50% | 6.3, 55% |
| Finishes (KO or TKO, submission) | 60%, 17% | 21%, 33% |
| Win rates | Quintanal 74, Varnhagen 56, Achterberg 36, Valadão 31 | Rawhiti-Cole 69, Kobakhia 69, Vaskelis 36, Obiora-Lund 21 |

Same body on both sides, three 3-minute rounds: champion beats sparring 47 of 48 and contender 29 of 48; contender beats regional 36 of 48; regional beats sparring 40 of 48.

Known gaps: Obiora-Lund, Valadão, Vaskelis and Achterberg win too rarely and Quintanal, Rawhiti-Cole and Kobakhia too often against the goal of 38 to 62% each; output is still above the goal of 3 to 6 landed a minute at lightweight; checks, parries and catches together are about 2 to 3% of contacts.
