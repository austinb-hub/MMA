# Shared contract changes

One line each: who, what, why.
- A4: `lobby.ts` optional `LobbyView.lastResult`, `LobbyClient.resumable()`. Results screen and rejoin after a page refresh.
- A4: `session.ts` optional `SessionStatus.phase`, `countdownSeconds`. Lets the HUD explain a frozen fight (loading, paused, resuming).
- A5: rule 10 exception, granted by the lead: the UI ships the Archivo typeface (SIL OFL 1.1, self-hosted in `src/ui/fonts`, licence alongside, credited in `docs/CREDITS.md`). Nothing else.
