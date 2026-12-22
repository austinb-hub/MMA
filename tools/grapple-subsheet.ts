/** Contact sheet of submissions from the registry. npx tsx tools/grapple-subsheet.ts Armbar:Mount Triangle:ClosedGuard [--fighters a,b] [--out f] [--views 0,1,3,4] | --check */
import { Pos, Sub } from '../src/shared/ids';
import { SUB_ENTRIES } from '../src/sim/grapple/subTable';
import { SUBS_AT, SUBS } from '../src/render/anim/grapple/poses';
import { PairPlayer, floorPush, type Frame } from '../src/render/anim/pair';
import { BodySolver } from '../src/render/anim/solver';
import { closest, segSeg } from '../src/render/anim/collide';
import { nodeRig } from '../src/render/body/loadNode';
import { BLUE, RED, Sheet, meshOf, orbit, skin } from './assets/soft';
const names: string[] = [], opt: Record<string, string> = {}, argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) { const k = argv[i].slice(2); opt[k] = k === 'check' ? '1' : argv[++i]; } else names.push(argv[i]);
const [a, b] = (opt.fighters ?? '1,3').split(',').map(Number), Z = +(opt.size ?? 220), views = (opt.views ?? '0,1,2,4').split(',').map(Number), O: Frame = { x: 0, z: 0, yaw: 0 };
const S: [BodySolver, BodySolver] = [new BodySolver(nodeRig(a)), new BodySolver(nodeRig(b))], pp = new PairPlayer(S), hit = closest();
const list = SUB_ENTRIES.filter((e) => opt.check || names.some((n) => { const [s, p, r] = n.split(':'); return Sub[e.sub] === s && (!p || Pos[e.pos] === p) && (!r || r === ['top', 'bottom'][e.role]); }));
const V: [number, number][] = [[Math.PI / 2, 0.15], [0.15, 0.25], [-Math.PI / 2, 0.15], [Math.PI * 0.75, 0.35], [0.9, 1.25]], ST = ['setup', 'locked', 'finishing'] as const;
const T = (s: BodySolver) => s.caps.torso.filter((q) => q.name !== 'neck');
const sheet = opt.check ? null : new Sheet(3 * views.length * Z, list.length * Z), M = [meshOf(a), meshOf(b)];
list.forEach((e, r) => {
  const d = SUBS_AT[`${e.sub}:${e.pos}:${['top', 'bottom'][e.role]}`] ?? SUBS_AT[`${e.sub}:${e.pos}`] ?? SUBS[e.sub], out: string[] = [];
  if (!d) { console.log('MISSING', Sub[e.sub], Pos[e.pos]); return; }
  if (d.by !== ['top', 'bottom'][e.role]) out.push('WRONG ROLE');
  ST.forEach((st, i) => {
    const k = pp.key(`${e.sub}${e.pos}${e.role}${st}`, d[st], 0, false); pp.mix(k, O, k, O, 0); pp.finish(0);
    let torso = 0, limb = 0; for (const p of T(S[0])) for (const q of T(S[1])) torso = Math.max(torso, p.r + q.r - segSeg(hit, p.a, p.b, q.a, q.b).d);
    for (const [x, y] of [[S[0], S[1]], [S[1], S[0]]]) for (const p of [...x.caps.legs, ...x.caps.arms]) for (const q of T(y)) limb = Math.max(limb, p.r + q.r - segSeg(hit, p.a, p.b, q.a, q.b).d);
    const miss = S.flatMap((s, n) => [...s.miss].map((x, j) => (x > 0.03 ? `${n ? 'b' : 't'}.${['hL', 'hR', 'fL', 'fR'][j]}${(x * 100).toFixed(0)}` : ''))).filter(Boolean).join(' ');
    out.push(`${st} t${(torso * 100).toFixed(0)} l${(limb * 100).toFixed(0)} f${(100 * Math.max(floorPush(S[0].caps), floorPush(S[1].caps))).toFixed(0)} ${miss}`);
    if (sheet) { const pa = S[0].pose.P[0], pb = S[1].pose.P[0], c = [(pa[0] + pb[0]) / 2, 0.45, (pa[2] + pb[2]) / 2], bodies = [{ v: skin(M[0], S[0].pose), m: M[0], rgb: BLUE }, { v: skin(M[1], S[1].pose), m: M[1], rgb: RED }]; views.forEach((v, q) => sheet.tile((i * views.length + q) * Z, r * Z, Z, Z, orbit(c, V[v][0], V[v][1], Math.max(pa[1], pb[1]) > 0.7 ? 3.6 : 3), bodies)); }
  });
  console.log(`row ${r} ${Sub[e.sub]}:${Pos[e.pos]}:${['top', 'bottom'][e.role]}`.padEnd(48), out.join(' | '));
});
if (sheet) { sheet.save(opt.out ?? '/tmp/subs.png'); console.log('wrote', opt.out ?? '/tmp/subs.png'); }
