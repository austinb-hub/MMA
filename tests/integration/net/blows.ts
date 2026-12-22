/**
 * Blows whose result changed after it was shown: `npx tsx tests/integration/net/blows.ts [fights] [rtt,...] [loss]`.
 * Two real clients, the real server, virtual time, no drawing. For every blow of the truth: what each screen told its player
 * first, when, and what the server said. PLAIN=1 tells everything at once, as before net/doubts.ts. For every blow a screen told of: whether it happened.
 */
import type { SimEvent } from '../../../src/shared/state';
import { HitResult } from '../../../src/shared/ids';
import { createCpu } from '../../../src/sim/ai';
import { Machine, World, net, startFight } from './world';

type Contact = Extract<SimEvent, { type: 'contact' }>;
/** What a player understands: it landed, it was stopped, it missed. Clean and partial are both "landed". */
const group = (r: number): string => (r === HitResult.Clean || r === HitResult.Partial ? 'landed' : r === HitResult.Miss || r === HitResult.Slipped ? 'missed' : 'stopped');
export interface Blows { truth: number; shown: number; exact: number; changed: number; reversed: number; phantom: number; never: number; late: number[]; kinds: Map<string, number>; own: [number, number]; /** Of the changed: shown landing with full force and taken back. */ back: number; soft: number; second: number[] }
export const newBlows = (): Blows => ({ truth: 0, shown: 0, exact: 0, changed: 0, reversed: 0, phantom: 0, never: 0, late: [], kinds: new Map(), own: [0, 0], back: 0, soft: 0, second: [] });

export async function blows(rtt: number, loss: number, seed: number, F: [number, number], out: Blows, seconds = 60): Promise<void> {
  const w = new World(seed), p = net(rtt, loss), M = [new Machine(w, p, 'Anna'), new Machine(w, p, 'Benno')] as const, code = await startFight(w, M[0], M[1], { roundSeconds: seconds, weightClass: F[0] > 3 ? 1 : 0, fighters: F });
  if (process.env.PLAIN) for (const m of M) m.session!.ledger.doubts = null; // as it was before net/doubts.ts
  const host = w.server.rooms.get(code)!.match!, S = [M[0].session!, M[1].session!] as const, cpu = [createCpu(0, 3, seed * 2 + 11), createCpu(1, 3, seed * 2 + 12)], truth: Contact[] = [], told: { e: Contact; at: number }[][] = [[], []];
  host.tap = (e) => { if (e.type === 'contact') truth.push(structuredClone(e)); };
  for (const k of [0, 1] as const) { M[k].sample = () => cpu[k].think(S[k].rb.pred); M[k].onFrame = () => { for (const e of M[k].events.splice(0)) if (e.type === 'contact') { const at = S[k].rb.predTick; if (e.late) { out.second.push(at - e.tick); continue; } told[k].push({ e: structuredClone(e), at }); } }; }
  await w.until(() => host.ended, 600000, 'end'); await w.run(500);
  for (const k of [0, 1] as const) {
    const used = new Set<object>();
    for (const e of truth) {
      out.truth++; const t = told[k].find((x) => !used.has(x) && x.e.who === e.who && x.e.strike === e.strike && Math.abs(x.e.tick - e.tick) <= 12); if (!t) { out.never++; continue; }
      used.add(t); out.shown++; out.late.push(t.at - e.tick); if (t.e.result === e.result) { out.exact++; continue; }
      // A touch says only that they met, which holds for everything but a miss.
      if (e.who === k && S[k].doubts.wasSoft(e) && group(e.result) !== 'missed') { out.exact++; continue; }
      const mine = e.who === k ? 'mine' : 'his'; out.changed++; out.own[e.who === k ? 0 : 1]++; if (group(t.e.result) !== group(e.result)) { out.reversed++; if (group(t.e.result) === 'landed') out.back++; } const n = `${mine}: ${HitResult[t.e.result]} -> ${HitResult[e.result]}`; out.kinds.set(n, (out.kinds.get(n) ?? 0) + 1);
    }
    out.phantom += told[k].filter((x) => !used.has(x) && x.e.tick < host.tick - 60).length;
  }
  for (const s of S) out.soft += s.doubts.softened; M[0].kill(); M[1].kill();
}
export const row = (rtt: number, B: Blows): string => { const pc = (n: number, d: number): string => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`, L = B.late.slice().sort((a, b) => a - b), q = (x: number): number => L[Math.floor(L.length * x)] ?? 0; return `| ${rtt} | ${B.truth / 2} | ${pc(B.changed, B.truth)} | ${pc(B.reversed, B.truth)} | ${pc(B.phantom, B.truth)} | ${q(0.5)} / ${q(0.9)} / ${q(0.99)} | ${pc(B.back, B.truth)} | ${pc(B.soft, B.truth / 2)} | ${((s) => `${s[s.length >> 1] ?? 0} / ${s[Math.floor(s.length * 0.9)] ?? 0}`)(B.second.slice().sort((a, b) => a - b))} |`; };
export const HEAD = '| RTT ms | blows | changed after shown | of those, landed / stopped / missed changed | shown but never happened | shown after contact, ticks p50 / p90 / p99 | full hit shown, then taken back | own blows first shown as a touch | rest of the blow after, ticks p50 / p90 |\n|---|---|---|---|---|---|---|---|---|';
if (process.argv[1]?.endsWith('blows.ts')) {
  const fights = Number(process.argv[2] ?? 8), loss = Number(process.argv[4] ?? 0.02); console.log(HEAD);
  for (const rtt of (process.argv[3] ?? '30,80,150').split(',').map(Number)) { const B = newBlows(); for (let g = 0; g < fights; g++) { const h = (g & 1) * 4; await blows(rtt, loss, 900 + g, [h + (g % 4), h + ((g + 1) % 4)], B); } console.log(row(rtt, B)); console.log(`    blow of mine ${B.own[0]}, his ${B.own[1]}: ${[...B.kinds].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `${k} ${n}`).join(', ')}`); }
}
