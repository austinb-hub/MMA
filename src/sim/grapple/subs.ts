/** OWNER: Agent 2. Submissions as a contest of reading and timing. Explained in docs/GRAPPLING.md, "The submission pad". */
import type { InputFrame } from '../../shared/input';
import { Btn, held } from '../../shared/input';
import type { Emit, MatchState } from '../../shared/state';
import { Mode, Sub, SubStage } from '../../shared/ids';
import { approach, clamp, clamp01 } from '../../shared/math';
import { rand } from '../../shared/rng';
import { fatigueOf } from '../combat/condition';
import { attrOf, tire } from './contest';
import { STICK_MIN, Fam, cmdFam, cmdDir } from './scheme';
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
  /** Grip and answer travel per tick, for average skill. */
  slewA: 0.056, slewD: 0.034,
  /** Closer than this to the attacker's marker counts as covering it. */
  cover: 0.36,
  /** Grip must be still this long before a squeeze bites. */
  set: 5,
  tighten: 0.0068, loosen: 0.0008, strain: 0.003,
  escape: 0.0145, leak: 0.0014,
  commitGood: 0.2, commitBad: 0.09, commitCd: 42,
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
  u.id = e.sub; u.attacker = who; u.stage = SubStage.Setup; u.t = 0; u.progress = 0; u.tightness = 0.1; u.defense = 0;
  u.ax = 0; u.ay = 0; u.dx = 0; u.dy = 0; u.danger = 0; u.still = 0; u.cdA = 20; u.cdD = 0;
  s.grapple.edge = subAdvantage(s, who, e.sub, e.ease) + bonus + (rand(s) - 0.5) * 2 * ST.roll;
  s.fighters[who].stats.subAttempts++;
  tire(s, who, 0.04);
  emit({ type: 'sub', tick: s.tick, who, sub: e.sub, stage: SubStage.Setup, outcome: 'attempt' });
}
export function lockSub(s: MatchState, tightness: number, emit: Emit): void {
  const u = s.grapple.sub;
  u.stage = SubStage.Locked; u.t = 0; u.progress = 0; u.tightness = clamp(tightness, 0.2, 0.6); u.defense *= 0.5; u.still = 0; u.cdA = 0;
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

  // ---------------------------------------------------------------- the pad
  const qa = 1 + clamp((aa.submissions - 60) * 0.0085, -0.22, 0.32), qd = (1 + clamp((ad.submissionDefense - 60) * 0.006, -0.2, 0.25)) * stunned;
  const sa = ST.slewA * qa * (1 - 0.3 * fatigueOf(a)), sd = ST.slewD * qd * (1 - 0.3 * fatigueOf(d)) * (guard ? 0.85 : 1);
  const ox = u.ax, oy = u.ay;
  u.ax = approach(u.ax, axis(ia.mx), sa); u.ay = approach(u.ay, axis(ia.mz), sa);
  u.dx = approach(u.dx, axis(id.mx), sd); u.dy = approach(u.dy, axis(id.mz), sd);
  const moved = Math.abs(u.ax - ox) + Math.abs(u.ay - oy);
  u.still = moved > 0.004 ? 0 : u.still + 1;
  if (moved > 0) tire(s, A, moved * 0.0016);
  const ex = u.ax - u.dx, ey = u.ay - u.dy, gap = Math.sqrt(ex * ex + ey * ey), covered = gap < ST.cover;
  const squeeze = held(ia, Btn.Sub), set = u.still >= ST.set, spent = a.stamina < 0.06;
  if (squeeze && set && !covered) {
    u.tightness += ST.tighten * qa * clamp01((gap - ST.cover) / 0.6 + 0.25) * clamp(0.85 + g.edge * 0.35, 0.45, 1.25) * (spent ? 0.45 : 1);
    tire(s, A, def.burn * 1.6);
  } else if (squeeze) { // straining against a defended grip: this is how arms blow up
    u.tightness -= set ? ST.strain : ST.loosen * 0.5;
    tire(s, A, def.burn * (set ? 3 : 1.8));
  } else u.tightness -= u.still > 110 ? ST.loosen * 5 : ST.loosen; // resting on it is letting it go
  if (covered) {
    u.defense += ST.escape * def.slip * qd * (guard ? 1.3 : 1) * clamp(1 - g.edge * 0.4, 0.5, 1.5);
    tire(s, D, guard ? 0.0005 : 0.0002);
  } else u.defense = Math.max(0, u.defense - ST.leak);
  if (commit) {
    u.cdD = ST.commitCd; tire(s, D, 0.014);
    if (covered) { u.defense += ST.commitGood * def.slip * qd; u.tightness -= 0.05; }
    else { u.tightness += ST.commitBad; u.defense = Math.max(0, u.defense - 0.12); }
  }
  // a very long hold always loosens
  if (u.t > 900) u.tightness -= 0.002;
  u.tightness = clamp01(u.tightness);
  // ---------------------------------------------------------------- change submission
  if (cmd !== 0 && (cmdFam(cmd) === Fam.G || cmdFam(cmd) === Fam.Alt) && u.cdA === 0) {
    const role = g.top === A ? 0 : 1, t = chainTarget(g.pos, role, u.id, cmdDir(cmd));
    if (t !== Sub.None) {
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
    u.danger = clamp01(u.danger + def.bite * u.tightness * (covered ? 0.25 : 1) * (squeeze ? 1 : 0.4));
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
