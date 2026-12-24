# Arena, light, camera and sound

Owner: Arena (phase 4). Code: `src/render/gfx` except the men, `src/audio`, `src/sim/night`. People and props: `tools/assets/people.py`.

## Night: what the building remembers (`src/sim/night`)
Every mark on the canvas, how excited the crowd is, how wet the men are. Cosmetic, so not in `MatchState`, but worked out like the fight: a pure function of confirmed ticks and the match seed. The server keeps one and sends it to a player who comes back (`encode`, `load`). A drop needs about half a second to fall, so a mark carries the tick it lands on, never less than 24 after its cause: it is confirmed by then and appears on the same tick on both screens. Marks are never taken away; at the limit (1,800) they stop.

| Mark | From |
|---|---|
| Drip | an open wound (`flow`), falls from the head as the simulation has it, further ahead when he moves |
| Spray, Drip | a clean or partial head shot on a man who bleeds: a fan along the blow |
| Pool | a bleeding man whose head lies on the canvas; grows while he stays |
| Smear | back, hips, head, knees passing over wet blood; carried on until it is used up |
| Print | bare feet that stood in it, fading over the next steps |
| Sweat | where a wet man has lain |
| Crease | knockdowns and slams |

Feet in `Night` are placed from the stance, not from the drawn feet, so a print can be a few centimetres beside the drawn sole.

## Files
| | |
|---|---|
| `arena.ts` | puts it together; the lamps; quality |
| `cage.ts` | canvas, apron, padding, gates, chain link (worked out per pixel, so it neither shimmers nor thickens), flex from blows and from bodies that lean |
| `stains.ts` | paints the marks into one map of the floor, taking the larger value per channel, so order cannot matter; `Shade`: contact shade and the soft shadows of four more lamps, from the bodies' capsules, one draw |
| `hall.ts` | seats, tiers, ribbon, screens, ramp, crew, crowd. Drawn first into a smaller picture, blurred by a round aperture, laid behind the cage |
| `people.ts` | unpacks the people; draws the crowd's cards (12 people, 4 states, front and back) when loading |
| `boards.ts` | everything the boards show; the clock is put together in the shader, so nothing is uploaded in a fight |
| `corners.ts` | stools, buckets, coach, cutman and second between rounds |
| `drops.ts` | what is in the air for half a second |
| `grade.ts` | the tone curve, applied inside each material (no pass of its own, multisampling kept); corners of the lens and grain |
| `camera.ts` | the broadcast camera of phase 3 (`SAFE_AREA` unchanged) and `script()`: the running order outside the rounds, a function of `phaseT` alone |

## Light
One key from straight above, fixed in the world, with the only shadow map; its pool fades toward the fence, because the lamps hang over the middle. A front light well to one side models the bodies, a weak one stands opposite, and two strong ones from behind (cool on the left, warm on the right) draw the outline; these four turn with the camera, because of a ring of lamps those are the ones that count from any side. What the canvas throws back is worked out per point in skin and cloth (`GLOW` in `skinMaterial.ts`): strongest on undersides close to the floor. The canvas itself is a middle grey, so that the men are the brightest thing in the picture. `grade.ts`: a straight middle and a soft shoulder, so that light skin keeps its shape and dark skin its brightness.

## Skin, sweat and flesh (24 December 2026)
- Anatomy: `tools/assets/muscles.py` lays each belly on the man's own skin from origin to insertion; `skins.py` bakes it into his relief (`_n`: slopes, and how deep a point lies between two bellies), `creator.py` into the layers of made fighters. No extra texture is read for it. How far it stands out follows what he is doing (`FighterMesh.strain`).
- Highlights are broken up at three sizes: oil in patches (`sheen()`, baked into `_m`), one coarse and two fine reads of the pore tile. Sweat adds beads and tracks that run down with the fight's clock.
- `FighterMesh.shake`: the wave a blow sends through cheek, belly or thigh. A function of `react` alone. `Face` takes blinks, glances and the shaken jaw from the clock and `react` too, so both screens show the same.
- `folds.ts`: folds of loose cloth, one tile made in the browser; on the referee all of them, on shorts as the leg pulls.
- Rebake: `HEADKICKED_TMP=<own dir> python3 tools/assets/bodies.py`, then `skins.py`, `kit.py`, `prints.mjs` (see its header), and `creator.py kit hair skin masks` in a copy of that dir.

## Running order
Introductions: roof to cage (1.7 s), blue; the crowd (1.1 s), red; wide for the walk; close on the gloves. Break (order in `BREAK_ORDER`, `camera.ts`): the house from above while they walk, own corner, the other corner, own corner close, crowd (they stand up and the stools go), the other man on his feet, own man on his feet, the referee asking both; then the fight's camera, which stays. Stoppage: 2 s live and closing in, two takes of the finish (0.6 and 0.28 speed), the winner. Decision: the three men from the front, then in on the raised hand.

## Quality
| | low | medium | high |
|---|---|---|---|
| hall picture, lines at most (never over three quarters of the picture) | 360 | 540 | 720 |
| aperture samples | 12 | 22 | 32 |
| crowd | 45% | 85% | 100% |
| stain map | 1024 | 2048 | 2048 |
| soft shadows of other lamps, beams | no | yes | yes |

## Sound (`src/audio`)
`dsp.ts` (filters, struck things, voices, the hall's response), `bank.ts` (24 sounds, 1 to 12 takes each), `house.ts` (murmur, buzz, applause, roars, oohs, boos, chants, whistles, music), `soundWorker.ts` (makes them off the page's thread), `mix.ts` (when, how loud, where, how far away), `index.ts` (the public API). No files are downloaded and no words are spoken. The crowd follows `Night`, so both players hear it do the same; blows follow this screen's events. Your corner is on the left, his on the right, like the men.

Tools: `npx tsx tools/audio-check/bank.ts` measures every sound; `tools/browser-lock.sh node tools/film/run.mjs` films any stretch of any CPU fight with its sound (`--sound only` for the sound and its loudness).
