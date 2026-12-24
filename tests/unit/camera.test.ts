import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { cameraFor } from '../../src/app/fight';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { Operator, outline, subject } from '../../src/render/gfx/camera';
import { cloneState } from '../../src/shared/stateCodec';
import { SAFE_AREA } from '../../src/shared/renderer';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { Btn, NEUTRAL_INPUT, type InputFrame } from '../../src/shared/input';
import { isGround } from '../../src/sim/match/referee';

const PARTS = ['head', 'hips', 'handL', 'handR', 'footL', 'footR', 'toeL', 'toeR', 'shinL', 'shinR', 'farmL', 'farmR'];
/** Two computers fight, and until enough has been seen of the floor the first one goes and takes the other one there: no seed has to be lucky for it. */
function floored(s: ReturnType<typeof createMatch>, t: number, seen: number, both: () => [InputFrame, InputFrame]): [InputFrame, InputFrame] {
  const i = both(), g = s.grapple; if (t < 900 || seen > 200 || isGround(g.pos)) return i;
  const press = t % 30 < 2; return [{ b: press ? (g.pos ? Btn.Grapple : Btn.Grapple | Btn.Body) : 0, mx: 127, mz: 0 }, NEUTRAL_INPUT];
}
describe('broadcast camera', () => {
  // The lead found a grounded fighter's head and legs behind the score strip; the audit found 45% of standing pictures with feet there.
  for (const [W, H, fps] of [[1280, 720, 60], [900, 720, 15]]) it(`keeps every part of both bodies clear of the score strip and inside a ${W}x${H} picture at ${fps} fps`, () => {
    const F: [number, number] = [2, 3], s = createMatch({ seed: 88, weightClass: 0, fighters: F, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, 7), createCpu(1, 2, 11)], an = new MatchAnim([nodeRig(2), nodeRig(3)], F, nodeClips()), op = new Operator(), S: [ReturnType<typeof subject>, ReturnType<typeof subject>] = [subject(), subject()], V = new Vector3(), every = 60 / fps; op.cam.aspect = W / H; let ground = 0, pictures = 0;
    for (let t = 0; t < 5000; t++) {
      const p = cloneState(s); stepMatch(s, floored(s, t, ground * every, () => [cpu[0].think(s), cpu[1].think(s)])); an.update(p, s, 1, 1 / 60); if (t % every) continue; let low = 0;
      an.f.forEach((f, i) => { const o = S[i], P = f.pose, id = P.rig.id, v = an.v[i]; o.x = (v.x + P.P[id.upper][0]) / 2; o.z = (v.z + P.P[id.upper][2]) / 2; o.top = P.P[id.head][1] + 0.2; o.sx = P.P[id.head][0] - P.P[0][0]; o.sz = P.P[id.head][2] - P.P[0][2]; low = Math.max(low, 1 - Math.min(1, Math.max(0, (P.P[0][1] - 0.45) / 0.3))); outline(o, P, v.x, v.z); });
      op.set(cameraFor(s)); op.update(every / 60, S, 0, s, low); if (op.mode !== 'broadcast') continue; pictures++; if (low > 0.5) ground++;
      for (const f of an.f) for (const b of PARTS) { const q = f.pose.P[f.rig.id[b]]; V.set(q[0], q[1], q[2]).project(op.cam); const y = (V.y + 1) / 2; if (y < SAFE_AREA.bottom - 1e-6 || y > 1 || Math.abs(V.x) > 1) throw new Error(`${b} at x ${V.x.toFixed(2)} height ${y.toFixed(2)}, tick ${s.tick}`); }
    }
    expect(pictures).toBeGreaterThan(1000); expect(ground).toBeGreaterThan(100);
  }, 240000);
});
