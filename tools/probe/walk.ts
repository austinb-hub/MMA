/**
 * Walking as a person does it on the stick, measured on the drawn body: is he over his feet, do standing feet stand, are steps steps?
 *   npx tsx tools/probe/walk.ts [--f 0,1] [--case fwd,back,left,right,fwdL,stopgo,taps,turn,burst] [--trace fwd] [--strip out.png --every 3 --frames 24 --from 0]
 * All along the way he travels, centimetres. lean: neck ahead of the hips. ahead: middle of the trunk ahead of the middle of his feet, less what it is
 * when he stands still. out: how far his weight is outside the feet (0: over them). slip: a standing foot moves. drag: both feet stand, hips go on.
 */
import { createMatch, stepMatch } from '../../src/sim';
import { Btn, type InputFrame } from '../../src/shared/input';
import { cloneState } from '../../src/shared/stateCodec';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';
import { pairOf, rigOf } from './people';
import { BLUE, RED, Sheet, meshOf, orbit, skin } from '../assets/soft';
const a = process.argv.slice(2), opt = (n: string, d = ''): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
type Go = (t: number) => [number, number, number?];
const N = 127, CASES: Record<string, { d: number; go: Go; T: number }> = {
  fwd: { d: 4.4, T: 100, go: () => [N, 0] }, back: { d: 1.2, T: 100, go: () => [-N, 0] }, left: { d: 2, T: 140, go: () => [0, -N] }, right: { d: 2, T: 140, go: () => [0, N] }, fwdL: { d: 3.6, T: 110, go: () => [90, -90] }, half: { d: 3.6, T: 140, go: () => [64, 0] },
  stopgo: { d: 4.2, T: 150, go: (t) => [t % 50 < 26 ? N : 0, 0] }, taps: { d: 4, T: 150, go: (t) => [t % 24 < 8 ? N : 0, 0] }, turn: { d: 2.4, T: 150, go: (t) => [t % 60 < 30 ? N : -N, 0] }, guard: { d: 4.2, T: 110, go: () => [N, 0, Btn.Guard] },
  jabs: { d: 4.4, T: 130, go: (t) => [N, 0, t % 32 < 3 ? Btn.LeadPunch : 0] }, combo: { d: 4.4, T: 110, go: (t) => [N, 0, t % 60 < 3 ? Btn.LeadPunch : t % 60 > 12 && t % 60 < 16 ? Btn.RearPunch : 0] }, dash: { d: 4.4, T: 110, go: (t) => [N, 0, t % 55 < 3 ? Btn.Burst : 0] }, kick: { d: 3.4, T: 130, go: (t) => [N, 0, t % 65 > 30 && t % 65 < 34 ? Btn.RearKick : 0] },
};
const clips = nodeClips(), q = (x: number[], p: number): number => { const s = [...x].sort((u, v) => u - v); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; }, cm = (x: number): string => (x * 100).toFixed(1).padStart(6);
const pairs = opt('f', '0,1 2,3 4,5 7,6').split(' ').map((p) => pairOf(p.replace(',', '-'))), names = opt('case', Object.keys(CASES).join(',')).split(','), trace = opt('trace'), strip = opt('strip');
const E = +opt('every', '3'), K = +opt('frames', '24'), from = +opt('from', '0'), W = +opt('w', '170'), H = 250, sheet = strip ? new Sheet(K * W, names.length * pairs.length * H) : null; let row = 0;
console.log('case      speed   lean p50  p95    ahead p50  p95  max   out p95  max   slip p95  max   drag%   steps/s  step len  air%  far foot p95');
for (const n of names) { const all: Record<string, number[]> = {}, put = (k: string, v: number): void => { (all[k] ??= []).push(v); }; let steps = 0, ticks = 0, drag = 0, air = 0, both = 0;
  for (const F of pairs) {
    const c = CASES[n], s = createMatch({ seed: 5, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), an = new MatchAnim([rigOf(F[0]), rigOf(F[1])], F, clips), none: InputFrame = { b: 0, mx: 0, mz: 0 }, still = { ahead: 0, lean: 0, n: 0 }, mesh = sheet ? F.map(meshOf) : [];
    s.fighters[0].x = s.fighters[1].x = 0; s.fighters[0].z = -c.d / 2 * (n === 'back' ? 0.1 : 1); s.fighters[1].z = s.fighters[0].z + c.d; let was: number[][] | null = null, wasDown = [true, true], lift: number[][] = [[0, 0], [0, 0]], hipWas = [0, 0], shot = 0;
    for (let t = -60; t < c.T; t++) {
      const g: [number, number, number?] = t < 0 ? [0, 0] : c.go(t), p = cloneState(s), inp: InputFrame = { b: g[2] ?? 0, mx: g[0], mz: g[1] }; stepMatch(s, [inp, none]); an.update(p, s, 1, 1 / 60);
      const P = an.pose(0).P, id = an.pose(0).rig.id, f = s.fighters[0], fe = an.f[0].feet.f, xz = (b: string): number[] => [P[id[b]][0], P[id[b]][2]], toe = [xz('toeL'), xz('toeR')], ank = [xz('footL'), xz('footR')], hips = xz('hips'), neck = xz('neck'), up = xz('upper'), sp = Math.hypot(f.vx, f.vz), dir = sp > 0.25 ? [f.vx / sp, f.vz / sp] : [Math.sin(f.yaw), Math.cos(f.yaw)], on = (v: number[]): number => v[0] * dir[0] + v[1] * dir[1];
      const foot = [0, 1].map((i) => (on(toe[i]) + on(ank[i])) / 2), mid = (foot[0] + foot[1]) / 2, body = 0.55 * on(hips) + 0.45 * on(up), lo = Math.min(on(ank[0]), on(ank[1]), on(toe[0]), on(toe[1])), hi = Math.max(on(ank[0]), on(ank[1]), on(toe[0]), on(toe[1])), fwd = [Math.sin(f.yaw), Math.cos(f.yaw)], onF = (v: number[]): number => v[0] * fwd[0] + v[1] * fwd[1];
      const dn = [fe[0].down, fe[1].down];
      if (t < 0 && t > -30) { still.ahead += (0.55 * onF(hips) + 0.45 * onF(up)) - (onF(toe[0]) + onF(ank[0]) + onF(toe[1]) + onF(ank[1])) / 4; still.lean += onF(neck) - onF(hips); still.n++; }
      if (t >= 0) { const face = dir[0] * fwd[0] + dir[1] * fwd[1], A0 = (still.ahead / still.n) * face, slip = [0, 1].map((i) => (was && dn[i] && wasDown[i] ? Math.hypot(toe[i][0] - was[i][0], toe[i][1] - was[i][1]) : 0)), ahead = body - mid - A0, out = Math.max(0, body - hi, lo - body), lean = on(neck) - on(hips) - (still.lean / still.n) * face;
        if (sp > 0.4) { put('sp', sp); put('lean', lean); put('ahead', ahead); put('out', out); put('slip', slip[0]); put('slip', slip[1]); put('far', Math.max(Math.abs(foot[0] - body), Math.abs(foot[1] - body))); ticks++; if (dn[0] && dn[1]) { both++; if (Math.hypot(hips[0] - hipWas[0], hips[1] - hipWas[1]) > 0.012) drag++; } if (!dn[0] && !dn[1]) air++; }
        for (let i = 0; i < 2; i++) { if (wasDown[i] && !dn[i]) lift[i] = toe[i]; if (!wasDown[i] && dn[i]) { steps++; put('len', Math.hypot(toe[i][0] - lift[i][0], toe[i][1] - lift[i][1])); } }
        if (opt('jumps')) for (let i = 0; i < 2; i++) if (slip[i] > 0.06) console.log('jump', n, F.join('v'), 't', t, 'foot', i, cm(slip[i]), 'drawn off plan', cm(Math.hypot(toe[i][0] - fe[i].x, toe[i][1] - fe[i].z)), 'before', cm(Math.hypot((was as number[][])[i][0] - fe[i].x, (was as number[][])[i][1] - fe[i].z)), 'since', fe[i].since.toFixed(2), 'dur', fe[i].dur.toFixed(2), 'v', sp.toFixed(2), 'act', f.action.kind, f.action.t);
        if (trace === n && F === pairs[0]) console.log(String(t).padStart(4), `v ${sp.toFixed(2)} lean ${cm(lean)} ahead ${cm(ahead)} root-mid ${cm(f.x * dir[0] + f.z * dir[1] - mid)} hips-root ${cm(on(hips) - f.x * dir[0] - f.z * dir[1])} out ${cm(out)} feet ${foot.map((v) => cm(v - on(hips))).join('')} ${dn.map((d, i) => (d ? '_' : i ? 'R' : 'L')).join('')} pitch ${((Math.atan2(on(neck) - on(hips), P[id.neck][1] - P[id.hips][1]) * 180) / Math.PI).toFixed(0)} hip y ${cm(P[id.hips][1])}`, opt('raw') ? fe.map((q) => `[${q.down ? 'down' : q.held ? 'held' : 'air '} t ${q.t.toFixed(2)}/${q.dur.toFixed(2)} at ${cm(q.x * dir[0] + q.z * dir[1] - f.x * dir[0] - f.z * dir[1])} to ${cm(q.gx * dir[0] + q.gz * dir[1] - f.x * dir[0] - f.z * dir[1])}${q.set ? ' set' : ''}${q.free ? ' free' : ''}]`).join(' ') + ` next ${(an.f[0].feet as unknown as { next: number }).next} act ${f.action.kind}:${f.action.t} opp ${Math.hypot(s.fighters[1].x - f.x, s.fighters[1].z - f.z).toFixed(2)}` : '');
      }
      if (sheet && t >= from && (t - from) % E === 0 && shot < K) { const cc = [P[0][0], 0.95, P[0][2]], turn = f.yaw; sheet.tile(shot++ * W, row * H, W, H, orbit(cc, -Math.PI / 2 + turn, 0.06, 3.4), [{ v: skin(mesh[0], an.pose(0)), m: mesh[0], rgb: BLUE }, { v: skin(mesh[1], an.pose(1)), m: mesh[1], rgb: RED }]); }
      was = toe; wasDown = dn; hipWas = hips;
    } row++;
  }
  const g = (k: string, p: number): string => cm(q(all[k] ?? [], p)); console.log(n.padEnd(8), q(all.sp ?? [], 0.5).toFixed(2).padStart(6), g('lean', 0.5), g('lean', 0.95), '  ', g('ahead', 0.5), g('ahead', 0.95), g('ahead', 0.999), '  ', g('out', 0.95), g('out', 0.999), '  ', g('slip', 0.95), g('slip', 0.999), '  ', ((100 * drag) / Math.max(1, ticks)).toFixed(0).padStart(4), '  ', ((60 * steps) / Math.max(1, ticks)).toFixed(1).padStart(5), g('len', 0.5), ((100 * air) / Math.max(1, ticks)).toFixed(0).padStart(6), '  ', g('far', 0.95));
}
if (sheet) sheet.save(strip);
