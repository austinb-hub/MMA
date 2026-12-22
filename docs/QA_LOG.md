# QA log

| Area | Problem | Cause | Fix | Verified by |
|---|---|---|---|---|
- Animation (found by qa-grappling): hands bent 57 degrees off their goal. A comment in `wristLimit` had commented out the swing measurement and limit. Fixed in 936643f. Typecheck and 18 animation and pose tests pass; strike audit over 8 fighters: weapon error max 11.4 to 9.6 cm. Side effect, still open: goals the bug was hiding now flip the arm in some spins, hooks and elbows (arm turn in one tick, median 32 to 37 degrees, p90 57 to 63).
