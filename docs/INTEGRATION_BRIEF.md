# Integration brief (phase 2 input)
Consolidated from the five phase 1 reports. Remove entries as they are fixed; unresolved ones move to KNOWN_ISSUES.md.

## Balance and CPU
- Whole-fight win rates 21-74% (target 38-62%): Quintanal 74, Rawhiti-Cole 69, Kobakhia 69, Varnhagen 56, Achterberg 36, Vaskelis 36, Valadao 31, Obiora-Lund 21. Strikers win standing and lose on the floor or in the clinch. Tune CPU, attributes and ground damage together, not one at a time.
- Submissions 38% of heavyweight finishes (target 15-25%). Naked-shot takedowns 21-27% (target 30-50% overall, set-up shots counted).
- CPU champion vs contender only 29 of 48. Kobakhia champion lost 8 of 10 to his own sparring level by arriving tired: re-measure.
- Checks, parries and catches 2-3% of contacts. Combat's own bots and the CPU disagree strongly on striking-only matchups.
- A strike pressed during a burst step becomes its spinning or flying version, so players may throw spins by accident.

## Animation and picture
- Spinning backfist/elbow miss the target by up to 11 cm; Kobakhia's lead knee by 9 cm. Spinning strikes overlap own limbs, spinning elbow the opponent by up to 17 cm.
- Limb snaps up to 93 deg in one tick (Vaskelis spinning heel kick leg), 68 deg arm; half guard and kneebar changes up to 87 deg.
- Grapple transitions overlap bodies by up to 16-19 cm: half guard to side control, moves out of back control and rear suplex on tall pairs, underhook get-ups, north-south bridge. Mounted triangle set-up hand, americana from half guard with short arms, armbar from back mount has no transition of its own.
- KO falls contort in the first half second; not solved against winner or referee.
- Faces nearly expressionless; eyes stare from straight ahead. Raised arms make shoulders blocky. Hairline dot pattern close up; Obiora's cornrows merge into a cap at distance.
- HUD covers fighters' feet in some frames.
- Never checked: overhead camera, fence flex, whether gloves meet in the intro touch, high quality at broadcast distance.
- The strike regression test is loose (12 cm, 40 deg per tick): tighten once fixed.

## Product
- Forfeit, reload during a fight, and disconnect overlays never driven through the UI. Lessons 2-6 only proven by unit test.
- `?cpu`, `res`, `drawms` URL options work in production: gate them or prove they are harmless online.
- tests/e2e scripts need a server already running on the expected port: make them start and stop their own.
- The room can return to `select` at any time; the fight screen must accept that.
- Preview spacing constants are duplicated in src/ui/previewHost.ts and the renderer: make it one source.
- Sound measured but never heard; no real GPU, gamepad, Safari, Firefox or real-internet test has happened. Do not claim otherwise.
