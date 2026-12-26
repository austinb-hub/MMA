/** OWNER: Agent 1. Standing combat. Everything other modules may use is exported from here. See docs/COMBAT.md. */
import type { InputFrame } from '../../shared/input';
import { Btn, NEUTRAL_INPUT } from '../../shared/input';
import type { Emit, FighterState, MatchState } from '../../shared/state';
import { ActionKind, MatchPhase, Mode, Phase, Spot } from '../../shared/ids';
import { ROSTER } from '../../data/roster';
import { clearAction, stepCondition } from './condition';
import { remark } from './impact';
import { buildVolumes } from './body';
import { effortOf, resolveContact, stepAction, stepHurt, stepInput } from './fight';
import { fenceGap, separate, stepMovement, stepPosture } from './move';

export { FINISHERS, STRIKES, STANDING_STRIKES, isFinisher, isKick, isLegStrike } from './strikes';
export { STRIKE_MAP, buttonsFor, mapStrike } from './strikemap';
export { neutralHeadY, neutralHeadForward, rangeScale, strikePoint } from './body';
export { StrikeOutcome, TUNE, applyStrike, clearAction, fatigueOf, knockDown, legDamage, legGone, mobility, recoverBetweenRounds, resolveStrikeTiming, spendStamina, stepCondition, vision } from './condition';
export type { StrikeOpts, Timing } from './condition';
export { inCombination, onCourse, strikeFor } from './fight';
export { flowsInto } from './chain';
export { COMBO_BOOK, ENDINGS, LONGEST, canEnd, endingFor, goesOn, isCombination, nameOf, seqLength, type BookCombo } from './comboBook';
export { FEINT_DIR, fenceGap } from './move';

export function createFighterState(def: number, corner: number): FighterState {
  const zeros = (): number[] => new Array(Spot.COUNT).fill(0);
  return {
    def, x: 0, z: corner === 0 ? -1.6 : 1.6, yaw: corner === 0 ? 0 : 3.141592653589793, vx: 0, vz: 0,
    stance: ROSTER[def].stance, mode: Mode.Standing, modeT: 0,
    action: { kind: 0, strike: 0, phase: 0, t: 0, startup: 0, active: 0, recovery: 0, power: 0, zone: 0, tx: 0, ty: 0, tz: 0, resolved: -1, dir: 0, combo: 0, seq: 0 },
    guard: 0, guardT: 0, headMove: 0, headT: 0, hx: 0, hy: 0, hz: 0, balance: 1, weight: 0,
    stamina: 1, staminaMax: 1, breath: 0,
    body: { head: 0, body: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0, trauma: 0, stun: 0, stunTicks: 0, knockdowns: 0, koRisk: 0, bleed: 0, wind: 0 },
    cuts: zeros(), swelling: zeros(), bruises: zeros(),
    react: { t: 9999, dur: 0, region: 0, spot: 0, strike: 0, result: 0, mag: 0, dx: 0, dy: 0, dz: 1 },
    prevButtons: 0, buffer: 0, bufferT: 0, next: 0,
    yawV: 0, guardWear: 0, guardCd: 0, taken: 0, storm: 0, beaten: 0, guardOut: 0, offbeat: 0, evade: 0, repeatId: 0, repeatN: 0, repeatT: 0, repeatId2: 0, repeatN2: 0, stagger: 0, crumpleT: 0, crumple: 0, downT: 0, kx: 0, kz: 0,
    fall: { n: 0, x: 0, z: 0, yaw: 0, vx: 0, vz: 0, hx: 0, hy: 0, hz: 0, stance: 0, region: 0, mag: 0, dx: 0, dy: 0, dz: 0, out: 0, ox: 0, oz: 0, oyaw: 0, rx: 0, rz: 0, seed: 0 },
    stats: { thrown: 0, landed: 0, sigLanded: 0, headLanded: 0, bodyLanded: 0, legLanded: 0, damage: 0, knockdowns: 0, tdAttempts: 0, tdLanded: 0, subAttempts: 0, controlTicks: 0, aggression: 0 },
  };
}

const OFF: InputFrame = { b: 0, mx: -96, mz: 0 }, OFF_ROUND: InputFrame = { b: 0, mx: -40, mz: 110 };
/** It has been stopped with both of them on their feet: the winner backs off, and there is room for the referee between them. */
function afterwards(s: MatchState, i: number): InputFrame {
  const a = s.fighters[i], b = s.fighters[1 - i]; if (s.phase !== MatchPhase.Stopped || s.winner !== i || s.phaseT < 14 || a.mode !== Mode.Standing || b.mode !== Mode.Standing) return NEUTRAL_INPUT;
  const dx = b.x - a.x, dz = b.z - a.z; return dx * dx + dz * dz > 2.1 * 2.1 ? NEUTRAL_INPUT : fenceGap(a) < 0.7 ? OFF_ROUND : OFF;
}

const tamed: [InputFrame, InputFrame] = [{ b: 0, mx: 0, mz: 0 }, { b: 0, mx: 0, mz: 0 }], NO_HOLDS = ~(Btn.Grapple | Btn.Sub), LEGS = Btn.LeadKick | Btn.RearKick, HITS = Btn.LeadPunch | Btn.RearPunch | LEGS;
/** Striking only: the buttons that hold do nothing, and while one is down the other is sent away and leaves him alone. */
function strikingOnly(s: MatchState, inputs: readonly [InputFrame, InputFrame]): readonly [InputFrame, InputFrame] {
  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i], o = s.fighters[1 - i], n = inputs[i], t = tamed[i]; t.b = n.b & NO_HOLDS; t.mx = n.mx; t.mz = n.mz;
    // Pulling a strike back stays; there is nothing to sprawl on.
    if (f.mode !== Mode.Standing || f.action.kind !== ActionKind.Strike) t.b &= ~Btn.Disengage;
    if (f.mode === Mode.KnockedDown) t.b &= ~HITS;
    else if (o.mode === Mode.KnockedDown || o.mode === Mode.GettingUp) {
      t.b &= Btn.Guard | Btn.Body; if (f.action.kind === ActionKind.Strike && f.action.phase === Phase.Startup) clearAction(f);
      const dx = o.x - f.x, dz = o.z - f.z, d = dx * dx + dz * dz, go = d < 2.3 * 2.3 ? (fenceGap(f) < 0.7 ? OFF_ROUND : OFF) : null; if (go) { t.mx = go.mx; t.mz = go.mz; } else t.mx = Math.min(d < 2.8 * 2.8 ? 0 : 127, t.mx);
    }
  }
  return tamed;
}

/** One tick of the fight while the fighters are apart. Order: hurt, input, feet, posture, strikes, contact, breath. */
export function stepCombat(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): void {
  for (let i = 0; i < 2; i++) { buildVolumes(s.fighters[i]); remark(i); }
  const live = s.phase === MatchPhase.Fighting; if (live && s.rules.striking) inputs = strikingOnly(s, inputs);
  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i], a = f.action; f.modeT++;
    // Waved off: what has not been thrown yet does not get thrown.
    if (!live && a.kind === ActionKind.Strike && a.phase === Phase.Startup) clearAction(f);
  }
  // Who acts first alternates, so neither corner owns simultaneous clinch attempts.
  const first = s.tick & 1;
  for (let k = 0; k < 2; k++) {
    const i = k ^ first, f = s.fighters[i]; if (f.mode === Mode.Walkout) continue;
    const inp = live ? inputs[i] : afterwards(s, i);
    stepHurt(s, i, inp, emit);
    stepInput(s, i, inp, emit); if (s.grapple.pos !== 0) return;
  }
  for (let i = 0; i < 2; i++) if (s.fighters[i].mode !== Mode.Walkout) { const inp = live ? inputs[i] : afterwards(s, i); stepMovement(s, i, inp); stepPosture(s, i, inp); }
  if (s.fighters[0].mode !== Mode.Walkout && s.fighters[1].mode !== Mode.Walkout) separate(s, emit);
  for (let k = 0; k < 2; k++) { const i = k ^ first; if (s.fighters[i].mode !== Mode.Walkout) stepAction(s, i, emit); if (s.grapple.pos !== 0) return; }
  if (live) for (let k = 0; k < 2; k++) { resolveContact(s, k ^ first, emit); if (s.grapple.pos !== 0) return; }
  for (let i = 0; i < 2; i++) stepCondition(s, i, effortOf(s, i));
}
