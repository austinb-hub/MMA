# Working rules (all agents)

1. Read `docs/DIRECTIVE.md` (the product brief), `docs/ARCHITECTURE.md`, and everything in `src/shared` first.
2. Everyone works in this one checkout at the same time. **Edit only the folders you own.** Need a change elsewhere? If it is an additive change in `src/shared`, make it small, keep it backward compatible, and log it in `docs/CHANGES_SHARED.md`. Otherwise message the owner (SendMessage) or log a request there.
3. Commit early and often, only your own paths: `git add <your paths> && git commit -m "..." -- <your paths>`. Retry if the index is locked. Never `git add -A`, stash, reset, checkout, rebase, amend, switch branches or push. The lead pushes.
4. Publish your interfaces and data tables FIRST (types, tables, function signatures, even with simple bodies), commit, then deepen. Others are building on them right now.
5. `npx tsc --noEmit` may show other people's half-finished errors. Yours must be zero.
6. The machine has 2 cores and 7 GB. Headless browsers only through `tools/browser-lock.sh`, closed after each run; render the fewest frames that answer the question, at modest size. No watch processes left running. Kill only processes you started, by pid. Use your own port range: A1 5110s, A2 5120s, A3 5130s, A4 5140s, A5 5150s.
7. A feature is done when it has been exercised through `stepMatch`, the server, or the real page, not when it compiles. Look at your own screenshots critically. "Technically present" is a fail.
8. Do not ask the user anything. Decide, note it in your doc, move on.
9. Never write a claim in a doc or report that you did not verify. List what is weak or untested plainly: the integrator depends on honesty.
10. Third-party assets: only MakeHuman core assets (CC0) and the CMU mocap database (free use, credit in `docs/CREDITS.md`). No real fighters, promotions, brands or logos. No copying of AGPL source from the MakeHuman repo: assets only.
11. Comments say why, not what. No dead code, no TODO left without an entry in `docs/KNOWN_ISSUES.md`.

## Phase 3 (QA) additions
- Folder ownership is by QA area now: Combat QA `src/sim/combat`, `src/sim/ai`, `src/data`, `src/audio`; Grappling QA `src/sim/grapple`, `src/render/anim/grapple`; Animation QA the rest of `src/render`, `tools/assets`, `public/assets`; Multiplayer QA `src/net`, `src/server`, `src/shared`; Overall QA `src/sim/match`, `src/ui`, `src/app`, `src/input`, `tests/e2e`, docs index. A fix outside your area: tell the owner, or make it yourself if it is small and they agree.
- You find AND fix. For each problem: reproduce, fix the cause, prove the fix, add a regression test where practical, tell anyone affected.
- Never fix a number by loosening a test or hiding the symptom.
- `docs/QA_LOG.md`: one line per problem found (area, what, cause, fix commit, how verified). Append only.
- The full unit suite takes about four minutes on this machine and browsers are slower. Run targeted tests while iterating; run everything once before reporting.
- Balance is a shared resource: anyone changing sim numbers re-measures win rates with fresh seeds before committing.

- Full test runs, win-rate batches and network reports go through `tools/heavy-lock.sh` (one at a time: five in parallel ran the machine out of memory).

## Phase 4 (realism and detail) additions
- Requested by the user after phase 3: more detail and polish; realistic, smooth animation; both screens agreeing; detailed models; a realistic environment; damage that shows (bruising, swelling, cuts, blood on the mat). Realism and detail are the point of this phase. Breaking what works is the main risk: phase 3 ended with everything green (334 tests, all browser scripts).
- Ownership: Motion `src/render/anim` except `grapple`; Contact `src/render/anim/grapple`, `src/sim/grapple`; Fighters `tools/assets`, `public/assets`, `src/render/body`, and fighter mesh/skin/hair/cloth/damage code in `src/render/gfx`; Arena all other `src/render/gfx` (arena, canvas, crowd, lights, camera, referee presentation, grade) and `src/audio`; Sync `src/net`, `src/server`, `src/app`, `src/ui`, `src/input`, `src/shared`, hosting, README. Combat simulation, AI and roster are frozen: change them only to fix a real bug, and re-measure balance if you do.
- Cosmetics must agree on both screens: anything random or physical in the renderer (falls, blood, stains, swelling, crowd reactions to events) must come from confirmed state and a seed both sides share, never from Math.random, frame rate or wall clock.
- Performance budget on medium: at most 60 draw calls and 300,000 triangles in a standing fight, 12 MB total download, no mid-fight shader compiles, animation under 2 ms a frame for both fighters. Report before and after.
- Everything visual must work at low, medium and high, at broadcast distance first, close-up second.
- Judge in motion: render consecutive frames at 60 fps spacing, make contact sheets and short films, and compare with what real fight footage looks like.
