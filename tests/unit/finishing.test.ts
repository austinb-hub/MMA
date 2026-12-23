/** Punching down at a man who was just dropped: the simulation lets the two stand in one place and knows only a point to hit; the picture must not. */
import { expect, it } from 'vitest';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { cloneState } from '../../src/shared/stateCodec';
import { ActionKind, HitResult, Mode, StrikeId } from '../../src/shared/ids';
import type { SimEvent } from '../../src/shared/state';
import { STRIKES } from '../../src/sim/combat/strikes';
import { closest, segSeg } from '../../src/render/anim/collide';
import { MatchAnim } from '../../src/render/anim/match';
import { nodeClips, nodeRig } from '../../src/render/body/loadNode';

it('a man on the canvas is hit where he lies, by somebody who stands beside him and not in him', () => {
  let blows = 0, quiet = 0, deep = 0; const hit = closest();
  for (const [seed, F, from, to] of [[18, [4, 6], 8800, 9250], [31, [4, 6], 7700, 8130], [89, [5, 4], 5400, 5860], [95, [5, 4], 0, 360]] as [number, [number, number], number, number][]) { const s = createMatch({ seed, weightClass: 1, fighters: F, rounds: 3, roundSeconds: 300 }), cpu = [createCpu(0, 2, seed * 3 + 1), createCpu(1, 2, seed * 5 + 2)], an = new MatchAnim([nodeRig(F[0]), nodeRig(F[1])], F, nodeClips());
  for (let t = 0; t < to; t++) {
    const p = cloneState(s), ev: SimEvent[] = []; stepMatch(s, [cpu[0].think(s), cpu[1].think(s)], (e) => ev.push(e)); if (t < from) continue; an.update(p, s, 1, 1 / 60); const [a, b] = s.fighters; if (b.mode !== Mode.KnockedDown || b.modeT < 90) continue;
    const A = an.f[0].solver.caps, B = an.f[1].solver.caps; for (const e of ev) if (e.type === 'contact' && e.who === 0 && e.result !== HitResult.Miss) { const limb = STRIKES[e.strike].limb, lead = a.stance === 0 ? 0 : 1, P = an.f[0].solver.pose, h = P.P[P.rig.id[(limb === 0 ? lead : 1 - lead) ? 'handR' : 'handL']]; let gap = 9; for (const c of B.all) { segSeg(hit, h, h, c.a, c.b); gap = Math.min(gap, hit.d - c.r); } blows++; expect(gap, `${StrikeId[e.strike]} at tick ${s.tick}: wrist to skin`).toBeLessThan(0.2); }
    if (a.action.kind === ActionKind.None) { quiet++; let m = 0; for (const c of A.all) for (const q of B.all) { segSeg(hit, c.a, c.b, q.a, q.b); m = Math.max(m, c.r + q.r - hit.d); } if (m > 0.08) deep++; }
  } }
  expect(blows).toBeGreaterThan(2); expect(quiet).toBeGreaterThan(20); expect(deep / quiet).toBeLessThan(0.1);
}, 120000);
