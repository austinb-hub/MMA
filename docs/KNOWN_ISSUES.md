# Known issues

## Networking (A4)
- Never tried over the real internet: all latency and loss is simulated, and browser tests ran on one machine. The Docker image was not built (no Docker daemon here), `render.yaml` and `fly.toml` were not deployed, and `npm run host` was tested with a stand-in for `cloudflared`, not a real tunnel.
- WebRTC through home routers (STUN) is untested. If it fails, play continues over the WebSocket, which stutters more under packet loss.
- Tested in Chromium only. Safari and Firefox run the same standard APIs but have not been opened.
- No TURN relay, no spectators, no matchmaking. A server restart ends every fight.
- Above about 150 ms round trip, fast strikes appear on the opponent's screen with little time left to react, and corrections of 15 to 40 cm become common (smoothed over about 0.1 s).
- A page that freezes for over 1.2 s pauses the fight as if the connection had dropped.
- WebRTC server load was not measured; the load figures are for WebSocket, up to 40 fights.
