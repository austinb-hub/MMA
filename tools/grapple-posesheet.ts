/**
 * Plays real moves from the grappling graph as a contact sheet: right roles, right side, right frame turn.
 *   npx tsx tools/grapple-posesheet.ts PassToSide [FinishDouble ...]     every edge of those moves (or Pos>Move for one)
 *   options: --fighters a,b  --steps 6  --views 0,1,3  --size 200  --out f.png  --side 0|1  --max 12
 *   npx tsx tools/grapple-posesheet.ts --check                          numbers for every edge, worst first, no image
 * A player on the "either" rows is shown as the top fighter doing it.
 */
import { Move, Pos } from '../src/shared/ids';
import { EDGES, PLAYER_EDGE_COUNT, frameDelta } from '../src/sim/grapple/graph';
import type { Edge } from '../src/sim/grapple/graph';
import { PairPlayer, floorPush, type Frame, type PairKeyGoals } from '../src/render/anim/pair';
import { BodySolver } from '../src/render/anim/solver';
import { closest, segSeg } from '../src/render/anim/collide';
import { nodeRig } from '../src/render/body/loadNode';
import { MOVES, MOVES_AT, POSES, clipFor } from '../src/render/anim/grapple/poses';
import { BLUE, RED, Sheet, meshOf, orbit, skin } from './assets/soft';

const names: string[] = [], opt: Record<string, string> = {}, argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { const k = argv[i].slice(2); opt[k] = k === 'check' ? '1' : argv[++i]; } else names.push(argv[i]);
const [fa, fb] = (opt.fighters ?? '1,3').split(',').map(Number), N = +(opt.steps ?? 6), Z = +(opt.size ?? 200), side = +(opt.side ?? 0), views = (opt.views ?? '0,3').split(',').map(Number);
const S: [BodySolver, BodySolver] = [new BodySolver(nodeRig(fa)), new BodySolver(nodeRig(fb))], pp = new PairPlayer(S), hit = closest();
const O: Frame = { x: 0, z: 0, yaw: 0 };
const list = EDGES.filter((e) => e.to !== Pos.None && (e.i < PLAYER_EDGE_COUNT || e.from !== e.to) && (opt.check ? true : names.some((n) => { const [p, m] = n.includes('>') ? n.split('>') : ['', n]; return Move[e.move] === m && (!p || Pos[e.from] === p); }))).slice(0, opt.check ? undefined : +(opt.max ?? 99));
/** Pose the pair at p along the edge. Fighter 0 starts as top. */
function at(e: Edge, p: number): void {
  const mr = e.by === 1 ? 1 : 0, d = frameDelta(e, mr, side, side), end: Frame = { x: d.x, z: d.z, yaw: d.yaw };
  const mover = mr === 0 ? 0 : 1, topAfter = e.moverTop ? mover : 1 - mover, clip = clipFor(e.from, e.move, mr);
  const ks: { t: number; k: PairKeyGoals; f: Frame }[] = [{ t: 0, k: pp.key('p' + e.from, POSES[e.from]!, 0, side === 1), f: O }];
  clip?.keys.forEach((c, i) => ks.push({ t: c.t, k: pp.key(`m${e.i}.${i}`, c.pose, 0, side === 1), f: O }));
  ks.push({ t: 1, k: pp.key('p' + e.to, POSES[e.to]!, topAfter, side === 1), f: end });
  let j = 0; while (j < ks.length - 2 && p > ks[j + 1].t) j++;
  const a = ks[j], b = ks[j + 1], u = Math.max(0, Math.min(1, (p - a.t) / (b.t - a.t)));
  pp.mix(a.k, a.f, b.k, b.f, u * u * (3 - 2 * u)); pp.finish(p < 0.5 ? 0 : topAfter);
}
function measure(): { torso: number; limb: number; floor: number; head: number } {
  let torso = 0, limb = 0; const T = (s: BodySolver) => s.caps.torso.filter((q) => q.name !== 'neck');
  for (const p of T(S[0])) for (const q of T(S[1])) torso = Math.max(torso, p.r + q.r - segSeg(hit, p.a, p.b, q.a, q.b).d);
  for (const [a, b] of [[S[0], S[1]], [S[1], S[0]]]) for (const p of [...a.caps.legs, ...a.caps.arms]) for (const q of T(b)) limb = Math.max(limb, p.r + q.r - segSeg(hit, p.a, p.b, q.a, q.b).d);
  return { torso: torso * 100, limb: limb * 100, floor: 100 * Math.max(floorPush(S[0].caps), floorPush(S[1].caps)), head: 0 };
}
const V: [number, number][] = [[Math.PI / 2, 0.12], [0.15, 0.2], [-Math.PI / 2, 0.12], [Math.PI * 0.75, 0.35], [0.9, 1.25]];
if (opt.check) {
  const res = list.map((e) => { let t = 0, l = 0, f = 0, sp = 0; let last: number[] | null = null; for (let i = 0; i <= 12; i++) { at(e, i / 12); const m = measure(); t = Math.max(t, m.torso); l = Math.max(l, m.limb); f = Math.max(f, m.floor); const q = S.flatMap((s) => [...s.pose.P[0]]); if (last) for (const o of [0, 3]) sp = Math.max(sp, Math.hypot(q[o] - last[o], q[o + 1] - last[o + 1], q[o + 2] - last[o + 2])); last = q; } return { e, t, l, f, sp }; });
  res.sort((a, b) => b.t + b.l + 2 * b.f - (a.t + a.l + 2 * a.f));
  for (const r of res) console.log(`${`${Pos[r.e.from]}>${Move[r.e.move]}>${Pos[r.e.to]}`.padEnd(52)} torso ${r.t.toFixed(1).padStart(5)} limb ${r.l.toFixed(1).padStart(5)} floor ${r.f.toFixed(1).padStart(5)} hip step ${(r.sp * 100).toFixed(0).padStart(3)} cm ${MOVES_AT[`${r.e.move}:${r.e.from}`] ? 'own keys' : MOVES[r.e.move] ? 'keys' : 'NO KEYS'}`);
  process.exit(0);
}
const sheet = new Sheet(N * Z, list.length * views.length * Z), meshes = [meshOf(fa), meshOf(fb)];
list.forEach((e, r) => {
  let t = 0, l = 0;
  for (let i = 0; i < N; i++) {
    at(e, i / (N - 1)); const m = measure(); t = Math.max(t, m.torso); l = Math.max(l, m.limb);
    const pa = S[0].pose.P[0], pb = S[1].pose.P[0], c = [(pa[0] + pb[0]) / 2, 0.6, (pa[2] + pb[2]) / 2], bodies = [{ v: skin(meshes[0], S[0].pose), m: meshes[0], rgb: BLUE }, { v: skin(meshes[1], S[1].pose), m: meshes[1], rgb: RED }];
    views.forEach((v, k) => sheet.tile(i * Z, (r * views.length + k) * Z, Z, Z, orbit(c, V[v][0], V[v][1], 3.9), bodies));
  }
  console.log(`rows ${r * views.length}-${r * views.length + views.length - 1} ${Pos[e.from]} > ${Move[e.move]} > ${Pos[e.to]} (${e.by === 1 ? 'red' : 'blue'} moves, "${e.label}") torso ${t.toFixed(1)} limb ${l.toFixed(1)}`);
});
sheet.save(opt.out ?? '/tmp/moves.png'); console.log('wrote', opt.out ?? '/tmp/moves.png');
