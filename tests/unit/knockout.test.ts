/** The most watched moment of a fight: a man knocked out lies down and stays down, wherever the referee is standing. */
import { expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { cloneState } from '../../src/shared/stateCodec';
import { Mode } from '../../src/shared/ids';
import { MatchAnim } from '../../src/render/anim/match';
import { RefAnim } from '../../src/render/anim/referee';
import { loadRaw, nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { Rig } from '../../src/render/body/rig';

const N = { b: 0, mx: 0, mz: 0 };
it('nobody is thrown into the air by the legs of the man who came to help him, and he ends up lying down', () => {
  const raw = loadRaw(), clips = nodeClips(), high: string[] = [];
  for (const f of [[0, 1], [5, 4]] as [number, number][]) for (let k = 0; k < 12; k++) {
    const s = createMatch({ seed: 5 + k, weightClass: f[0] > 3 ? 1 : 0, fighters: f, rounds: 1, roundSeconds: 60 }), an = new MatchAnim([nodeRig(f[0]), nodeRig(f[1])], f, clips), ref = new RefAnim(new Rig(raw, raw.bodies.referee)); an.others = [ref.solver.caps];
    s.fighters[0].z = -0.6; s.fighters[1].z = 0.6; const a = (k * Math.PI) / 6; s.ref.x = Math.sin(a) * 1.1; s.ref.z = 0.6 + Math.cos(a) * 1.1;
    for (let t = 0; t < 190; t++) {
      const p = cloneState(s); if (t === 20) { const v = s.fighters[1]; v.mode = Mode.Unconscious; v.modeT = 0; Object.assign(v.react, { t: 0, mag: 1.2, strike: 3, region: 0, dx: Math.sin(a + 2), dy: 0.1, dz: Math.cos(a + 2) }); }
      stepMatch(s, [N, N]); an.update(p, s, 1, 1 / 60); ref.update(p, s, 1, 1 / 60, an.head, null);
      if (t < 75) continue; const low = Math.min(...an.pose(1).P.map((q) => q[1])), hips = an.pose(1).P[an.pose(1).rig.id.hips][1]; if (low > 0.15 || (t > 110 && hips > 0.6) || (t === 189 && hips > 0.4)) { high.push(`${f} referee at ${k * 30} degrees: lowest joint ${low.toFixed(2)} m, hips ${hips.toFixed(2)} m up, tick ${t}`); break; }
    }
  }
  expect(high).toEqual([]);
}, 60000);
