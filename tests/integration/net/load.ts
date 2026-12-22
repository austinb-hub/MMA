/**
 * How many fights fit on one core? Real server process, real WebSockets, scripted players that send inputs and
 * acknowledge ticks but do not simulate.  npx tsx tests/integration/net/load.ts [fights...]
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { WebSocket } from 'ws';
import { simFingerprint } from '../../../src/net/authority';
import { ByteReader, ByteWriter } from '../../../src/net/bytes';
import { PROTOCOL, Pkt, TICK_MS, decodeTicks, encodeInput, type S2C } from '../../../src/net/protocol';
import { fuzzer } from './bots';

const PORT = 5142, sizes = process.argv.slice(2).map(Number);
const sim = simFingerprint(), sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
let gaps: number[] = [];

class Bot {
  ws: WebSocket; code = ''; tag = -1; epoch = 0; ack = 0; clock = 0; at = 0; sent = 0; w = new ByteWriter(); play = fuzzer(Math.random() * 1e6 | 0); stage = '';
  history: { b: number; mx: number; mz: number }[] = []; private heard = 0;
  constructor(ip: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { 'x-forwarded-for': ip } });
    this.ws.on('open', () => this.say({ k: 'hello', v: PROTOCOL, sim }));
    this.ws.on('message', (d: Buffer, bin: boolean) => {
      if (!bin) { const m = JSON.parse(d.toString()) as S2C; if (m.k === 'view') { this.code = m.view.code; this.stage = m.view.stage; } else if (m.k === 'match') { this.tag = m.tag; this.ack = 0; this.sent = 0; this.history = []; } return; }
      const r = new ByteReader(new Uint8Array(d)); if (r.u8() !== Pkt.Ticks) return;
      const p = decodeTicks(r), now = performance.now();
      if (this.heard && !p.loading && !p.paused) gaps.push(now - this.heard); this.heard = now;
      if (p.epoch !== this.epoch) { this.epoch = p.epoch; this.sent = p.base; } this.ack = Math.max(this.ack, p.tick); this.clock = p.paused || p.loading ? -1 : p.clock; this.at = now;
    });
  }
  say(m: unknown): void { this.ws.send(JSON.stringify(m)); }
  tick(): void {
    if (this.tag < 0 || this.ws.readyState !== 1) return;
    const now = performance.now(), target = this.clock < 0 ? this.sent : Math.floor(this.clock + (now - this.at) / TICK_MS + 2.5);
    while (this.sent < target) { this.sent++; this.history[this.sent % 64] = this.play(); }
    const first = Math.max(this.ack, this.sent - 30) + 1, frames = []; for (let t = first; t <= this.sent; t++) frames.push(this.history[t % 64] ?? { b: 0, mx: 0, mz: 0 });
    this.ws.send(encodeInput(this.w, { tag: this.tag, epoch: this.epoch, time: now & 0xffff, ack: this.ack, rtt: 1, ready: true, first, frames }));
  }
}
const srv = spawn(process.execPath, ['dist/server/index.js'], { env: { ...process.env, PORT: String(PORT), TRUST_PROXY: '1', CAGEWORK_RTC: '0' }, stdio: 'ignore' });
await sleep(1500);
const cpu = (): number => { const f = readFileSync(`/proc/${srv.pid}/stat`, 'utf8').split(' '); return (Number(f[13]) + Number(f[14])) * 10; };
const rss = (): number => Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${srv.pid}/status`, 'utf8'))![1]) / 1024;
const bots: Bot[] = []; const loop = setInterval(() => { for (const b of bots) b.tick(); }, TICK_MS);
console.log('| fights | server CPU (one core = 100%) | per fight | memory | packet spacing p50 / p99 / max |\n|---|---|---|---|---|');
for (const n of sizes.length ? sizes : [1, 10, 40]) {
  while (bots.length < n * 2) {
    const i = bots.length, a = new Bot(`10.1.${i >> 8}.${i & 255}`), b = new Bot(`10.2.${i >> 8}.${i & 255}`); await sleep(40);
    a.say({ k: 'create', name: 'A' }); while (!a.code) await sleep(5); b.say({ k: 'join', code: a.code, name: 'B' }); while (b.stage !== 'select') await sleep(5);
    a.say({ k: 'configure', rounds: 5, roundSeconds: 300 });
    for (const x of [a, b]) { x.say({ k: 'pick', fighter: 1 }); x.say({ k: 'ready', on: true }); } while ([a, b].some((x) => x.stage !== 'confirm')) await sleep(5);
    for (const x of [a, b]) x.say({ k: 'ready', on: true }); bots.push(a, b);
  }
  await sleep(22000); gaps = []; const c = cpu(), t = performance.now(); await sleep(10000); // walkouts take 16.5 s
  const used = (100 * (cpu() - c)) / (performance.now() - t); gaps.sort((x, y) => x - y);
  console.log(`| ${n} | ${used.toFixed(1)}% | ${(used / n).toFixed(2)}% | ${rss().toFixed(0)} MB | ${gaps[gaps.length >> 1].toFixed(1)} / ${gaps[Math.floor(gaps.length * 0.99)].toFixed(1)} / ${gaps.at(-1)!.toFixed(1)} ms |`);
}
clearInterval(loop); for (const b of bots) b.ws.terminate(); srv.kill(); process.exit(0);
