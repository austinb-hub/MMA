/**
 * Contact sheet of grappling poses, no browser needed.
 *   npx tsx tools/assets/posesheet.ts Mount [ClosedGuard Turtle ...]            settled positions
 *   npx tsx tools/assets/posesheet.ts PassToSide --from HalfGuard --to SideControl [--flip] [--steps 6]   a move, one row per step
 *   npx tsx tools/assets/posesheet.ts Armbar --from Mount                         a submission: setup, locked, finishing
 * Options: --fighters a,b (top,bottom roster index; default 1,3)  --side 1  --out file.png  --size 300  --views 5
 *          --all   every position; also prints a table of numbers per pose
 * Printed per pose: reach = grips that cannot be reached (cm), torso = deepest torso overlap (cm), limb = deepest limb through a torso (cm), floor (cm under canvas)
 */
import { Move, Pos, Sub } from '../../src/shared/ids';
import { PairPlayer, floorPush, type Frame, type PairKeyGoals } from '../../src/render/anim/pair';
import { BodySolver } from '../../src/render/anim/solver';
import { closest, segSeg } from '../../src/render/anim/collide';
import { nodeRig } from '../../src/render/body/loadNode';
import type { PairClip, PairPose } from '../../src/render/anim/grapple/poseSpec';
import { BLUE, RED, Sheet, meshOf, orbit, skin } from './soft';

const reg = await import('../../src/render/anim/grapple/poses/index').catch((e: Error) => { console.error('pose registry not loadable:', e.message); process.exit(1); }) as unknown as {
  POSES: Record<number, PairPose>; MOVES?: Record<number, PairClip>; MOVES_AT?: Record<string, PairClip>; SUBS?: Record<number, Sb>; SUBS_AT?: Record<string, Sb> };
interface Sb { by: 'top' | 'bottom'; setup: PairPose; locked: PairPose; finishing: PairPose }
const argv = process.argv.slice(2), names: string[] = [], opt: Record<string, string> = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { const k = argv[i].slice(2); opt[k] = k === 'all' || k === 'flip' ? '1' : argv[++i]; } else names.push(argv[i]);
const [ft, fb] = (opt.fighters ?? '1,3').split(',').map(Number), side = opt.side === '1', Z = +(opt.size ?? 300), views = +(opt.views ?? 5), O: Frame = { x: 0, z: 0, yaw: 0 };
const S: [BodySolver, BodySolver] = [new BodySolver(nodeRig(ft)), new BodySolver(nodeRig(fb))], pp = new PairPlayer(S);
const rows: { label: string; run: () => void }[] = [];
const still = (label: string, p: PairPose | undefined): void => { if (!p) { console.log(label, '-- no pose'); return; } rows.push({ label, run: () => { const k = pp.key(label, p, 0, side); pp.mix(k, O, k, O, 0); pp.finish(0); } }); };
if (opt.all) names.push(...Object.keys(reg.POSES).map((k) => Pos[+k]));
for (const n of names) {
  if (n in Pos) still(n, reg.POSES[Pos[n as keyof typeof Pos]]);
  else if (n in Move) {
    const id = Move[n as keyof typeof Move], from = Pos[opt.from as keyof typeof Pos], to = Pos[opt.to as keyof typeof Pos], clip = reg.MOVES_AT?.[`${id}:${from}`] ?? reg.MOVES?.[id], keys: { t: number; k: () => PairKeyGoals }[] = [];
    if (!reg.POSES[from] || !reg.POSES[to]) { console.error('need --from and --to with existing poses'); process.exit(1); }
    keys.push({ t: 0, k: () => pp.key('from', reg.POSES[from], 0, side) }); clip?.keys.forEach((c, i) => keys.push({ t: c.t, k: () => pp.key('k' + i, c.pose, 0, side) })); keys.push({ t: 1, k: () => pp.key('to', reg.POSES[to], opt.flip ? 1 : 0, side) });
    const N = +(opt.steps ?? 6); for (let i = 0; i < N; i++) { const t = i / (N - 1); rows.push({ label: `${n}@${t.toFixed(2)}`, run: () => { let j = 0; while (j < keys.length - 2 && t > keys[j + 1].t) j++; const a = keys[j], b = keys[j + 1], ka = a.k(), kb = b.k(); pp.mix(ka, O, kb, O, (t - a.t) / Math.max(1e-6, b.t - a.t)); pp.finish(0); } }); }
  } else if (n in Sub) { const id = Sub[n as keyof typeof Sub], d = reg.SUBS_AT?.[`${id}:${Pos[opt.from as keyof typeof Pos]}`] ?? reg.SUBS?.[id]; for (const st of ['setup', 'locked', 'finishing'] as const) still(`${n}.${st}`, d?.[st]); }
  else console.error('unknown name', n);
}
const sheet = new Sheet(views * Z, rows.length * Z), hit = closest();
rows.forEach((r, y) => {
  r.run(); const A = S[0].pose, B = S[1].pose, m = [meshOf(ft), meshOf(fb)], bodies = [{ v: skin(m[0], A), m: m[0], rgb: BLUE }, { v: skin(m[1], B), m: m[1], rgb: RED }];
  const pa = A.P[0], pb = B.P[0], c = [(pa[0] + pb[0]) / 2, Math.max(0.35, (pa[1] + pb[1]) / 2 + (pa[1] > 0.7 ? 0.05 : 0)), (pa[2] + pb[2]) / 2], stand = Math.max(pa[1], pb[1]) > 0.7, d = stand ? 4 : 3.5;
  const V: [number, number][] = [[Math.PI / 2, 0.12], [0.15, 0.2], [-Math.PI / 2, 0.12], [Math.PI + 0.3, 0.3], [0.9, 1.25]];
  for (let i = 0; i < views; i++) sheet.tile(i * Z, y * Z, Z, Z, orbit(c, V[i % 5][0], V[i % 5][1], d), bodies);
  let torso = 0, limb = 0; const T = (s: BodySolver) => s.caps.torso.filter((q) => q.name !== 'neck');
  for (const p of T(S[0])) for (const q of T(S[1])) torso = Math.max(torso, p.r + q.r - segSeg(hit, p.a, p.b, q.a, q.b).d);
  for (const [a, b] of [[S[0], S[1]], [S[1], S[0]]]) for (const p of [...a.caps.legs, ...a.caps.arms]) for (const q of T(b)) limb = Math.max(limb, p.r + q.r - segSeg(hit, p.a, p.b, q.a, q.b).d);
  const f = (x: number): string => (x * 100).toFixed(1).padStart(5), names4 = ['hL', 'hR', 'fL', 'fR'], reach = S.flatMap((s, i) => [...s.miss].map((x, j) => (x > 0.01 ? `${i ? 'bottom' : 'top'}.${names4[j]} ${f(x).trim()}` : ''))).filter(Boolean).join(', ');
  console.log(`row ${y} ${r.label.padEnd(26)} torso ${f(torso)}  limb ${f(limb)}  floor ${f(Math.max(floorPush(S[0].caps), floorPush(S[1].caps)))}  reach: ${reach || 'ok'}`);
});
const out = opt.out ?? '/tmp/posesheet.png'; sheet.save(out); console.log('wrote', out, `(columns: side +X, front, side -X, back, top; blue = top)`);
