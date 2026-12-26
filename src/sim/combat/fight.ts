/**
 * OWNER: Agent 1. Actions: turning buttons into techniques, running them, deciding what they hit and what stopped them.
 */
import type { InputFrame } from '../../shared/input';
import { Btn } from '../../shared/input';
import type { Emit, FighterState, MatchState } from '../../shared/state';
import type { StrikeDef } from '../../shared/strike';
import { ActionKind, Guard, HeadMove, HitResult, Limb, Mode, Phase, Spot, StrikeId, Weapon, Zone } from '../../shared/ids';

import { angleDelta, clamp, clamp01, datan2, dcos, dsin, lerp, yawTo } from '../../shared/math';
import { randRange } from '../../shared/rng';
import { ROSTER, WEIGHT_CLASSES } from '../../data/roster';
import { tryEnterGrapple } from '../grapple';
import type { GrappleEntry } from '../grapple';
import { hipsTake } from '../grapple/sprawl';
import { STRIKES, isFinisher, isKick, isLegStrike } from './strikes';
import { NEW_ATTACK, OFFBEAT, SPENT, alone, flowPoint, flowsInto } from './chain';
import { meeting, speedFactor } from './impact';
import { LIMB_BUTTON, LONGEST, addToSeq, canEnd, endingFor, seqLength } from './comboBook';
import { STRIKE_BUTTONS, mapStrike } from './strikemap';
import { Vol, buildVolumes, isDown, limbSide, rangeScale, strikePoint, sweep, sweepVolume, vec3, volRadius, weaponOrigin, weaponPath, weaponRadius } from './body';
import { BURST_TICKS, FEINT_DIR, fenceGap, lockTick, pocket, wantsStanceChange } from './move';
import { StrikeOutcome, applyStrike, armDamage, clearAction, fatigueOf, knockDown, legDamage, resolveStrikeTiming, setHitAction, spendStamina, staleness, stumble, vision, lastHit, remember, repeats, REPEAT_MEMORY } from './condition';
import type { StrikeOpts } from './condition';
import { givesWay, massOf, momentumOf, push } from './weight';

const MODS = Btn.Body | Btn.Mod | Btn.Power | Btn.Burst;
const COMMANDS = STRIKE_BUTTONS | Btn.Grapple | Btn.Sub | Btn.Burst | Btn.SwitchStance;
/** How long a press waits for its moment. Long enough to feel responsive, short enough that nothing fires "by itself". */
export const BUFFER_TICKS = 13;
/** action.dir for TieUp / Shoot. */
const ENTRIES: readonly GrappleEntry[] = ['tieUp', 'shootDouble', 'shootSingle', 'thaiPlum', 'guillotinePull'];

/** His strike was made to fail by timing, not by distance: slipped, parried, checked or caught. He is stuck behind it and knows it. */
const beaten = (a: FighterState['action']): boolean => a.kind === ActionKind.Strike && a.phase === Phase.Recovery && a.resolved >= HitResult.Checked;
const timing = { startup: 0, active: 0, recovery: 0 };
const pa = vec3(), pb = vec3(), tp = vec3();

/** Strikes whose buttons already include Power or Burst; everything else thrown with one of them held is the loaded version. */
const POWER_IS_THE_TECHNIQUE = new Set<number>([StrikeId.SpinningBackfist, StrikeId.SpinningElbow, StrikeId.SupermanPunch, StrikeId.FlyingKnee, StrikeId.SpinningBackKick, StrikeId.LeadUppercut, StrikeId.RearUppercut, StrikeId.Overhand, StrikeId.LeadHeadKick, StrikeId.RearHeadKick, StrikeId.FrontKickHead, StrikeId.SpinningHeelKick]);

function startStrike(s: MatchState, who: number, id: StrikeId, load: number, chained: boolean, emit: Emit): void {
  const f = s.fighters[who], a = f.action, d = STRIKES[id], combo = chained ? a.combo + 1 : 0;
  resolveStrikeTiming(s, who, id, load, timing);
  a.kind = ActionKind.Strike; a.strike = id; a.phase = Phase.Startup; a.t = 0; a.resolved = -1; a.dir = 0; a.combo = combo; a.seq = addToSeq(chained ? a.seq : 0, id);
  // The last punch already wound the hips for this one.
  // And there is nothing to be careful about when the other man has just been made to miss.
  a.startup = Math.max(6, Math.round(timing.startup * (chained ? 0.87 : beaten(s.fighters[1 - who].action) ? 0.8 : 1))); a.active = timing.active; a.recovery = timing.recovery;
  a.power = load; a.zone = d.zone;
  strikePoint(s, 1 - who, aimZone(s, who, d), tp, d.zone === Zone.Legs ? d.height : 0); a.tx = tp.x; a.ty = tp.y; a.tz = tp.z;
  clampReach(f, d, s.fighters[1 - who]);
  f.guard = Guard.None; f.guardT = 0; f.headMove = HeadMove.None; f.headT = 0;
  // He is known by what he throws more often than everything else together: repeats add up, anything different wears them down.
  remember(f, id);
  spendStamina(s, who, d.stamina * (1 + 0.5 * Math.max(0, load - 0.5) * 2) * (1 + 0.14 * Math.min(6, combo + staleness(f, d))));
  f.stats.thrown++; f.stats.aggression += 1;
  emit({ type: 'strike', tick: s.tick, who, strike: id });
}
/** An upkick goes for the face only when the face comes down to it. */
function aimZone(s: MatchState, who: number, d: StrikeDef): number {
  if (d.id === StrikeId.Upkick) { const o = s.fighters[1 - who]; return o.hy < -0.35 ? Zone.Head : Zone.Legs; }
  return d.zone;
}
/** Keep the target point inside what the limb can physically reach, so nobody's arm grows. */
function clampReach(f: FighterState, d: StrikeDef, o: FighterState): void {
  const a = f.action, k = rangeScale(ROSTER[f.def], isLegStrike(d));
  // What goes round him finds him a little further out than what goes straight at him: the fist or the foot comes across, and is as wide as it is.
  const across = d.arcSide > 0.2, surface = d.zone === Zone.Head ? (d.weapon === Weapon.Shin || d.weapon === Weapon.Heel ? 0.18 : across ? 0.14 : 0.17) : d.zone === Zone.Body ? (d.weapon === Weapon.Shin ? 0.1 : d.weapon === Weapon.Knee ? 0.1 : across ? 0.13 : 0.18) : 0.24;
  const max = isDown(o) || f.mode !== Mode.Standing ? 1.35 : d.maxRange * k - surface;
  const dx = a.tx - f.x, dz = a.tz - f.z, l = Math.sqrt(dx * dx + dz * dz);
  if (l > max) { a.tx = f.x + (dx / l) * max; a.tz = f.z + (dz / l) * max; }
}

/** Most of the effort of a strike is in the part that was not thrown, and nobody remembers it. */
function takeBack(f: FighterState): void { const id = f.action.strike; f.stamina = Math.min(f.staminaMax, f.stamina + STRIKES[id].stamina * 0.9); if (f.repeatId === id && f.repeatN > 0) f.repeatN--; else if (f.repeatId2 === id && f.repeatN2 > 0) f.repeatN2--; }
/** How many ticks late the second and third finger may be. */ const LATE = 4, SPIN = Btn.Mod | Btn.Power;

/** Which technique a button gives right now. Shared by the sim, the AI and the on-screen hints. */
export function strikeFor(s: MatchState, who: number, button: number, buttons: number): StrikeId {
  const f = s.fighters[who], o = s.fighters[1 - who];
  if (f.mode === Mode.KnockedDown) return button & (Btn.LeadKick | Btn.RearKick) ? StrikeId.Upkick : StrikeId.None;
  if (isDown(o)) {
    if (button === Btn.LeadKick) return StrikeId.LeadLowKick;
    if (button === Btn.RearKick) return StrikeId.RearLowKick;
    if (buttons & Btn.Body) return StrikeId.GnpBody;
    if (buttons & Btn.Mod) return StrikeId.GnpHammerfist;
    return button === Btn.LeadPunch ? StrikeId.GnpHook : StrikeId.GnpStraight;
  }
  const dx = o.x - f.x, dz = o.z - f.z, leg = (button & (Btn.LeadKick | Btn.RearKick)) !== 0;
  const ducked = f.hy < -0.22 && f.action.kind !== ActionKind.Strike;
  return mapStrike(button, buttons, Math.sqrt(dx * dx + dz * dz) / rangeScale(ROSTER[f.def], leg), ducked);
}

/** The next strike of a combination waits for its turn however early it was asked for. Behind a miss or a broken one it is forgotten like any other press. */
const waits = (f: FighterState): boolean => { const a = f.action; return a.kind === ActionKind.Strike && f.offbeat === 0 && (f.buffer & STRIKE_BUTTONS) !== 0 && (a.phase !== Phase.Recovery || a.resolved > HitResult.Miss && a.resolved !== HitResult.Slipped); };

/**
 * What a button gives while a combination is under way: the hand that comes round after the other side is a hook without anybody asking for it, and
 * Commit from the third strike on is the special end. `id` alone when this button does not go on from here. Null: there is no combination.
 */
export function inCombination(s: MatchState, who: number, button: number, mods: number): StrikeId | null {
  const f = s.fighters[who], a = f.action; if (a.kind !== ActionKind.Strike || a.seq <= 0 || f.offbeat > 0 || f.mode !== Mode.Standing || isDown(s.fighters[1 - who]) || alone(STRIKES[a.strike]) || mods & Btn.Burst) return null;
  const limb = button === Btn.LeadPunch ? 0 : button === Btn.RearPunch ? 1 : button === Btn.LeadKick ? 2 : 3;
  if (mods & Btn.Power && canEnd(a.seq, limb)) return endingFor(limb, mods);
  return strikeFor(s, who, button, limb === 0 && !(mods & MODS) && STRIKES[a.strike].limb & 1 ? mods | Btn.Mod : mods);
}

// ------------------------------------------------------------------------------------------------ input -> action
export function stepInput(s: MatchState, who: number, inp: InputFrame, emit: Emit): void {
  const f = s.fighters[who], o = s.fighters[1 - who], a = f.action, down = inp.b & ~f.prevButtons;
  if (f.offbeat > 0 && a.kind !== ActionKind.Strike) f.offbeat--;
  if (down & COMMANDS) {
    // Strikes outrank the burst they may be pressed together with: Burst is then their modifier.
    const cmd = down & STRIKE_BUTTONS || down & (Btn.Grapple | Btn.Sub | Btn.SwitchStance) || down & Btn.Burst, bits = (cmd & -cmd) | (inp.b & (MODS | Btn.Guard));
    // Fingers are quicker than fists: in the middle of a strike the next two presses wait in line, so one, two, three typed fast comes out as one, two, three.
    if (cmd & STRIKE_BUTTONS && f.bufferT > 0 && f.buffer & STRIKE_BUTTONS && a.kind === ActionKind.Strike) { if (f.next === 0) f.next = bits; }
    else {
      f.buffer = bits; f.bufferT = BUFFER_TICKS; f.next = 0;
      // Remember which bit is the command, because Burst is both a command and a modifier.
      if (cmd === Btn.Burst) f.buffer = Btn.Burst;
    }
  } else if (down & Btn.Guard) { f.bufferT = 0; f.next = 0; } // changed his mind: cover up, do not swing first
  else if (f.bufferT > 0 && !waits(f) && --f.bufferT === 0) f.next = 0;

  // Three fingers never come down on the same tick: Mod and Power a moment behind the strike button still make it the spin.
  if (a.kind === ActionKind.Strike && a.phase === Phase.Startup && a.t <= LATE && a.combo === 0 && f.mode === Mode.Standing && down & SPIN && (inp.b & SPIN) === SPIN) {
    const id = strikeFor(s, who, LIMB_BUTTON[STRIKES[a.strike].limb], inp.b & MODS);
    if (id !== a.strike && POWER_IS_THE_TECHNIQUE.has(id)) { takeBack(f); f.stats.thrown--; f.stats.aggression--; startStrike(s, who, id, 0.5, false, emit); }
  }
  stepGuard(s, who, inp);

  if (f.mode === Mode.KnockedDown) {
    if (f.bufferT > 0 && a.kind === ActionKind.None && f.modeT > 26 && f.buffer & (Btn.LeadKick | Btn.RearKick)) { f.bufferT = 0; startStrike(s, who, StrikeId.Upkick, 0.5, false, emit); }
    return;
  }
  if (f.mode !== Mode.Standing) return;

  // Pull it: showing a shot is a weapon of its own.
  if (down & Btn.Disengage && a.kind === ActionKind.Strike && a.phase === Phase.Startup && a.t <= lockTick(a.startup)) {
    takeBack(f); clearAction(f); f.balance = Math.max(0, f.balance - 0.03); return; }
  // Hips back and chest down before he gets there: the answer to a shot you read rather than one you feel.
  if (down & Btn.Disengage && (a.kind === ActionKind.None || a.kind === ActionKind.Burst || a.kind === ActionKind.Parry)) { f.bufferT = 0; begin(f, ActionKind.Sprawl, hipsTake(f), 12, 13); spendStamina(s, who, 0.012); return; }
  if (f.bufferT <= 0) return;

  const button = f.buffer & STRIKE_BUTTONS, mods = f.buffer & MODS;
  if (button) {
    if (f.buffer & Btn.Guard && button & (Btn.LeadKick | Btn.RearKick)) {
      if (a.kind === ActionKind.None) { f.bufferT = 0; begin(f, ActionKind.CheckKick, 4, 0, 22); spendStamina(s, who, 0.004); }
      return;
    }
    const flows = a.phase === Phase.Recovery ? inCombination(s, who, button, mods) : null, id = flows ?? strikeFor(s, who, button, mods);
    if (id === StrikeId.None) { f.bufferT = 0; return; }
    const load = mods & (Btn.Power | Btn.Burst) && !POWER_IS_THE_TECHNIQUE.has(id) && !isFinisher(id) ? 1 : 0.5;
    let ok = false, chained = false;
    if (a.kind === ActionKind.None) ok = f.offbeat === 0;
    else if (a.kind === ActionKind.Burst) ok = a.t >= 2 && f.offbeat === 0;
    else if (a.kind === ActionKind.Parry) ok = a.t >= 2;
    else if (a.kind === ActionKind.CheckKick) ok = a.t >= 13;
    else if (a.kind === ActionKind.SwitchStance) ok = a.t >= a.startup + 3;
    else if (a.kind === ActionKind.Strike && a.phase === Phase.Recovery) {
      const p = STRIKES[a.strike], since = a.t - a.startup - a.active;
      if (f.offbeat === 0 && flowsInto(a.seq, id)) { ok = since >= a.recovery * flowPoint(p, STRIKES[id], a.resolved <= HitResult.Miss || a.resolved === HitResult.Slipped, a.combo); chained = ok; }
      // Nothing that follows from what he has just thrown: the hands come home, he finds his feet, and only then does it start again.
      else if (f.offbeat === 0 && a.recovery - since > NEW_ATTACK && !alone(p) && !alone(STRIKES[id])) { f.offbeat = seqLength(a.seq) >= LONGEST ? SPENT : OFFBEAT; f.next = 0; }
    }
    if (ok) { const more = f.next; f.bufferT = 0; f.next = 0; startStrike(s, who, id, load, chained, emit); if (more) { f.buffer = more; f.bufferT = BUFFER_TICKS; } }
    return;
  }
  const idle = a.kind === ActionKind.None || (a.kind === ActionKind.Strike && a.phase === Phase.Recovery && a.t - a.startup - a.active >= a.recovery * flowPoint(STRIKES[a.strike], null, a.resolved <= HitResult.Miss, 0) * 0.8);
  if (f.buffer & Btn.Grapple || f.buffer & Btn.Sub) {
    if (!idle && !(a.kind === ActionKind.Burst && a.t >= 3) && a.kind !== ActionKind.Parry) return;
    f.bufferT = 0;
    const dx = o.x - f.x, dz = o.z - f.z, dist = Math.sqrt(dx * dx + dz * dz);
    if (isDown(o)) { if (dist < 1.6 && f.buffer & Btn.Grapple) tryEnterGrapple(s, who, 'knockdownFollow', emit); return; }
    let e = 0;
    if (f.buffer & Btn.Sub) e = 4;
    else if (mods & Btn.Body) e = mods & Btn.Mod ? 2 : 1;
    else if (mods & Btn.Mod) e = 3;
    else if (dist > 1.12 || inp.mx > 90) e = 1;
    const shot = e === 1 || e === 2;
    begin(f, shot ? ActionKind.Shoot : ActionKind.TieUp, shot ? 5 : 5, shot ? 1 : 5, shot ? 34 : 20); a.dir = e;
    return;
  }
  if (f.buffer & Btn.SwitchStance) { if (idle) { f.bufferT = 0; startSwitch(s, who); } return; }
  if (f.buffer & Btn.Burst && idle) {
    f.bufferT = 0;
    const still = inp.mx * inp.mx + inp.mz * inp.mz < 40 * 40;
    begin(f, ActionKind.Burst, 0, 0, still ? 11 : BURST_TICKS); a.dir = still ? FEINT_DIR : datan2(inp.mz, inp.mx);
    spendStamina(s, who, still ? 0.004 : 0.02);
  }
}
function begin(f: FighterState, kind: ActionKind, startup: number, active: number, recovery: number): void {
  clearAction(f); const a = f.action; a.kind = kind; a.startup = startup; a.active = active; a.recovery = recovery;
  f.headMove = HeadMove.None; f.headT = 0;
  if (kind !== ActionKind.Burst && kind !== ActionKind.CheckKick) { f.guard = Guard.None; f.guardT = 0; }
}
export function startSwitch(s: MatchState, who: number): void {
  const f = s.fighters[who], k = WEIGHT_CLASSES[s.weightClass].strikeTime * (1.12 - 0.24 * ROSTER[f.def].attr.footwork * 0.01) * (1 + 0.3 * Math.max(f.body.leftLeg, f.body.rightLeg));
  begin(f, ActionKind.SwitchStance, Math.round(9 * k), 0, Math.round(9 * k)); f.balance = Math.max(0, f.balance - 0.12);
}
/** guardT below this is a fresh, well-timed guard: it parries or catches instead of just covering. */
const PARRY_WINDOW = 7, STALE = 20;
/** Hands can come home to cover as soon as they could have thrown the next punch. A big swing has to come back first. */
const handsHome = (f: FighterState): boolean => { const a = f.action; return a.phase === Phase.Recovery && a.t - a.startup - a.active >= a.recovery * (0.35 + 0.4 * STRIKES[a.strike].commit); };
function stepGuard(s: MatchState, who: number, inp: InputFrame): void {
  const f = s.fighters[who], a = f.action.kind;
  const can = f.mode === Mode.KnockedDown || (f.mode === Mode.Standing && (a === ActionKind.None || a === ActionKind.HitReact || a === ActionKind.Stunned || a === ActionKind.Burst || a === ActionKind.CheckKick || a === ActionKind.Parry || (a === ActionKind.Stumble && f.action.t > 12) || (a === ActionKind.Strike && handsHome(f))));
  if (!(inp.b & Btn.Guard) || !can || f.guardOut > 0) { f.guard = Guard.None; f.guardT = 0; return; }
  const kind = inp.b & Btn.Body ? Guard.Low : Guard.High;
  if (f.guard === Guard.None) {
    const fresh = (f.prevButtons & Btn.Guard) === 0 && f.guardCd === 0;
    f.guardT = fresh ? 1 : STALE;       // mashing guard only ever covers, it never parries
    f.guardCd = 34;
  } else if (kind !== f.guard) f.guardT = 3; // hands have to travel
  else if (f.guardT < 9999) f.guardT++;
  f.guard = kind;
}

// ------------------------------------------------------------------------------------------------ running actions
/** Contacts found this tick. Written and consumed inside one stepCombat call; never carries anything across ticks. */
interface Hit { on: boolean; vol: number; q: number; x: number; y: number; z: number; /** speed at which the two met besides the strike itself */ closing: number }
const hits: [Hit, Hit] = [0, 1].map(() => ({ on: false, vol: 0, q: 0, x: 0, y: 0, z: 0, closing: 0 })) as [Hit, Hit];

/** Advance clocks, track targets, sweep weapons. Fills hits[] but changes nothing on the opponent, so trades are honest. */
export function stepAction(s: MatchState, who: number, emit: Emit): void {
  const f = s.fighters[who], a = f.action, h = hits[who]; h.on = false;
  if (a.kind === ActionKind.None) return;
  a.t++;
  const end = a.startup + a.active + a.recovery;
  if (a.kind === ActionKind.Strike) {
    a.phase = a.t < a.startup ? Phase.Startup : a.t < a.startup + a.active ? Phase.Active : Phase.Recovery;
    if (a.phase === Phase.Startup) track(s, who);
    else if (a.phase === Phase.Active) { if (a.resolved < 0) sweepStrike(s, who, h); }
    else if (a.resolved < 0) whiff(s, who, emit);
  } else if (a.kind === ActionKind.SwitchStance) { if (a.t === a.startup) f.stance = 1 - f.stance; }
  else if (a.kind === ActionKind.TieUp || a.kind === ActionKind.Shoot) {
    a.phase = a.t < a.startup ? Phase.Startup : a.t < a.startup + a.active ? Phase.Active : Phase.Recovery;
    if (a.phase === Phase.Active && !isDown(s.fighters[1 - who])) {
      if (tryEnterGrapple(s, who, ENTRIES[a.dir], emit)) return;
    } else if (a.t === a.startup + a.active) { spendStamina(s, who, a.kind === ActionKind.Shoot ? 0.03 : 0.008); f.balance = Math.max(0, f.balance - (a.kind === ActionKind.Shoot ? 0.3 : 0.1)); }
  }
  if (a.t >= end) clearAction(f);
}

function track(s: MatchState, who: number): void {
  const f = s.fighters[who], o = s.fighters[1 - who], a = f.action, d = STRIKES[a.strike], at = ROSTER[f.def].attr, lock = lockTick(a.startup);
  strikePoint(s, 1 - who, aimZone(s, who, d), tp, d.zone === Zone.Legs && !isDown(o) ? d.height : 0);
  const acc = at.accuracy * 0.01 * vision(f);
  // Follow, then commit. A trained eye keeps a little correction after the hips have gone.
  const k = a.t <= lock ? 0.3 + 0.22 * acc : 0.05 * acc;
  a.tx += (tp.x - a.tx) * k; a.ty += (tp.y - a.ty) * k; a.tz += (tp.z - a.tz) * k;
  if (a.t === lock) {
    // Nobody is a machine: aim error grows with tiredness, blood in the eyes, being rocked, and swinging for the fences.
    const e = (0.15 - 0.09 * acc) * (1 + 0.7 * fatigueOf(f)) * (f.body.stunTicks > 0 ? 1.8 : 1) * (1 + 0.45 * f.body.trauma) * (1 + 0.6 * d.commit) * (1 + 0.5 * Math.max(0, a.power - 0.5)) * (1.25 - 0.25 * f.balance);
    const lat = randRange(s, -e, e), fx = dsin(f.yaw), fz = dcos(f.yaw);
    a.tx -= fz * lat; a.tz += fx * lat; a.ty += randRange(s, -e, e) * 0.7;
  }
  clampReach(f, d, o);
}

let bestQ = 0, near = 9;
function testVolume(h: Hit, v: number, rw: number, pref: number): void {
  const c = sweepVolume(pa, pb, v), R = volRadius(v) + rw, q = 1.3 * (1 - (c / R) * (c / R));
  if (v === Vol.Head && c < near) near = c;
  if (q * pref > bestQ && q > 0.07) { bestQ = q * pref; h.vol = v; h.q = Math.min(1, q); h.x = sweep.x; h.y = sweep.y; h.z = sweep.z; }
}
/** Is his head in front of a strike that was meant for something else? A kick is as long as a shin, and a head that has come down to it meets some part of that. */
function inTheWay(f: FighterState, h: Hit, o: FighterState, d: StrikeDef, rw: number): boolean {
  if (o.hy > -0.12) return false; const near_ = o.hy < -0.2 ? 0.1 : 0.05; // a man who has gone down in front of it is bent over, not only lower
  testVolume(h, Vol.Head, rw + near_, 1);
  if (d.weapon === Weapon.Shin) { weaponOrigin(f, d, tp); const ax = pa.x, ay = pa.y, az = pa.z, bx = pb.x, by = pb.y, bz = pb.z; for (const k of SHIN) { pa.x = lerp(tp.x, ax, k); pa.y = lerp(tp.y, ay, k); pa.z = lerp(tp.z, az, k); pb.x = lerp(tp.x, bx, k); pb.y = lerp(tp.y, by, k); pb.z = lerp(tp.z, bz, k); testVolume(h, Vol.Head, rw + near_, 1); } pa.x = ax; pa.y = ay; pa.z = az; pb.x = bx; pb.y = by; pb.z = bz; }
  if (h.vol >= 0 && h.q >= 0.25) return true; bestQ = 0; h.vol = -1; return false;
}
/** Further up the leg, as shares of the way from the hip. */ const SHIN = [0.9, 0.8, 0.7] as const;
/** What the weapon meets in tick `k` of the time in which it can. */
function sweepAt(s: MatchState, who: number, k: number, h: Hit): void {
  const f = s.fighters[who], o = s.fighters[1 - who], a = f.action, d = STRIKES[a.strike];
  const u0 = k === 0 ? 0.5 : 1 + 0.13 * (k - 1), u1 = k === 0 ? 1 : 1 + 0.13 * k;
  buildVolumes(o);
  weaponPath(f, d, u0, pa); weaponPath(f, d, u1, pb);
  const rw = weaponRadius(d.weapon), zone = aimZone(s, who, d);
  bestQ = 0; near = 9; h.vol = -1;
  if (zone === Zone.Head) { testVolume(h, Vol.Head, rw, 1); if (h.vol < 0) { testVolume(h, Vol.Shoulders, rw, 0.4); if (d.arcUp >= 0.3) testVolume(h, Vol.Torso, rw, 0.4); } }
  // Whatever it was thrown at, a head that has come down in front of it is what it hits.
  else if (inTheWay(f, h, o, d, rw)) { /* that is it */ }
  else if (zone === Zone.Body) { testVolume(h, Vol.Torso, rw, 1); if (h.vol < 0) testVolume(h, Vol.LeadThigh, rw, 0.5); }
  else { testVolume(h, Vol.LeadThigh, rw, 1); testVolume(h, Vol.LeadShin, rw, 1.02); testVolume(h, Vol.RearThigh, rw, 0.8); testVolume(h, Vol.RearShin, rw, 0.8); }
}
/** Damage share of a touch at this distance; 0 is a miss. What goes well into him is never a miss, however badly the distance suits it. */
function worth(s: MatchState, who: number, q: number): number {
  const f = s.fighters[who], o = s.fighters[1 - who], d = STRIKES[f.action.strike], dx = o.x - f.x, dz = o.z - f.z; let v = q * (isDown(o) ? 1 : rangeQuality(d, pocket(Math.sqrt(dx * dx + dz * dz)) / rangeScale(ROSTER[f.def], isLegStrike(d)))) * (1 - 0.07 * staleness(f, d));
  if (f.stance !== ROSTER[f.def].stance) v *= 0.92; // the other side is never quite as good
  return v >= BRUSH ? v : q > 0.3 ? BRUSH : 0; // brushed him: that is a miss, and costs what a miss costs
}
const BRUSH = 0.17, guess: Hit = { on: false, vol: 0, q: 0, x: 0, y: 0, z: 0, closing: 0 };
/** Will the blow that is on its way land, if nobody moves any more? For the picture: what is going to miss has to be seen to miss. Changes nothing. */
export function onCourse(s: MatchState, who: number): boolean {
  const f = s.fighters[who], a = f.action; if (a.kind !== ActionKind.Strike) return false; if (a.resolved >= 0) return a.resolved !== HitResult.Miss && a.resolved !== HitResult.Slipped;
  for (let k = Math.max(0, a.t - a.startup); k < a.active; k++) { sweepAt(s, who, k, guess); if (guess.vol >= 0 && worth(s, who, guess.q) > 0) return true; } return false;
}
function sweepStrike(s: MatchState, who: number, h: Hit): void {
  const f = s.fighters[who], o = s.fighters[1 - who], a = f.action; sweepAt(s, who, a.t - a.startup, h);
  // action.dir = 1 remembers a near miss on the head until the strike is written off as slipped.
  if (near < 0.34) a.dir = 1;
  h.on = h.vol >= 0; if (h.on) h.closing = isDown(o) ? 0 : meeting(f, 1 - who, o, h.vol, pa);
}

function whiff(s: MatchState, who: number, emit: Emit): void {
  const f = s.fighters[who], o = s.fighters[1 - who], a = f.action, d = STRIKES[a.strike];
  const made = a.dir === 1 && o.headMove !== HeadMove.None && d.zone === Zone.Head;
  a.resolved = made ? HitResult.Slipped : HitResult.Miss;
  // The price of missing is the price of what was thrown.
  a.recovery += Math.round(d.whiff * WEIGHT_CLASSES[s.weightClass].strikeTime * (1 + 0.4 * Math.max(0, a.power - 0.5) * 2) * (1.2 - 0.3 * ROSTER[f.def].attr.balance * 0.01));
  f.balance = Math.max(0, f.balance - d.commit * 0.55);
  // Nothing stopped the rotation, so it carries him round, and nothing stopped him, so it carries him on.
  push(f, dsin(f.yaw), dcos(f.yaw), momentumOf(f, d, a.power) * d.commit * (isLegStrike(d) ? 1.1 : 2.3));
  if (d.commit > 0.3) f.yawV += limbSide(f, d.limb) * d.commit * (isLegStrike(d) ? 5.2 : 3.4);
  spendStamina(s, who, d.stamina * 0.35);
  // A swing at a man in range that found nothing is something everybody in the building sees. Shadow boxing is not.
  const dx = o.x - f.x, dz = o.z - f.z, near = d.maxRange * rangeScale(ROSTER[f.def], isLegStrike(d)) + 0.55;
  if (made || (dx * dx + dz * dz < near * near && s.grapple.pos === 0)) emit({ type: 'contact', tick: s.tick, who, victim: 1 - who, strike: a.strike, result: a.resolved, region: 0, spot: 0, power: 0, x: a.tx, y: a.ty, z: a.tz, dx: dsin(f.yaw), dy: 0, dz: dcos(f.yaw), cut: false });
}

// ------------------------------------------------------------------------------------------------ contact
/** How much of a strike the victim's arms take, 0..0.9, from what the arms are doing right now. */
function coverage(s: MatchState, victim: number, d: StrikeDef, zone: number, side: number, bearing: number): number {
  const v = s.fighters[victim], o = s.fighters[1 - victim], dv = ROSTER[v.def], a = v.action;
  if (zone === Zone.Legs) return 0;
  if (isDown(v)) return v.guard !== Guard.None && v.mode === Mode.KnockedDown ? 0.45 : 0.08;
  const shin = d.zone === Zone.Head && (d.weapon === Weapon.Shin || d.weapon === Weapon.Heel), rising = d.arcUp >= 0.3 && !shin, kick = isKick(d), /* a round kick goes up, but it comes from the side: it ends on forearm and glove */ front = 1 - clamp01((Math.abs(bearing) - 0.75) / 0.8);
  let c: number;
  if (v.guard === Guard.High) c = zone === Zone.Head ? (shin ? 0.93 : rising ? (kick ? 0.55 : 0.36) : d.weapon === Weapon.Elbow ? 0.58 : kick ? 0.74 : d.arcSide > 0.2 ? 0.79 : 0.75) : kick ? 0.3 : 0.24;
  else if (v.guard === Guard.Low) c = zone === Zone.Body ? (d.weapon === Weapon.Knee ? 0.6 : rising ? 0.5 : 0.74) : 0.1;
  else {
    // Hands that are home still get in the way a little; hands that are punching do not.
    // One hand is out, the other should be on the chin; the one that is out comes back during the recovery.
    const busy = a.kind === ActionKind.Stunned || a.kind === ActionKind.Stumble || a.kind === ActionKind.Shoot || a.kind === ActionKind.SwitchStance;
    c = busy || v.guardOut > 0 ? 0.03 : zone === Zone.Head ? 0.08 + 0.2 * dv.style.handHeight : 0.12;
    if (a.kind === ActionKind.Strike) c *= a.phase === Phase.Recovery ? 0.45 + 0.55 * clamp01((a.t - a.startup - a.active) / Math.max(1, a.recovery)) : 0.45;
  }
  if (v.guard !== Guard.None) {
    c *= 0.73 + 0.45 * dv.attr.blocking * 0.01;
    if (v.guardT < 4) c *= 0.65;
    c *= 1 - 0.4 * v.guardWear;                                   // beaten open
    if (d.arcSide < 0.1 && !kick && o.stance !== v.stance && d.limb === Limb.RearHand) c *= 0.86; // open stance: the rear hand has a lane
    c -= 0.08 * Math.max(0, o.action.power - 0.5) * 2;
    if (side !== 0) c *= 1 - 0.35 * v.swelling[side < 0 ? Spot.LeftEye : Spot.RightEye]; // nobody covers what he cannot see coming
  }
  c *= (1 - 0.7 * armDamage(v, side === 0 ? true : (side < 0) === (v.stance === 0))) * (1 - 0.25 * fatigueOf(v)) * (v.body.stunTicks > 0 ? 0.62 : 1);
  c += 0.055 * staleness(o, d) * (v.guard !== Guard.None ? 1 : 0.6);      // he has seen this one
  return clamp(c * front + randRange(s, -0.07, 0.07), 0, 0.92);
}
/** Damage share for the distance the strike landed at: smothered inside, a fingertip at the end. */
export function rangeQuality(d: StrikeDef, dist: number): number {
  if (dist < d.minRange) return 0.22;
  if (dist < d.bestRange * 0.92) return lerp(0.36, 1, (dist - d.minRange) / Math.max(0.05, d.bestRange * 0.92 - d.minRange));
  if (dist <= d.bestRange * 1.06) return 1;
  return lerp(1, 0.5, clamp01((dist - d.bestRange * 1.06) / Math.max(0.05, d.maxRange - d.bestRange * 1.06)));
}
const opts: StrikeOpts = {};
const PARRYABLE = (d: StrikeDef): boolean => d.weapon === Weapon.Fist && d.arcSide < 0.1 && d.arcUp < 0.3;

/** Apply what stepAction found. Runs for both fighters after both have been swept. */
export function resolveContact(s: MatchState, who: number, emit: Emit): void {
  const h = hits[who]; if (!h.on) return; h.on = false;
  const victim = 1 - who, f = s.fighters[who], v = s.fighters[victim], a = f.action, d = STRIKES[a.strike];
  if (s.grapple.pos !== 0 || a.kind !== ActionKind.Strike || v.mode === Mode.Unconscious) return;
  const dx = v.x - f.x, dz = v.z - f.z, dist = Math.sqrt(dx * dx + dz * dz) || 1e-6, nx = dx / dist, nz = dz / dist;
  const wside = limbSide(f, d.limb), downed = isDown(v), va = v.action;
  let zone = h.vol === Vol.Head ? Zone.Head : h.vol <= Vol.Shoulders ? Zone.Body : Zone.Legs;
  const bearing = angleDelta(v.yaw, yawTo(v.x, v.z, f.x, f.z));
  // On the victim's anatomical side. An attacker standing off to one side lands on that side whatever he throws.
  let side = d.arcSide > 0.15 ? -wside : 0;
  if (Math.abs(bearing) > 0.9) side = bearing > 0 ? -1 : 1;
  if (zone === Zone.Legs) { const lead = h.vol === Vol.LeadThigh || h.vol === Vol.LeadShin, ls = -limbSide(v, Limb.RearLeg); side = lead ? ls : -ls; }

  let quality = worth(s, who, h.q); if (quality <= 0) return;
  // How fast they met is most of it: see impact.ts.
  let boost = speedFactor(f, d, h.closing), unseen = Math.abs(bearing) > 1.15, flush = 0.015 + 0.05 * ROSTER[f.def].attr.accuracy * 0.01;
  if (v.mode === Mode.Standing) {
    if (va.kind === ActionKind.Strike && (va.phase !== Phase.Recovery || va.resolved <= HitResult.Miss || va.resolved >= HitResult.Checked)) flush += 0.05 + 0.2 * STRIKES[va.strike].commit; // timed: the more he put into his, the more yours is worth
    if (va.kind === ActionKind.Strike) boost *= va.phase !== Phase.Recovery ? 1.13 + 0.38 * STRIKES[va.strike].commit : va.resolved >= HitResult.Checked ? 1.2 + 0.36 * STRIKES[va.strike].commit : va.resolved <= HitResult.Miss ? 1.08 + 0.34 * STRIKES[va.strike].commit : 1.05;
    else if (va.kind === ActionKind.Shoot || va.kind === ActionKind.TieUp) boost *= 1.25;
    else if (va.kind === ActionKind.SwitchStance) boost *= 1.15;
    if (zone === Zone.Head && v.hy < -0.2 && (d.arcUp >= 0.3 || d.zone !== Zone.Head)) { unseen = true; quality = Math.max(quality, 0.85); flush += 0.08; if (d.arcUp >= 0.3) boost *= 1.2; } // ducked into it; what comes from below finds the chin
    if (fenceGap(v) < 0.12 && zone !== Zone.Legs) boost *= 1.07; // nowhere for the head to go
  }
  if (unseen) flush += 0.12;
  if (a.combo > 0) flush += 0.03; // behind something else
  if (downed) boost *= 1.3;       // the canvas is not moving
  opts.flush = flush * (0.6 + 0.8 * a.power);
  opts.power = a.power; opts.zone = zone; opts.side = side; opts.x = h.x; opts.y = h.y; opts.z = h.z; opts.unseen = unseen; opts.result = undefined; opts.defended = 0;
  opts.quality = clamp01(quality); opts.boost = boost;
  if (zone === Zone.Head && !downed) { strikePoint(s, victim, Zone.Head, tp); opts.lat = -(h.x - tp.x) * dcos(v.yaw) + (h.z - tp.z) * dsin(v.yaw); opts.up = h.y - tp.y; } else opts.lat = opts.up = undefined;

  // --- what is he doing about it?
  const frontal = Math.abs(bearing) < 1.1, fresh = v.guard !== Guard.None && v.guardT <= PARRY_WINDOW + Math.min(4, repeats(f, d.id)) - (v.body.stunTicks > 0 ? 3 : 0) - Math.round(2 * v.body.trauma); // a rhythm can be timed
  if (!downed && frontal && zone === Zone.Legs && va.kind === ActionKind.CheckKick && va.t >= 3 && va.t <= 19 && isKick(d)) opts.result = HitResult.Checked;
  else if (!downed && frontal && fresh && v.guard === Guard.High && PARRYABLE(d) && zone === Zone.Head) opts.result = HitResult.Parried;
  else if (!downed && frontal && fresh && v.guard === Guard.Low && zone === Zone.Body && isKick(d) && !d.spinning) opts.result = HitResult.Caught;
  else if (h.vol === Vol.Shoulders) { if (!frontal) return; opts.defended = 0.8; opts.zone = Zone.Head; } // a shoulder rolled into it is a block; the back of one is just a miss
  else {
    opts.defended = coverage(s, victim, d, zone, side, bearing);
    if (zone === Zone.Body && va.kind === ActionKind.CheckKick && isKick(d) && frontal) opts.defended = Math.max(opts.defended, 0.55);
  }
  const wasStriking = va.kind === ActionKind.Strike, out = applyStrike(s, who, a.strike, opts, emit), res = lastHit.result, impact = lastHit.impact;
  a.resolved = res;

  if (res === HitResult.Parried) {
    a.recovery += Math.round(7 + d.commit * 22); f.balance = Math.max(0, f.balance - 0.12 - d.commit * 0.2);
    begin(v, ActionKind.Parry, 0, 0, 13); v.guard = Guard.High; v.guardT = STALE; spendStamina(s, victim, 0.002);
    f.yawV += wside * 1.6; push(f, nx, nz, momentumOf(f, d, a.power) * 0.5); // turned aside, he falls in after it
    return;
  }
  if (res === HitResult.Checked) { a.recovery += 9; const ns = momentumOf(f, d, a.power) * h.q; push(v, nx, nz, ns * 0.45); push(f, -nx, -nz, ns * 0.55); return; }
  if (res === HitResult.Caught) { if (tryEnterGrapple(s, victim, 'caughtKick', emit)) return; a.recovery += 8; f.balance = Math.max(0, f.balance - 0.3); return; }

  // --- bodies move when they are hit. Arms spread a blow, they do not make it go away: a man who blocks is moved as well.
  const teep = d.weapon === Weapon.Foot && d.zone === Zone.Body, across = d.arcSide > 0.15 ? -wside * (isLegStrike(d) ? 0.75 : 0.5) : 0, ux = nx - nz * across, uz = nz + nx * across, load = a.power;
  const ns = momentumOf(f, d, load) * h.q * (0.75 + 0.25 * quality) * (teep ? (1 - 0.25 * Math.min(2, repeats(f, d.id))) * (res === HitResult.Blocked ? 0.6 : 1) : res === HitResult.Blocked ? 0.85 : 1);
  // A kicked leg is swept away and takes part of the blow with it.
  if (v.mode === Mode.Standing) { push(v, ux, uz, ns * (zone === Zone.Legs ? 0.5 : 1)); if (teep) v.balance = Math.max(0, v.balance - 0.22); else if (zone !== Zone.Legs) v.balance = Math.max(0, v.balance - ns / massOf(v) * 0.18); }
  else if (!downed) { push(v, ux, uz, ns); v.fall.vx = v.vx; v.fall.vz = v.vz; } // it takes him along on his way down
  if (!downed) push(f, -ux, -uz, ns * (isLegStrike(d) ? 0.4 : 0.25));
  if (res === HitResult.Blocked) { const high = d.zone === Zone.Head && isKick(d); a.recovery += Math.round((high ? 14 : 8) * d.commit); if (high) f.balance = Math.max(0, f.balance - 0.15); return; } // his leg is up beside a man who has both hands free
  if (v.mode !== Mode.Standing || out >= StrikeOutcome.Rocked) return;
  reactToHit(s, victim, d, impact * givesWay(v), wasStriking, zone);
}
/** Lesser reactions: timing broken, a strike spoiled. Shrinks with `stagger` so there is always a way out. */
function reactToHit(s: MatchState, victim: number, d: StrikeDef, h: number, wasStriking: boolean, zone: number): void {
  const v = s.fighters[victim], a = v.action, relief = 1 - 0.88 * v.stagger;
  if (wasStriking && a.phase === Phase.Startup) {
    if (h * relief > 0.42 + 0.35 * STRIKES[a.strike].commit) { setHitAction(v, ActionKind.HitReact, Math.round((7 + 7 * h) * relief)); v.stagger = clamp01(v.stagger + 0.3); }
  } else if (wasStriking) { a.recovery += Math.round(clamp(h * 4, 0, 7) * relief); }
  else if (h > 0.4) {
    const t = Math.round(clamp(3 + 8 * h, 4, 17) * relief);
    if (a.kind === ActionKind.HitReact && a.recovery - a.t >= t) return;
    if (t >= 3) setHitAction(v, ActionKind.HitReact, t);
    v.stagger = clamp01(v.stagger + 0.16 + 0.12 * h);
  }
  // Hit while he had nothing under him: caught on one leg, or still falling out of a big miss.
  if (v.balance < 0.34 && h > 0.3 && a.kind !== ActionKind.Stumble && a.kind !== ActionKind.Stunned) { stumble(s, 1 - victim, victim, 18); v.balance = 0.5; }
  if (zone === Zone.Legs && a.kind === ActionKind.None && wantsStanceChange(v) && h > 0.35) startSwitch(s, victim);
}

// ------------------------------------------------------------------------------------------------ being hurt
/** Delayed body shots, lying on the canvas, getting back up. */
export function stepHurt(s: MatchState, who: number, inp: InputFrame, emit: Emit): void {
  const f = s.fighters[who], at = ROSTER[f.def].attr;
  if (f.mode === Mode.Standing) {
    if (f.crumpleT > 0 && --f.crumpleT === 0) {
      if (f.crumple > 1.28) { knockDown(s, 1 - who, who, Math.round(150 + 150 * (f.crumple - 1)), emit); f.react.region = f.fall.region = 1; f.body.wind = 1; f.stamina *= 0.5; }
      else { setHitAction(f, ActionKind.Stunned, Math.round(38 * (1 - 0.6 * f.stagger))); f.stagger = clamp01(f.stagger + 0.5); f.action.dir = -1; f.stamina *= 0.75; f.body.wind = clamp01(f.body.wind + 0.4); }
    }
  } else if (f.mode === Mode.KnockedDown) {
    if (f.downT > 0) f.downT--;
    else {
      const wants = inp.mx * inp.mx + inp.mz * inp.mz > 60 * 60 || (inp.b & (Btn.Disengage | Btn.Burst)) !== 0;
      // Staying down is a choice (some men want the fight there), but not for ever.
      if (f.action.kind === ActionKind.None && (((wants || s.rules.striking) && f.body.stun < 0.62) || (f.modeT > 420 && !s.rules.striking))) { f.mode = Mode.GettingUp; f.modeT = 0; f.buffer = 0; f.bufferT = 0; f.guard = 0; }
    }
  } else if (f.mode === Mode.GettingUp) {
    if (f.modeT >= getUpTicks(f, s.weightClass)) { f.mode = Mode.Standing; f.modeT = 0; f.balance = 0.6; clearAction(f); }
  }
}
/** Ticks it takes him to get to his feet: tired, heavy and lame men take longer. */
export const getUpTicks = (f: FighterState, weightClass: number): number => Math.round(50 * (1.25 - 0.4 * ROSTER[f.def].attr.getUps * 0.01) * (1 + 0.5 * fatigueOf(f) + 0.35 * Math.max(legDamage(f, true), legDamage(f, false))) / (0.4 + 0.6 * WEIGHT_CLASSES[weightClass].getUp));
/** Ticks after a strike before he begins to get his breath back. */
const CATCH = 50;
/** 0..1 how hard he is working this tick, for recovery. */
export function effortOf(s: MatchState, who: number): number {
  const f = s.fighters[who], a = f.action, sp = Math.sqrt(f.vx * f.vx + f.vz * f.vz) / WEIGHT_CLASSES[s.weightClass].moveSpeed;
  let e = 0.1 + 0.38 * Math.min(1.5, sp) + (f.guard !== Guard.None ? 0.09 : 0);
  if (a.kind === ActionKind.Strike || a.kind === ActionKind.Shoot) e = Math.max(e, 0.65); else if (a.kind === ActionKind.Burst) e = 0.95;
  // Nobody gets his breath back between two punches. It takes a moment with the hands at home.
  if (f.repeatT > REPEAT_MEMORY - CATCH) e = Math.max(e, 0.8);
  // Somebody who dips and slips without end does not get his breath between two of them.
  if (f.headMove !== HeadMove.None || f.evade > 0.3) e = Math.max(e, 0.75 + 0.2 * Math.min(1, f.evade));
  return e;
}
