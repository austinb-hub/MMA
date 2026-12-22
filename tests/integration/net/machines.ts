/** Uneven machines and drifting clocks against each other: whose problem is it? `npx tsx tests/integration/net/machines.ts` */
import { Machine, World, net, startFight } from './world';
import { createCpu } from '../../../src/sim/ai';
import { hashState } from '../../../src/shared/stateCodec';
const pct = (a: number[], p: number): number => a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
const cases: [string, [number, number], ((m: Machine, w: World) => void) | null, number][] = [
  ['60 v 60', [60, 60], null, 0], ['60 v 30', [60, 30], null, 0], ['60 v 144', [60, 144], null, 0], ['144 v 30', [144, 30], null, 0], ['60 v 20', [60, 20], null, 0], ['120 v 120', [120, 120], null, 0],
  ['60 v stutter (300 ms every 2 s)', [60, 60], (m, w) => { w.every(2000, () => { m.frozenUntil = w.now + 300; }); }, 0],
  ['60 v heavy stutter (900 ms every 3 s)', [60, 60], (m, w) => { w.every(3000, () => { m.frozenUntil = w.now + 900; }); }, 0],
  ['60 v clock 0.05% fast', [60, 60], null, 5e-4], ['60 v clock 1% slow', [60, 60], null, -1e-2],
];
console.log('| machines (A v B) | A: ticks ahead p95 | A: corrections >1 cm/min, p95 cm | A: late inputs | B: ticks ahead p95 | B: corrections, p95 | B: late inputs | pauses | identical |\n|---|---|---|---|---|---|---|---|---|');
for (const [name, fps, trouble, drift] of cases) {
  const w = new World(31), a = new Machine(w, net(60, 0.01), 'Anna'), b = new Machine(w, net(60, 0.01), 'Benno'); a.fps = fps[0]; b.fps = fps[1];
  if (drift) { const base = b.now.bind(b); const t0 = w.now; b.now = () => base() + (w.now - t0) * drift; }
  const code = await startFight(w, a, b, { roundSeconds: 45, fighters: [0, 1] }), host = w.server.rooms.get(code)!.match!, S = [a.session!, b.session!], cpu = [createCpu(0, 3, 5), createCpu(1, 3, 6)];
  a.sample = () => cpu[0].think(S[0].rb.pred); b.sample = () => cpu[1].think(S[1].rb.pred); const ahead: number[][] = [[], []];
  a.onFrame = () => ahead[0].push(S[0].rb.predTick - S[0].rb.authTick); b.onFrame = () => ahead[1].push(S[1].rb.predTick - S[1].rb.authTick); trouble?.(b, w);
  await w.until(() => a.lobby.view!.stage === 'results' && b.lobby.view!.stage === 'results', 600000, 'end');
  const f = (i: number): string => { const c = S[i].corrections.filter((x) => x > 0.01), s = host.seats[i]; return `${pct(ahead[i], 0.95)} | ${(c.length / (host.tick / 3600)).toFixed(0)}, ${(100 * pct(c, 0.95)).toFixed(1)} | ${(100 * s.late / s.total).toFixed(1)}%`; };
  console.log(`| ${name} | ${f(0)} | ${f(1)} | ${host.seats[0].pauses + host.seats[1].pauses} | ${S.every((s) => hashState(s.rb.conf) === hashState(host.state)) ? 'yes' : 'NO'} |`); a.kill(); b.kill();
}
