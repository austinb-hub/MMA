/**
 * OWNER: Agent 2. Grappling as ONE joint state machine, so the two fighters can never disagree about who is on top.
 * Read docs/GRAPPLING.md first. Files: scheme (inputs), graph (positions and moves), subTable (submissions as data),
 * contest (advantages), bodies (frame and roots), strikes, subs (the pad), hints (HUD and CPU). This file runs them.
 */
import type { InputFrame } from '../../shared/input';
import { Btn, held } from '../../shared/input';
import type { Emit, GrappleState, MatchState } from '../../shared/state';
import { ActionKind, Guard, Limb, MatchPhase, Mode, Move as M, Pos as P, Sub, SubStage } from '../../shared/ids';
import { DT } from '../../shared/constants';
import { PI, approach, clamp, clamp01, dcos, dsin, wrapAngle, yawTo } from '../../shared/math';
import { rand } from '../../shared/rng';
import { ROSTER, WEIGHT_CLASSES } from '../../data/roster';
import { StrikeOutcome, clearAction, fatigueOf, knockDown, spendStamina, stepCondition } from '../combat/condition';
import { massOf, push as shove } from '../combat/weight';
import { STRIKES } from '../combat/strikes';
import { fenceDistance } from '../cage';
import type { Edge } from './graph';
import { Dir, Fam, MOVE_DEFS, POSITIONS, activeEdge, autoEdge, edgesFrom, findEdge, isGuard } from './graph';
import { cmdAlt, cmdBurst, cmdDir, cmdFam, cmdLane, cmdRight, pointed, readCommand, stickDir } from './scheme';
import { WT, carryWeight, lies, seenBy, stepWeight } from './weight';
import { GT, advantage, attrOf, exposed, labour, roleOf, tire } from './contest';
import { SP, alreadyBack, hipsTake, shotComing, sprawlWindow } from './sprawl';
import { BROKEN, advanceFrame, cageFrame, driveFrame, moveRoots, rootTarget } from './bodies';
import { ready, stepStrikes } from './strikes';
import { SubResult, clearSub, lockSub, startSub, stepSub } from './subs';
import { chainTarget, findSub, onlySub, subEntry } from './subTable';
import { NEAR_FENCE } from './hints';

export { moveFrames } from './bodies';
export type { Frame } from './bodies';
export { availableMoves } from './hints';
export { shotComing } from './sprawl';
export type { AvailableMove } from './hints';
export { POSITIONS, EDGES, MOVE_DEFS, isGuard, isRear } from './graph';
export type { Edge, PosDef } from './graph';
export { SUB_DEFS, SUB_ENTRIES } from './subTable';
export { Dir, Fam } from './scheme';
export { groundPad } from './pad';
export type { GroundPad, PadMove } from './pad';
export { WT, lies } from './weight';

const BUFFER_TICKS = 14;

export function createGrappleState(): GrappleState {
  return {
    pos: 0, top: 0, side: 0, t: 0, x: 0, z: 0, yaw: 0,
    move: 0, mover: 0, to: 0, toTop: 0, toSide: 0, mv: 0, mt: 0, mdur: 0, contest: 0, success: -1,
    control: 0, posture: 0, pressure: 0, fence: 0, stall: 0, clinchT: 0,
    wx: 0, wz: 0, wvx: 0, wvz: 0, lane: 0, open: 0, links: 0,
    edge: 0, burst: 0, entry: 0, driveV: 0, hips: 0, slow: 0, hold: 0, cd: [0, 0], cmd: [0, 0], cmdT: [0, 0], aim: [0, 0], tried: [0, 0], triedN: [0, 0], unanswered: [0, 0],
    sub: { id: 0, attacker: -1, stage: 0, t: 0, progress: 0, tightness: 0, defense: 0, ax: 0, ay: 0, dx: 0, dy: 0, danger: 0, still: 0, cdA: 0, cdD: 0 },
  };
}

// ================================================================================================ coming together
/**
 * CONTRACT with combat. Combat calls this (it never writes grapple state itself) when a fighter commits
 * to a tie-up/shot, a kick is caught, or a knockdown is followed to the floor. Returns true if grappling began;
 * false = out of range or impossible, nothing changed.
 */
export type GrappleEntry = 'tieUp' | 'shootDouble' | 'shootSingle' | 'caughtKick' | 'knockdownFollow' | 'thaiPlum' | 'guillotinePull';
const REACH: Record<GrappleEntry, number> = { tieUp: 1.2, thaiPlum: 1.1, guillotinePull: 1.0, shootDouble: 1.8, shootSingle: 1.7, caughtKick: 1.75, knockdownFollow: 1.9 };

export function tryEnterGrapple(s: MatchState, who: number, entry: GrappleEntry, emit: Emit): boolean {
  const a = s.fighters[who], b = s.fighters[1 - who], g = s.grapple;
  if (s.rules.striking) return false;
  const down = entry === 'knockdownFollow';
  if (g.pos !== P.None || a.mode !== Mode.Standing || (down ? b.mode !== Mode.KnockedDown : b.mode !== Mode.Standing)) return false;
  const dx = b.x - a.x, dz = b.z - a.z, dist = Math.sqrt(dx * dx + dz * dz);
  if (dist > REACH[entry]) return false;

  // --- read the defender this instant, before anything is cleared
  const speed = b.vx * dsin(b.yaw) + b.vz * dcos(b.yaw);              // + = walking onto it
  const face = Math.abs(wrapAngle(yawTo(b.x, b.z, a.x, a.z) - b.yaw)); // how far off their centre line the entry comes
  let setup = 0;
  if (entry !== 'knockdownFollow' && entry !== 'caughtKick') {
    setup += exposed(b) * 1.3 + clamp(speed * 0.12, -0.14, 0.2) + clamp(face * 0.35, 0, 0.35);
    if (b.react.t < 24 && b.react.mag > 0.15) setup += 0.34;          // behind a punch that landed
    if (a.action.combo > 1 || a.stats.landed > 0 && a.action.kind === ActionKind.Strike) setup += 0.08;
    if (b.guard === Guard.High) setup += 0.12;                        // hands up, hips open
    if (b.guard === Guard.Low) setup -= 0.1;
    if (b.action.kind === ActionKind.Sprawl && b.action.t >= b.action.startup) setup -= 0.08; // hips already back, but he guessed: they are coming home again
    if (b.headMove !== 0) setup += 0.06;
    if (entry === 'shootDouble' || entry === 'shootSingle') setup -= 0.06 + Math.max(0, dist - 1.2) * 0.9; // telegraphed from the outside
  }
  let pos: P, move: M, to: P;
  switch (entry) {
    case 'tieUp': pos = P.CollarTie; move = M.EnterCollarTie; to = P.CollarTie; break;
    case 'thaiPlum': pos = P.ThaiClinch; move = M.EnterThai; to = P.ThaiClinch; break;
    case 'guillotinePull': pos = P.CollarTie; move = M.GuillotinePull; to = P.ClosedGuard; break;
    case 'shootDouble': pos = P.DoubleLegShot; move = M.ShootDouble; to = P.DoubleLegShot; break;
    case 'shootSingle': pos = P.SingleLegShot; move = M.ShootSingle; to = P.SingleLegHold; break;
    case 'caughtKick': pos = P.SingleLegHold; move = M.ShootSingle; to = P.SingleLegHold; break;
    default: pos = P.OpenGuardStanding; move = M.KnockdownFollow; to = b.body.stun > 0.75 ? P.Mount : b.body.stun > 0.5 ? P.SideControl : P.FullGuard;
  }
  const e = activeEdge(pos, move, to, 0)!, hips = alreadyBack(b), slow = exposed(b) > 0 || (b.react.t < 24 && b.react.mag > 0.15) ? SP.busy : 0;
  resetPair(g);
  g.pos = pos; g.top = who; g.t = 0;
  // Which leg or side: the one nearer to where the attacker is coming from.
  g.side = entry === 'caughtKick' && b.action.kind === ActionKind.Strike ? ((STRIKES[b.action.strike].limb === Limb.LeadLeg) === (b.stance === 0) ? 1 : 0) /* he holds the leg that kicked */ : wrapAngle(yawTo(b.x, b.z, a.x, a.z) - b.yaw) > 0 ? 1 : 0;
  g.yaw = yawTo(a.x, a.z, b.x, b.z);
  // The frame is laid down so that the one being tackled is already where they belong and the other has to travel.
  const r = POSITIONS[pos].bottom, bx = g.side === 1 ? -r.x : r.x, sn = dsin(g.yaw), cs = dcos(g.yaw);
  g.x = b.x - (bx * cs + r.z * sn); g.z = b.z - (-bx * sn + r.z * cs);
  g.control = 0.5; g.pressure = 0.5;
  for (const f of s.fighters) { clearAction(f); f.mode = Mode.Grappling; f.modeT = 0; f.kx = 0; f.kz = 0; f.headMove = 0; f.headT = 0; f.hx = 0; f.hy = 0; f.hz = 0; }
  if (entry === 'shootDouble' || entry === 'shootSingle') a.stats.tdAttempts++;
  beginMove(s, e, who, false, g.side, advantage(s, who, e) + setup + (rand(s) - 0.5) * 2 * GT.roll, emit);
  g.entry = 1; g.hips = hips; g.slow = slow;
  if (hips < 0 && shotComing(s)) emit({ type: 'sprawl', tick: s.tick, who: 1 - who, off: -SP.near - 1 });
  if (entry === 'caughtKick') { g.mdur = Math.round(g.mdur * 0.6); g.edge = 1.2; }
  if (entry === 'knockdownFollow') g.edge = 1.2;
  if (entry === 'tieUp') g.edge = Math.max(g.edge, 0.15);
  return true;
}
/** Guard, and arms that still do as they are told. */
const covers = (s: MatchState, i: number, inp: InputFrame): boolean => held(inp, Btn.Guard) && s.fighters[i].guardOut === 0;
function resetPair(g: GrappleState): void {
  g.move = 0; g.mover = 0; g.to = 0; g.toTop = 0; g.toSide = 0; g.mv = 0; g.mt = 0; g.mdur = 0; g.contest = 0; g.success = -1;
  g.control = 0; g.posture = 0; g.pressure = 0; g.fence = 0; g.stall = 0; g.clinchT = 0; g.edge = 0; g.burst = 0; g.entry = 0; g.driveV = 0; g.hold = 0; g.hips = 0; g.slow = 0; g.wx = 0; g.wz = 0; g.wvx = 0; g.wvz = 0; g.lane = 0; g.open = 0; g.links = 0;
  for (let i = 0; i < 2; i++) { g.cd[i] = 0; g.cmd[i] = 0; g.cmdT[i] = 0; g.aim[i] = 0; g.tried[i] = 0; g.triedN[i] = 0; g.unanswered[i] = 0; }
}

// ================================================================================================ one tick
export function stepGrapple(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): void {
  const g = s.grapple;
  for (let i = 0; i < 2; i++) s.fighters[i].modeT++;
  if (s.phase !== MatchPhase.Fighting || s.fighters[0].mode !== Mode.Grappling || s.fighters[1].mode !== Mode.Grappling) { settle(s); return; }
  g.t++;
  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i], inp = inputs[i], ground = !POSITIONS[g.pos].standing, c = ground ? groundCommand(g, i, inp, f.prevButtons) : readCommand(inp, f.prevButtons);
    if (g.cd[i] > 0) g.cd[i]--;
    if (c !== 0) { g.cmd[i] = c; g.cmdT[i] = BUFFER_TICKS; } else if (g.cmdT[i] > 0 && --g.cmdT[i] === 0) g.cmd[i] = 0;
    if (ground && g.cmd[i] !== 0 && cmdDir(g.cmd[i]) === Dir.Unsaid) say(g, i, inp);
    const gd = covers(s, i, inp) ? (held(inp, Btn.Body) ? Guard.Low : Guard.High) : Guard.None;
    f.guardT = gd === f.guard ? f.guardT + 1 : 0; f.guard = gd;
    if (gd !== Guard.None && f.guardT > 18) g.unanswered[i] = 0;
    f.balance = Math.min(1, f.balance + 0.004);
  }

  let e: Edge | null = null;
  if (g.sub.id !== Sub.None) subTick(s, inputs, emit);
  else if (g.move !== M.None) contest(s, inputs, emit);
  else settled(s, inputs, emit);
  if (g.pos === P.None) return;

  {
    const felled = stepStrikes(s, inputs, mayStrike, emit); // also lets a punch already thrown finish when a submission comes on
    if (felled >= 0) { dropped(s, felled, emit); if (s.fighters[felled].mode !== Mode.Grappling) { settle(s); return; } }
  }
  if (g.move !== M.None) e = activeEdge(g.pos, g.move, g.to, roleOf(s, g.mover));
  cageFrame(s, e);
  moveRoots(s, e);
  const p = POSITIONS[g.pos];
  if (!p.neutral) s.fighters[g.top].stats.controlTicks++;
  g.stall++;
  g.clinchT = p.standing ? g.clinchT + 1 : 0;
  for (let i = 0; i < 2; i++) {
    const top = g.top === i, moving = g.move !== M.None || g.sub.id !== Sub.None || s.fighters[i].action.kind !== 0;
    if (p.standing) { stepCondition(s, i, moving ? 0.6 : held(inputs[i], Btn.Guard) ? 0.26 : 0.2); continue; }
    // On the canvas nobody rests. Whoever is underneath carries the other man, the more the worse the place and the heavier he sits (half a minute
    // under mount is a fifth of the tank, in guard half of that); the one on top holds him there. Techniques, frames and leaning in come on top.
    const weight = top || p.neutral ? GT.riding : GT.pinned + GT.carrying * p.dominance * (0.55 + 0.75 * g.pressure) * WEIGHT_CLASSES[s.weightClass].weight;
    // An empty man who only covers still finds the breath for one honest try every ten seconds or so.
    spendStamina(s, i, weight * DT * clamp01(s.fighters[i].stamina * 4)); stepCondition(s, i, 1);
  }
}
/** On the canvas the button and the stick may come in any order: button held and another way pushed is a new command too. */
function groundCommand(g: GrappleState, who: number, inp: InputFrame, prev: number): number {
  const c = readCommand(inp, prev, true); if (c !== 0) { g.aim[who] = cmdDir(c) === Dir.Unsaid ? 0 : 1 + cmdDir(c) * 2 + (cmdRight(c) ? 1 : 0); return c; }
  if (!held(inp, Btn.Grapple)) { g.aim[who] = 0; return 0; }
  const d = stickDir(inp), at = d < 0 ? 0 : 1 + d * 2 + (inp.mz > 0 ? 1 : 0), same = at === 0 || at === g.aim[who] || (d !== Dir.Side && g.aim[who] !== 0 && (g.aim[who] - 1) >> 1 === d);
  if (same) return 0; const first = g.aim[who] === 0 && g.cmd[who] !== 0; g.aim[who] = at; return first ? 0 : pointed(1 + Fam.G, d, inp.mz > 0);
}
/** Pressed without saying where: a moment for the thumb to arrive, then the way the weight lies. */
function say(g: GrappleState, who: number, inp: InputFrame): void {
  const c = g.cmd[who], d = stickDir(inp); if (d >= 0) { g.cmd[who] = pointed(c, d, inp.mz > 0); return; } if (g.cmdT[who] > BUFFER_TICKS - 7) return;
  const k = seenBy(g, who), x = g.wx * k, z = g.wz * k, far = Math.max(Math.abs(x), Math.abs(z)) > 0.2;
  g.cmd[who] = !far ? pointed(c, Dir.Toward, false) : Math.abs(z) > Math.abs(x) ? pointed(c, Dir.Side, z > 0) : pointed(c, x > 0 ? Dir.Toward : Dir.Away, false);
}
/** The fight is over or someone is out: hold the picture, let the bodies finish arriving. */
function settle(s: MatchState): void {
  const g = s.grapple;
  g.driveV = 0;
  const e = g.move !== M.None ? activeEdge(g.pos, g.move, g.to, roleOf(s, g.mover)) : null;
  cageFrame(s, e); moveRoots(s, e);
  for (let i = 0; i < 2; i++) { if (s.fighters[i].action.kind !== 0) clearAction(s.fighters[i]); stepCondition(s, i, 0); }
}
function mayStrike(s: MatchState, i: number): boolean {
  const g = s.grapple;
  if (g.sub.id !== Sub.None) return false;
  if (g.move === M.None) return true;
  if (g.move === M.BreakClinch) return g.burst !== BROKEN && i === g.mover && g.mt < g.mdur * 0.55 && g.pos !== P.RearStanding && g.pos !== P.SingleLegHold;
  // meeting a shot with a knee or an uppercut
  return i !== g.mover && (g.move === M.ShootDouble || g.move === M.ShootSingle) && g.success < 1;
}

// ================================================================================================ settled
function settled(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): void {
  const g = s.grapple, p = POSITIONS[g.pos], T = g.top, B = 1 - T, it = inputs[T], ib = inputs[B], at = attrOf(s, T), ab = attrOf(s, B);
  const tGuard = covers(s, T, it) ? 1 : 0, bGuard = covers(s, B, ib) ? 1 : 0;
  const tx = it.mx / 127, bx = ib.mx / 127;
  const ft = fatigueOf(s.fighters[T]), fb = fatigueOf(s.fighters[B]);
  if (p.standing) {
    // Hand fighting: Guard digs for position, the stick walks them about. Doing both at once does each worse.
    const skill = (at.clinch * 0.7 + at.strength * 0.3 - ab.clinch * 0.7 - ab.strength * 0.3) / 110;
    const want = 0.5 + p.dominance * 0.2 + skill + 0.2 * (tGuard - bGuard) + 0.08 * (tx - bx) + 0.25 * (fb - ft);
    g.control += (clamp(want, 0.05, 0.98) - g.control) * 0.02;
    g.pressure = approach(g.pressure, 0.5 + 0.4 * tx, 0.03); 
    // In the plum it is all about his posture: pulled down by grip (Guard) and weight (stick away), held up by framing and standing tall.
    const stoop = g.pos === P.ThaiClinch ? clamp(-0.1 - 0.9 * (g.control - 0.5) - 0.4 * tGuard - (tx < -0.35 ? 0.3 : 0) + 0.6 * bGuard + (bx < -0.35 ? 0.35 : 0) - 0.4 * fb, -1, 1) : 0;
    g.posture += (stoop - g.posture) * 0.025;
    const both = massOf(s.fighters[0]) + massOf(s.fighters[1]), pow = (i: number, x: number): number => x * ((2 * massOf(s.fighters[i])) / both) * (0.55 + 0.006 * attrOf(s, i).strength) * (1 - 0.4 * fatigueOf(s.fighters[i]));
    const rear = g.pos === P.RearStanding, held1 = g.pos === P.SingleLegHold || g.pos === P.DoubleLegShot || g.pos === P.SingleLegShot;
    // both sticks are "toward the opponent", so opposite pushes cancel; behind someone, both walk the same way
    const push = clamp(pow(T, tx) * (0.7 + 0.6 * g.control) - (rear ? -0.25 : 1) * pow(B, bx) * (1.3 - 0.6 * g.control), -1, 1);
    const turn = clamp((it.mz + (rear ? 0 : ib.mz)) / 127, -1, 1) * 0.8;
    driveFrame(s, g.pos === P.FenceClinch ? 0 : held1 ? Math.max(push, 0) * 0.7 : push, g.pos === P.FenceClinch ? 0 : -turn);
    if (Math.abs(tx) > 0.4) tire(s, T, 0.00022); if (Math.abs(bx) > 0.4) tire(s, B, 0.00022);
  } else {
    slide(g); stepWeight(s, inputs); wrestle(g);
    const guardPos = isGuard(g.pos), x = g.wx;
    // He leans in and is heavy, or sits back and has room to hit; that is the weight too.
    g.pressure = approach(g.pressure, clamp01(0.55 + 0.75 * x), x < -0.2 ? 0.03 : 0.02);
    const idle = tGuard === 0 && stickDir(it) === -1 && s.fighters[T].action.kind === 0;
    const heavy = (at.topControl - (ab.guardWork * (guardPos ? 0.6 : 0.2) + ab.getUps * (guardPos ? 0.4 : 0.8))) / 125, away = Math.sqrt(g.wx * g.wx + g.wz * g.wz);
    // Control is a weight that stays where he wants it. Whoever lets it be thrown about loses it.
    const want = 0.56 + p.dominance * 0.16 + heavy - 0.3 * Math.max(0, away - 0.25) - (stickDir(ib) >= 0 ? 0.08 : 0) + (idle ? 0 : 0.25 * (fb - ft)) + (WEIGHT_CLASSES[s.weightClass].weight - 1) * 0.2 - (idle ? 0.2 : 0);
    if (!p.neutral) g.control += (clamp(want, 0.05, 0.98) - g.control) * 0.014;
    const frames = -0.1 - 0.75 * x + 0.35 * bGuard - heavy * 0.5 - 0.35 * fb - s.fighters[B].body.stun * 0.5;
    g.posture += (clamp(frames, -1, 1) - g.posture) * 0.03;
  }
  if (tGuard) tire(s, T, 0.00006);
  if (bGuard) tire(s, B, 0.00006);

  if (automatic(s, inputs, emit)) return;
  // Both may ask in the same tick. The quicker thinker (seeded, leaning on skill and freshness) goes; the other stays buffered.
  const both = g.cmd[0] !== 0 && g.cmd[1] !== 0;
  const first = both ? (rand(s) < 0.5 + (attrOf(s, 0).explosiveness - attrOf(s, 1).explosiveness) / 200 + (fatigueOf(s.fighters[1]) - fatigueOf(s.fighters[0])) * 0.3 ? 0 : 1) : g.cmd[0] !== 0 ? 0 : 1;
  if (!command(s, first, emit) && both) command(s, 1 - first, emit);
}
/** Things nobody presses a button for. */
function automatic(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): boolean {
  const g = s.grapple, p = POSITIONS[g.pos];
  if (p.limit > 0 && g.t >= p.limit) {
    const who = g.pos === P.Scramble ? (rand(s) < 0.5 ? 0 : 1) : 1 - g.top;
    const e = autoEdge(g.pos, roleOf(s, who), g.pos === P.DoubleLegShot || g.pos === P.SingleLegShot ? M.SprawlDefend : M.Stalemate);
    if (e) { beginMove(s, e, who, false, g.side, 1.2, emit); return true; }
  }
  if (p.standing && g.pos !== P.FenceClinch && g.fence > 0.6) for (let i = 0; i < 2; i++) {
    // walked backwards until the mesh stops you
    const v = s.fighters[1 - i];
    if (g.cmd[i] !== 0 && g.cd[i] === 0) continue; // he has asked for something: that comes first, the fence can wait
    if (inputs[i].mx < 64 || fenceDistance(v.x, v.z).dist > 0.44 || facingOut(s, 1 - i)) continue;
    const e = autoEdge(g.pos, roleOf(s, i), M.PushToFence);
    if (!e) continue;
    beginMove(s, e, i, false, g.side, 1.2, emit);
    emit({ type: 'fence', tick: s.tick, who: 1 - i, power: clamp01(Math.abs(g.driveV) / 1.2) });
    return true;
  }
  return false;
}
/** Looking at the fence rather than backed onto it. */
function facingOut(s: MatchState, i: number): boolean {
  const f = s.fighters[i];
  return f.x * dsin(f.yaw) + f.z * dcos(f.yaw) > 0;
}
/** Try to start what this fighter has buffered. */
function command(s: MatchState, who: number, emit: Emit): boolean {
  const g = s.grapple, c = g.cmd[who];
  if (c === 0 || g.cd[who] > 0 || !ready(s, who)) return false;
  g.cmd[who] = 0;
  if (cmdDir(c) === Dir.Unsaid) { g.cmd[who] = c; return false; }
  g.cmdT[who] = 0;
  const role = roleOf(s, who), fam = cmdFam(c), dir = cmdDir(c), lane = cmdLane(c), ground = !POSITIONS[g.pos].standing;
  if (fam === Fam.S) {
    const u = findSub(g.pos, role, dir, cmdAlt(c), lane) ?? (findEdge(g.pos, role, fam, dir, false) ? null : onlySub(g.pos, role));
    if (u) { smother(s, 1 - who); startSub(s, who, u, ground ? 0.4 * lies(g, who, u.dir, u.lane || lane) : 0, emit); g.stall = Math.max(0, g.stall - 240); g.unanswered[who] = 0; return true; }
  }
  const e = findEdge(g.pos, role, fam, dir, g.fence > NEAR_FENCE, lane);
  if (!e) return false;
  const burst = cmdBurst(c);
  const adv = advantage(s, who, e, lane) + (burst ? GT.burst : 0) + (rand(s) - 0.5) * 2 * (ground ? GT.groundRoll : GT.roll);
  smother(s, 1 - who);
  beginMove(s, e, who, burst, sideFor(g, e, c), adv, emit, lane);
  if (e.takedown || ((e.move === M.ShootDouble || e.move === M.ShootSingle) && g.pos !== P.DoubleLegShot && g.pos !== P.SingleLegHold)) {
    if (g.pos !== P.DoubleLegShot && g.pos !== P.SingleLegHold) s.fighters[who].stats.tdAttempts++;
  }
  return true;
}
/** Being moved spoils a punch that has not landed yet. */
function smother(s: MatchState, who: number): void {
  const a = s.fighters[who].action;
  if (a.kind === ActionKind.Strike && a.t < a.startup) clearAction(s.fighters[who]);
}
function sideFor(g: GrappleState, e: Edge, c: number): number {
  // On the canvas every direction is a move, so the side is the one the weight lies on.
  if (!POSITIONS[g.pos].standing) return !e.pick ? g.side : cmdDir(c) === Dir.Side && e.lane === 0 ? (cmdRight(c) === e.moverTop ? 1 : 0) : g.wz > 0.12 ? 1 : g.wz < -0.12 ? 0 : g.side;
  if (!e.pick || cmdDir(c) !== Dir.Side) return g.side;
  // side 1 is on the top fighter's right (-X). Someone who ends underneath sees it the other way round.
  return cmdRight(c) === e.moverTop ? 1 : 0;
}

// ================================================================================================ moves
function beginMove(s: MatchState, e: Edge, who: number, burst: boolean, side: number, edge: number, emit: Emit, /** sideways which way, for a move that goes either way */ lane = 0): void {
  const g = s.grapple, d = MOVE_DEFS[e.move], f = s.fighters[who], wc = WEIGHT_CLASSES[s.weightClass];
  g.move = e.move; g.mover = who; g.to = e.to; g.toTop = e.moverTop ? who : 1 - who; g.toSide = side;
  g.mv = 0; g.mt = 0; g.hold = 0; g.hips = 0; g.slow = 0; g.success = -1; g.burst = burst ? 1 : 0; g.entry = 0; g.edge = edge;
  g.mdur = Math.max(8, Math.round(d.dur * wc.grappleTime * (1 + 0.3 * fatigueOf(f)) * (burst ? GT.burstTime : 1)));
  g.lane = e.dir !== Dir.Side ? 0 : e.lane || lane || (side === 1 ? 1 : -1); g.open = POSITIONS[g.pos].standing ? 0 : lies(g, who, e.dir, g.lane);
  g.contest = clamp(0.12 + edge * 0.35, -0.2, 0.6);
  g.driveV = 0; g.unanswered[who] = 0; { const a = f.action; if (e.to !== P.None && POSITIONS[g.pos].standing && !POSITIONS[e.to].standing && a.kind === ActionKind.Strike && STRIKES[a.strike].limb >= Limb.LeadLeg) smother(s, who); } // nobody knees a man while he throws his own legs back or goes down with him
  tire(s, who, labour(e) * (burst ? GT.burstCost : 1));
  emit({ type: 'grapple', tick: s.tick, who, move: e.move, from: g.pos, to: e.to, outcome: 'start' });
}
/**
 * A contested move. `contest` swings toward whoever is doing the right thing; progress runs with it, stalls when it is
 * even, and runs backwards when the defender is winning. Nothing is decided until it is nearly there.
 */
function contest(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): void {
  const g = s.grapple, who = g.mover, op = 1 - who, e = activeEdge(g.pos, g.move, g.to, roleOf(s, who));
  if (!e) { g.move = M.None; return; } // unreachable by construction; a dead end would be worse than a dropped move
  g.hold++;
  if (shotComing(s) && sprawl(s, op, e, emit)) return;
  if (g.cmd[op] !== 0 && g.success === -1 && counter(s, op, e, emit)) return;
  const ground = !POSITIONS[g.pos].standing;
  if (ground) { stepWeight(s, inputs); wrestle(g); if (g.cmd[who] !== 0 && g.success === -1 && change(s, who, e, emit)) return; }
  let target = g.edge;
  const free = e.move === M.LetUp;
  if (stickDir(inputs[who]) === e.dir) target += GT.effort;
  if (!free && ground) {
    // Straight against it stops it, along with it helps it, and where the weight has gone since it began counts all the time.
    const k = 1 - 0.4 * fatigueOf(s.fighters[op]), x = -inputs[op].mx / 127, z = -inputs[op].mz / 127, along = clamp(e.dir === Dir.Toward ? x : e.dir === Dir.Away ? -x : z * g.lane, -1, 1), limp = s.fighters[op].body.stunTicks > 0 ? 0.5 : s.fighters[op].guard !== 0 ? WT.covering : 1;
    target += along < 0 ? along * GT.against * k * limp : along * GT.along; if (stickDir(inputs[op]) < 0) target += GT.limp;
    target += GT.swing * (lies(g, who, e.dir, g.lane) - g.open);
  } else if (!free) {
    const guard = covers(s, op, inputs[op]), sd = stickDir(inputs[op]);
    const skill = 0.8 + 0.4 * clamp01((attrOf(s, op)[POSITIONS[g.pos].standing ? 'takedownDefense' : g.top === op ? 'topControl' : 'guardWork'] - 40) / 60);
    const shape = (1 - 0.45 * fatigueOf(s.fighters[op])) * (s.fighters[op].body.stunTicks > 0 ? 0.5 : 1) * skill;
    if (guard) {
      target -= sd === e.stop ? GT.match * shape : sd === -1 ? GT.guard * shape : GT.wrong;
      tire(s, op, sd === e.stop ? 0.00022 : 0.0003); // good technique is economical; bracing the wrong way is not
    } else if (sd === e.stop) target -= GT.lean * shape;
    else if (sd === -1) target += GT.asleep; // nobody home
  }
  g.contest += (clamp(target, -1, 1) - g.contest) * GT.follow;
  const p0 = clamp01(g.mt / g.mdur);
  let v = clamp(0.38 + 1.35 * g.contest, -1, 1.15);
  if (g.success === 1) v = Math.max(v, 1);
  else if (g.success === 0) v = -1.5;
  else if (p0 > 0.74 && g.contest > -0.05) g.success = 1;
  else if (g.hold > g.mdur * (ground ? 1.6 : 2.4)) g.success = 0;       // stuffed: neither man is getting anywhere
  if (ground) { g.mv += (v - g.mv) * 0.13; v = g.mv; }
  g.mt = clamp(g.mt + v, 0, g.mdur);
  const p1 = clamp01(g.mt / g.mdur);
  if (e.to !== P.None) advanceFrame(g, e, p0, p1);
  if (e.takedown && p0 >= LANDING) slide(g);
  if (e.takedown && p0 < LANDING && p1 >= LANDING) slam(s, e, emit);
  if (g.mt >= g.mdur) { commit(s, e, emit); return; }
  if (g.mt <= 0 && g.hold > 6) fail(s, e, emit);
}
/** Bodies that have come down with speed go on over the canvas for a hand or two. */
function slide(g: GrappleState): void { if (g.driveV === 0) return; g.x += dsin(g.yaw) * g.driveV * DT; g.z += dcos(g.yaw) * g.driveV * DT; g.driveV = approach(g.driveV, 0, 3.2 * DT); }
/** The man being shot at throws his hips back: one try, and all of it is timing (sprawl.ts). True when the shot is stopped. */
function sprawl(s: MatchState, who: number, shot: Edge, emit: Emit): boolean {
  const g = s.grapple, f = s.fighters[who], c = g.cmd[who];
  if (c !== 0 && (cmdFam(c) === Fam.D || (cmdFam(c) === Fam.G && cmdDir(c) === Dir.Away))) {
    g.cmd[who] = 0;
    if (g.hips === 0) { g.hips = hipsTake(f) + g.slow; tire(s, who, SP.cost / GT.tire); }
  }
  if (g.hips <= 0 || --g.hips > 0) return false;
  g.hips = -1;
  const w = sprawlWindow(s, who), off = g.hold < w.from ? g.hold - w.from : g.hold > w.to ? g.hold - w.to : 0, away = Math.abs(off);
  emit({ type: 'sprawl', tick: s.tick, who, off });
  if (off !== 0 || rand(s) > (f.body.stunTicks > 0 ? SP.hurt : SP.sure)) {
    // Nearly: his weight is on the shoulders all the same. Not nearly: he has moved out of his own way.
    g.edge += away <= SP.near ? -SP.nearWorth * (1 - away / (SP.near + 1)) : 0.12; return false;
  }
  const e = autoEdge(g.pos, roleOf(s, who), M.SprawlDefend); if (!e) return false;
  const him = g.mover; emit({ type: 'grapple', tick: s.tick, who: him, move: shot.move, from: g.pos, to: shot.to, outcome: 'fail' });
  tire(s, him, labour(shot) * GT.failed);
  beginMove(s, e, who, false, g.side, 1.4, emit); g.cd[him] = 40;
  return true;
}
/** The defender has pressed something mid-move. Only real counters are accepted; timing decides most of it. */
function counter(s: MatchState, who: number, against: Edge, emit: Emit): boolean {
  const g = s.grapple, c = g.cmd[who], p = g.mt / g.mdur, fam = cmdFam(c), role = roleOf(s, who);
  if (g.cd[who] > 0) return false;
  if (fam === Fam.S && !cmdAlt(c) && cmdDir(c) === Dir.Toward && (g.move === M.ShootDouble || g.move === M.ShootSingle || g.move === M.FinishDouble)) {
    const u = findSub(P.DoubleLegShot, 1, Dir.Toward, false);
    // the neck is only there while the head is down and outside
    if (u && g.pos === P.DoubleLegShot) {
      g.cmd[who] = 0; g.cd[who] = 40;
      if (p < 0.8 && rand(s) < 0.45 + (attrOf(s, who).submissions - attrOf(s, 1 - who).submissionDefense) / 130) {
        g.move = M.None; g.entry = 0; startSub(s, who, u, 0.1, emit); return true;
      }
      return false;
    }
  }
  const ground = !POSITIONS[g.pos].standing, lane = cmdLane(c); if (ground && (fam !== Fam.G || cmdDir(c) === Dir.Unsaid)) return false;
  const e = findEdge(g.pos, role, fam, cmdDir(c), g.fence > NEAR_FENCE, lane);
  g.cmd[who] = 0;
  // On the canvas whatever lies the way he has thrown the weight can be had out of his own move. Anything else stays buffered for when the move is over.
  if (!e || !(ground ? lies(g, who, e.dir, e.lane || lane) > GT.withIt && p < 0.7 && g.links < GT.links : e.counter)) { g.cmd[who] = c; return false; }
  const timing = 0.42 * (1 - p / 0.7), adv = advantage(s, who, e, lane) + (cmdBurst(c) ? GT.burst : 0);
  if (ground) g.links++;
  const edge = adv + timing * (ground ? 0.6 : 1) - (ground ? 0.1 * g.links : 0) - (ground ? 0.4 : 0.55) * g.contest + (rand(s) - 0.5) * 2 * (ground ? GT.groundRoll : GT.roll);
  if (edge < -0.05) { g.cd[who] = 34; g.edge += 0.12; tire(s, who, 0.01); return false; }
  emit({ type: 'grapple', tick: s.tick, who: g.mover, move: against.move, from: g.pos, to: against.to, outcome: 'fail' });
  g.cd[g.mover] = 30;
  beginMove(s, e, who, cmdBurst(c), ground ? sideFor(g, e, c) : g.side, edge + (ground ? 0.06 : 0.18), emit, lane);
  return true;
}
/** The man who is moving goes over into another move before the first is decided: he pushes back there, so I go here. */
function change(s: MatchState, who: number, from: Edge, emit: Emit): boolean {
  const g = s.grapple, c = g.cmd[who], lane = cmdLane(c); if (cmdFam(c) !== Fam.G || cmdDir(c) === Dir.Unsaid || g.hold < 9 || g.mt / g.mdur > GT.switchBy || g.links >= GT.links) return false;
  const e = findEdge(g.pos, roleOf(s, who), Fam.G, cmdDir(c), g.fence > NEAR_FENCE, lane); g.cmd[who] = 0;
  if (!e || (e === from && (e.dir !== Dir.Side || lane === g.lane))) return false;
  const adv = advantage(s, who, e, lane) + GT.switched - 0.06 * g.links + (rand(s) - 0.5) * 2 * GT.groundRoll;
  emit({ type: 'grapple', tick: s.tick, who, move: from.move, from: g.pos, to: from.to, outcome: 'fail' });
  g.links++; g.cd[1 - who] = Math.max(g.cd[1 - who], 8); beginMove(s, e, who, false, sideFor(g, e, c), adv, emit, lane); return true;
}
/** Two men who push at each other turn on the canvas and creep over it. */
function wrestle(g: GrappleState): void {
  if (g.pos === P.SeatedFence || g.to === P.SeatedFence) return;
  g.yaw = wrapAngle(g.yaw - clamp(g.wz, -1, 1) * 0.42 * DT); g.x += dsin(g.yaw) * g.wx * 0.1 * DT; g.z += dcos(g.yaw) * g.wx * 0.1 * DT;
}
function commit(s: MatchState, e: Edge, emit: Emit): void {
  const g = s.grapple, who = g.mover, from = g.pos, before = POSITIONS[from].standing, contestAtEnd = g.contest;
  if (e.to === P.None) {
    // Not over until there is daylight between them.
    const a = s.fighters[0], b = s.fighters[1], dx = b.x - a.x, dz = b.z - a.z;
    if (dx * dx + dz * dz < 0.68 * 0.68) return;
    emit({ type: 'grapple', tick: s.tick, who, move: e.move, from, to: 0, outcome: 'success' });
    const felled = g.success === 2 ? 1 - who : -1;
    leave(s);
    if (felled >= 0) knockDown(s, who, felled, 80, emit);
    return;
  }
  const same = e.to === from, now = POSITIONS[e.to], over = g.top !== g.toTop;
  carryWeight(g, now.standing ? 0 : 0.45, over); g.lane = 0; g.open = 0; g.links = 0;
  g.pos = e.to; g.top = g.toTop; g.side = g.toSide; if (!same || now.limit > 0) g.t = 0; g.move = M.None; g.success = -1; g.entry = 0; g.mt = 0; g.burst = 0;
  if (same) {
    const top = g.top === who;
    if (e.move === M.FlattenOut) { g.control = clamp01(g.control + 0.22); g.pressure = 1; g.posture = clamp(g.posture - 0.5, -1, 1); }
    else if (now.standing && g.pos === P.FenceClinch) g.control = 0.55;
    else if (!top) g.control = clamp01(g.control - 0.1);
  } else {
    const won = clamp(0.42 + contestAtEnd * 0.3, 0.3, 0.75);
    g.control = now.neutral ? 0.5 + (g.top === who ? 0.08 : -0.08) : g.top === who ? won + now.dominance * 0.1 : 0.42 - contestAtEnd * 0.1;
    g.posture = now.standing ? 0 : g.top === who ? -0.25 : 0.25;
    g.pressure = now.standing ? 0.5 : g.top === who ? 0.6 : 0.4;
  }
  // Swapping one tie-up for another is not progress, and neither is settling where you already are.
  g.stall = same ? Math.max(0, g.stall - 60) : before && now.standing ? Math.max(0, g.stall - 180) : 0;
  g.tried[who] = 0; g.triedN[who] = 0;
  g.cd[1 - who] = Math.max(g.cd[1 - who], 6);
  emit({ type: 'grapple', tick: s.tick, who, move: e.move, from, to: e.to, outcome: 'success' });
  if (e.move === M.GuillotinePull) {
    const u = subEntry(P.ClosedGuard, 1, Sub.Guillotine)!;
    startSub(s, who, u, 0.1, emit); lockSub(s, 0.36 + g.edge * 0.12, emit);
  }
}
/** Progress at which a man being taken down meets the canvas. The poses land there too, so what is seen, heard and felt is one moment. */
export const LANDING = 0.8;
/** He has landed: from here it is a takedown whatever anybody does. */
function slam(s: MatchState, e: Edge, emit: Emit): void {
  const g = s.grapple, who = g.mover, burst = g.burst === 1;
  g.success = 1;
  const mover = s.fighters[who], v = 1 - who;
  mover.stats.tdLanded++;
  // Some land without having been a try of their own (a caught kick, a choke defended by driving through).
  if (mover.stats.tdAttempts < mover.stats.tdLanded) mover.stats.tdAttempts = mover.stats.tdLanded;
  const heavy = e.move === M.SuplexThrow ? 1 : e.move === M.HipThrow || e.move === M.LateralDrop ? 0.8 : e.move === M.FinishDouble || e.move === M.BodyLockTakedown || e.move === M.MatReturn ? 0.6 : 0.4;
  const power = clamp01(heavy * (0.7 + ROSTER[mover.def].attr.strength * 0.004) + (burst ? 0.15 : 0));
  g.driveV = clamp((0.45 + 0.6 * power) * (massOf(mover) / massOf(s.fighters[v])), 0.3, 1.2) * (g.top === who || g.toTop === who ? 1 : -1);
  tire(s, v, 0.035 * power);
  s.fighters[v].body.body = clamp01(s.fighters[v].body.body + 0.012 * power);
  if (power > 0.75) s.fighters[v].body.stun = clamp01(s.fighters[v].body.stun + 0.12 * power);
  emit({ type: 'slam', tick: s.tick, who: v, power, x: g.x, z: g.z });
}
function fail(s: MatchState, e: Edge, emit: Emit): void {
  const g = s.grapple, who = g.mover, op = 1 - who, entry = g.entry === 1, burst = g.burst === 1;
  emit({ type: 'grapple', tick: s.tick, who, move: e.move, from: g.pos, to: e.to, outcome: 'fail' });
  g.move = M.None; g.mt = 0; g.success = -1; g.entry = 0; g.burst = 0; g.links = 0; g.lane = 0;
  tire(s, who, labour(e) * GT.failed);
  // On the canvas a man on top who tried and failed is out of position for as long as it takes to settle again.
  g.cd[who] = !POSITIONS[g.pos].standing && g.top === who ? (burst ? 72 : 54) : burst ? 46 : 28; g.cd[op] = 0;
  g.triedN[who] = g.tried[who] === e.move ? Math.min(4, g.triedN[who] + 1) : 1; g.tried[who] = e.move;
  if (entry) {
    if (e.move === M.ShootDouble || (e.move === M.ShootSingle && g.pos === P.SingleLegShot)) {
      // stuffed on the way in: hips on the head
      const sp = autoEdge(g.pos, roleOf(s, op), M.SprawlDefend);
      if (sp) { beginMove(s, sp, op, false, g.side, 0.9, emit); return; }
    }
    const out = findEdge(g.pos, roleOf(s, op), Fam.D, Dir.Away, false);
    if (out) { beginMove(s, out, op, false, g.side, 1, emit); return; }
  }
  if (g.top === who) g.control = clamp01(g.control - (burst ? 0.18 : 0.08)); else g.control = clamp01(g.control + (burst ? 0.14 : 0.06));
  if (!POSITIONS[g.pos].standing) g.posture = clamp(g.posture + (g.top === who ? 0.2 : -0.15), -1, 1);
  // Turning your back to throw someone and not throwing them has a price.
  if (e.punish >= 0) {
    const pu = autoEdge(g.pos, roleOf(s, op), M.TakeBack);
    if (pu) beginMove(s, pu, op, false, g.side, 0.75, emit);
  }
}
/** Hand both fighters back to combat, apart and facing each other. */
function leave(s: MatchState): void {
  const g = s.grapple, by = g.move === M.BreakClinch && g.burst !== BROKEN && POSITIONS[g.pos].standing ? g.mover : -1;
  clearSub(s); resetPair(g);
  g.pos = P.None; g.t = 0;
  for (let i = 0; i < 2; i++) {
    const f = s.fighters[i], o = s.fighters[1 - i];
    clearAction(f); f.mode = Mode.Standing; f.modeT = 0; f.guard = 0; f.guardT = 0; f.headMove = 0; f.headT = 0; f.hx = 0; f.hy = 0; f.hz = 0;
    f.yaw = yawTo(f.x, f.z, o.x, o.z); f.vx *= 0.3; f.vz *= 0.3; f.kx = 0; f.kz = 0; f.action.combo = 0;
  }
  if (by >= 0) { // he pushes himself off: the lighter of the two goes further
    const a = s.fighters[by], b = s.fighters[1 - by], ns = 34 + 0.3 * attrOf(s, by).strength; shove(b, b.x - a.x, b.z - a.z, ns); shove(a, a.x - b.x, a.z - b.z, ns * 0.7);
  }
}

// ================================================================================================ submissions
function subTick(s: MatchState, inputs: readonly [InputFrame, InputFrame], emit: Emit): void {
  const g = s.grapple, u = g.sub, A = u.attacker, D = 1 - A, role = roleOf(s, A), id = u.id, setup = u.stage === SubStage.Setup, tight = u.tightness;
  g.stall = Math.max(0, g.stall - 2);
  // Failed kimura to sweep, and its cousins: a sweep asked for while they are busy defending the arm.
  const c = g.cmd[A];
  if (c !== 0 && !setup && role === 1 && cmdFam(c) === Fam.G && cmdDir(c) === Dir.Side && u.cdA === 0 && isGuard(g.pos) && chainTarget(g.pos, role, id, Dir.Side) === Sub.None) {
    const e = findEdge(g.pos, role, cmdFam(c), Dir.Side, false, cmdLane(c));
    if (e && e.moverTop) { g.cmd[A] = 0; clearSub(s); beginMove(s, e, A, cmdBurst(c), sideFor(g, e, c), advantage(s, A, e, cmdLane(c)) + 0.2 + (rand(s) - 0.5) * 2 * GT.groundRoll, emit, cmdLane(c)); return; }
  }
  const r = stepSub(s, inputs, emit);
  if (r === SubResult.Going || r === SubResult.Finished) return;
  const row = subEntry(g.pos, role, id);
  clearSub(s);
  g.cd[A] = r === SubResult.LetGo ? 24 : 72; g.cd[D] = 4;
  if (r === SubResult.Escaped) tire(s, A, 0.03);
  if (r === SubResult.Escaped) {
    emit({ type: 'sub', tick: s.tick, who: A, sub: id, stage: setup ? SubStage.Setup : SubStage.Locked, outcome: 'escaped' });
    g.control = clamp01(g.control + (g.top === A ? -0.16 : 0.1));
  }
  // An attack that was only being set up costs nothing but time. One that was committed to leaves you out of position.
  if (!setup && row && row.out && (r === SubResult.Escaped || tight > 0.3)) {
    const e = activeEdge(g.pos, row.out.move, row.out.to, roleOf(s, D));
    if (e) beginMove(s, e, D, false, g.side, 0.7, emit);
  }
}

/** Hurt badly enough to go down while tied up: he sags out of the clinch and lands on the canvas. */
function dropped(s: MatchState, victim: number, emit: Emit): void {
  const g = s.grapple;
  if (s.fighters[victim].mode !== Mode.Grappling || !POSITIONS[g.pos].standing) return;
  const e = findEdge(g.pos, roleOf(s, 1 - victim), Fam.D, Dir.Away, false);
  if (!e) return;
  beginMove(s, e, 1 - victim, false, g.side, 1.2, emit);
  g.mdur = 14; g.success = 2;
}

// ================================================================================================ for the rules, HUD and AI
export const controlYaw = (s: MatchState, who: number): number => s.fighters[who].yaw;
/** Whatever is happening stops, both on their feet 1.6 m apart at once, facing each other. For setting up situations in the gym; in a fight see refereeBreak and letGo. */
export function forceStandUp(s: MatchState, emit: Emit): void {
  const g = s.grapple, a = s.fighters[0], b = s.fighters[1];
  if (g.pos !== P.None) emit({ type: 'grapple', tick: s.tick, who: g.top, move: M.LetUp, from: g.pos, to: 0, outcome: 'success' });
  let x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
  const l = Math.sqrt(x * x + z * z), max = 3.2;                     // far enough in that both fit
  if (l > max) { x *= max / l; z *= max / l; }
  const yaw = a.x === b.x && a.z === b.z ? 0 : yawTo(a.x, a.z, b.x, b.z), sx = dsin(yaw) * 0.8, sz = dcos(yaw) * 0.8;
  leave(s);
  a.x = x - sx; a.z = z - sz; b.x = x + sx; b.z = z + sz;
  a.yaw = yaw; b.yaw = wrapAngle(yaw + PI); a.vx = a.vz = b.vx = b.vz = 0;
}
/**
 * The referee has seen enough: they let go or get up, uncontested, and end 1.6 m apart. False if there is nothing to break.
 * It is a movement like any other, so both screens show two men getting to their feet and not two men who are suddenly standing.
 */
export function refereeBreak(s: MatchState, emit: Emit): boolean {
  const g = s.grapple, T = g.top;
  if (g.pos === P.None || g.move !== M.None || g.sub.id !== Sub.None) return false;
  const e = findEdge(g.pos, 0, Fam.D, Dir.Away, false), out = e && e.to === P.None ? e : autoEdge(g.pos, 0, M.LetUp);
  if (!out) return false;
  for (let i = 0; i < 2; i++) { smother(s, i); g.cmd[i] = 0; g.cmdT[i] = 0; }
  beginMove(s, out, T, false, g.side, 1.2, emit);
  g.success = 1; g.burst = BROKEN; g.mdur = POSITIONS[g.pos].standing ? 44 : 84;
  return true;
}
/**
 * The bell caught them tied up: one tick of coming apart, true while they still hold each other. A movement under way is finished or
 * taken back, whichever is nearer (a man in the air has to land), a submission is let go, and then it is the referee's break. Nothing counts any more.
 */
export function letGo(s: MatchState, emit: Emit): boolean {
  const g = s.grapple; if (g.pos === P.None) return false;
  for (const f of s.fighters) { f.modeT++; if (f.action.kind !== 0) clearAction(f); }
  if (g.sub.id !== Sub.None) clearSub(s);
  if (g.move === M.None) refereeBreak(s, emit);
  const e = activeEdge(g.pos, g.move, g.to, roleOf(s, g.mover)); if (!e) { leave(s); return false; }
  const p0 = clamp01(g.mt / g.mdur), on = g.burst === BROKEN || g.entry === 1 || p0 >= 0.5;
  g.mt = clamp(g.mt + (on ? 1 : -1.5), 0, g.mdur); const p1 = clamp01(g.mt / g.mdur);
  if (e.to !== P.None) advanceFrame(g, e, p0, p1);
  if (p1 >= 1 && e.to === P.None) { commit(s, e, emit); if (s.grapple.pos === P.None) return false; }
  else if (p1 >= 1 || p1 <= 0) { if (p1 >= 1) { g.pos = e.to; g.top = g.toTop; g.side = g.toSide; } g.t = 0; g.move = M.None; g.mt = 0; g.entry = 0; g.burst = 0; g.success = -1; }
  const next = g.move !== M.None ? e : null; cageFrame(s, next); moveRoots(s, next);
  return true;
}
/** It is over and nobody is looking: whatever held them is gone. */
export const drop = (s: MatchState): void => { if (s.grapple.pos !== P.None) leave(s); };
/** Open gym, lessons and tests: a clean, settled position where the two of them already are. */
export function placeInPosition(s: MatchState, pos: P, top: number, o: { side?: number; control?: number } = {}): void {
  const g = s.grapple, t = s.fighters[top], b = s.fighters[1 - top], p = POSITIONS[pos];
  clearSub(s); resetPair(g);
  g.pos = pos; g.top = top; g.t = 0; g.side = o.side ?? 0;
  g.x = (t.x + b.x) / 2; g.z = (t.z + b.z) / 2; g.yaw = t.x === b.x && t.z === b.z ? t.yaw : yawTo(t.x, t.z, b.x, b.z);
  g.control = o.control ?? 0.5 + p.dominance * 0.1; g.pressure = 0.5;
  for (const f of s.fighters) { clearAction(f); f.mode = Mode.Grappling; f.modeT = 0; f.kx = 0; f.kz = 0; f.guard = 0; f.guardT = 0; f.headMove = 0; f.hx = 0; f.hy = 0; f.hz = 0; f.vx = 0; f.vz = 0; }
  for (let i = 0; i < 2; i++) { const r = rootTarget(g, i, null), f = s.fighters[i]; f.x = r.x; f.z = r.z; f.yaw = r.yaw; }
}
/** Same uses: put a submission on, already locked. False if that fighter cannot do it from this position. */
export function placeSubmission(s: MatchState, sub: Sub, attacker: number, emit: Emit): boolean {
  const row = subEntry(s.grapple.pos, roleOf(s, attacker), sub);
  if (!row) return false;
  startSub(s, attacker, row, 0, emit); lockSub(s, 0.4, emit);
  return true;
}
export interface RefView {
  /** Ticks without meaningful work. */
  stall: number;
  /** Ground: time to stand them up. Clinch: time to separate them. */
  standUp: boolean; separate: boolean;
  /** Consecutive strikes each fighter has taken without covering, moving or answering. */
  unanswered: readonly number[];
  /** A submission is on: leave them alone. */
  busy: boolean;
}
const rv: RefView = { stall: 0, standUp: false, separate: false, unanswered: [0, 0], busy: false };
const CLINCH_LIMIT = 32 * 60, CLINCH_LIMIT_FENCE = 48 * 60, CLINCH_STALL = 660;
const clinchLimit = (g: GrappleState): number => (g.fence > 0.5 ? CLINCH_LIMIT_FENCE : CLINCH_LIMIT);
const standAfter = (pos: number): number => 900 + 600 * POSITIONS[pos].dominance;
/** Shared object, valid until the next call. */
export function refView(s: MatchState): RefView {
  const g = s.grapple, p = POSITIONS[g.pos];
  rv.stall = g.stall; rv.unanswered = g.unanswered; rv.busy = g.sub.id !== Sub.None || g.move !== M.None;
  // Dominant positions earn more patience.
  rv.standUp = g.pos !== P.None && !p.standing && !rv.busy && g.stall > standAfter(g.pos);
  // Knees and short elbows keep a clinch honest, but not for ever: in open space half a minute of it is a stalemate,
  // and a man pinned on the fence gets a little longer.
  rv.separate = g.pos !== P.None && p.standing && !rv.busy && (g.stall > CLINCH_STALL || g.clinchT > clinchLimit(g));
  return rv;
}
/**
 * Ticks until the referee breaks this up or stands them up if nothing changes, 0 = as soon as the exchange in progress is over,
 * -1 = nobody is tied up. The same limits refView uses, so what the screen counts down is what happens.
 */
export function breakIn(s: MatchState): number {
  const g = s.grapple;
  if (g.pos === P.None) return -1;
  return Math.max(0, POSITIONS[g.pos].standing ? Math.min(CLINCH_STALL - g.stall, clinchLimit(g) - g.clinchT) : standAfter(g.pos) - g.stall);
}
export { edgesFrom };
