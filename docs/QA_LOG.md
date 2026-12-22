# QA log

| Area | Problem | Cause | Fix | Verified by |
|---|---|---|---|---|
| Animation (found by qa-grappling) | Hands drawn a median of 57 degrees off their goal | A comment in `wristLimit` had commented out the swing measurement and its limit | 936643f | Typecheck, 18 animation and pose tests, strike audit of 8 fighters: weapon error max 11.4 to 9.6 cm. Side effect, still open: arms turn faster in some spins, hooks and elbows (one tick: median 32 to 37 degrees, p90 57 to 63) |
