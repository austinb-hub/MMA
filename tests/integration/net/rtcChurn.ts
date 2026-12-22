/**
 * Does the native WebRTC module survive people coming and going? Real server process, real peers that connect over UDP and leave
 * in every untidy way, then a shutdown with some still connected.  npx tsx tests/integration/net/rtcChurn.ts [rounds] [peers]
 */
import { spawn } from 'node:child_process';
import { PeerConnection } from 'node-datachannel';
import { WebSocket } from 'ws';
import { simFingerprint } from '../../../src/net/authority';
import { PROTOCOL, type S2C } from '../../../src/net/protocol';
const rounds = Number(process.argv[2] ?? 20), peers = Number(process.argv[3] ?? 12), PORT = 5145, sim = simFingerprint(), sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const codes: Record<string, number> = {}; let churned = 0, opened = 0, died = 0;
for (let r = 0; r < rounds; r++) {
  const srv = spawn(process.execPath, [`${process.env.DIST ?? 'dist'}/server/index.js`], { env: { ...process.env, PORT: String(PORT), HEADKICKED_SERVER_PORT: String(PORT), HEADKICKED_STUN: '', TRUST_PROXY: '1' }, stdio: ['ignore', 'ignore', 'inherit'] });
  let stopping = false; const gone = new Promise<string>((ok) => srv.once('exit', (c, s) => { if (!stopping) died++; ok(String(s ?? c)); }));
  while (srv.exitCode === null && !(await fetch(`http://127.0.0.1:${PORT}/healthz`).then((x) => x.ok, () => false))) await sleep(50);
  const all = Array.from({ length: peers }, (_, i) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { 'x-forwarded-for': `9.${r}.0.${i}` } }), p = { ws, pc: null as PeerConnection | null };
    const say = (m: unknown): void => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
    ws.on('open', () => say({ k: 'hello', v: PROTOCOL, sim })); ws.on('error', () => {});
    ws.on('message', (d: Buffer, bin: boolean) => {
      if (bin) return; const m = JSON.parse(d.toString()) as S2C;
      if (m.k === 'hello') { say({ k: 'create', name: 'x' }); say({ k: 'rtc-want' }); }
      else if (m.k === 'rtc-offer') { p.pc?.close(); const pc = p.pc = new PeerConnection('peer', { iceServers: [] }); pc.onLocalDescription((sdp, t) => { if (t === 'answer') say({ k: 'rtc-answer', sdp }); }); pc.onLocalCandidate((candidate, mid) => say({ k: 'rtc-ice', candidate, mid })); pc.onDataChannel((dc) => { opened++; const id = setInterval(() => { try { if (dc.isOpen()) dc.sendMessageBinary(new Uint8Array([3, 0, 0, 255, 255])); else clearInterval(id); } catch { clearInterval(id); } }, 20); }); pc.setRemoteDescription(m.sdp, 'offer'); }
      else if (m.k === 'rtc-ice') try { p.pc?.addRemoteCandidate(m.candidate, m.mid); } catch { /* late */ }
    });
    return p;
  });
  await sleep(700);
  // A third drop the socket, a third the peer connection, some ask again half-way; the rest are there when the server stops.
  all.forEach((p, i) => { if (i % 4 === 0) p.ws.terminate(); else if (i % 4 === 1) p.pc?.close(); else if (i % 4 === 2 && p.ws.readyState === 1) { p.ws.send('{"k":"rtc-want"}'); if (i % 8 === 2) setTimeout(() => p.ws.terminate(), 5); } churned++; });
  await sleep(500); stopping = true; srv.kill('SIGTERM'); const how = await gone; codes[how] = (codes[how] ?? 0) + 1;
  for (const p of all) { p.ws.terminate(); try { p.pc?.close(); } catch { /* closed */ } }
}
console.log(`${rounds} servers, ${churned} peers, ${opened} channels opened; died while running: ${died}; ended with ${JSON.stringify(codes)}`);
process.exit(died || Object.keys(codes).some((c) => c !== '0') ? 1 : 0);
