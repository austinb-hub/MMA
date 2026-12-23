/**
 * What works against what, and when: every standing strike against every defence at every timing. The table behind src/sim/ai/answers.ts.
 *   npx tsx tools/probe/answers.ts        share of strikes that hurt (clean 1, partly 0.6), best timing in ticks before contact
 */
import { createMatch, stepMatch } from '../../src/sim';
import { ActionKind, HitResult, StrikeId as S } from '../../src/shared/ids';
import { Btn } from '../../src/shared/input';
import { STRIKES, isLegStrike, rangeScale } from '../../src/sim/combat';
import { ROSTER, fightersIn } from '../../src/data/roster';
import { pressFor } from '../../src/sim/ai/combos';
const G = Btn.Guard, B = Btn.Body, H = Btn.Head, X = Btn.Burst;
const DEF: Record<string, { b: number; mx?: number; mz?: number; hold: number }> = { nothing: { b: 0, hold: 0 }, high: { b: G, hold: 40 }, lowG: { b: G | B, hold: 40 }, check: { b: G | Btn.LeadKick, hold: 2 }, slipR: { b: H, mz: 127, hold: 16 }, slipL: { b: H, mz: -127, hold: 16 }, pull: { b: H, mx: -127, hold: 16 }, duck: { b: H, mx: 127, hold: 18 }, rollR: { b: H, mx: 127, mz: 127, hold: 18 }, rollL: { b: H, mx: 127, mz: -127, hold: 18 }, stepBack: { b: 0, mx: -127, hold: 40 }, dashBack: { b: X, mx: -127, hold: 3 }, dashSide: { b: X, mz: 127, hold: 3 }, sprawl: { b: Btn.Disengage, hold: 2 } };
const T = [22, 18, 15, 12, 10, 8, 7, 6, 5, 4, 3, 2], IDS = [S.Jab, S.Cross, S.LeadHook, S.RearHook, S.RearUppercut, S.Overhand, S.BodyCross, S.LeadBodyHook, S.LeadLowKick, S.RearLowKick, S.CalfKick, S.RearBodyKick, S.RearHeadKick, S.LeadHeadKick, S.RearTeep, S.LeadTeep, S.FrontKickHead, S.RearElbow, S.RearKnee, S.SpinningBackKick, S.SupermanPunch, S.FlyingKnee];
console.log(`${'strike'.padEnd(18)} start ${Object.keys(DEF).map((k) => k.padStart(9)).join('')}`);
for (const id of IDS) {
  const d = STRIKES[id], row: string[] = []; let st = 0, sn = 0;
  for (const [nm, a] of Object.entries(DEF)) {
    let best = 9, at = 0; for (const lead of nm === 'nothing' ? [1] : T) {
      let hurt = 0, n = 0;
      for (const w of [0, 1]) for (const x of fightersIn(w)) for (const y of fightersIn(w)) if (x !== y) for (let k = 0; k < 2; k++) {
        const s = createMatch({ seed: x * 97 + y * 13 + k * 7 + 5, weightClass: w, fighters: [x, y], rounds: 1, roundSeconds: 300 }), f = s.fighters[0], o = s.fighters[1], sc = rangeScale(ROSTER[x], isLegStrike(d)), D = (d.bestRange + d.step * 0.6) * sc; f.x = 0; f.z = -D / 2; o.x = 0; o.z = D / 2;
        const bits = pressFor(id, D / sc, false); let left = 99, res = -1;
        for (let t = 0; t < 90 && res < 0; t++) {
          if (f.action.kind === ActionKind.Strike) left = f.action.startup - f.action.t; const on = left <= lead && lead - left < a.hold;
          stepMatch(s, [{ b: t === 1 ? bits : 0, mx: 0, mz: 0 }, { b: on ? a.b : 0, mx: on ? a.mx ?? 0 : 0, mz: on ? a.mz ?? 0 : 0 }]); if (f.action.kind === ActionKind.Strike) { res = f.action.resolved; if (f.action.t === 1) { st += f.action.startup; sn++; } }
        }
        if (res < 0 && s.grapple.pos) res = HitResult.Caught; n++; hurt += res === HitResult.Clean ? 1 : res === HitResult.Partial ? 0.6 : 0;
      }
      if (hurt / n < best - 0.02) { best = hurt / n; at = lead; }
    }
    row.push(`${Math.round(best * 100)}@${at}`.padStart(9));
  }
  console.log(`${S[id].padEnd(18)} ${(st / sn).toFixed(0).padStart(5)} ${row.join('')}`);
}
