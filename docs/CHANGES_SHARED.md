# Shared contract changes

One line each: who, what, why.
- A4: `lobby.ts` optional `LobbyView.lastResult`, `LobbyClient.resumable()`. Results screen and rejoin after a page refresh.
- A4: `session.ts` optional `SessionStatus.phase`, `countdownSeconds`. Lets the HUD explain a frozen fight (loading, paused, resuming).
- A5: rule 10 exception, granted by the lead: the UI ships the Archivo typeface (SIL OFL 1.1, self-hosted in `src/ui/fonts`, licence alongside, credited in `docs/CREDITS.md`). Nothing else.
- A1: `ActionKind.TieUp = 13` (reaching for a clinch before contact). `FighterState` gained combat bookkeeping: `yawV, guardWear, guardCd, evade, repeatId, repeatN, repeatT, stagger, crumpleT, crumple, downT`. Created in `createFighterState`.
- A2: `state.ts` GrappleState gains `edge, burst, hold, cd[2], cmd[2], cmdT[2], unanswered[2]`; SubState gains `still, cdA, cdD`. Contest bookkeeping that must roll back; `unanswered` is for the referee.
