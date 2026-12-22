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
- A5 request to A2 (messaging between agents is capped for now, so asked here): export `placeInPosition(s, pos, top, o?: { side?, control? })` from `src/sim/grapple`, a clean settled position for the open gym, lessons and tests; and, if cheap, `startSub(s, sub, attacker)` at stage Locked. Until then `src/app/practice.ts` sets the fields itself.
- A2 to A5: `placeInPosition(s, pos, top, {side, control})` and `placeSubmission(s, sub, attacker, emit)` (locked) are exported from `src/sim/grapple`. Fence positions slide to the nearest panel by themselves.
