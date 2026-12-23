/**
 * The referee in a real fight: how he walks, what his arms do, and a strip of him from close by.
 *   npx tsx tools/probe/official.ts [--ticks 6000] [--seed 3] [--strip out.png --from 600 --every 6 --frames 20 --view 0.6] [--signals out.png]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { RefSignal } from '../../src/shared/ids';
import { MatchAnim } from '../../src/render/anim/match';
import { RefAnim } from '../../src/render/anim/referee';
import { Rig } from '../../src/render/body/rig';
import { loadRaw, nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { Sheet, loadKit, loadMesh, orbit, skin } from '../assets/soft';
const a = process.argv.slice(2), opt = (n: string, d = ''): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; };
const raw = loadRaw(), ref = new RefAnim(new Rig(raw, raw.bodies.referee)), seed = +opt('seed', '3'), F: [number, number] = [0, 1], R = ref.rig, id = R.id, T = +opt('ticks', '6000'), q = (x: number[], p: number): number => { const s = [...x].sort((u, v) => u - v); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
const s = createMatch({ seed, weightClass: 0, fighters: F, rounds: 3, roundSeconds: 300 }), c = [createCpu(0, 2, seed), createCpu(1, 2, seed + 9)], an = new MatchAnim([nodeRig(0), nodeRig(1)], F, nodeClips()), body = loadMesh('referee'), kit = loadKit('referee'), W = +opt('w', '180'), H = +opt('h', '300');
const film = opt('strip'), sig = opt('signals'), N = +opt('frames', '20'), E = +opt('every', '6'), from = +opt('from', '600'), view = +opt('view', '0.6'), show = (sh: Sheet, x: number, y: number, turn: number, yaw: number): void => { const P = ref.solver.pose, cc = [P.P[0][0], 0.95, P.P[0][2]]; sh.tile(x, y, W, H, orbit(cc, yaw + turn, 0.05, 3.3), [{ v: skin(body, P), m: body, rgb: [200, 160, 130] }, { v: skin(kit, P), m: kit, rgb: [70, 75, 90] }]); };
if (sig) { // every signal, from in front, over its time
  const L = [RefSignal.None, RefSignal.Watching, RefSignal.Fight, RefSignal.Stop, RefSignal.StandUp, RefSignal.Separate, RefSignal.WaveOff, RefSignal.Work, RefSignal.FightBack], at = [0, 8, 16, 26, 38, 60, 84, 100], sh = new Sheet(at.length * 2 * W, L.length * H);
  L.forEach((g, y) => { s.ref.x = 0; s.ref.z = -2; s.ref.yaw = 0; s.ref.vx = s.ref.vz = 0; let n = 0; for (let t = -90; t <= 100; t++) { const p = cloneState(s); s.ref.signal = t < 0 ? RefSignal.None : g; s.ref.t = Math.max(0, t); s.tick++; p.ref.signal = s.ref.signal; ref.update(p, s, 1, 1 / 60, g === RefSignal.Watching ? [[-0.5, 0.35, 0], [0.5, 0.4, 0.2]] as never : [[-0.5, 1.6, 0], [0.5, 1.6, 0]] as never, null); if (t === at[n]) { show(sh, n * 2 * W, y * H, 0.25, 0); show(sh, (n * 2 + 1) * W, y * H, 1.45, 0); n++; } } }); sh.save(sig); process.exit(0);
}
const sh = film ? new Sheet(N * W, H * 2) : null; let was: number[][] | null = null, down = [true, true], n = 0; const o: Record<string, number[]> = {}, put = (k: string, v: number): void => { (o[k] ??= []).push(v); }; let steps = 0, walk = 0, air = 0, hw: number[][] = [];
for (let t = 0; t < T && s.phase < 3; t++) {
  const p = cloneState(s); stepMatch(s, [c[0].think(s), c[1].think(s)]); an.update(p, s, 1, 1 / 60); ref.update(p, s, 1, 1 / 60, an.head, null); const P = ref.solver.pose.P, fe = (ref as unknown as { feet: { f: { down: boolean }[] } }).feet.f, r = s.ref, sp = Math.hypot(r.vx, r.vz), real = Math.hypot(r.x - p.ref.x, r.z - p.ref.z) * 60, toe = [P[id.toeL], P[id.toeR]].map((v) => [v[0], v[2]]), dn = fe.map((f) => f.down), mid = [(P[id.toeL][0] + P[id.toeR][0] + P[id.footL][0] + P[id.footR][0]) / 4, (P[id.toeL][2] + P[id.toeR][2] + P[id.footL][2] + P[id.footR][2]) / 4], hands = [P[id.handL], P[id.handR]].map((v) => [v[0] - P[0][0], v[1] - P[0][1], v[2] - P[0][2]]);
  put('speed', real); put('jerk', Math.abs(real - sp)); if (hw.length) put('hand', Math.max(...hands.map((v, i) => Math.hypot(v[0] - hw[i][0], v[1] - hw[i][1], v[2] - hw[i][2]))) * 60);
  if (was) for (let i = 0; i < 2; i++) if (dn[i] && down[i]) { const sl = Math.hypot(toe[i][0] - was[i][0], toe[i][1] - was[i][1]) * 100; put("slip", sl); if (sl > 5 && opt("why")) console.log("slip", t, sl.toFixed(1), "ref", sp.toFixed(2), real.toFixed(2), "fe", JSON.stringify(fe[i]).slice(0, 200)); }; if (real > 0.3) { walk++; put('off', Math.hypot(P[0][0] - mid[0], P[0][2] - mid[1]) * 100); if (!dn[0] && !dn[1]) air++; for (let i = 0; i < 2; i++) if (!down[i] && dn[i]) steps++; }
  put('wristY', Math.max(P[id.handL][1], P[id.handR][1])); hw = hands; was = toe; down = dn; if (sh && t >= from && (t - from) % E === 0 && n < N) { show(sh, n * W, 0, view, r.yaw); show(sh, n * W, H, view + Math.PI / 2, r.yaw); n++; }
}
console.log('walking', `${((100 * walk) / o.speed.length).toFixed(0)}% of the time, steps a second ${((60 * steps) / Math.max(1, walk)).toFixed(1)}, nothing on the canvas ${((100 * air) / Math.max(1, walk)).toFixed(1)}%`); for (const k of Object.keys(o)) console.log(k.padEnd(8), [0.5, 0.95, 0.99, 0.9999].map((x) => q(o[k], x).toFixed(2).padStart(8)).join('')); if (sh) sh.save(film);
