/**
 * CPU against CPU with the animation running, in Node. Finds the ugliest moments by numbers and films any moment.
 *   npx tsx tools/assets/fight.ts audit --fighters 2,3 --ticks 6000 --seed 1        worst pops, slides and overlaps with tick numbers
 *   npx tsx tools/assets/fight.ts film --fighters 2,3 --seed 1 --at 1200 --n 10 --step 4 --views side,three    film strip from a tick
 *   npx tsx tools/assets/fight.ts moves --fighters 2,3 --ticks 20000                   list of grapple moves with the tick they start
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, Mode, Move, Pos, StrikeId, Sub } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';
import { BLUE, RED, Sheet, meshOf, orbit, skin } from './soft';
import { Meter } from './measure';
const [cmd, ...a] = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, F = opt('fighters', '2,3').split(',').map(Number) as [number, number], T = +opt('ticks', '6000'), seed = +opt('seed', '1'), lv = +opt('level', '2') as 0 | 1 | 2 | 3;
const s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, lv, seed * 3 + 1), createCpu(1, lv, seed * 5 + 2)];
let base = 0; const U: Record<string, number> = { popTrunk: 15, popArm: 45, popLeg: 40, skateMax: 0.02, opp: 0.05, own: 0.05, floor: 0.03, roll: 100, behind: 0.1 };
const label = (m: MatchState): string => { const g = m.grapple, w = m.fighters.map((f) => `${Mode[f.mode].slice(0, 5)}:${f.action.kind === ActionKind.Strike ? StrikeId[f.action.strike] : ActionKind[f.action.kind]}@${f.action.t}`).join(' '); return g.pos ? `${Pos[g.pos]}${g.move ? `>${Move[g.move]}>${Pos[g.to]} ${(g.mt / Math.max(1, g.mdur)).toFixed(2)}` : ''}${g.sub.id ? ` ${Sub[g.sub.id]}#${g.sub.stage}` : ''} top${g.top} ${w}` : w; };
const step = (): MatchState => { const p = cloneState(s); stepMatch(s, [cpu[0].think(s), cpu[1].think(s)]); return p; };
if (cmd === 'moves') { let last = -1; for (let t = 0; t < T; t++) { step(); const g = s.grapple, k = g.pos * 1e4 + g.move * 100 + g.sub.id * 10 + g.sub.stage; if (k !== last) { last = k; console.log(s.tick, label(s)); } } }
else {
  const an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips());
  if (cmd === 'audit') {
    const m = new Meter(an), worst: { v: number; k: string; t: number; l: string }[] = [], K = ['popTrunk', 'popArm', 'popLeg', 'skateMax', 'opp', 'own', 'floor', 'roll', 'behind'] as const, sum: Record<string, number> = {}; let us = 0;
    for (let t = 0; t < T; t++) { const p = step(), t0 = performance.now(); an.update(p, s, 1, 1 / 60); us += performance.now() - t0; for (const k of K) m.r[k] = 0; m.tick(''); for (const k of K) { const v = m.r[k]; sum[k] = (sum[k] ?? 0) + v; worst.push({ v, k, t: s.tick, l: `${label(s)} [${k === 'popArm' ? m.r.popArmAt : k === 'floor' ? m.r.floorAt : m.r.popWhere}]` }); } if (worst.length > 60000) { worst.sort((x, y) => y.v / U[y.k] - x.v / U[x.k]); worst.length = 5000; } }
    for (const k of K) { const w = worst.filter((x) => x.k === k).sort((x, y) => y.v - x.v), seen: number[] = [], pick = w.filter((x) => !seen.some((q) => Math.abs(q - x.t) < 20) && seen.push(x.t)).slice(0, +opt('n', '6')); console.log(`\n${k}  mean ${(sum[k] / T * (/pop|roll/.test(k) ? 1 : 100)).toFixed(2)}`); for (const x of pick) console.log(`  ${(x.v * (/pop|roll/.test(k) ? 1 : 100)).toFixed(1).padStart(6)}  t${x.t}  ${x.l}`); }
    console.log(`\nanimation ${(us / T).toFixed(2)} ms per tick for both fighters (node, 2 busy cores)`);
  } else {
    const at = +opt('at', '600'), n = +opt('n', '9'), dt = +opt('step', '4'), W = +opt('w', '230'), H = +opt('h', '220'), V: Record<string, [number, number]> = { side: [-Math.PI / 2, 0.12], three: [-0.7, 0.3], three2: [Math.PI + 0.7, 0.3], front: [0.2, 0.15], top: [0, 1.35] }, views = opt('views', 'side,three').split(','), sh = new Sheet(n * W, views.length * H), M = F.map(meshOf);
    while (s.tick < at - 90) step(); let i = 0; while (i < n) { const p = step(); an.update(p, s, 1, 1 / 60); if (s.tick >= at + i * dt) { const c = [(an.pose(0).P[0][0] + an.pose(1).P[0][0]) / 2, 0, (an.pose(0).P[0][2] + an.pose(1).P[0][2]) / 2], hi = Math.max(an.pose(0).P[0][1], an.pose(1).P[0][1]), b = Math.atan2(s.fighters[1].x - s.fighters[0].x, s.fighters[1].z - s.fighters[0].z), B = [0, 1].map((q) => ({ v: skin(M[q], an.pose(q)), m: M[q], rgb: q ? RED : BLUE })); views.forEach((w, k) => sh.tile(i * W, k * H, W, H, orbit([c[0], hi > 0.65 ? 0.9 : 0.4, c[2]], (i === 0 ? (base = b) : base) + V[w][0], V[w][1], hi > 0.65 ? 4 : 3.4), B)); console.log(s.tick, label(s)); i++; } }
    sh.save(opt('out', '/tmp/film.png'));
  }
}

