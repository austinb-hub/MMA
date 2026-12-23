/**
 * Do the picture and the simulation agree about a blow? CPU fights with the animation running. At every contact:
 *   tip   distance from the drawn striking surface to the point where the simulation says it landed
 *   gap   distance from that point to the nearest drawn surface of the man who was hit (negative = inside him)
 *   air   distance from the drawn striking surface to the nearest drawn surface of the man who was hit: what the eye sees
 *   npx tsx tools/probe/contact.ts [--n 2] [--worst 12] [--where standing]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { STRIKES } from '../../src/sim/combat';
import { cloneState } from '../../src/shared/stateCodec';
import { HitResult, Limb, MatchPhase, Pos, StrikeId } from '../../src/shared/ids';
import type { SimEvent } from '../../src/shared/state';
import { MatchAnim } from '../../src/render/anim/match';
import { PAIR_SPECS, SPECS } from '../../src/render/anim/strikeSpecs';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { v3 } from '../../src/render/core/q';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '1'), W = +opt('worst', '10'), T = +opt('ticks', '14000'), N0 = +opt('from', '0');
interface Row { tip: number; gap: number; air: number; strike: number; where: string; tick: number; f: string; res: number }
const rows: Row[] = [], tip = v3();
const segPt = (p: ArrayLike<number>, a: ArrayLike<number>, b: ArrayLike<number>): number => { const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], l = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2], t = l > 0 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l)) : 0; return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t); };
for (let w = 0; w < 2; w++) for (let i = 0; i < 4; i++) for (let n = N0; n < N0 + N; n++) {
  const j = (i + 1 + n) % 4, F: [number, number] = [w * 4 + i, w * 4 + j], seed = 31 + w * 100 + i * 10 + n, s = createMatch({ seed, weightClass: w, fighters: F, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, seed * 3 + 1), createCpu(1, 2, seed * 5 + 2)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips());
  for (let t = 0; t < T && s.phase !== MatchPhase.Over; t++) {
    const p = cloneState(s), ev: SimEvent[] = []; stepMatch(s, [cpu[0].think(s), cpu[1].think(s)], (e) => ev.push(e)); an.update(p, s, 1, 1 / 60);
    for (const e of ev) {
      if (e.type !== 'contact' || e.result === HitResult.Slipped || e.result === HitResult.Miss) continue;
      const f = an.f[e.who], sd = STRIKES[e.strike], sp = (s.grapple.pos ? PAIR_SPECS[e.strike as StrikeId] : undefined) ?? SPECS[e.strike as StrikeId]; if (!sp) continue;
      const st = s.fighters[e.who].stance, lead = st === 0 ? 0 : 1, rear = sd.limb === Limb.RearHand || sd.limb === Limb.RearLeg, side = rear ? 1 - lead : lead; f.tip(tip, sp, side);
      const caps = an.f[e.victim].solver.caps; caps.update(); let gap = 9, air = 9; for (const c of caps.all) { gap = Math.min(gap, segPt([e.x, e.y, e.z], c.a, c.b) - c.r); air = Math.min(air, segPt(tip, c.a, c.b) - c.r); }
      rows.push({ tip: Math.hypot(tip[0] - e.x, tip[1] - e.y, tip[2] - e.z), gap, air, strike: e.strike, where: s.grapple.pos ? Pos[s.grapple.pos] : 'standing', tick: s.tick, f: `${F.join()} seed ${seed}  thrower ${e.who} t ${s.fighters[e.who].action.t}/${s.fighters[e.who].action.startup} kind ${s.fighters[e.who].action.kind} late ${(100 * Math.hypot(an.f[e.who].live.ground.off[0], an.f[e.who].live.ground.off[2])).toFixed(0)} apart ${Math.hypot(s.fighters[0].x - s.fighters[1].x, s.fighters[0].z - s.fighters[1].z).toFixed(2)} victim mode ${s.fighters[e.victim].mode} act ${s.fighters[e.victim].action.kind}`, res: e.result });
    }
  }
}
const pct = (v: number[], q: number): number => { const o = [...v].sort((x, y) => x - y); return o[Math.min(o.length - 1, Math.floor(q * o.length))] ?? 0; }, cm = (x: number): string => (x * 100).toFixed(1).padStart(6);
const group = (name: string, r: Row[]): void => { if (!r.length) return; console.log(`${name.padEnd(22)} n ${String(r.length).padStart(5)}   tip p50 ${cm(pct(r.map((x) => x.tip), 0.5))} p90 ${cm(pct(r.map((x) => x.tip), 0.9))} max ${cm(Math.max(...r.map((x) => x.tip)))}   gap p50 ${cm(pct(r.map((x) => x.gap), 0.5))} p90 ${cm(pct(r.map((x) => x.gap), 0.9))}   air p50 ${cm(pct(r.map((x) => x.air), 0.5))} p90 ${cm(pct(r.map((x) => x.air), 0.9))} max ${cm(Math.max(...r.map((x) => x.air)))}  over 10 cm: ${((100 * r.filter((x) => x.air > 0.1).length) / r.length).toFixed(1)}%`); };
console.log('centimetres. tip: drawn weapon to sim contact point. gap: sim contact point to drawn victim. air: drawn weapon to drawn victim.');
group('ALL', rows); group('standing', rows.filter((r) => r.where === 'standing')); group('clinch and ground', rows.filter((r) => r.where !== 'standing'));
const by = new Map<string, Row[]>(); for (const r of rows) { const k = `${r.where === 'standing' ? '' : 'g:'}${StrikeId[r.strike]}`; (by.get(k) ?? by.set(k, []).get(k)!).push(r); }
console.log('\nworst techniques by p90 of air:'); for (const [k, r] of [...by].filter(([, r]) => r.length >= 5).sort((x, y) => pct(y[1].map((q) => q.air), 0.9) - pct(x[1].map((q) => q.air), 0.9)).slice(0, W)) group(k, r);
const only = opt('where', ''); console.log('\nworst moments:'); for (const r of rows.filter((x) => !only || x.where === only).sort((x, y) => y.air - x.air).slice(0, W)) console.log(`  air ${cm(r.air)} tip ${cm(r.tip)} gap ${cm(r.gap)}  ${StrikeId[r.strike]} ${HitResult[r.res]} ${r.where}  fighters ${r.f} tick ${r.tick}`);
