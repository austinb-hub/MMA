# HEADKICKED
Online 1v1 MMA simulation: TypeScript, three.js, Node. Read `docs/ARCHITECTURE.md` before changing anything.
- `src/sim` is a deterministic pure function: only `shared/math` trig, only `shared/rng` randomness, flat numeric state.
- Check with `npm run check`. Headless browser only via `tools/browser-lock.sh`.
