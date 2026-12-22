/**
 * Prints the measurements in docs/NETWORKING.md: `npm run net:report` (fights per row as an argument, default 4).
 * Virtual time, real client and server code, simulated network.
 */
import { hashState } from '../../../src/shared/stateCodec';
import { createCpu } from '../../../src/sim/ai';
import { Machine, World, net, startFight, type NetProfile } from './world';

const fights = Number(process.argv[2] ?? 4), seconds = 45;
const pct = (a: number[], p: number): number => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0);

interface Row { late: number; ticks: number; depths: number[]; corrections: number[]; screen: number[]; phantom: number; sounds: number; up: number; down: number; seconds: number; same: number; desyncs: number; heal: number[]; delay: number; ahead: number[] }
async function row(p: NetProfile, seedBase: number): Promise<Row> {
  const r: Row = { late: 0, ticks: 0, depths: [], corrections: [], screen: [], phantom: 0, sounds: 0, up: 0, down: 0, seconds: 0, same: 0, desyncs: 0, heal: [], delay: 0, ahead: [] };
  for (let g = 0; g < fights; g++) {
    const w = new World(seedBase + g), a = new Machine(w, p, 'Anna'), b = new Machine(w, p, 'Benno'), heavy = (g & 1) as 0 | 1;
    const code = await startFight(w, a, b, { roundSeconds: seconds, weightClass: heavy, fighters: heavy ? [4 + (g % 4), 4 + ((g + 1) % 4)] : [g % 4, (g + 1) % 4] });
    const host = w.server.rooms.get(code)!.match!, sa = a.session!, sb = b.session!;
    // The hardest CPU level plays both sides, seeing only what a player would: the predicted fight on its own machine.
    const ca = createCpu(0, 3, g * 2 + 11), cb = createCpu(1, 3, g * 2 + 12);
    a.sample = () => ca.think(sa.rb.pred); b.sample = () => cb.think(sb.rb.pred);
    // Press to picture: when was the input for a tick sampled, and when was that tick first drawn?
    const bot = a.sample, born = new Map<number, number>(); let drawn = 0;
    a.sample = () => { born.set(sa.rb.predTick + 1 + sa.clock.inputDelay, w.now); return bot(); };
    a.onFrame = () => { for (; drawn < sa.rb.predTick; drawn++) { const t = born.get(drawn + 1); if (t !== undefined) { r.screen.push(w.now - t); born.delete(drawn + 1); } } if (host.tick) r.ahead.push(sa.rb.predTick - sa.rb.authTick); };
    await w.until(() => host.tick > 60, 9000); const at = w.now, u = a.bytesUp + b.bytesUp, d = a.bytesDown + b.bytesDown;
    await w.until(() => host.ended, 400000, 'end'); const span = (w.now - at) / 1000;
    r.up += (a.bytesUp + b.bytesUp - u) / 2; r.down += (a.bytesDown + b.bytesDown - d) / 2; r.seconds += span; r.delay = sa.clock.inputDelay;
    await w.until(() => a.lobby.view!.stage === 'results' && b.lobby.view!.stage === 'results', 20000, 'results');
    const h = hashState(host.state); if (hashState(sa.rb.conf) === h && hashState(sb.rb.conf) === h) r.same++;
    for (const s of [sa, sb]) { r.desyncs += s.rb.stats.desyncs; r.corrections.push(...s.corrections); s.rb.stats.depth.forEach((n, i) => { for (let k = 0; k < n; k++) r.depths.push(i); }); r.phantom += s.ledger.phantoms; r.sounds += s.ledger.delivered; }
    for (const s of host.seats) { r.late += s.late; r.ticks += s.total; }
    a.kill(); b.kill();
  }
  // Separately: break one client's confirmed state on purpose and time the repair.
  const w = new World(seedBase + 50), a = new Machine(w, p, 'Anna'), b = new Machine(w, p, 'Benno'); await startFight(w, a, b, { roundSeconds: 60 });
  a.sample = b.sample = () => ({ b: 0, mx: 0, mz: 0 }); await w.run(5000); const s = a.session!;
  for (let k = 1; k <= 5; k++) { s.rb.conf.fighters[0].stamina *= 0.9; const t = w.now; await w.until(() => s.rb.stats.desyncs === k && !s.rb.desynced, 5000, 'heal'); r.heal.push(w.now - t); await w.run(1137); }
  a.kill(); b.kill();
  return r;
}
const rows: [string, NetProfile][] = [];
for (const rtt of [0, 30, 80, 150, 250]) for (const loss of [0, 0.02, 0.05, 0.1]) rows.push([`${rtt} ms, ${loss * 100}%`, net(rtt, loss)]);
rows.push(['80 ms, 2%, over WebSocket', net(80, 0.02, { reliable: true })], ['80 ms, jitter 30', net(80, 0.02, { jitter: 30 })], ['60 ms, 250 ms bursts', net(60, 0.01, { burst: 0.004, burstMs: 250 })]);
console.log(`${fights} fights per row, up to ${seconds} s each. Depth and corrections count only frames where the prediction was wrong.\n`);
console.log('| RTT, loss | identical | desyncs | late inputs | delay (ticks) | press to picture | ticks ahead p50/p95 | rollback p50/p95/max | corrections >1 cm /min | p95 / max cm | false sounds | kB/s up/down | heal ms |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const [name, p] of rows) {
  const r = await row(p, 900), big = r.corrections.filter((c) => c > 0.01), f = (n: number, k = 1): string => n.toFixed(k);
  console.log(`| ${name} | ${r.same}/${fights} | ${r.desyncs} | ${f((100 * r.late) / r.ticks, 2)}% | ${r.delay} | ${f(r.screen.reduce((x, y) => x + y, 0) / r.screen.length, 0)} ms | ${pct(r.ahead, 0.5)}/${pct(r.ahead, 0.95)} | ${pct(r.depths, 0.5)}/${pct(r.depths, 0.95)}/${pct(r.depths, 1)} | ${f(big.length / 2 / (r.seconds / 60), 0)} | ${f(100 * pct(big, 0.95))} / ${f(100 * pct(big, 1))} | ${f((100 * r.phantom) / Math.max(1, r.sounds))}% | ${f(r.up / r.seconds / 1000)}/${f(r.down / r.seconds / 1000)} | ${f(pct(r.heal, 0.5), 0)} |`);
}
