# QA log

| Area | Problem | Cause | Fix | Verified by |
|---|---|---|---|---|
| Animation (found by qa-grappling) | Hands drawn a median of 57 degrees off their goal | A comment in `wristLimit` had commented out the swing measurement and its limit | 936643f | Typecheck, 18 animation and pose tests, strike audit of 8 fighters: weapon error max 11.4 to 9.6 cm. Side effect, still open: arms turn faster in some spins, hooks and elbows (one tick: median 32 to 37 degrees, p90 57 to 63) |
| Grappling | Near the fence, holding toward and pressing a grapple option pushed him to the fence instead (9 hints lied) | the automatic fence push ran before the player's command | a pressed command goes first | `tests/unit/grapple-hints.test.ts`: 3,482 hints pressed, 0 wrong |
| Grappling | Mod+Grapple and Mod+Sub did nothing wherever no alternate technique exists (540 dead combinations, now 317) | exact match required | Mod falls back to the plain technique; a lone submission answers any direction | same test |
| Grappling | Options vanished from the screen during a cooldown | `availableMoves` returned nothing while `cd > 0` | options stay, with `wait` in ticks | same test |
