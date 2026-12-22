/**
 * Is a player's own man where his keys expect him, on the left of the picture? CPU fights with the animation and the
 * broadcast camera running, no browser. Counts all play in which they are apart, one of them down included: tied up
 * and on the floor together the keys have a frame of their own.   npx tsx tools/probe/sides.ts [--n 1] [--ticks 12000] [--level 2]
 */
import { Vector3 } from 'three';
import { cameraFor } from '../../src/app/fight';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { Operator, outline, subject } from '../../src/render/gfx/camera';
import { MatchPhase } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
const a = process.argv.slice(2), opt = (n: string, d: string): string => { const i = a.indexOf('--' + n); return i < 0 ? d : a[i + 1]; }, N = +opt('n', '1'), T = +opt('ticks', '12000'), level = +opt('level', '2') as 2, V = new Vector3();
let live = 0, lying = 0, swings = 0, wrong = 0, cuts = 0, fights = 0; const spells: number[] = [], turn: number[] = [], after: Record<string, number> = {};
for (let w = 0; w < 2; w++) for (let i = 0; i < 4; i++) for (let k = 0; k < N; k++) for (const local of [0, 1] as const) {
  const F: [number, number] = [w * 4 + i, w * 4 + ((i + 1 + k) % 4)], seed = 171 + w * 100 + i * 10 + k, s = createMatch({ seed, weightClass: w, fighters: F, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, level, seed * 3 + 1), createCpu(1, level, seed * 5 + 2)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips()), op = new Operator(), S: [ReturnType<typeof subject>, ReturnType<typeof subject>] = [subject(), subject()]; op.cam.aspect = 16 / 9; let run = 0, was = 'start', yaw = op.yaw, far = 0, still = 0; fights++;
  const end = (): void => { if (run) { spells.push(run); after[was] = (after[was] ?? 0) + run; } run = 0; };
  for (let t = 0; t < T && s.phase !== MatchPhase.Over; t++) {
    const p = cloneState(s); stepMatch(s, [cpu[0].think(s), cpu[1].think(s)]); an.update(p, s, 1, 1 / 60); op.set(cameraFor(s)); let ground = 0;
    for (let q = 0; q < 2; q++) { const o = S[q], P = an.f[q].pose, id = P.rig.id, v = an.v[q]; o.x = (v.x + P.P[id.upper][0]) / 2; o.z = (v.z + P.P[id.upper][2]) / 2; o.yaw = v.yaw; o.top = P.P[id.head][1] + 0.2; o.sx = P.P[id.head][0] - P.P[id.hips][0]; o.sz = P.P[id.head][2] - P.P[id.hips][2]; ground = Math.max(ground, 1 - Math.min(1, Math.max(0, (P.P[id.hips][1] - 0.45) / 0.3))); outline(o, P, v.x, v.z); }
    op.update(1 / 60, S, local, s, ground); const d = Math.abs(op.yaw - yaw - 2 * Math.PI * Math.round((op.yaw - yaw) / (2 * Math.PI))); yaw = op.yaw;
    if (s.phase !== MatchPhase.Fighting) { end(); was = 'bell'; continue; } if (t > 5 && op.cutNow) cuts++; else turn.push(d * 60); if (s.phase === MatchPhase.Fighting && !op.cutNow && d * 60 > 0.5) { far += d; still = 0; } else if (++still > 10) { if (far > 1.75) swings++; far = 0; }
    if (s.grapple.pos) { end(); was = 'grappling'; continue; }
    const down = s.fighters.some((f) => f.mode !== 0); if (down) lying++; live++; const x = (q: number): number => V.set(s.fighters[q].x, 1, s.fighters[q].z).project(op.cam).x; if (x(local) > x(1 - local)) { wrong++; run++; } else { end(); was = down ? 'down' : 'standing'; }
  } end();
}
const q = (v: number[], p: number): number => [...v].sort((x, y) => x - y)[Math.floor(p * (v.length - 1))] ?? 0;
console.log(`${fights} fights, ${(live / 3600).toFixed(0)} minutes apart (${(lying / 60).toFixed(0)} s of them with a man down): own man on the wrong side ${((100 * wrong) / live).toFixed(2)}% of the time, ${spells.length} spells, seconds p50 ${(q(spells, 0.5) / 60).toFixed(2)} p90 ${(q(spells, 0.9) / 60).toFixed(2)} longest ${(q(spells, 1) / 60).toFixed(2)}`);
console.log(`began after:`, Object.fromEntries(Object.entries(after).map(([k, v]) => [k, `${(v / 60).toFixed(1)} s`])), `cuts during rounds ${cuts}, ${(cuts / fights).toFixed(1)} a fight; swings of over 100 degrees ${swings}; camera turning, degrees a second: p99 ${((q(turn, 0.99) * 180) / Math.PI).toFixed(0)} max ${((q(turn, 1) * 180) / Math.PI).toFixed(0)}`);
