/**
 * Does the operator keep the fight in the picture? CPU fights with the animation and the broadcast camera running, no browser.
 * Counts pictures in which any part of a body is under the score strip or off the side, and how far off centre the pair is.
 *   npx tsx tools/probe/framing.ts [--n 1] [--fps 60] [--w 1280 --h 720]
 */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { MatchPhase } from '../../src/shared/ids';
import { cameraFor } from '../../src/app/fight';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { Operator, outline, subject } from '../../src/render/gfx/camera';
import { SAFE_AREA } from '../../src/shared/renderer';
import { Vector3 } from 'three';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '1'), T = +opt('ticks', '9000'), fps = +opt('fps', '60'), W = +opt('w', '1280'), H = +opt('h', '720'), every = Math.max(1, Math.round(60 / fps));
const mod = opt('camera', ''), Op: typeof Operator = mod ? (await import(mod)).Operator : Operator, strip = SAFE_AREA.bottom, V = new Vector3();
const S = { stand: { n: 0, hud: 0, off: 0, mid: [] as number[], jerk: [] as number[], size: [] as number[] }, ground: { n: 0, hud: 0, off: 0, mid: [] as number[], jerk: [] as number[], size: [] as number[] } }; let worst = [0, ''] as [number, string];
for (let w = 0; w < 2; w++) for (let i = 0; i < 4; i++) for (let k = 0; k < N; k++) {
  const F: [number, number] = [w * 4 + i, w * 4 + ((i + 1 + k) % 4)], seed = 71 + w * 100 + i * 10 + k, s = createMatch({ seed, weightClass: w, fighters: F, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, seed * 3 + 1), createCpu(1, 2, seed * 5 + 2)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips()), op = new Op(), sub: [ReturnType<typeof subject>, ReturnType<typeof subject>] = [subject(), subject()];
  op.cam.aspect = W / H; let lx = 0, lv = 0;
  for (let t = 0; t < T && s.phase !== MatchPhase.Over; t++) {
    const p = cloneState(s); stepMatch(s, [cpu[0].think(s), cpu[1].think(s)]); an.update(p, s, 1, 1 / 60); if (t % every) continue; op.set(cameraFor(s)); let ground = 0;
    for (let q = 0; q < 2; q++) { const o = sub[q], P = an.f[q].pose, id = P.rig.id, v = an.v[q]; o.x = (v.x + P.P[id.upper][0]) / 2; o.z = (v.z + P.P[id.upper][2]) / 2; o.yaw = v.yaw; o.top = P.P[id.head][1] + 0.2; for (const b of ['upper', 'shinL', 'shinR', 'handL', 'handR']) o.top = Math.max(o.top, P.P[id[b]][1]); o.sx = P.P[id.head][0] - P.P[id.hips][0]; o.sz = P.P[id.head][2] - P.P[id.hips][2]; ground = Math.max(ground, 1 - Math.min(1, Math.max(0, (P.P[id.hips][1] - 0.45) / 0.3))); outline(o, P, v.x, v.z); }
    op.update(every / 60, sub, 0, s, ground); if (op.mode !== 'broadcast' || t < 30) continue; const R = ground > 0.5 ? S.ground : S.stand; let low = 0, off = 0, x0 = 9, x1 = -9, y0 = 9, y1 = -9; R.n++;
    for (const f of an.f) for (const b of ['head', 'hips', 'handL', 'handR', 'footL', 'footR', 'toeL', 'toeR', 'shinL', 'shinR', 'farmL', 'farmR']) { const q = f.pose.P[f.rig.id[b]]; V.set(q[0], q[1], q[2]).project(op.cam); const y = (1 - V.y) / 2, x = (V.x + 1) / 2; low = Math.max(low, y - (1 - strip)); off = Math.max(off, -x, x - 1, -y); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (low > 0) R.hud++; if (off > 0) R.off++; if (Math.max(low, off) > worst[0]) worst = [Math.max(low, off), `${F.join()} seed ${seed} tick ${s.tick}`]; R.size.push(Math.max((y1 - y0) / (1 - strip), x1 - x0)); R.mid.push(Math.abs((x0 + x1) / 2 - 0.5)); const vx = op.cam.position.length() - lx; lx = op.cam.position.length(); R.jerk.push(Math.abs(vx - lv)); lv = vx;
  }
}
const q = (v: number[], p: number): string => { const o = [...v].sort((x, y) => x - y); return ((o[Math.floor(p * (o.length - 1))] ?? 0) * 100).toFixed(1); };
for (const [k, r] of Object.entries(S)) console.log(`${k.padEnd(7)} ${r.n} pictures   under the strip ${((100 * r.hud) / Math.max(1, r.n)).toFixed(2)}%   out of the picture ${((100 * r.off) / Math.max(1, r.n)).toFixed(2)}%   off centre, % of width: p50 ${q(r.mid, 0.5)} p95 ${q(r.mid, 0.95)} max ${q(r.mid, 1)}   fills, % of the free height or the width: p10 ${q(r.size, 0.1)} p50 ${q(r.size, 0.5)}   camera jolt, cm per picture: p99 ${q(r.jerk, 0.99)} max ${q(r.jerk, 1)}`);
console.log(`worst ${(worst[0] * 100).toFixed(1)}% of the picture, ${worst[1]}`);
