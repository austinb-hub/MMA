/** OWNER: Agent 1. FOUNDATION STUB: movement, facing, one jab. Replace. */
import type { InputFrame } from '../../shared/input';
import { Btn, pressed } from '../../shared/input';
import type { Emit, FighterState, MatchState } from '../../shared/state';
import { ActionKind, Mode, Phase, Spot, StrikeId } from '../../shared/ids';
import { DT } from '../../shared/constants';
import { approach, forwardX, forwardZ, rightX, rightZ, yawTo } from '../../shared/math';
import { ROSTER, WEIGHT_CLASSES } from '../../data/roster';
import { tryEnterGrapple } from '../grapple';
import { constrainToCage } from '../cage';

export { STRIKES, STANDING_STRIKES, isKick, isLegStrike } from './strikes';
export { STRIKE_MAP, mapStrike } from './strikemap';
export { neutralHeadY, neutralHeadForward, rangeScale, strikePoint } from './body';
export { StrikeOutcome, applyStrike, clearAction, fatigueOf, knockDown, legGone, mobility, recoverBetweenRounds, resolveStrikeTiming, spendStamina, stepCondition, vision } from './condition';
export type { StrikeOpts, Timing } from './condition';

export function createFighterState(def: number, corner: number): FighterState {
  const zeros = (): number[] => new Array(Spot.COUNT).fill(0);
  return {
    def, x: 0, z: corner === 0 ? -1.6 : 1.6, yaw: corner === 0 ? 0 : 3.141592653589793, vx: 0, vz: 0,
    stance: ROSTER[def].stance, mode: Mode.Standing, modeT: 0,
    action: { kind: 0, strike: 0, phase: 0, t: 0, startup: 0, active: 0, recovery: 0, power: 0, zone: 0, tx: 0, ty: 0, tz: 0, resolved: -1, dir: 0, combo: 0 },
    guard: 0, guardT: 0, headMove: 0, headT: 0, hx: 0, hy: 0, hz: 0, balance: 1, weight: 0,
    stamina: 1, staminaMax: 1, breath: 0,
    body: { head: 0, body: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, trauma: 0, stun: 0, stunTicks: 0, knockdowns: 0, koRisk: 0, bleed: 0, wind: 0 },
    cuts: zeros(), swelling: zeros(), bruises: zeros(),
    react: { t: 9999, dur: 0, region: 0, spot: 0, strike: 0, result: 0, mag: 0, dx: 0, dy: 0, dz: 1 },
    prevButtons: 0, buffer: 0, bufferT: 0,
    yawV: 0, guardWear: 0, guardCd: 0, evade: 0, repeatId: 0, repeatN: 0, repeatT: 0, stagger: 0, crumpleT: 0, crumple: 0, downT: 0,
    stats: { thrown: 0, landed: 0, sigLanded: 0, headLanded: 0, bodyLanded: 0, legLanded: 0, damage: 0, knockdowns: 0, tdAttempts: 0, tdLanded: 0, subAttempts: 0, controlTicks: 0, aggression: 0 },
  };
}
export function stepCombat(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): void {
  const wc = WEIGHT_CLASSES[s.weightClass];
  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i], o = s.fighters[1 - i], inp = inputs[i], a = f.action;
    f.modeT++; f.yaw = yawTo(f.x, f.z, o.x, o.z);
    const mx = inp.mx / 127, mz = inp.mz / 127, sp = wc.moveSpeed;
    f.vx = approach(f.vx, (forwardX(f.yaw) * mx + rightX(f.yaw) * mz * 0.8) * sp, wc.accel * DT);
    f.vz = approach(f.vz, (forwardZ(f.yaw) * mx + rightZ(f.yaw) * mz * 0.8) * sp, wc.accel * DT);
    f.x += f.vx * DT; f.z += f.vz * DT;
    constrainToCage(f);
    if (a.kind === ActionKind.Strike) {
      a.t++;
      a.phase = a.t < a.startup ? Phase.Startup : a.t < a.startup + a.active ? Phase.Active : Phase.Recovery;
      if (a.t >= a.startup + a.active + a.recovery) { a.kind = 0; a.strike = 0; a.phase = 0; a.t = 0; }
    } else if (pressed(inp, f.prevButtons, Btn.LeadPunch)) {
      a.kind = ActionKind.Strike; a.strike = StrikeId.Jab; a.phase = Phase.Startup; a.t = 0; a.startup = 9; a.active = 3; a.recovery = 13; a.resolved = -1;
      a.tx = o.x; a.ty = 1.6; a.tz = o.z;
      emit({ type: 'strike', tick: s.tick, who: i, strike: StrikeId.Jab });
    }
  }
  const [p, q] = s.fighters;
  const dx = q.x - p.x, dz = q.z - p.z, d = Math.sqrt(dx * dx + dz * dz) || 1e-6;
  if (d < 0.62) { const k = (0.62 - d) / 2 / d; p.x -= dx * k; p.z -= dz * k; q.x += dx * k; q.z += dz * k; }
  for (let i = 0; i < 2; i++) if (d < 1 && pressed(inputs[i], s.fighters[i].prevButtons, Btn.Grapple) && tryEnterGrapple(s, i, 'tieUp', emit)) return;
}
