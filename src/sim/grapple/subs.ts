/**
 * OWNER: Agent 2. Submissions. The same weight and the same pushing as everywhere on the canvas (weight.ts), with one difference: here the middle is his and
 * the rim is freedom. The man who is caught pushes for the rim, whichever way he can; the one who has him holds him in the middle and squeezes.
 * Explained in docs/GRAPPLING.md, "Submissions".
 */
import type { InputFrame } from '../../shared/input';
import { Btn, held } from '../../shared/input';
import type { Emit, MatchState } from '../../shared/state';
import { Mode, Sub, SubStage } from '../../shared/ids';
import { approach, clamp, clamp01 } from '../../shared/math';
import { rand } from '../../shared/rng';
import { fatigueOf } from '../combat/condition';
import { attrOf, tire } from './contest';
import { STICK_MIN, Dir, Fam, cmdFam, cmdDir, cmdLane } from './scheme';
import { carryWeight, lies, stepWeight } from './weight';
import type { SubEntry } from './subTable';
import { SUB_DEFS, chainTarget, subEntry } from './subTable';

export const ST = {
  attrSpan: 62,
  /** How soon more skill, and more reasons of any kind, stop adding: x / (1 + bend * |x|). */
  attrBend: 2.5, bend: 2.5,
  /** The luck of the moment, either way. */ roll: 0.25,
  /** Setup: ticks to catch it at even odds, defence per tick with and without hands fighting. */
  setupTicks: 62, setupGuard: 0.0075, setupIdle: 0.0025, /** Hands fighting slow it to this. */ setupSlow: 0.76,
  /** A commit sooner than this cannot be a reaction. */
  tooEarly: 10,
  /** Inside this he is held, outside that he is on his way out; what is left of a push while squeezing; and of a caught man's push the deeper it is on. */
  held: 0.42, out: 0.62, squeezing: 0.46, caught: 0.95, deep: 0.1, sink: 0.75,
  tighten: 0.0039, loosen: 0.0012, strain: 0.0042,
  escape: 0.0175, leak: 0.0016,
  commitGood: 0.14, commitBad: 0.09, commitCd: 42,
  finishing: 0.72,
};
/** Attacker's edge in a submission, -1..1 or so. */
export function subAdvantage(s: MatchState, who: number, sub: number, ease: number): number {
  const g = s.grapple, a = attrOf(s, who), d = attrOf(s, 1 - who), top = g.top === who, me = s.fighters[who], op = s.fighters[1 - who];
  const atk = a.submissions * 0.75 + (top ? a.topControl : a.guardWork) * 0.25, def = d.submissionDefense * 0.8 + d.strength * 0.2;
  // skill opens the door; past a point more of it cannot make a man who answers correctly tap, nor a clumsy one hopeless
  const gap = (atk - def) / ST.attrSpan; let v = SUB_DEFS[sub].ease + ease + gap / (1 + ST.attrBend * Math.abs(gap));
  v += (g.control - 0.5) * 0.45 * (top ? 1 : -1);
  v += (fatigueOf(op) - fatigueOf(me)) * 0.4 + clamp((me.stamina - op.stamina) * 0.3, -0.2, 0.2);
  v += op.body.stun * 0.5 - me.body.stun * 0.3;
  // striking, posting or passing leaves an arm or the neck behind
  if (op.action.kind !== 0 && op.action.strike !== 0) v += 0.28;
  // sweat: late in a fight everything is harder to hold
  v -= clamp01(s.tick / 54000) * 0.12;
  return v / (1 + ST.bend * Math.abs(v)); // good reasons add up, but never to a certainty
}
export function startSub(s: MatchState, who: number, e: SubEntry, bonus: number, emit: Emit): void {
  const u = s.grapple.sub;
  carryWeight(s.grapple, 0.3, false);
  u.id = e.sub; u.attacker = who; u.stage = SubStage.Setup; u.t = 0; u.progress = 0; u.tightness = 0.1; u.defense = 0;
  u.ax = 0; u.ay = 0; u.dx = 0; u.dy = 0; u.danger = 0; u.still = 0; u.cdA = 20; u.cdD = 0;
  s.grapple.edge = subAdvantage(s, who, e.sub, e.ease) + bonus + (rand(s) - 0.5) * 2 * ST.roll;
  s.fighters[who].stats.subAttempts++;
  tire(s, who, 0.04);
  emit({ type: 'sub', tick: s.tick, who, sub: e.sub, stage: SubStage.Setup, outcome: 'attempt' });
}
export function lockSub(s: MatchState, tightness: number, emit: Emit): void {
  const u = s.grapple.sub;
  u.stage = SubStage.Locked; u.t = 0; u.progress = 0; u.tightness = clamp(tightness, 0.2, 0.6); u.defense *= 0.5; u.still = 0; u.cdA = 24; carryWeight(s.grapple, 0, false);
  emit({ type: 'sub', tick: s.tick, who: u.attacker, sub: u.id, stage: SubStage.Locked, outcome: 'advance' });
}
export function clearSub(s: MatchState): void {
  const u = s.grapple.sub;
  u.id = 0; u.attacker = -1; u.stage = 0; u.t = 0; u.progress = 0; u.tightness = 0; u.defense = 0;
  u.ax = 0; u.ay = 0; u.dx = 0; u.dy = 0; u.danger = 0; u.still = 0; u.cdA = 0; u.cdD = 0;
}
export enum SubResult { Going = 0, Escaped = 1, Finished = 2, LetGo = 3 }
const axis = (v: number): number => (v > STICK_MIN ? v / 127 : v < -STICK_MIN ? v / 127 : 0);

export function stepSub(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): SubResult {
  const g = s.grapple, u = g.sub, A = u.attacker, D = 1 - A, a = s.fighters[A], d = s.fighters[D], ia = inputs[A], id = inputs[D], def = SUB_DEFS[u.id];
  const aa = attrOf(s, A), ad = attrOf(s, D);
  const fresh = id.b & ~d.prevButtons, commit = (fresh & (Btn.Sub | Btn.Burst)) !== 0 && u.cdD === 0;
  const guard = held(id, Btn.Guard) && d.guardOut === 0;
  u.t++; if (u.cdA > 0) u.cdA--; if (u.cdD > 0) u.cdD--;
  const cmd = g.cmd[A];
  if (cmd !== 0 && cmdFam(cmd) === Fam.D) { g.cmd[A] = 0; return SubResult.LetGo; }
  const stunned = d.body.stunTicks > 0 ? 0.55 : 1;

  if (u.stage === SubStage.Setup) {
    const pace = clamp(0.62 + g.edge * 0.85, 0.2, 1.5) * (guard ? ST.setupSlow : 1) * (held(ia, Btn.Sub) || held(ia, Btn.Grapple) ? 1.1 : 0.95);
    u.progress = clamp01(u.progress + pace / ST.setupTicks);
    u.defense += (guard ? ST.setupGuard : ST.setupIdle) * clamp(0.9 - g.edge * 0.6, 0.25, 1.5) * stunned;
    u.tightness = 0.1 + 0.25 * u.progress;
    if (guard) tire(s, D, 0.00035);
    if (commit) {
      // Early recognition is the best defence there is; a late panic only helps a little.
      // Thrashing before there was anything to see is a guess, and leaves you slower to the real thing.
      const guess = u.t < ST.tooEarly;
      u.cdD = guess ? ST.commitCd * 2 : ST.commitCd;
      if (!guess) u.defense += u.progress < 0.45 ? 0.28 : 0.1;
      tire(s, D, 0.008);
    }
    if (u.defense >= 1) return SubResult.Escaped;
    if (u.progress >= 1) lockSub(s, 0.34 + g.edge * 0.15, emit);
    return SubResult.Going;
  }

  // ---------------------------------------------------------------- held in the middle, or out at the rim
  const qa = 1 + clamp((aa.submissions - 60) * 0.0085, -0.22, 0.32), qd = (1 + clamp((ad.submissionDefense - 60) * 0.006, -0.2, 0.25)) * stunned;
  const squeeze = held(ia, Btn.Sub) || held(ia, Btn.Grapple), spent = a.stamina < 0.06, mine = clamp(0.94 + g.edge * 0.2, 0.75, 1.15) * (squeeze ? ST.squeezing : 1), his = ST.caught * (1 - ST.deep * u.tightness);
  stepWeight(s, inputs, g.top === A ? mine : his, g.top === A ? his : mine, 1 + ST.sink * u.tightness);
  // where each of them is pushing, for whoever draws it or watches it
  u.ax = approach(u.ax, axis(ia.mx), 0.09); u.ay = approach(u.ay, axis(ia.mz), 0.09); u.dx = approach(u.dx, axis(id.mx), 0.09); u.dy = approach(u.dy, axis(id.mz), 0.09);
  const r = Math.sqrt(g.wx * g.wx + g.wz * g.wz), inside = r < ST.held, outside = r > ST.out; u.still = inside ? u.still + 1 : 0;
  if (squeeze) {
    if (inside) u.tightness += ST.tighten * qa * (1 - 0.55 * (r / ST.held)) * clamp(0.95 + g.edge * 0.35, 0.5, 1.3) * (spent ? 0.45 : 1);
    else u.tightness -= outside ? ST.strain : ST.loosen; // pulling at something that is already on its way out: this is how arms blow up
    tire(s, A, def.burn * (outside ? 3 : 1.7));
  } else u.tightness -= outside ? ST.loosen * 2 : ST.loosen * 0.5;
  if (r > ST.held) { u.defense += ST.escape * def.slip * qd * (guard ? 0.6 : 1) * clamp01((r - ST.held) / (0.85 - ST.held)) * clamp(1 - g.edge * 0.35, 0.55, 1.4); tire(s, D, 0.0002); }
  else u.defense = Math.max(0, u.defense - ST.leak);
  if (commit) { // everything he has, once: at the rim it takes him out, in the middle it only feeds the hold
    u.cdD = ST.commitCd; tire(s, D, 0.014);
    if (outside) { u.defense += ST.commitGood * def.slip * qd; u.tightness -= 0.06; }
    else if (inside) { u.tightness += ST.commitBad; u.defense = Math.max(0, u.defense - 0.12); }
  }
  // a very long hold always loosens
  if (u.t > 900) u.tightness -= 0.002;
  u.tightness = clamp01(u.tightness);
  // ---------------------------------------------------------------- change submission
  if (cmd !== 0 && cmdFam(cmd) === Fam.G && cmdDir(cmd) !== Dir.Unsaid && u.cdA === 0) {
    // He gets out that way, and that way lies the next one.
    const role = g.top === A ? 0 : 1, t = chainTarget(g.pos, role, u.id, cmdDir(cmd));
    if (t !== Sub.None && lies(g, A, cmdDir(cmd), cmdLane(cmd)) > 0.25) {
      g.cmd[A] = 0;
      // The better they were defending the old one, the more it opens the next.
      const tight = u.tightness, dfn = u.defense;
      const row = subEntry(g.pos, role, t)!;
      startSub(s, A, row, 0.12 + 0.2 * dfn, emit);
      u.progress = 0.35 + 0.3 * tight; u.defense = dfn * 0.45; u.cdA = 60;
      return SubResult.Going;
    }
  }
  // ---------------------------------------------------------------- stages
  if (u.stage === SubStage.Locked) {
    u.progress = clamp01(u.tightness / ST.finishing);
    u.danger = Math.max(0, u.danger - 0.002);
    if (u.tightness >= ST.finishing) { u.stage = SubStage.Finishing; emit({ type: 'sub', tick: s.tick, who: A, sub: u.id, stage: SubStage.Finishing, outcome: 'advance' }); }
  } else {
    u.danger = clamp01(u.danger + def.bite * u.tightness * (inside ? 1 : outside ? 0 : 0.4) * (squeeze ? 1 : 0.35));
    u.progress = u.danger;
    if (u.tightness < ST.finishing - 0.14) u.stage = SubStage.Locked;
  }
  if (u.danger >= 1) { finish(s, emit); return SubResult.Finished; }
  if (u.defense >= 1 || u.tightness <= 0) return SubResult.Escaped;
  return SubResult.Going;
}
function finish(s: MatchState, emit: Emit): void {
  const u = s.grapple.sub, D = 1 - u.attacker, d = s.fighters[D], def = SUB_DEFS[u.id], b = d.body;
  // Some people do not tap. Chokes put them to sleep; joints cost them the joint.
  const proud = rand(s) < 0.14;
  if (def.kind === 'choke') d.mode = proud ? Mode.Unconscious : Mode.Tapped;
  else {
    d.mode = Mode.Tapped;
    const hurt = proud ? 0.8 : 0.25, leg = u.id === Sub.Kneebar || u.id === Sub.HeelHook, left = s.grapple.side === 0;
    if (leg) { if (left) b.leftLeg = clamp01(b.leftLeg + hurt); else b.rightLeg = clamp01(b.rightLeg + hurt); }
    else if (left) b.leftArm = clamp01(b.leftArm + hurt); else b.rightArm = clamp01(b.rightArm + hurt);
  }
  d.modeT = 0;
  emit({ type: 'sub', tick: s.tick, who: u.attacker, sub: u.id, stage: SubStage.Finishing, outcome: 'finish' });
}
