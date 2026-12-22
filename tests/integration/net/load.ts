/**
 * How many fights fit on one core? Real server process, real WebSockets, scripted players that send inputs and
 * acknowledge ticks but do not simulate.  npx tsx tests/integration/net/load.ts [fights...]
 * A free host: CPU=0.1 (share of one core, needs root and cgroup v1) MB=512 DIST=folder VISITORS=1 (people loading the whole game meanwhile). RTC=1 plays over WebRTC.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import type { DataChannel, PeerConnection } from 'node-datachannel';
import { WebSocket } from 'ws';
import { simFingerprint } from '../../../src/net/authority';
import { ByteReader, ByteWriter } from '../../../src/net/bytes';
import { PROTOCOL, Pkt, RTT_UNKNOWN, TICK_MS, decodeTicks, encodeInput, encodePing, type S2C } from '../../../src/net/protocol';
import { fuzzer } from './bots';

const PORT = 5142, sizes = process.argv.slice(2).map(Number);
const sim = simFingerprint(), sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
let gaps: number[] = [];
const lib = process.env.RTC === '1' ? await import('node-datachannel') : null;

class Bot {
  ws: WebSocket; code = ''; tag = -1; epoch = 0; ack = 0; clock = 0; at = 0; sent = 0; w = new ByteWriter(); play = fuzzer(Math.random() * 1e6 | 0); stage = '';
  private pc: PeerConnection | null = null; private dc: DataChannel | null = null; private dcAt = 0; viaRtc = 0; private probeAt = 0;
  history: { b: number; mx: number; mz: number }[] = []; private heard = 0;
  constructor(ip: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { 'x-forwarded-for': ip } });
    this.ws.on('open', () => this.say({ k: 'hello', v: PROTOCOL, sim }));
    this.ws.on('message', (d: Buffer, bin: boolean) => {
      if (!bin) { const m = JSON.parse(d.toString()) as S2C; if (m.k === 'error') { console.log(`refused: ${m.code}. Was the server built from this source?`); process.exit(1); } if (m.k === 'view') { this.code = m.view.code; this.stage = m.view.stage; } else if (m.k === 'hello' && lib) this.say({ k: 'rtc-want' }); else if (m.k === 'rtc-offer') this.answer(m.sdp); else if (m.k === 'rtc-ice') this.pc?.addRemoteCandidate(m.candidate, m.mid); else if (m.k === 'match') { this.tag = m.tag; this.ack = 0; this.sent = 0; this.history = []; } return; }
      this.read(new Uint8Array(d));
    });
  }
  private answer(sdp: string): void {
    const pc = this.pc = new lib!.PeerConnection('bot', { iceServers: [] });
    pc.onLocalDescription((s, t) => { if (t === 'answer') this.say({ k: 'rtc-answer', sdp: s }); }); pc.onLocalCandidate((candidate, mid) => this.say({ k: 'rtc-ice', candidate, mid }));
    pc.onDataChannel((dc) => { this.dc = dc; dc.onMessage((d) => { if (typeof d === 'string') return; this.dcAt = performance.now(); this.viaRtc++; this.read(new Uint8Array(d as ArrayBuffer)); }); });
    pc.setRemoteDescription(sdp, 'offer');
  }
  private read(d: Uint8Array): void {
      const r = new ByteReader(d); if (r.u8() !== Pkt.Ticks) return;
      const p = decodeTicks(r), now = performance.now();
      if (this.heard && !p.loading && !p.paused) gaps.push(now - this.heard); this.heard = now;
      if (p.epoch !== this.epoch) { this.epoch = p.epoch; this.sent = p.base; } this.ack = Math.max(this.ack, p.tick); this.clock = p.paused || p.loading ? -1 : p.clock; this.at = now;
  }
  say(m: unknown): void { this.ws.send(JSON.stringify(m)); }
  tick(): void {
    if (this.dc?.isOpen() && performance.now() - this.probeAt > 100) { this.probeAt = performance.now(); this.dc.sendMessageBinary(encodePing(this.w, 0, RTT_UNKNOWN)); }
    if (this.tag < 0 || this.ws.readyState !== 1) return;
    const now = performance.now(), target = this.clock < 0 ? this.sent : Math.floor(this.clock + (now - this.at) / TICK_MS + 2.5);
    while (this.sent < target) { this.sent++; this.history[this.sent % 64] = this.play(); }
    const first = Math.max(this.ack, this.sent - 30) + 1, frames = []; for (let t = first; t <= this.sent; t++) frames.push(this.history[t % 64] ?? { b: 0, mx: 0, mz: 0 });
    const packet = encodeInput(this.w, { tag: this.tag, epoch: this.epoch, time: now & 0xffff, ack: this.ack, rtt: 1, ready: true, first, frames });
    if (this.dc?.isOpen() && now - this.dcAt < 150) this.dc.sendMessageBinary(packet); else this.ws.send(packet);
  }
}
const DIST = process.env.DIST ?? 'dist', CPU = Number(process.env.CPU ?? 0), MB = Number(process.env.MB ?? 0), VISITORS = Number(process.env.VISITORS ?? 0);
const groups: string[] = [];
const group = (kind: string, file: string, value: number): void => { const d = `/sys/fs/cgroup/${kind}/headkicked-load`; if (!existsSync(d)) mkdirSync(d); writeFileSync(`${d}/${file}`, String(value)); groups.push(d); };
if (CPU) group('cpu', 'cpu.cfs_quota_us', Math.round(CPU * 100000));
if (MB) group('memory', 'memory.limit_in_bytes', MB * 1048576);
const born = performance.now();
const srv = spawn('sh', ['-c', `${groups.map((g) => `echo $$ > ${g}/cgroup.procs; `).join('')}exec "$0" "$1"`, process.execPath, join(DIST, 'server/index.js')], { env: { ...process.env, PORT: String(PORT), TRUST_PROXY: '1', HEADKICKED_STUN: '', HEADKICKED_RTC: process.env.RTC ?? '0' }, stdio: ['ignore', 'ignore', 'inherit'] });
process.on('exit', () => { srv.kill('SIGKILL'); });
srv.on('exit', (c, s) => { console.log(`the server stopped: ${c ?? s}`); process.exit(1); });
while (!(await fetch(`http://127.0.0.1:${PORT}/healthz`).then((r) => r.ok, () => false))) await sleep(50);
console.log(`Server answers ${((performance.now() - born) / 1000).toFixed(1)} s after being started${CPU ? `, with ${CPU} of a core` : ''}.`);
/** The files a browser fetches, compressed as it asks for them, over six connections. */
const files = (function walk(d: string): string[] { return readdirSync(join(DIST, 'client', d)).flatMap((f) => (statSync(join(DIST, 'client', d, f)).isDirectory() ? walk(`${d}/${f}`) : /\.(br|gz)$/.test(f) ? [] : [`${d}/${f}`])); })('');
async function visit(): Promise<{ s: number; kb: number }> {
  const t = performance.now(), agent = new http.Agent({ keepAlive: true, maxSockets: 6 }); let bytes = 0;
  await Promise.all(files.map((f) => new Promise<void>((ok, bad) => { http.get({ port: PORT, host: '127.0.0.1', path: f, agent, headers: { 'accept-encoding': 'gzip, br' } }, (r) => { r.on('data', (d: Buffer) => { bytes += d.length; }); r.on('end', ok); }).on('error', bad); })));
  agent.destroy(); return { s: (performance.now() - t) / 1000, kb: bytes / 1000 };
}
{ const v = await visit(); console.log(`First visitor has everything after ${v.s.toFixed(1)} s (${v.kb.toFixed(0)} kB).`); }
const cpu = (): number => { const f = readFileSync(`/proc/${srv.pid}/stat`, 'utf8').split(' '); return (Number(f[13]) + Number(f[14])) * 10; };
const rss = (): number => Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${srv.pid}/status`, 'utf8'))![1]) / 1024;
const bots: Bot[] = []; const loop = setInterval(() => { for (const b of bots) b.tick(); }, TICK_MS);
console.log('| fights | server CPU (one core = 100%) | per fight | memory | packet spacing p50 / p99 / max |\n|---|---|---|---|---|');
for (const n of sizes.length ? sizes : [1, 10, 40]) {
  while (bots.length < n * 2) {
    const i = bots.length, a = new Bot(`10.1.${i >> 8}.${i & 255}`), b = new Bot(`10.2.${i >> 8}.${i & 255}`); while (a.ws.readyState !== 1 || b.ws.readyState !== 1) await sleep(10);
    await sleep(40);
    a.say({ k: 'create', name: 'A' }); while (!a.code) await sleep(5); b.say({ k: 'join', code: a.code, name: 'B' }); while (b.stage !== 'select') await sleep(5);
    a.say({ k: 'configure', rounds: 5, roundSeconds: 300 }); await sleep(300); // changing the rules takes back both players' ready
    for (const x of [a, b]) { x.say({ k: 'pick', fighter: 1 }); x.say({ k: 'ready', on: true }); } while ([a, b].some((x) => x.stage !== 'confirm')) await sleep(5);
    for (const x of [a, b]) x.say({ k: 'ready', on: true }); bots.push(a, b);
  }
  await sleep(22000); gaps = []; const c = cpu(), t = performance.now(), guests = Promise.all(Array.from({ length: VISITORS }, visit)); await sleep(10000); // walkouts take 16.5 s
  const used = (100 * (cpu() - c)) / (performance.now() - t); gaps.sort((x, y) => x - y);
  console.log(`| ${n} | ${used.toFixed(1)}% | ${(used / n).toFixed(2)}% | ${rss().toFixed(0)} MB | ${gaps[gaps.length >> 1].toFixed(1)} / ${gaps[Math.floor(gaps.length * 0.99)].toFixed(1)} / ${gaps.at(-1)!.toFixed(1)} ms |`);
  if (lib) console.log(`  over WebRTC: ${bots.filter((b) => b.viaRtc > 300).length} of ${bots.length} players`);
  if (VISITORS) console.log(`  with ${VISITORS} visitors loading: ${(await guests).map((v) => `${v.s.toFixed(1)} s`).join(', ')}`);
}
clearInterval(loop); for (const b of bots) b.ws.terminate(); srv.removeAllListeners('exit'); srv.once('exit', () => { for (const g of groups) try { rmdirSync(g); } catch { /* still emptying */ } process.exit(0); }); srv.kill();
