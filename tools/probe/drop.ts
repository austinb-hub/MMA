/**
 * A man who goes down from a real blow: how he falls, lands, lies and gets up. Numbers, and strips from two sides.
 *   npx tsx tools/probe/drop.ts [--f 0,1] [--cases cross,hook] [--film out.png] [--at 0,4,8,...] [--fence 1] [--seed 7] [--ticks 200] [--sum] [--follow 60] [--then 60]
 * hips, shoulders, head: ticks after the blow at which each first touches the canvas (order: how he goes down). deep: worst under the canvas, cm. slide: way of his hips along
 * the canvas once his back or chest is on it. wheel: how far he turns round on the canvas once he lies, degrees. still: how fast his joints move between tick 110 and 170 after the blow (a man who is out should lie still), cm/s. joints: worst
 * angle outside the human range. jump: worst change of a bone's turning speed in one tick, degrees, and where. hands: share of the fall with a hand above his head.
 */
import { createMatch, stepMatch } from '../../src/sim';
import { knockDown, knockOut } from '../../src/sim/combat/condition';
import { STRIKES } from '../../src/sim/combat/strikes';
import { tryEnterGrapple } from '../../src/sim/grapple';
import { rangeScale } from '../../src/sim/combat/body';
import { STRIKE_MAP } from '../../src/sim/combat/strikemap';
import { Btn, type InputFrame } from '../../src/shared/input';
import { Mode, StrikeId as S } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import type { SimEvent } from '../../src/shared/state';
import { ROSTER } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { Anatomy, CHANNELS, bounds, nameOf, read } from '../../src/render/anim/anatomy';
import { closest, segSeg } from '../../src/render/anim/collide';
import { nodeClips } from '../../src/render/body/loadNode';
import { pairOf, rigOf } from './people';
import { BLUE, RED, Sheet, meshOf, orbit, skin } from '../assets/soft';

const a = process.argv.slice(2), opt = (n: string, d = ''): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
/** What hits him, and whether he is out. */
export const DROPS: Record<string, { by: S; out: boolean }> = {
  cross: { by: S.Cross, out: true }, hook: { by: S.LeadHook, out: true }, rearhook: { by: S.RearHook, out: true }, upper: { by: S.RearUppercut, out: true }, over: { by: S.Overhand, out: true }, headkick: { by: S.RearHeadKick, out: true }, elbow: { by: S.RearElbow, out: true },
  jabDown: { by: S.Jab, out: false }, crossDown: { by: S.Cross, out: false }, hookDown: { by: S.LeadHook, out: false }, upperDown: { by: S.RearUppercut, out: false }, kickDown: { by: S.RearHeadKick, out: false }, liverDown: { by: S.LeadBodyHook, out: false }, bodykickDown: { by: S.RearBodyKick, out: false }, calfDown: { by: S.CalfKick, out: false },
};
const pairs = opt('f', '0,1').split(' ').map((p) => pairOf(p.replace(',', '-'))), names = opt('cases', Object.keys(DROPS).join()).split(','), film = opt('film'), T = +opt('ticks', '210'), seeds = opt('seed', '7').split(',').map(Number), fence = opt('fence') !== '', /** ticks after the blow at which the other man follows him to the canvas */ follow = +opt('follow', '-1'), /** ticks after the blow at which he is knocked out where he lies */ then = +opt('then', '-1'), quiet = a.includes('--sum');
const HIT = closest(); const AT = opt('at', '0,5,10,15,20,26,33,42,55,80,130,200').split(',').map(Number), W = +opt('w', '170'), H = +opt('h', '150'), sheet = film ? new Sheet(AT.length * W, names.length * pairs.length * seeds.length * 2 * H) : null; let row = 0; const sums: Record<string, number[]> = {}, sum = (k: string, x: number): void => { (sums[k] ??= []).push(x); };
const clips = nodeClips(), none: InputFrame = { b: 0, mx: 0, mz: 0 }, cm = (x: number): string => (x * 100).toFixed(0).padStart(4), v = new Float64Array(CHANNELS), lo = new Float64Array(CHANNELS), hi = new Float64Array(CHANNELS);
console.log('case          who    hips shld head   deep           slide wheel  still  joints                    jump                         hands% in him');
for (const n of names) for (const F of pairs) for (const seed of seeds) {
  const c = DROPS[n], d = STRIKES[c.by], leg = d.limb >= 2, e = STRIKE_MAP.find((x) => x.strike === c.by) ?? STRIKE_MAP.find((x) => x.close === c.by || x.far === c.by)!, press = e.button | e.mods; let hit = -1;
  const s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), an = new MatchAnim([rigOf(F[0]), rigOf(F[1])], F, clips), D = (d.bestRange + 0.02) * rangeScale(ROSTER[F[0]], leg), z0 = fence ? 3.4 : 0; s.fighters[0].z = z0 - D / 2; s.fighters[1].z = z0 + D / 2;
  const book = new Anatomy(an.f[1].rig), first = [-1, -1, -1]; let deepAt = '', inHim = 0, inAt = '', deep = 0, slide = 0, still = 0, stills = 0, out = 0, outAt = '', jump = 0, jumpAt = '', hands = 0, falls = 0, far = 0, farAt = '', away = 0, headUp = 0, down = -1, wheel = 0, ax: number[] | null = null, lain = false, was: number[][] | null = null, turn: number[] = [], bones: number[][] = [], before: number[][] = []; const joints: number[][][] = [[], []];
  for (let t = -30 - (seed % 23); t < 400; t++) {
    const p = cloneState(s), ev: SimEvent[] = [], q = hit < 0 ? 0 : t - hit; stepMatch(s, [{ ...none, b: t >= 0 && t < 2 ? press : 0 }, { ...none, b: q > 175 && !c.out ? Btn.Guard : 0, mx: q > 150 && q < 190 && !c.out ? -100 : 0 }], (x) => ev.push(x)); let now = false;
    if (hit < 0 && ev.some((x) => x.type === 'contact')) { hit = t; now = true; if (s.fighters[1].mode === Mode.Standing) (c.out ? knockOut(s, 0, 1, c.by, () => {}) : knockDown(s, 0, 1, 110, () => {})); }
    if (then > 0 && hit >= 0 && t - hit === then) knockOut(s, 0, 1, c.by, () => {});
    if (follow > 0 && hit >= 0 && t - hit === follow) { const [m, w] = s.fighters, l = Math.hypot(w.x - m.x, w.z - m.z) || 1, go = Math.max(0, l - 1.1); m.x += ((w.x - m.x) / l) * go; m.z += ((w.z - m.z) / l) * go; if (!tryEnterGrapple(s, 0, 'knockdownFollow', () => {})) console.log('no entry', Mode[m.mode], Mode[w.mode]); }
    an.update(p, s, 1, 1 / 60); if (hit < 0) { if (t > 80) { console.log(n, 'missed'); break; } continue; } const k = t - hit; if (k > T) break;
    const f = an.f[1], P = f.solver.pose, id = P.rig.id, r = P.rig, by = f.solver.caps.by, low = (x: string): number => Math.min(by[x].a[1], by[x].b[1]) - by[x].r; f.solver.caps.update();
    if (k > 3) { for (const [i, x] of ['pelvis', 'shoulders', 'head'].entries()) if (first[i] < 0 && low(x) < 0.02) first[i] = k; for (const x of f.solver.caps.all) if (s.fighters[1].mode !== Mode.Standing) { const d = x.r * 0.9 - Math.min(x.a[1], x.b[1]); if (d > deep) { deep = d; deepAt = `${Object.keys(by).find((n2) => by[n2] === x)}@${k}`; } } }
    if (down < 0 && k > 3 && Math.min(low('pelvis'), low('belly'), low('shoulders'), ...(c.out ? [] : r.leg.map((l) => P.P[l.mid][1] - 0.08))) < 0.045) down = k; // seat, back or knees
    if (s.fighters[1].mode !== Mode.Standing) { read(f.solver, book, v); bounds(v, 1, lo, hi); for (let i = 0; i < CHANNELS; i++) { const o = Math.max(v[i] - hi[i], lo[i] - v[i]); if (o > out) { out = o; outAt = `${nameOf(i)}@${k}`; } } }
    if (follow > 0 && k >= follow && k < follow + 60) for (let m = 0; m < 2; m++) { const Q = an.f[m].pose.P; if (joints[m].length) Q.forEach((x, i) => { const d = Math.hypot(x[0] - joints[m][i][0], x[1] - joints[m][i][1], x[2] - joints[m][i][2]) * 100; if (d > far) { far = d; farAt = `man ${m} ${an.f[m].rig.names?.[i] ?? i}@${k - follow}`; } }); }
    for (let m = 0; m < 2; m++) joints[m] = an.f[m].pose.P.map((x) => [...x]);
    const J = P.P.map((x) => [...x]); if (first[1] > 0 && !lain) lain = true; if (was) { if (lain && k < 170) slide += Math.hypot(J[0][0] - was[0][0], J[0][2] - was[0][2]); if (k >= 110 && k < 170) { let m = 0; for (const x of [...r.arm, ...r.leg]) for (const j of [x.mid, x.end]) m += Math.hypot(J[j][0] - was[j][0], J[j][1] - was[j][1], J[j][2] - was[j][2]); still += (m / 8) * 60; stills++; } } was = J;
    if (lain && k < 170) { const h = J[id.upper].map((x, i) => x - J[0][i]), l = Math.hypot(h[0], h[2]) || 1, q2 = [h[0] / l, h[2] / l]; if (ax) wheel += Math.abs(Math.atan2(q2[0] * ax[1] - q2[1] * ax[0], q2[0] * ax[0] + q2[1] * ax[1])) * 57.3; ax = q2; }
    if (first[1] < 0 && k > 2) { falls++; if (Math.max(J[id.handL][1], J[id.handR][1]) > J[id.head][1] + 0.12) hands++; }
    before = bones; bones = [...r.arm, ...r.leg].flatMap((l) => [[l.root, l.mid], [l.mid, l.end]]).concat([[0, id.upper], [id.upper, id.head]]).map(([x, y]) => { const w = [0, 1, 2].map((i) => J[y][i] - J[x][i]), l = Math.hypot(...w) || 1; return w.map((u) => u / l); });
    if (before.length) { const w = bones.map((x, i) => Math.acos(Math.min(1, x[0] * before[i][0] + x[1] * before[i][1] + x[2] * before[i][2])) * 57.3); if (turn.length && k > 0) w.forEach((x, i) => { const j = Math.abs(x - turn[i]); if (j > jump) { jump = j; jumpAt = `${['uarmL', 'farmL', 'uarmR', 'farmR', 'thighL', 'shinL', 'thighR', 'shinR', 'trunk', 'neck'][i]}@${k} ${Mode[s.fighters[1].mode]}`; } }); turn = w; }
    if (k > 12) for (const p2 of an.f[0].solver.caps.all) for (const q2 of f.solver.caps.all) { segSeg(HIT, p2.a, p2.b, q2.a, q2.b); const d = p2.r + q2.r - HIT.d; if (d > inHim) { inHim = d; inAt = `${Object.keys(by).find((n2) => an.f[0].solver.caps.by[n2] === p2)}/${Object.keys(by).find((n2) => by[n2] === q2)}@${k}`; } }
    if (k === 170) { const w = s.fighters[1]; away = Math.hypot(J[0][0] - w.x, J[0][2] - w.z); headUp = low('head'); } void now; const i = AT.indexOf(k); if (sheet && i >= 0) { const B = [0, 1].map((q2) => ({ v: skin(meshOf(F[q2]), an.pose(q2)), m: meshOf(F[q2]), rgb: q2 ? RED : BLUE })), h = P.P[0]; for (const [q2, y] of [[0, -Math.PI / 2], [1, -0.6]]) sheet.tile(i * W, (row * 2 + q2) * H, W, H, orbit([h[0], 0.6, h[2] - 0.15], y, 0.2, 4), B); }
  }
  if (hit < 0) continue; row++; sum('weight down, tick', down); sum('from sim cm', away * 100); sum('head up cm', headUp * 100); sum('in the other cm', inHim * 100); sum('deep cm', deep * 100); sum('slide cm', slide * 100); sum('wheel deg', wheel); sum('still cm/s', (100 * still) / Math.max(1, stills)); sum('joints deg', out); sum('jump deg', jump); sum('hands %', (100 * hands) / Math.max(1, falls)); sum('chest down, tick', first[1] < 0 ? 99 : first[1]); if (!quiet) console.log(n.padEnd(13), `${F.join('v')}:${seed}`.padEnd(6), first.map((x) => String(x).padStart(4)).join(' '), ' ', cm(deep), deepAt.padEnd(10), cm(slide), ' ', wheel.toFixed(0).padStart(4), ' ', (100 * still / Math.max(1, stills)).toFixed(0).padStart(4), '  ', `${out.toFixed(1)} ${outAt}`.padEnd(24), `${jump.toFixed(0)} ${jumpAt}`.padEnd(28), ((100 * hands) / Math.max(1, falls)).toFixed(0).padStart(4), cm(inHim), inAt, follow > 0 ? `fastest joint ${far.toFixed(1)} cm a tick, ${farAt}` : '');
}
if (sheet) sheet.save(film);
for (const [k, x] of Object.entries(sums)) { x.sort((p, q) => p - q); console.log(k.padEnd(18), 'median', x[x.length >> 1].toFixed(1).padStart(6), ' p90', x[Math.floor(0.9 * x.length)].toFixed(1).padStart(6), ' max', x[x.length - 1].toFixed(1).padStart(6), ` of ${x.length}`); }
