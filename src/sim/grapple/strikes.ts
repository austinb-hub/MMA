/** OWNER: Agent 2. When a clinch, ground or guard strike may start and how well it can land. Damage itself is combat's applyStrike. */
import type { InputFrame } from '../../shared/input';
import { Btn } from '../../shared/input';
import type { Emit, MatchState } from '../../shared/state';
import { ActionKind, Guard, HitResult, Limb, Mode, Move as M, Phase, Pos as P, StrikeId as S, Zone } from '../../shared/ids';
import { clamp, clamp01, dcos, dsin, lerp } from '../../shared/math';
import { rand } from '../../shared/rng';
import { ROSTER } from '../../data/roster';
import type { StrikeOpts, Timing } from '../combat/condition';
import { StrikeOutcome, applyStrike, clearAction, resolveStrikeTiming, spendStamina } from '../combat/condition';
import { STRIKES } from '../combat/strikes';
import { HEADS, POSITIONS } from './graph';
import { attrOf } from './contest';

const PUNCHES = Btn.LeadPunch | Btn.RearPunch, KICKS = Btn.LeadKick | Btn.RearKick;
export const STRIKE_BTNS = PUNCHES | KICKS;

/** Thai clinch posture below this = head pulled down far enough to knee. */
export const BROKEN = -0.35;
/** What a strike button means here, or None. `role` 0 top, 1 bottom. */
export function strikeFor(pos: number, role: number, btn: number, mods: number, posture = 0): S {
  const p = POSITIONS[pos], mod = (mods & Btn.Mod) !== 0, body = (mods & Btn.Body) !== 0, power = (mods & Btn.Power) !== 0;
  const punch = (btn & PUNCHES) !== 0, lead = (btn & (Btn.LeadPunch | Btn.LeadKick)) !== 0;
  if (!(role === 0 ? p.strikes.top : p.strikes.bottom)) return S.None;
  if (p.standing) {
    if (punch) return mod ? S.ClinchElbow : lead ? S.ClinchHook : S.ClinchUppercut;
    if (pos === P.SingleLegHold) return S.None; // standing on one leg
    if (pos === P.DoubleLegShot || pos === P.SingleLegShot || pos === P.FrontHeadlock) return S.ClinchKneeHead;
    if (body && lead) return S.ClinchFootStomp;
    if (lead) return S.ClinchKneeThigh;
    // A knee only reaches the head once the head has been dragged down to it.
    return power && pos === P.ThaiClinch && role === 0 && posture < BROKEN ? S.ClinchKneeHead : S.ClinchKneeBody;
  }
  if (role === 1) {
    if (!punch) return pos === P.OpenGuardStanding ? S.Upkick : S.None;
    return pos === P.OpenGuardStanding ? S.None : mod ? S.GuardElbow : S.GuardPunch;
  }
  if (!punch) return pos === P.SideControl || pos === P.Turtle || pos === P.NorthSouth || pos === P.SprawlPos || pos === P.SeatedFence ? S.GnpKneeBody : S.None;
  if (body) return S.GnpBody;
  if (mod) return pos === P.NorthSouth || pos === P.SprawlPos || pos === P.OpenGuardStanding ? S.GnpHammerfist : S.GnpElbow;
  if (pos === P.Turtle || pos === P.BackMount || pos === P.SprawlPos || pos === P.NorthSouth) return lead ? S.GnpHook : S.GnpHammerfist;
  return lead ? S.GnpHook : S.GnpStraight;
}
/** How much room and leverage the top has to hit from here. */
const LEVERAGE: readonly number[] = (() => {
  const t: number[] = new Array(P.COUNT).fill(0.8);
  t[P.Mount] = 1.12; t[P.BackMount] = 1.12; t[P.KneeOnBelly] = 1.05; t[P.SeatedFence] = 1; t[P.OpenGuardStanding] = 1; t[P.HalfGuard] = 0.95;
  t[P.FullGuard] = 0.88; t[P.ClosedGuard] = 0.72; t[P.ButterflyGuard] = 0.75; t[P.SideControl] = 0.82; t[P.Turtle] = 0.9; t[P.BackControl] = 0.6;
  t[P.SprawlPos] = 0.65; t[P.NorthSouth] = 0.62;
  return t;
})();

/** Chance that a clean, uncovered head shot from on top finds the button. */
const FINISHING: readonly number[] = (() => { const t: number[] = new Array(P.COUNT).fill(0.05); t[P.Mount] = 0.16; t[P.BackMount] = 0.16; t[P.KneeOnBelly] = 0.12; t[P.SeatedFence] = 0.1; t[P.HalfGuard] = 0.08; return t; })();
const tm: Timing = { startup: 0, active: 0, recovery: 0 };
export function startStrike(s: MatchState, who: number, id: S, power: number, emit: Emit): void {
  const f = s.fighters[who], a = f.action, d = STRIKES[id];
  resolveStrikeTiming(s, who, id, power, tm);
  a.kind = ActionKind.Strike; a.strike = id; a.phase = Phase.Startup; a.t = 0; a.startup = tm.startup; a.active = tm.active; a.recovery = tm.recovery;
  a.power = power; a.zone = d.zone; a.resolved = -1; a.dir = 0; a.combo++;
  aim(s, who);
  spendStamina(s, who, d.stamina * (0.75 + 0.5 * power) * (s.grapple.top === who && !POSITIONS[s.grapple.pos].standing ? 0.65 : 1)); // downhill is easier
  f.stats.thrown++;
  emit({ type: 'strike', tick: s.tick, who, strike: id });
}
/** Where the weapon is heading: the victim's head, ribs or thigh in the current pose. */
function aim(s: MatchState, who: number): void {
  const g = s.grapple, a = s.fighters[who].action, v = 1 - who, h = HEADS[g.pos * 2 + (g.top === v ? 0 : 1)], f = s.fighters[v];
  const k = ROSTER[f.def].physique.heightM / 1.8, sn = dsin(g.yaw), cs = dcos(g.yaw);
  const rx = g.side === 1 ? -h.x : h.x;
  const hx = g.x + (rx * cs + h.z * sn) * k, hz = g.z + (-rx * sn + h.z * cs) * k;
  // chest sits about 40% of the way from the root to the head on the canvas, straight below it on the feet
  const w = a.zone === Zone.Head ? 1 : a.zone === Zone.Body ? 0.45 : 0;
  a.tx = lerp(f.x, hx, w); a.tz = lerp(f.z, hz, w);
  a.ty = a.zone === Zone.Head ? h.y * k : a.zone === Zone.Body ? (h.y > 0.9 ? 1.12 * k : lerp(0.14, h.y, 0.5)) : h.y > 0.9 ? 0.6 * k : 0.14;
}
/** Can this fighter begin anything new? The tail of a recovery may be cut short. */
export function ready(s: MatchState, who: number): boolean {
  const a = s.fighters[who].action;
  return a.kind !== ActionKind.Strike || a.t >= a.startup + a.active + a.recovery * 0.6;
}
const opts: StrikeOpts = {};
/** Advance both fighters' strikes. Returns the fighter just dropped or knocked out by one, or -1. */
export function stepStrikes(s: MatchState, inputs: readonly [InputFrame, InputFrame], canStart: (s: MatchState, who: number) => boolean, emit: Emit): number {
  const g = s.grapple;
  let felled = -1;
  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i], a = f.action, fresh = inputs[i].b & ~f.prevButtons & STRIKE_BTNS;
    if (a.kind === ActionKind.Strike) {
      a.t++;
      if (a.t < a.startup) { a.phase = Phase.Startup; aim(s, i); }
      else if (a.t < a.startup + a.active) a.phase = Phase.Active;
      else a.phase = Phase.Recovery;
      if (a.t === a.startup && a.resolved < 0 && land(s, i, emit) >= StrikeOutcome.Down) felled = 1 - i;
      if (a.t >= a.startup + a.active + a.recovery) { const c = a.combo; clearAction(f); a.combo = c; }
    }
    if (fresh !== 0 && felled < 0 && ready(s, i) && canStart(s, i)) {
      const role = g.top === i ? 0 : 1;
      let id = strikeFor(g.pos, role, fresh & -fresh, inputs[i].b, g.posture);
      if (g.move === M.BreakClinch && id !== S.None) id = S.ClinchElbow; // elbow on the break
      if (id !== S.None) startStrike(s, i, id, inputs[i].b & Btn.Power ? 1 : 0.5, emit);
    }
  }
  return felled;
}
function land(s: MatchState, who: number, emit: Emit): StrikeOutcome {
  const g = s.grapple, f = s.fighters[who], v = s.fighters[1 - who], a = f.action, d = STRIKES[a.strike], at = attrOf(s, who), av = attrOf(s, 1 - who);
  const top = g.top === who, st = POSITIONS[g.pos].standing;
  // --- did they cover, and does the position let the blow through
  const head = a.zone === Zone.Head;
  let def = v.guard === Guard.High ? (head ? 0.62 : 0.12) : v.guard === Guard.Low ? (head ? 0.2 : 0.62) : 0;
  if (def > 0) def *= clamp(0.72 + av.blocking * 0.0035 - v.guardWear * 0.4, 0.4, 1.05);
  let boost: number;
  if (st) {
    boost = 0.66 + at.clinch * 0.0045 + (top ? (g.control - 0.5) * 0.5 : (0.5 - g.control) * 0.5);
    if (g.pos === P.ThaiClinch) boost *= top ? 1.12 : 0.65;
    if (g.pos === P.BodyLock && !top) boost *= 0.75;
  } else if (top) {
    boost = LEVERAGE[g.pos] * lerp(1.22, 0.62, g.pressure) * (0.62 + at.gnp * 0.0055);
    if (v.guardOut === 0) def += Math.max(0, g.posture) * 0.12;
  } else boost = 0.75 + at.guardWork * 0.003 + (0.5 - g.pressure) * 0.3;
  // forearms across the hips smother a knee as well as a guard does, and a man standing tall is hard to reach with one
  if (a.strike === S.ClinchKneeHead) def = clamp01(def + 0.18 + 0.3 * Math.max(0, g.posture + 0.6));
  const acc = 0.6 + 0.4 * rand(s) + (at.accuracy - 70) * 0.002;
  // moving target: a head on the canvas has nowhere to go, one in the clinch does
  const miss = (st ? 0.16 : 0.1) + av.headMovement * 0.0008 + (def > 0 ? -0.05 : 0) - v.body.stun * 0.15;
  const missed = rand(s) < miss;
  opts.power = a.power; opts.quality = clamp01(acc); opts.defended = clamp01(def); opts.boost = boost; opts.zone = a.zone;
  opts.result = missed ? HitResult.Slipped : undefined; opts.x = a.tx; opts.y = a.ty; opts.z = a.tz;
  opts.unseen = g.pos === P.BackMount || g.pos === P.BackControl || g.pos === P.RearStanding;
  opts.dx = undefined; opts.dy = undefined; opts.dz = undefined;
  // Room to load up over a pinned head: this is where fights end on the floor.
  opts.flush = !st && top && def < 0.3 ? FINISHING[g.pos] * (1.2 - g.pressure) : undefined;
  if (!st && top) { const sx = dsin(f.yaw) * 0.3, sz = dcos(f.yaw) * 0.3; opts.dx = sx; opts.dz = sz; opts.dy = -0.954; }
  if (d.limb >= Limb.LeadLeg && d.zone === Zone.Legs) opts.side = undefined;
  const out = missed ? StrikeOutcome.None : applyStrike(s, who, a.strike, opts, emit);
  if (missed) emit({ type: 'contact', tick: s.tick, who, victim: 1 - who, strike: a.strike, result: HitResult.Slipped, region: 0, spot: 0, power: 0, x: a.tx, y: a.ty, z: a.tz, dx: 0, dy: 0, dz: 1, cut: false });
  a.resolved = missed ? HitResult.Slipped : def > 0.5 ? HitResult.Blocked : HitResult.Clean;
  // --- hitting costs position; being hit costs frames
  if (top && !st) {
    g.pressure = Math.max(0, g.pressure - 0.09 * (0.6 + 0.8 * a.power));
    g.control = clamp01(g.control - 0.02 * (0.6 + 0.8 * a.power) + (out >= StrikeOutcome.Rocked ? 0.15 : out === StrikeOutcome.Hurt ? 0.025 : 0));
    g.posture = clamp(g.posture + (def > 0.5 || missed ? 0.05 : -0.05), -1, 1);
  } else if (!missed && def < 0.5) g.control = clamp01(g.control + (top ? 0.02 : -0.03));
  // Being busy is not the same as working: taps barely buy time from the referee.
  if (!missed) { g.stall = Math.max(0, g.stall - (def > 0.5 ? 15 : out >= StrikeOutcome.Hurt ? 150 : 50)); if (v.guard === Guard.None) g.unanswered[1 - who]++; }
  // a knee or uppercut that meets a shot takes the legs out of it
  if (!missed && g.move !== M.None && g.mover !== who) g.edge -= 0.25 + 0.3 * (out >= StrikeOutcome.Hurt ? 1 : 0);
  return v.mode === Mode.Unconscious ? StrikeOutcome.Out : out;
}
