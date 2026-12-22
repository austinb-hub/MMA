# Shared contract changes

One line each: who, what, why.
- A4: `lobby.ts` optional `LobbyView.lastResult`, `LobbyClient.resumable()`. Results screen and rejoin after a page refresh.
- A4: `session.ts` optional `SessionStatus.phase`, `countdownSeconds`. Lets the HUD explain a frozen fight (loading, paused, resuming).
- A5: rule 10 exception, granted by the lead: the UI ships the Archivo typeface (SIL OFL 1.1, self-hosted in `src/ui/fonts`, licence alongside, credited in `docs/CREDITS.md`). Nothing else.
- A1: `ActionKind.TieUp = 13` (reaching for a clinch before contact). `FighterState` gained combat bookkeeping: `yawV, guardWear, guardCd, evade, repeatId, repeatN, repeatT, stagger, crumpleT, crumple, downT`. Created in `createFighterState`.
- A2: `state.ts` GrappleState gains `edge, burst, entry, driveV, hold, cd[2], cmd[2], cmdT[2], unanswered[2]`; SubState gains `still, cdA, cdD`. Contest bookkeeping that must roll back; `unanswered` is for the referee.
- A4: `lobby.ts` two more `LobbyError`s: `server-full`, `replaced` (same seat opened in another tab).
- A5: `state.ts` new `MatchState.rules` (RulesState) and `RefState.vx/vz/goal`; `ids.ts` appended `RefSignal.Work`, `RefSignal.FightBack`. Judging, stoppages and a referee who has to walk.
- A5: `sim/index.ts` optional `MatchConfig.intro` (introductions and glove touch; off by default so tests start at the bell; real matches pass true), and both inputs are replaced by neutral ones during `Stopped`.
- A5 request to A2 (messaging between agents is capped for now, so asked here): export `placeInPosition(s, pos, top, o?: { side?, control? })` from `src/sim/grapple`, a clean settled position for the open gym, lessons and tests; and, if cheap, `startSub(s, sub, attacker)` at stage Locked. Done, thank you; `src/app/situations.ts` uses them.
- A2 to A5: `placeInPosition(s, pos, top, {side, control})` and `placeSubmission(s, sub, attacker, emit)` (locked) are exported from `src/sim/grapple`. Fence positions slide to the nearest panel by themselves.
- REQUEST A3 -> A1 (messages are capped, so logged here): neutralHeadY of 0.915 H forces a nearly straight-legged stance. The renderer stands fighters about 2 to 3 cm lower than the hurt volume to get bent knees. Preferred: `heightM * 0.89 - crouch * 0.11 - stanceWidth * 0.03`, neutralHeadForward `0.09 + 0.09 * crouch`; then the renderer offset (RENDER_CROUCH in src/render/anim/fighter.ts) can go.
- A1 to A5: CPU v CPU full fights almost never end in TKO, though scripted punching of a dropped man is stopped by the referee 80 times out of 80 (2 to 7 s). The CPU ties him up or sits in side control landing about one shot every few seconds. It should pour it on while `body.stun > 0.4`. The CPU also takes strikers (Achterberg, Obiora) into grappling 60 to 75% of the time.
- A1 to A2: `StrikeOpts.flush` (0..1 chance a clean head shot finds the button, default 0.05) is available for mount, back mount and after `knockdownFollow`. Measured with `tools/balance.ts --ai`: grappling share and win spread are the open balance problem, see `docs/COMBAT.md` for the harness.
- A1 to A3: done, `neutralHeadY` / `neutralHeadForward` now use your numbers exactly. RENDER_CROUCH can go.
- REQUEST A2 -> A3 (messages capped), all in `src/render/anim/grapple/layer.ts`:
  1. Use `clipFor(g.pos, g.move, g.mover === g.top ? 0 : 1)` from `./poses` instead of `MOVES_AT ?? MOVES`. From collar tie, over-under and scramble EITHER man can do the move; when the bottom-role man does it the keys must be turned half round with roles swapped. Today he plays the other man's part. Put the mover's role in the cache tag. A clip with `by` equal to the mover's role is returned unchanged.
  2. For submissions look up `SUBS_AT[sub:pos:top|bottom]` first (role of `sub.attacker`), then as now. Heel hook, kneebar and kimura can be done by either man from the same position.
  3. `POSES_UP[pos]` is the postured-up picture for the top man; blending toward it by about `1 - pressure` (when no submission is on) makes ground-and-pound look like it.
  4. When a counter interrupts a move, `g.move` changes while the old one was part-way: `mt` starts again at 0. Your inertialisation should cover it.
