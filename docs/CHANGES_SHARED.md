# Shared contract changes

One line each: who, what, why.
- A4: `lobby.ts` optional `LobbyView.lastResult`, `LobbyClient.resumable()`. Results screen and rejoin after a page refresh.
- A4: `session.ts` optional `SessionStatus.phase`, `countdownSeconds`. Lets the HUD explain a frozen fight (loading, paused, resuming).
