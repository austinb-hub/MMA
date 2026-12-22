/** One CPU fight with both bodies drawn: how far the drawn weapon is from the drawn body each time a blow lands, standing and held. */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { STRIKES } from '../../src/sim/combat';
import { ROSTER } from '../../src/data/roster';
import { cloneState } from '../../src/shared/stateCodec';
import { HitResult, Limb, MatchPhase, StrikeId } from '../../src/shared/ids';
import type { SimEvent } from '../../src/shared/state';
import { MatchAnim } from '../../src/render/anim/match';
import { PAIR_SPECS, SPECS } from '../../src/render/anim/strikeSpecs';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { v3 } from '../../src/render/core/q';

export interface ContactJob { fighters: [number, number]; seed: number; ticks: number }
const segPt = (p: ArrayLike<number>, a: ArrayLike<number>, b: ArrayLike<number>): number => { const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], l = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2], t = l > 0 ? Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l)) : 0; return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t); };
export function run({ fighters: f, seed, ticks }: ContactJob): [standing: number[], held: number[]] {
  const tip = v3(), air: [number[], number[]] = [[], []], an = new MatchAnim([nodeRig(f[0]), nodeRig(f[1])], f, nodeClips());
  const s = createMatch({ seed, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, seed * 3 + 1), createCpu(1, 2, seed * 5 + 2)];
  while (s.phase !== MatchPhase.Over && s.tick < ticks) {
    const p = cloneState(s), ev: SimEvent[] = []; stepMatch(s, [cpu[0].think(s), cpu[1].think(s)], (e) => ev.push(e)); an.update(p, s, 1, 1 / 60);
    for (const e of ev) {
      if (e.type !== 'contact' || e.result === HitResult.Slipped || e.result === HitResult.Miss) continue;
      const sp = (s.grapple.pos ? PAIR_SPECS[e.strike as StrikeId] : undefined) ?? SPECS[e.strike as StrikeId]; if (!sp) continue;
      const sd = STRIKES[e.strike], lead = s.fighters[e.who].stance === 0 ? 0 : 1, rear = sd.limb === Limb.RearHand || sd.limb === Limb.RearLeg; an.f[e.who].tip(tip, sp, rear ? 1 - lead : lead);
      const caps = an.f[e.victim].solver.caps; caps.update(); let d = 9; for (const c of caps.all) d = Math.min(d, segPt(tip, c.a, c.b) - c.r); air[s.grapple.pos ? 1 : 0].push(d);
    }
  }
  return air;
}
