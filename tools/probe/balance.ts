/**
 * Is a man who punches on his feet? Hips along the line from back foot to front foot (0 back, 1 front), width of the stance, drop of the hips and pitch of the trunk.
 *   npx tsx tools/probe/balance.ts Jab Cross --dist 1.45 --fighters 1,0
 */
import { createMatch, stepMatch } from '../../src/sim';
import { STRIKE_MAP } from '../../src/sim/combat/strikemap';
import { STRIKES } from '../../src/sim/combat/strikes';
import type { InputFrame } from '../../src/shared/input';
import { StrikeId } from '../../src/shared/ids';
import { cloneState } from '../../src/shared/stateCodec';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { ROSTER } from '../../src/data/roster';

const argv = process.argv.slice(2), names: string[] = [], opt: Record<string, string> = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = argv[++i]; else names.push(argv[i]);
const F = (opt.fighters ?? '1,0').split(',').map(Number) as [number, number], clips = nodeClips(), none: InputFrame = { b: 0, mx: 0, mz: 0 };
for (const name of names) {
  const id = StrikeId[name as keyof typeof StrikeId], d = STRIKES[id], s = createMatch({ seed: 7, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), dist = +(opt.dist ?? d.bestRange + 0.02);
  s.fighters[0].z = -dist / 2; s.fighters[1].z = dist / 2; const an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, clips), e = STRIKE_MAP.find((x) => x.strike === id)!; let prev = cloneState(s), y0 = 0;
  const adv = (i: InputFrame): void => { prev = cloneState(s); stepMatch(s, [i, none]); an.update(prev, s, 1, 1 / 60); };
  for (let i = 0; i < 30; i++) adv(none);
  console.log(`${name} at ${dist.toFixed(2)} m: tick, hips along stance, stance cm, hip drop cm, trunk pitch deg, root z cm`);
  for (let t = 0; t <= d.startup * 1.5 + d.active + d.recovery * 1.5 + 14; t++) {
    adv({ b: t < 2 ? e.button | e.mods : 0, mx: 0, mz: 0 }); const f = an.f[0], P = an.pose(0).P, R = f.rig, l = f.feet.f[0].z > f.feet.f[1].z ? 0 : 1, a = f.feet.f[l], b = f.feet.f[1 - l], h = P[0], w = a.z - b.z, n = P[R.id.neck]; if (!t) y0 = h[1];
    if (t % 3 === 0) console.log(String(t).padStart(4), ((h[2] - b.z) / w).toFixed(2), (w * 100).toFixed(0).padStart(4), ((y0 - h[1]) * 100).toFixed(1).padStart(6), ((Math.atan2(n[2] - h[2], n[1] - h[1]) * 180) / Math.PI).toFixed(0).padStart(4), (s.fighters[0].z * 100).toFixed(0).padStart(5), `${a.down ? '' : 'front up '}${b.down ? '' : 'back up'}`, s.fighters[0].action.t, '| front', (a.x*100).toFixed(0), ((a.z - s.fighters[0].z) * 100).toFixed(0), 'back', (b.x*100).toFixed(0), ((b.z - s.fighters[0].z) * 100).toFixed(0), 'held', +a.held, +b.held, 'x', (s.fighters[0].x*100).toFixed(0));
  }
}
