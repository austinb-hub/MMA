/**
 * One standing fighter: sim state in, goals out. Every technique is a function of the clocks in state, so a
 * rollback that rewrites the state simply changes what is asked for, and `Inertia` hides the seam.
 * Layers, in order: stance and footwork -> captured strike trunk and limb -> head where the sim says it is ->
 * guard hands -> weapon put on the target point -> blow reactions -> breathing and fatigue.
 */
import { ROSTER } from '../../data/roster';
import type { FighterDef } from '../../shared/fighter';
import { ActionKind, Guard, HitResult, Limb, Mode, Region, StrikeId, Zone } from '../../shared/ids';
import type { FallState, FighterState } from '../../shared/state';
import { createFighterState } from '../../sim/combat';
import { lockTick } from '../../sim/combat/move';
import { neutralHeadForward, neutralHeadY, rangeScale } from '../../sim/combat/body';
import { getUpTicks } from '../../sim/combat/fight';
import { STRIKES } from '../../sim/combat/strikes';
import { STRIKE_BUTTONS } from '../../sim/combat/strikemap';
import { LIMB_BUTTON, goesOn } from '../../sim/combat/comboBook';
import { REF_MASS } from '../../sim/combat/weight';
import { type Quat, type Vec, clampN, cross, dist, dot, len, mix, norm, perp, q4, qangle, qarc, qaxis, qconj, qcopy, qeuler, qexp, qlog, qmul, qnorm, qrel, qrot, qrotInv, qslerp, sat, smooth, v3, vadd, vcopy, vlerp, vmad, vmul, vset, vsub } from '../core/q';
import type { Rig } from '../body/rig';
import type { Clip, ClipLibrary } from './clips';
import { DT } from '../../shared/constants';
import { Idle, drift, perch } from './idle';
import { type Identity, identityOf } from './identity';
import { Live } from './live';
import { Joints } from './joints';
import { Muscles } from './muscle';
import { Shock } from './shock';
import { ChainFlow, type Link } from './chainflow';
import { type Cadence, Feet, stepBeat, type StanceSpot } from './feet';
import { Ride } from './ride';
import { CLAV, CURL, FL, Goals, HL, HUNCH, JAW, LID, L_QW, THUMB, lo } from './goals';
import { type BodyGoals, handFromPalm, newBodyGoals, poseToGoals, toWorld, updateHolds } from './pair';
import { BodySolver, CapsuleSet, Pose } from './solver';
import { HeldLimb } from './grapple/seam';
import { Inertia, LimbSeam } from './inertia';
import { Fall } from './fall';
import { Flow, PUNCHES, type Punch, T as FT, chord } from './punch';
import { FEATS, type Feat, G as GRAV, Hop, read, when } from './feats';
import { KICKS, Kicker } from './kick';
import { CURLED, DOWN, FLAT, FOLDED, KNEEL, LOCK, PROPPED, RISE, SAT, SHIN, SIT, SPENT, STOOL, WINDED } from './solo';
import type { BodyPose } from './grapple/poseSpec';
import type { Act } from './stage';
import { CONTACT, PAIR_SPECS, SPECS, type StrikeSpec } from './strikeSpecs';
import { type Beat, arc, beat as beatOf, ease as letGo, filmed, homeward, through, wind as windUp } from './drive';

/** Interpolated view of one fighter, refilled every frame. */
export interface FView {
  s: FighterState; x: number; z: number; yaw: number; vx: number; vz: number; hx: number; hy: number; hz: number;
  /** Fractional ticks into the action, reaction, mode, guard. */
  t: number; reactT: number; modeT: number; breath: number; /** What sways goes by this. */ tick: number; /** How much of it is left over from the menu; the fight's own tick is without it. */ ahead: number; tx: number; ty: number; tz: number;
}
export const newView = (): FView => ({ s: null as unknown as FighterState, x: 0, z: 0, yaw: 0, vx: 0, vz: 0, hx: 0, hy: 0, hz: 0, t: 0, reactT: 0, modeT: 0, breath: 0, tick: 0, ahead: 0, tx: 0, ty: 0, tz: 0 });

const A = v3(), B = v3(), C = v3(), D = v3(), E3 = v3(), F3 = v3(), N3 = v3(), Q1 = q4(), Q2 = q4(), QH = q4(), QE = q4();


const OQ = q4(), OR = q4(), OS = q4(), NONE = q4(); const V1 = v3(); /** Seconds a joint that was moving runs on for when something else begins. */ const RUN = 0.1; /** More than this in one tick, radians, is no turn but a jump. */ const FLIP = 0.3;
const UP = v3(0, 1, 0), FIST = [1, 1] as const;
/** When the standing foot of a kick is down, as a share of the time the kick takes to land. */ const PLANT = -0.6; /** A quick kick gives that foot nine ticks, if the leg that kicks still has half of the time. */ const plantAt = (startup: number): number => Math.max(PLANT, Math.min(-0.45, -1 + 9 / startup));
/** How quickly a shoulder that is behind catches up, ticks. */ const LACKS = 14;
/** What an elbow opens in a tick at the end of a punch, radians. */ const SLOWLY_OPEN = 0.42, UNFOLDS = 0.8;
/** Fastest a fist gets across the canvas in front of him, m/s. */ const HAND = 11;

/** How far his body may get ahead of the feet in a punch thrown from where he stands before he has to walk, share of his size. */ const LEFT = 0.13;
export class FighterAnim {
  readonly rig: Rig; readonly solver: BodySolver; readonly g = new Goals(); readonly feet: Feet; readonly def: FighterDef;
  readonly spot: StanceSpot = { lead: 0, fwdLead: 0, fwdRear: 0, side: 0, toeLead: 0, toeRear: 0 };
  /** Smoothed switches the sim flips instantly. */
  private guardW = 0; private lowW = 0; private leadBlend = 0; private heavy = 0; private stunW = 0; private hot = 0;
  private readonly seed: number; private first = true; private wasHeld = -1;
  readonly heel = [0, 0]; readonly pivot = [0, 0]; private readonly pivoted = [0, 0]; private readonly lame = [0, 0];
  /** True while he is on the canvas or seated: feet are then posed, not planted. */ grounded = false;
  /** How far the weapon ended from its target at contact, metres. For the checks. */
  weaponError = 0;
  readonly inertia: Inertia; private readonly last: Pose; private readonly last2: Pose; private readonly soloG = [new Map<BodyPose, BodyGoals>(), new Map<BodyPose, BodyGoals>()]; private readonly gA = newBodyGoals(); private readonly gB = new Goals(); private readonly aimPose: BodySolver;
  /** Bodies besides the other fighter that a falling man may land on. */ others: readonly CapsuleSet[] = [];
  /** Him as he was last drawn, blows and all: that is what the other man aims at. */ readonly seen: CapsuleSet; private key = -1; private lastT = 0; private relax = 0; private lastDt = 1 / 60;
  /** Set by whoever stages the scene: 0 fighting .. 1 standing easy; arms raised in victory; seated. */
  /** 1: he is on his way in to the legs and stays down (grapple/layer.ts). */ shot = 0;
  mood = { ease: 0, sit: 0, /** 0 standing about .. 1 in his stance, while no round is on: his hands come up on the way to the bell, not at it */ set: 0, /** the minute on the stool: seconds of it so far; whether somebody is working on his face */ rest: 0, tended: 0, /** water is held to his mouth */ drink: 0, /** 0..1 of the way up from the stool, and where it stands and he will */ rise: 0, seat: v3(), stand: v3(), /** what he does with himself while nobody is fighting (stage.ts) */ act: null as Act | null, /** he is looking the other man in the eye */ stare: 0, /** a nod, radians; turned to somebody else than the man he fights, radians to his left */ nod: 0, glance: 0, /** glove touch 0..1 and where */ touch: 0, /** the hand the referee has by the wrist: 0 left, 1 right, -1 none; how firmly, and how high it has gone */ lifted: -1, grip: 0, lift: 0 }; readonly touchAt = v3();
  constructor(rig: Rig, readonly roster: number, private readonly lib: ClipLibrary) { this.rig = rig; this.solver = new BodySolver(rig); this.joints = new Joints(this.solver); this.muscles = new Muscles(this.solver); this.live = new Live(rig); this.feet = new Feet(rig); this.def = ROSTER[roster]; this.shock.gives = clampN(Math.pow(REF_MASS / this.def.physique.massKg, 0.7), 0.6, 1.2); this.seed = roster * 1.7; this.id = identityOf(this.def); this.feet.pick = this.id.pick; this.idle = new Idle(roster, this.id); this.cadence = { every: Math.round(clampN(18 + 11 * this.id.rest, 22, 40)), seed: roster + 1 }; this.inertia = new Inertia(rig); this.last = new Pose(rig); this.seen = new CapsuleSet(this.last); this.last2 = new Pose(rig); this.lay1 = new Pose(rig); this.lay2 = new Pose(rig); this.plain = new Pose(rig); this.aimPose = new BodySolver(rig); }
  /** His weight, his muscles and what knocks him about while he stands (live.ts). */ readonly live: Live; private braced = 9;
  /** No joint is drawn outside its range (joints.ts), and everything later goes on from what is drawn. */ human(again = false): void { const F = this.feet.f; STAND[0] = !this.grounded && this.solver.plant[0] && F[0].down; STAND[1] = !this.grounded && this.solver.plant[1] && F[1].down; for (let i = 0; i < 2; i++) TRAIL[i] = !this.grounded && !F[i].held && !this.flying; this.joints.limit(STAND, TRAIL, this.solver.forced, again); if (this.grounded && !this.solver.close) this.solver.onShoulders(); this.solver.caps.update(); this.last.copy(this.solver.pose); } private readonly joints: Joints;
  /** The way from one thing to the next, joint by joint (muscle.ts). */ readonly muscles: Muscles; private readonly stood = [0, 0]; private readonly pinAt = v3(); private readonly pinQ = q4();
  flow(v: FView, dt: number): void {
    const S = this.solver, h = S.loose, a = v.s.action, hits = a.kind === ActionKind.Strike && a.startup > 0, lands = hits ? smooth(0.35, 0.95, v.t / a.startup) * (1 - smooth(2, 8, v.t - a.startup)) : 0, sd = STRIKES[a.strike], lead = v.s.stance === 0 ? 0 : 1, with_ = !hits ? -1 : sd.limb === Limb.LeadHand ? lead : sd.limb === Limb.RearHand ? 1 - lead : sd.limb === Limb.LeadLeg ? 2 + lead : 3 - lead;
    if (hits) { const tip = ((this.grounded ? PAIR_SPECS[a.strike as StrikeId] : undefined) ?? SPECS[a.strike as StrikeId])?.tip; this.corner = tip === 'elbow' || tip === 'knee' ? 1 : tip === 'shin' ? 2 : 0; } else this.corner = 0;
    for (let i = 0; i < 4; i++) { const leg = i - 2, stands = leg >= 0 && !this.grounded && S.plant[leg]; const down = stands && this.stood[leg] === 0, toe = leg >= 0 ? S.pose.P[S.rig.id[leg ? 'toeR' : 'toeL']] : null; if (leg >= 0) { const f = this.feet.f[leg]; vset(this.free[leg], f.x, f.y + S.rig.rest[S.rig.id.toeL * 3 + 1], f.z); this.stood[leg] = stands ? Math.min(1, this.stood[leg] + 0.2) : 0; } const pin = stands && !down; if (pin) { const e = S.rig.leg[leg].end; vcopy(this.pinAt, S.pose.P[e]); qcopy(this.pinQ, S.pose.W[e]); } this.lands[i] = Math.max(h[i] || i === with_ ? lands : 0, this.landW > 0 && this.landArm === i ? this.landW : 0); if (leg >= 0) this.stands[leg] = stands || this.grounded && this.walks && S.plant[leg]; /* in a clinch he stands on his feet too */ if (this.laid && !h[i] && this.hitting[i] <= 0) { this.muscles.adopt(i); continue; } this.hitting[i] = h[i] ? 0.3 : this.hitting[i] - dt; this.muscles.move(i, dt, h[i], Math.max(this.lands[i], leg >= 0 && this.feat?.kick && !this.grounded ? this.kicker.sure[leg] : 0, this.box && i === with_ && this.B.past > 0 ? 1 - smooth(0.6, 1.1, this.B.past / this.box.back) : 0 /* it comes back by the way it went */, stands && !down ? this.stood[leg] : leg >= 0 && !this.grounded && !this.feet.f[leg].held && !this.feet.f[leg].dropped ? (stands ? 0.5 : (this.box && !this.aloft && leg !== lead ? 0.99 /* the foot that is drawn after a punch does not fly on ahead of him */ : smooth(0.3, 0.88, this.feet.f[leg].t / this.feet.f[leg].dur))) /* a step ends where and when it was to end: the body is counting on it */ : 0), !!this.box && i === with_); if (pin) { const w = this.stood[leg]; if (w < 1) { this.ballOf(this.pinAt, leg, this.pinQ, 1); qslerp(this.pinQ, S.pose.W[S.rig.leg[leg].end], this.pinQ, w); this.ballOf(this.pinAt, leg, this.pinQ, -1); } S.kneeOf(this.axis, BALL, i); S.hang(leg, this.pinAt, this.pinQ, this.axis); } /* a foot that stands stands; only the knee over it is his own */ if (down) { this.touchDown(leg); const x = toe![0] - this.free[leg][0], z = toe![2] - this.free[leg][2]; const off = Math.hypot(x, z); if (off > 0.2 && !this.grounded && !this.walks && this.feet.late(leg)) { this.stood[leg] = 0; this.stands[leg] = false; S.plant[leg] = false; } else if (off < 0.34 || !this.grounded && !this.walks) { this.feet.f[leg].x += x; this.feet.f[leg].z += z; this.seams[i].clear(); } } /* a foot stays where it has come down; the footwork goes on from there */ }
    for (let i = 0; i < 2; i++) vcopy(this.brought[i], S.pose.P[S.rig.id[i ? 'toeR' : 'toeL']]); { const l = S.rig.arm[this.boxHand], P = S.pose.P; vcopy(this.boxGot, P[l.root]); vsub(A2, P[l.mid], P[l.root]); vsub(D2, P[l.end], P[l.mid]); norm(A2); norm(D2); this.bent = Math.acos(clampN(dot(A2, D2), -1, 1)); } S.caps.update();
  }
  /** Where the balls of his feet were drawn in the last tick. */ private readonly shown = [v3(), v3()];
  /** A foot comes down where it is seen to be. If the other man's leg has held it off until now, it is not suddenly on the far side of that leg because it stands. */
  private touchDown(leg: number): void {
    if (this.grounded || this.walks) return; const S = this.solver, P = S.pose, l = S.rig.leg[leg], p = P.P[S.rig.id[leg ? 'toeR' : 'toeL']], q = this.shown[leg], x = q[0] - p[0], z = q[2] - p[2], d = Math.hypot(x, z), near = this.feat?.kick ? 0.004 /* it stays where it is seen to come down */ : 0.08; if (d < near * 1.25 || d > 0.7) return; const k = (d - near) / d;
    vcopy(this.pinAt, P.P[l.end]); qcopy(this.pinQ, P.W[l.end]); this.pinAt[0] += x * k; this.pinAt[2] += z * k; S.kneeOf(this.axis, BALL, 2 + leg); S.hang(leg, this.pinAt, this.pinQ, this.axis); this.muscles.adopt(2 + leg);
  }
  /** Where the footwork has the balls of his feet, before muscles and the other man have had their say. */ private readonly free = [v3(), v3()]; /** and where muscles have brought them */ private readonly brought = [v3(), v3()];
  /** A step is about to end and the foot is somewhere else: two men's legs are across each other, or it was knocked away faster than he can fetch it. It comes down where it is, and the next step sorts it out. True when that has happened to foot `i`. */
  private rival: CapsuleSet | undefined; /** His shin or foot is at the other man's leg. */ private met(i: number): boolean { const c = this.rival, P = this.solver.pose.P, id = this.rig.id, n = i ? 'R' : 'L'; if (!c) return false; for (const l of c.legs) for (const b of [P[id[`foot${n}`]], P[id[`toe${n}`]], P[id[`shin${n}`]]]) { vsub(E3, l.b, l.a); vsub(BALL, b, l.a); const u = clampN((E3[0] * BALL[0] + E3[1] * BALL[1] + E3[2] * BALL[2]) / Math.max(1e-6, E3[0] * E3[0] + E3[1] * E3[1] + E3[2] * E3[2]), 0, 1); if (Math.hypot(l.a[0] + E3[0] * u - b[0], l.a[1] + E3[1] * u - b[1], l.a[2] + E3[2] * u - b[2]) < l.r + 0.1) return true; } return false; }
  tangled(i: number): boolean {
    const f = this.feet.f[i], S = this.solver, id = this.rig.id[i ? 'toeR' : 'toeL'], p = S.pose.P[id], q = this.free[i]; if (this.grounded && !this.walks || f.down || f.held || f.dropped || f.dur - f.t > 0.045) return false; const away = dist(p, this.brought[i]) > 0.06 /* turned out of him, by the thigh if not by the foot */; if (!away && !this.grounded && !this.met(i) /* nobody's legs are there */) return false; const late = Math.hypot(p[0] - q[0], p[2] - q[2]) > 0.3 || p[1] - q[1] > 0.07, l = this.rig.leg[i]; if (!away && (!late || dist(S.pose.P[l.root], S.pose.P[l.end]) > 0.95 * this.rig.legLen /* a leg that is too short pulls the hips after it when it stands */)) return false;
    vcopy(BALL, p); BALL[1] -= this.rig.rest[this.rig.id.toeL * 3 + 1]; this.feet.drop(i, BALL, S.pose.W[this.rig.leg[i].end]); this.muscles.adopt(2 + i); return true;
  }
  /** For flesh.ts: feet that stand, limbs that are landing a blow. */ readonly stands = [false, false]; readonly lands = new Float64Array(4); /** ...with 0 hand or foot, 1 elbow or knee, 2 shin */ corner = 0;
  private readonly f4 = new Float64Array(4); /** Which limbs are striking, 0..1 (road.ts). */ free4(): Float64Array { const h = this.solver.loose; for (let i = 0; i < 4; i++) this.f4[i] = h[i] || this.lands[i] > 0 ? 1 : clampN(this.hitting[i] / 0.15, 0, 1); return this.f4; }
  /** What is drawn in the end is what everything later goes on from. */ drew(): void { this.soles(); this.human(true); this.soles(); this.solver.caps.update(); this.last.copy(this.solver.pose); this.seen.update(); for (let i = 0; i < 2; i++) vcopy(this.shown[i], this.solver.pose.P[this.rig.id[i ? 'toeR' : 'toeL']]); }
  /** Something has been put right after that: this is what everything goes on from. */ goesOnFrom(): void { this.last.copy(this.solver.pose); this.seen.update(); for (let i = 0; i < 2; i++) vcopy(this.shown[i], this.solver.pose.P[this.rig.id[i ? 'toeR' : 'toeL']]); }
  /** A foot on its way comes down on the canvas, not through it. */
  private soles(): void { if (this.grounded) return; const S = this.solver, P = S.pose; for (let i = 0; i < 2; i++) { if (this.stands[i] && this.stood[i] > 0.3) continue; const e = this.rig.leg[i].end; vcopy(BALL, P.P[e]); S.sole(i, P.W[e], BALL); if (BALL[1] - P.P[e][1] < 5e-4) continue; S.kneeOf(this.axis, F3, 2 + i); qcopy(this.pinQ, P.W[e]); S.hang(i, BALL, this.pinQ, this.axis); } }
  /** After the masses have moved: what is drawn is what everything later goes on from, and a man pushed past his feet takes a step. */
  settle(dt: number): void {
    this.braced += dt; const L = this.live.lean, k = this.rig.k, l = Math.hypot(L[0], L[2]); if (l < 0.085 * k || this.braced < 0.24 || this.feet.walking /* he is stepping as it is */ || this.B.u > 0 && this.B.past < 0) return; const F = this.feet.f; if (!F[0].down || !F[1].down || F[0].held || F[1].held) return;
    const i = (F[0].x - F[1].x) * L[0] + (F[0].z - F[1].z) * L[2] > 0 ? 0 : 1, gone = ((F[i].x - F[1 - i].x) * L[0] + (F[i].z - F[1 - i].z) * L[2]) / l, m = Math.min(0.32 * k, l * 1.5, 0.78 * k - gone /* his legs are apart already: they hold him as they are, further would be a split */) / l; if (m * l < 0.05 * k) return; this.braced = 0; this.feet.step(i, L[0] * m, L[2] * m, 0.24); // the foot on the side he is falling to goes first, as anybody's does
  }
  /** The striking hand near contact, 0..1 per side; how hurt he is. */ ready(v: FView): void { this.stamp(v); this.live.firm[0] = this.stood[0]; this.live.firm[1] = this.stood[1]; const b = this.live.busy; b[0] = b[1] = 0; if (this.landW > 0) b[this.landArm] = Math.min(1, this.landW * 1.5); const h = this.solver.loose; for (let i = 0; i < 2; i++) if (h[i]) b[i] = Math.max(b[i], smooth(0.35, 0.8, this.B.u) * (1 - smooth(1, 6, this.B.past))); this.live.limp = this.stunW * 0.8; const a = v.s.action, sd = STRIKES[a.strike], el = a.kind === ActionKind.Strike && SPECS[a.strike as StrikeId]?.tip === 'elbow' && !this.landW,  push = a.kind === ActionKind.Strike && sd.limb >= Limb.LeadLeg && !sd.spinning && SPECS[a.strike as StrikeId]?.tip === 'ball' && a.resolved !== HitResult.Miss, lead = v.s.stance === 0 ? 0 : 1; this.live.elbow = !el ? -1 : sd.limb === Limb.LeadHand ? lead : 1 - lead; this.live.kick = push ? smooth(0.55, 0.95, this.B.u) * (1 - smooth(1, 6, this.B.past)) : 0; if (push) this.live.kicks = sd.limb === Limb.LeadLeg ? lead : 1 - lead; }
  private readonly gave = [0, 0];
  /** What his legs may do in this tick, and what the simulation says somebody else has just done to him (ground.ts). */
  private stamp(v: FView): void {
    const p = this.live.push, f = v.s, a = f.action, B = this.B, g = this.gave, dx = f.kx - g[0], dz = f.kz - g[1]; if (dx * dx + dz * dz > 0.0036) { p.hit[0] += dx; p.hit[2] += dz; } g[0] = f.kx; g[1] = f.kz;
    p.going = a.kind === ActionKind.Strike && !STRIKES[a.strike].spinning && B.u > 0 && B.past < 0; p.left = p.going ? Math.max(0, -B.past - 1) / 60 : 0; p.far = p.going ? clampN(this.ahead(v), 0, 0.4) : 0; p.way[0] = v.tx - v.x; p.way[2] = v.tz - v.z; norm(p.way); { const fist = a.kind === ActionKind.Strike && STRIKES[a.strike].limb <= Limb.RearHand && !STRIKES[a.strike].spinning && B.u > 0; this.live.reach = p.going ? smooth(0.72, 1, B.u) : 1; this.live.aim = fist && SPECS[a.strike as StrikeId]?.tip === 'fist' && B.past <= 0 && a.resolved !== HitResult.Miss && this.aimed === this.thrown ? this.tgt : null; this.live.into = fist ? (B.past < 0 ? smooth(0.4, 1, B.u) : 1 - smooth(1, 17, B.past)) : this.live.into > 0.02 ? this.live.into - Math.min(this.live.into, 0.07) : 0; } p.most = this.feat?.kick ? 40 /* kick.ts knows what legs can do */ : p.going ? 16 + 8 * smooth(8, 3, -B.past) : a.kind === ActionKind.Burst ? 24 : a.kind === ActionKind.Shoot || a.kind === ActionKind.Sprawl ? 16 : a.kind === ActionKind.Strike && B.past < 14 ? (STRIKES[a.strike].limb <= Limb.RearHand ? 13 : 10) /* the front leg is there to stop him */ : 8; p.top = p.going ? 2.7 : p.most > 15 ? 4.5 : 2.6; this.live.fist = this.box ? this.fistLen(0) + 0.004 : 0; if (this.box && B.past < 0) this.live.aim = null; /* not before it is due: it would be there too early, and stand still */ if (this.box && B.past < 14) { p.going = false; p.most = B.past < -2 ? 23 : 16; p.top = B.past < -3 || SPECS[a.strike as StrikeId]!.jump ? 3 : 2.4; } /* where his hips go is part of the punch */
  }
  /** What is drawn: between two ticks when MatchAnim is running him, else straight from the solver. */ get pose(): Pose { return this.drawn ?? this.solver.pose; } drawn: Pose | null = null;
  /** He was on his way when he threw it: he goes on walking. Thrown from where he stands, the step is `stepIn` and the back foot follows the hips. */ private strode = false;
  /** His feet have been left behind by more than a punch thrown standing on them allows. */ private outrun(v: FView, most = 0.1): boolean { const F = this.feet.f, S = this.spot, m = (S.fwdLead + S.fwdRear) / 2, sp = Math.hypot(v.vx, v.vz); if (sp < 0.3) return false; const at = (q: { down: boolean; x: number; z: number; gx: number; gz: number }): number => ((q.down || Number.isNaN(q.gx) ? q.x : q.gx) * v.vx + (q.down || Number.isNaN(q.gx) ? q.z : q.gz) * v.vz) / sp; return ((v.x + v.vx * 0.06 + Math.sin(v.yaw) * m) * v.vx + (v.z + v.vz * 0.06 + Math.cos(v.yaw) * m) * v.vz) / sp - (at(F[0]) + at(F[1])) / 2 > most * this.rig.k; }
  /** How fast he is going forward (m/s), as his trunk has taken it in. */ private into = 0;
  /** 0..1: a foot has just come down and the knee gives under him. */ private landed(): number { let m = 0; for (const q of this.feet.f) if (q.down) m = Math.max(m, Math.sin(Math.PI * sat(q.since / 0.17))); return m; }
  /** How far the feet carry the hips along (0..1), and by how much just now. */ private carry = 0; private readonly carried = [0, 0];
  /** What his steps do to the rest of him. */ private readonly ride = new Ride(); /** 0 chest to chest .. 1 nobody near: how much room his steps have. */ private room = 1;
  /** His rhythm on his feet. */ private readonly cadence: Cadence; /** How he carries himself (identity.ts). */ readonly id: Identity;
  reset(): void { this.first = true; this.fl.clear(); this.joints.forget(); this.muscles.clear(); this.live.clear(); this.inertia.reset(); for (const q of this.seams) q.clear(); }

  /** One frame. Picks the layer that owns the body, then smooths any seam between layers. */
  frame(v: FView, dt: number, opp: CapsuleSet | undefined, oppPos: Vec, cut: boolean): void { this.layAt = 0; for (const q of this.solver.pushed) q.fill(0); this.solver.bare = false;
    const f = v.s, down = f.mode === Mode.KnockedDown || f.mode === Mode.Unconscious || f.mode === Mode.Tapped, rising = f.mode === Mode.GettingUp && v.modeT < 44;
    this.grounded = down || rising || this.mood.sit > 0.5 || this.mood.rise > 0; if (cut || this.first) { this.fl.clear(); this.joints.forget(); this.muscles.clear(); this.inertia.reset(); for (const q of this.seams) q.clear(); }
    this.goesOn = !cut && !this.first; this.solver.plant.fill(false); this.solver.winds = this.solver.alone = !this.grounded; this.physics = false; this.landW = 0; if (!down) { this.grounded0 = this.solver.pose.P[0][1] < 0.6 * this.rig.k; if (f.fall.n === 0) this.fell = null; } this.inertia.rate = down && v.modeT < 60 && this.grounded0 ? 11 : 32; if (down) this.fall(v, dt, opp); else if (rising) this.rise(v, dt, oppPos, opp); else { this.lying = false; if (this.mood.sit > 0.5) this.resting(v, dt, opp); else if (this.mood.rise > 0) this.getUp(v, dt, oppPos); else this.update(v, dt, opp, oppPos, cut); }
    this.finish(v, dt, (down ? 1 : rising ? 2 : this.mood.sit > 0.5 || this.mood.rise > 0 ? 3 : 4) * 4096 + f.action.kind * 64 + f.action.strike, v.t);
  }
  /** Seam detection and smoothing. `key` names what the body is doing; a new key, or a clock that jumped, is a seam. */
  finish(v: FView, dt: number, key: number, t: number, held = false): void {
    if (held) { this.finishHeld(v, dt, key); return; } this.holding = false; this.walked = true; const jumped = key !== this.key || t < this.lastT - 1.5 || t > this.lastT + dt * 60 + 4; this.key = key; this.lastT = t;
    const S = this.solver, R = this.rig, P = this.solver.pose, L = S.loose, hitting = L[0] || L[1] || L[2] || L[3], G = this.seams, A1 = this.axis, w = this.inertia.rate, up = R.id.upper; let busy = false;
    this.landW = Math.min(this.landW, this.landWas + dt * 13); this.landWas = this.landW; // a blow that appears half thrown still has to get there
    // what the solver made of the limbs, before the trunk under them is smoothed: feet in the world, hands with the chest
    for (let i = 0; i < 4; i++) {
      const q = G[i], arm = i < 2, l = arm ? R.arm[i] : R.leg[i - 2], land = this.landW > 0.01 && this.landArm === i; vcopy(q.end, P.P[l.end]); S.kneeOf(q.knee, A1, i);
      if (arm) { vcopy(this.palm[i], q.end); vsub(q.end, q.end, P.P[up]); qrotInv(q.end, P.W[up], q.end); qrotInv(q.knee, P.W[up], q.knee); qrotInv(A1, P.W[up], A1); qrel(q.turn, S.fore[i], P.W[l.end]); } else { qcopy(q.turn, P.W[l.end]); this.ballOf(q.end, i - 2, q.turn, 1); } // a foot lives at its ball: that is what it stands and turns on
      if (land) qcopy(this.palmQ, q.turn); if (arm) continue; const loose = !S.plant[i - 2] && !this.grounded; /* its way through the air is muscle.ts's */ q.update(w, dt, jumped && !loose, L[i] || land, A1, this.physics || loose); busy ||= q.busy; if (!arm && S.plant[i - 2] && !this.grounded && !S.close && q.busy && q.adopt(BALL)) { const f = this.feet.f[i - 2]; f.x += BALL[0]; f.z += BALL[2]; }
    }
    this.inertia.apply(P, dt, jumped, Math.hypot(v.vx, v.vz) * dt + 4 * dt + (hitting ? 0.08 : 0), this.physics); // a knee or an elbow is carried in by the hips
    if (this.inertia.active || busy) for (let i = 0; i < 4; i++) {
      const q = G[i]; if (i > 1) { this.ballOf(q.end, i - 2, q.turn, -1); S.hang(i - 2, q.end, q.turn, q.knee); continue; } qrot(A1, P.W[up], q.end); vadd(A1, A1, P.P[up]); qrot(q.knee, P.W[up], q.knee);
      if (this.landArm === i && this.landW > 0.01) { vlerp(A1, A1, this.palm[i], this.landW); qslerp(q.turn, q.turn, this.palmQ, this.landW); } S.hangArm(i, A1, q.turn, q.knee); // a hand on its way to its target is brought there exactly, whatever the trunk is still catching up with
    }
    if (this.grounded || this.inertia.active) S.aboveCanvas(this.physics);
    this.solver.caps.update(); this.last2.copy(this.last); this.last.copy(this.solver.pose); this.lastDt = dt;
  }
  /** The same for a man who holds or is held: trunk as above, but a limb wound round somebody turns about its own root (grapple/seam.ts). */
  /** Seconds for which a limb that has hit is still brought back by its muscles. */ private readonly hitting = new Float64Array(4);
  /** On the canvas his body is where a movement laid out beforehand has it (grapple/mat.ts): that has no seams. */ laid = false;
  /**
   * Another movement has begun, wherever he was in the last one. He goes from the position he is in to the one the movement has him in, joint by joint, over the next half second; what was
   * moving runs on for a moment. Both ends are positions a body can be in, so everything between them is one too: no foot is pulled through under a hip, no knee turns over.
   */
  over = false; private overT = 9; private overFor = 0.4; private readonly gap = v3(); private readonly gapV = v3(); private turns: Quat[] | null = null; private runs: Vec[] | null = null; private readonly ways: Quat[] = [];
  private depart(): void {
    const P = this.solver.pose, own = this.layAt > 1, O = own ? this.lay1 : this.last, B = own ? this.lay2 : this.last2, R = this.rig, T = (this.turns ??= Array.from({ length: R.n }, () => q4())), V = (this.runs ??= Array.from({ length: R.n }, () => v3())), rate = 1 / Math.max(this.lastDt, 1 / 240); vsub(V1, O.P[0], P.P[0]); let far = len(V1) * 1.6;
    vcopy(this.gap, O.P[0]); vsub(this.gapV, O.P[0], B.P[0]); let m = len(this.gapV) * rate; for (let k = 0; k < 3; k++) this.gapV[k] *= rate * Math.min(1, 2 / Math.max(m, 1e-6));
    for (let i = 0; i < R.n; i++) {
      const p = R.parent[i]; if (p < 0) { qcopy(T[i], O.W[i]); qcopy(OR, P.W[i]); qcopy(OS, B.W[i]); } else { qrel(T[i], O.W[p], O.W[i]); qrel(OR, P.W[p], P.W[i]); qrel(OS, B.W[p], B.W[i]); }
      qrel(OQ, OR, T[i]); if (p < 0 || /^(uarm|farm|thigh|shin|upper)/.test(R.names[i])) far = Math.max(far, 2 * Math.acos(Math.min(1, Math.abs(OQ[3]))) / 2.3);
      qrel(OQ, OS, T[i]); if (OQ[3] < 0) for (let k = 0; k < 4; k++) OQ[k] *= -1; qlog(V[i], OQ); m = len(V[i]) * rate; for (let k = 0; k < 3; k++) V[i][k] *= rate * Math.min(1, 7 / Math.max(m, 1e-6));
    }
    this.overT = 0; this.overFor = 0.26 + 0.5 * sat(far);
  }
  /** Where the movement itself turns a joint over between one tick and the next, the joint does not: it takes a tenth of a second for it. */
  private readonly kept: { was: Quat; rest: Quat }[] = [];
  private noFlips(dt: number, fresh: boolean): void {
    const P = this.solver.pose, R = this.rig, W = (this.raw ??= Array.from({ length: R.n }, () => q4())), fade = Math.exp(-dt / 0.07); for (let i = 0; i < R.n; i++) qcopy(W[i], P.W[i]); let any = false;
    for (let i = 0; i < R.n; i++) {
      const p = R.parent[i], K = (this.kept[i] ??= { was: q4(), rest: q4() }); if (p < 0) continue; qrel(OR, W[p], W[i]);
      if (fresh) { qcopy(K.rest, NONE); qcopy(K.was, OR); } else {
        qrel(OQ, K.was, OR); if (2 * Math.acos(Math.min(1, Math.abs(OQ[3]))) > FLIP) { qrel(OQ, OR, K.was); qmul(OS, OQ, K.rest); qnorm(OS); if (OS[3] < 0) for (let k = 0; k < 4; k++) OS[k] *= -1; qcopy(K.rest, OS); }
        qcopy(K.was, OR); if (K.rest[3] < 0.99999) { qslerp(OS, NONE, K.rest, fade); qcopy(K.rest, OS); qmul(OQ, OR, K.rest); qcopy(OR, OQ); any = true; }
      }
      if (any) { qmul(P.W[i], P.W[p], OR); qnorm(P.W[i]); P.fk(i); }
    }
  }
  private goOver(dt: number): void {
    if (this.overT >= this.overFor || !this.turns || !this.runs) return; this.overT += dt; const P = this.solver.pose, R = this.rig, T = this.turns, w = 1 - smooth(0, this.overFor, this.overT), on = RUN * (1 - Math.exp(-this.overT / RUN)); if (w <= 0) return; const W = (this.raw ??= Array.from({ length: R.n }, () => q4())); for (let i = 0; i < R.n; i++) qcopy(W[i], P.W[i]);
    for (let k = 0; k < 3; k++) P.P[0][k] += (this.gap[k] + this.gapV[k] * on - P.P[0][k]) * w;
    for (let i = 0; i < R.n; i++) {
      const p = R.parent[i]; for (let k = 0; k < 3; k++) V1[k] = this.runs[i][k] * on; qexp(OQ, V1); qmul(OS, T[i], OQ);
      if (p < 0) qcopy(OR, W[i]); else qrel(OR, W[p], W[i]);
      // the way round is chosen once: halfway a shoulder does not find that the other way would be shorter by now
      qrel(OQ, OR, OS); const Z = this.ways[i] ??= q4(); if (this.overT <= dt * 1.5 ? OQ[3] < 0 : Z[0] * OQ[0] + Z[1] * OQ[1] + Z[2] * OQ[2] + Z[3] * OQ[3] < 0) for (let k = 0; k < 4; k++) OQ[k] *= -1; qcopy(Z, OQ);
      { const h = Math.acos(clampN(OQ[3], -1, 1)), n0 = Math.sin(h), u = h * w, f = n0 > 1e-4 ? Math.sin(u) / n0 : w; vset(OS, OQ[0] * f, OQ[1] * f, OQ[2] * f); OS[3] = Math.cos(u); qmul(OQ, OR, OS); } if (p < 0) { qcopy(P.W[i], OQ); continue; } qmul(P.W[i], P.W[p], OQ); qnorm(P.W[i]); P.fk(i);
    }
  }
  private raw: Quat[] | null = null;
  /** What the choreography had him in, this tick and the one before, without what the other man's body has made of it since: that comes on top again by itself. And for how many ticks he has been in it. */ private readonly lay1: Pose; private readonly lay2: Pose; private layAt = 0; /** ...and with his blow, before anything has pushed him. */ private readonly plain: Pose;
  /** The movement has him somewhere: from where he was he goes there. Before anybody aims at anybody. True while he is on the way: then what is asked for (`g`) is not where he is. */
  onWay(dt: number): boolean {
    this.noFlips(dt, this.over || !this.layAt); if (this.over && this.lastDt > 0) this.depart(); this.over = false; const on = this.overT < this.overFor; this.goOver(dt); { const id = this.rig.id, o = this.solver.pushed, m = this.solver.moved; [id.head, id.upper, id.hips].forEach((b, i) => { for (let k = 0; k < 3; k++) { o[i][k] = this.layAt > 1 ? this.last.P[b][k] - this.plain.P[b][k] : 0; m[i][k] = this.layAt > 1 ? this.last.P[b][k] - this.lay1.P[b][k] : 0; } }); } this.lay2.copy(this.lay1); this.lay1.copy(this.solver.pose); this.layAt++; return on;
  }
  private sinceHeld = 9; private readonly hipAim = q4(); private readonly legBone = (i: number): boolean => /^(glute|thigh|shin|foot|toe)/.test(this.rig.names[i]);
  /** Caught in the middle of a kick his hips are turned right away from the man who has him. They come round as fast as hips do, `most` radians a tick, and the trunk with them; legs stay as they are wanted. */
  private hipsRound(P: Pose, most: number): void {
    qrel(OQ, P.W[0], this.hipAim); if (OQ[3] < 0) for (let k = 0; k < 4; k++) OQ[k] *= -1; qlog(V1, OQ); const a = len(V1); if (a <= most) { qcopy(this.hipAim, P.W[0]); return; } vmul(V1, V1, (a - most) / a); qexp(OQ, V1); qmul(OR, P.W[0], OQ); qcopy(this.hipAim, OR); qconj(OS, P.W[0]); qmul(OQ, OR, OS); // back by what is too much
    for (let i = 0; i < this.rig.n; i++) { if (!this.legBone(i)) { qmul(OR, OQ, P.W[i]); qcopy(P.W[i], OR); } if (i) P.fk(i); }
  }
  private finishHeld(v: FView, dt: number, key: number): void {
    if (this.laid) { this.holding = false; this.key = key; this.lastT = 0; this.inertia.reset(); this.landWas = this.landW; this.solver.aboveCanvas(false, true); this.solver.caps.update(); this.plain.copy(this.solver.pose); this.last2.copy(this.last); this.last.copy(this.solver.pose); this.lastDt = dt; return; }
    this.layAt = 0; for (const q of this.solver.pushed) q.fill(0); this.solver.bare = false; const S = this.solver, R = this.rig, P = this.solver.pose, L = S.loose, W = this.wound, A1 = this.axis, up = R.id.upper, jumped = key !== this.key; this.key = key; this.lastT = 0; let busy = false;
    const read = (h: HeldLimb, i: number, p: Pose, raw: boolean): void => { const arm = i < 2, l = arm ? R.arm[i] : R.leg[i - 2]; vsub(h.end, p.P[l.end], p.P[l.root]); vsub(h.knee, p.P[l.mid], p.P[l.root]); vcopy(A1, h.end); norm(A1); if (raw) S.kneeOf(h.knee, A1, i); else if (perp(h.knee, A1) < 0.004) vset(h.knee, 0, 0, 1); if (arm) { qrotInv(h.end, p.W[up], vcopy(BALL, h.end)); qrotInv(h.knee, p.W[up], vcopy(BALL, h.knee)); qrel(h.turn, raw ? S.fore[i] : p.W[l.mid], p.W[l.end]); } else qcopy(h.turn, p.W[l.end]); };
    this.sinceHeld = this.holding ? this.sinceHeld + dt : 0; if (this.sinceHeld === 0) qcopy(this.hipAim, this.last.W[0]); if (this.sinceHeld < 0.5 && this.lastDt > 0) this.hipsRound(P, 0.17); const w = this.inertia.rate;
    if (!this.holding) { this.holding = true; if (this.lastDt > 0) this.inertia.seed(this.last, this.last2, dt); for (let i = 0; i < 4; i++) { W[i].clear(); read(W[i], i, this.last, false); W[i].update(w, dt, false, false, false, null); } }
    const walks = this.walks, changed = walks !== this.walked; this.walked = walks; if (changed && !walks) for (let i = 2; i < 4; i++) { W[i].clear(); read(W[i], i, this.last, false); W[i].update(w, dt, false, false, false, null); }
    for (let i = 0; i < 4; i++) {
      if (i > 1 && walks) { const q = this.seams[i]; vcopy(q.end, P.P[R.leg[i - 2].end]); S.kneeOf(q.knee, A1, i); qcopy(q.turn, P.W[R.leg[i - 2].end]); this.ballOf(q.end, i - 2, q.turn, 1); q.update(w, dt, jumped || changed, L[i], A1); continue; }
      read(W[i], i, P, true); W[i].update(w, dt, jumped || i > 1 && changed, L[i], i > 1 && S.plant[i - 2], i < 2 ? null : 0.05 - P.P[R.leg[i - 2].root][1]); busy ||= W[i].busy;
    }
    this.inertia.apply(P, dt, jumped, Math.hypot(v.vx, v.vz) * dt + 4 * dt + (L[0] || L[1] || L[2] || L[3] ? 0.08 : 0));
    for (let i = 0; i < 4; i++) {
      if (i > 1 && walks) { const q = this.seams[i]; this.ballOf(q.end, i - 2, q.turn, -1); P.fk(R.leg[i - 2].root); S.hang(i - 2, q.end, q.turn, q.knee); continue; }
      const h = W[i], arm = i < 2, l = arm ? R.arm[i] : R.leg[i - 2], q = P.W[arm ? up : R.id.hips]; P.fk(l.root); if (arm) { qrot(h.end, P.W[up], vcopy(BALL, h.end)); qrot(h.knee, P.W[up], vcopy(BALL, h.knee)); }
      h.human(q, l.a, l.b); vcopy(A1, h.end); const c = Math.max(1e-3, Math.min(norm(A1), (l.a + l.b) * 0.9985)), x = (c * c + l.a * l.a - l.b * l.b) / (2 * c); h.route(h.knee, A1, q, P.P[l.root][1], x, Math.sqrt(Math.max(0, l.a * l.a - x * x)), arm ? 0.046 : 0.059, L[i] ? 60 : arm ? 22 : 17, dt);
      vadd(A1, h.end, P.P[l.root]); if (arm) S.hangArm(i, A1, h.turn, h.knee); else S.hang(i - 2, A1, h.turn, h.knee);
    }
    S.aboveCanvas();
    for (let i = 0; i < (walks ? 2 : 4); i++) { const q = this.seams[i], arm = i < 2, l = arm ? R.arm[i] : R.leg[i - 2]; vcopy(q.end, P.P[l.end]); S.kneeOf(q.knee, A1, i); if (arm) { vsub(q.end, q.end, P.P[up]); qrotInv(q.end, P.W[up], vcopy(BALL, q.end)); qrotInv(q.knee, P.W[up], vcopy(BALL, q.knee)); qrotInv(A1, P.W[up], vcopy(BALL, A1)); qrel(q.turn, S.fore[i], P.W[l.end]); } else { qcopy(q.turn, P.W[l.end]); this.ballOf(q.end, i - 2, q.turn, 1); } q.update(w, dt, false, true, A1); } // letting go starts from what is drawn
    this.solver.caps.update(); this.last2.copy(this.last); this.last.copy(this.solver.pose); this.lastDt = dt;
  }
  /** Tied up on his feet: they belong to the canvas, not to his hips. */ walks = false; private walked = false; private holding = false; private readonly wound = [0, 1, 2, 3].map((i) => new HeldLimb(i < 2 ? [330, 60, 420] : [240, 60, 260], i));
  /** From ankle to ball of the foot (sign 1) or back. */ private ballOf(p: Vec, i: number, turn: Quat, sign: number): void { const r = this.rig.rest, a = this.rig.leg[i].end * 3, t = this.rig.id[i ? 'toeR' : 'toeL'] * 3; vset(BALL, r[t] - r[a], r[t + 1] - r[a + 1], r[t + 2] - r[a + 2]); qrot(BALL, turn, BALL); vmad(p, p, BALL, sign); }
  private readonly seams = [new LimbSeam([170, 480, 300]), new LimbSeam([170, 480, 300]), new LimbSeam([190, 520, 260]), new LimbSeam([190, 520, 260])]; private readonly axis = v3(); private readonly palm = [v3(), v3()]; private readonly palmQ = q4(); private readonly guardQ = q4(); /** a hand on its way to its target is brought there exactly, whatever the trunk is still smoothing */ private landW = 0; private landWas = 0; private landArm = 0;
  /** He is on the canvas: where he lies, in world goals. A grapple that starts from here starts from this, not from standing. */
  lying = false; readonly lieG = new Goals();
  private soloGoals(p: BodyPose): BodyGoals { const m = this.soloG[this.spot.lead]; let g = m.get(p); if (!g) { g = poseToGoals(p, this.rig, this.spot.lead === 1, newBodyGoals()); m.set(p, g); } return g; }
  /** Solve a one-man pose at his root. */
  private pose1(p: BodyPose, v: FView, into = this.solver): void { const s = this.soloGoals(p), a = this.gA; toWorld(s.g, v, a.g); a.hold = s.hold; into.trunk(a.g); into.caps.update(); for (let i = 0; i < 2; i++) { updateHolds(a, into, into, v.yaw); into.limbs(a.g); } if (into === this.solver) this.g.copy(a.g); }

  /**
   * On the stool. He sits down hard and gets his breath back: the chest heaves and slows down over the half minute, the shoulders ride on it, the head hangs, comes up, goes to the man
   * who is talking to him and nods. While somebody works on his face he holds it still. All of it is a function of the clock, so both screens show the same man.
   */
  private readonly up2 = newView();
  /**
   * Off the stool, as a tired man does it: the chest goes forward over the feet, the hands push on the thighs, the seat leaves the stool, he straightens, and only then
   * one foot after the other comes in under him. Ends exactly in the way he stands in front of it, so what follows needs no seam.
   */
  private getUp(v: FView, dt: number, oppPos: Vec): void {
    const u = this.mood.rise, w = this.up2, k = this.rig.k, g = this.g, S = this.solver; Object.assign(w, v); w.x = this.mood.stand[0]; w.z = this.mood.stand[2]; w.vx = w.vz = 0; if (u < 0.03) { this.relax = 1; this.stance(w); this.feet.snap(w.x, w.z, w.yaw, this.spot); }
    this.update(w, dt, undefined, oppPos, false); const T = this.gB.copy(g), a = this.gA; w.x = this.mood.seat[0]; w.z = this.mood.seat[2]; this.resting(w, dt, undefined); /* from the way he was sitting, breath and all */
    const lean = 0.62 * smooth(0, 0.34, u) * (1 - smooth(0.42, 0.92, u)), up = smooth(0.26, 0.86, u), on = smooth(0.08, 0.6, u), turn = smooth(0.3, 0.95, u), sag = 0.09 * k * Math.sin(Math.PI * sat((u - 0.2) / 0.5)) * (1 - up);
    g.blend(a.g, T, turn); for (const c of [0, 2]) g.pelvis[c] = mix(a.g.pelvis[c], T.pelvis[c], on); g.pelvis[1] = mix(a.g.pelvis[1], T.pelvis[1], up) - sag; vset(E3, Math.cos(v.yaw), 0, -Math.sin(v.yaw)); qaxis(Q1, E3[0], E3[1], E3[2], lean); qmul(g.chestQ, Q1, g.chestQ); qaxis(Q1, E3[0], E3[1], E3[2], 0.55 * lean); qmul(g.pelvisQ, Q1, g.pelvisQ); g.d[HUNCH] += 0.25 * lean;
    qslerp(g.headQ, a.g.headQ, T.headQ, smooth(0.35, 0.9, u)); qaxis(Q1, E3[0], E3[1], E3[2], 0.35 * lean); qmul(g.headQ, Q1, g.headQ);
    const first = this.roster & 1; for (let q = 0; q < 2; q++) { const i = q ? 1 - first : first, L = FL + i, c = smooth(q ? 0.76 : 0.56, q ? 0.98 : 0.77, u); vlerp(g.pos[L], a.g.pos[L], T.pos[L], c); g.pos[L][1] += 0.05 * k * Math.sin(Math.PI * c); qslerp(g.q[L], a.g.q[L], T.q[L], c); vlerp(g.pole[L], a.g.pole[L], T.pole[L], turn); }
    S.trunk(g); S.caps.update(); const hands = smooth(0.46, 0.9, u); for (let n = 0; n < 2; n++) { updateHolds(a, S, S, v.yaw); for (let i = 0; i < 2; i++) { vlerp(g.pos[i], a.g.pos[i], T.pos[i], hands); vlerp(g.pole[i], a.g.pole[i], T.pole[i], hands); } S.limbs(g); }
  }
  private readonly sitW = v3(); private resting(v: FView, dt: number, opp: CapsuleSet | undefined): void {
    void dt; void opp; const s = this.soloGoals(STOOL), a = this.gA, g = a.g, S = this.solver, k = this.rig.k, t = this.mood.rest, n = this.roster + 3, hold = this.mood.tended; toWorld(s.g, v, g); a.hold = s.hold;
    const spent = sat(0.45 + 0.7 * Math.max(1 - v.s.stamina, v.s.body.wind)) * (1 - 0.5 * smooth(4, 20, t)), b = Math.sin(6.283 * (0.62 * Math.min(t, 20) - 0.2 * Math.max(0, Math.min(t, 20) - 3) ** 2 / 34 + 0.42 * Math.max(0, t - 20))), sag = drift(t * 0.35, n) * 0.5 + 0.5, up = smooth(19.5, 22, t);
    // trunk: breath, a slow slump and straightening, a turn of the shoulders
    qeuler(Q1, 0.10 * drift(t * 0.4, n + 5), 0.06 * b * (0.5 + spent) + (0.10 + 0.22 * spent * sag) * (1 - 0.8 * hold) - 0.05 * up, 0.035 * drift(t * 0.5, n + 7)); qaxis(Q2, 0, 1, 0, v.yaw); qmul(Q2, Q2, Q1); qaxis(Q1, 0, 1, 0, -v.yaw); qmul(Q2, Q2, Q1); qmul(g.chestQ, Q2, g.chestQ);
    g.d[HUNCH] += 0.08 * b * (0.4 + spent) + 0.06 + 0.12 * spent * sag; for (let i = 0; i < 2; i++) g.d[CLAV + i * 2 + 1] += (0.09 * b * (0.4 + spent) - 0.03) * (1 + 0.2 * i);
    // head: down with his breath at first; to the coach (ahead of him, to his left) when he speaks, with a nod now and then; still while he is worked on
    const still = Math.max(hold, this.mood.drink), talk = this.mood.rest > 1 ? smooth(-0.35, 0.25, drift(t * 0.33, n + 11)) * (1 - still) : 0, nodAt = (t * 0.55 + n * 0.37) % 1, nod = talk * 0.16 * Math.max(0, Math.sin(6.283 * nodAt * 3)) * smooth(0.55, 0.65, nodAt), look = 0.42 * talk + 0.12 * drift(t * 0.5, n + 13) * (1 - still);
    qeuler(g.headQ, v.yaw + look, 0.10 + 0.30 * spent * sag * (1 - talk) * (1 - hold) + 0.03 * b * spent + nod - 0.06 * hold - 0.2 * this.mood.drink, 0.05 * drift(t * 0.4, n + 17) * (1 - hold)); g.d[JAW] = Math.max(g.d[JAW] ?? 0, (0.12 + 0.12 * b) * spent * (1 - this.mood.drink), 0.16 * this.mood.drink);
    S.trunk(g); S.caps.update(); for (let i = 0; i < 2; i++) {
      updateHolds(a, S, S, v.yaw);
      // now and then a glove goes over his face, or a hand is shaken out
      const w = (1 - still) * Math.max(0, Math.sin(Math.PI * sat((((t + n * 1.3) % 9.5) - 5.2) / 1.7))), q = n & 1; if (w > 0) { const e = q ? -1 : 1, H = S.pose.P[this.rig.id.head]; vset(this.sitW, e * (0.05 + 0.03 * Math.sin(t * 7)) * k, -0.02 * k, 0.17 * k); qrot(this.sitW, g.headQ, this.sitW); vadd(this.sitW, this.sitW, H); vlerp(g.pos[q], g.pos[q], this.sitW, smooth(0, 1, w)); }
      S.limbs(g); }
    this.g.copy(g);
  }
  /** The size of the man he fights, for what he may fall over. */ foe = { k: 1, height: 1.8 }; private fell: Fall | null = null; private fellBy = ''; private twin: FighterAnim | null = null;
  /** A man in his stance as the record has him, with no memory of what this screen was showing. */
  private standing(f: FallState, guard: Goals): Pose {
    const t = (this.twin ??= new FighterAnim(this.rig, this.roster, this.lib)); t.guardW = t.lowW = t.heavy = t.stunW = t.hot = t.relax = t.loosen = 0; t.first = true; t.solver.forget(); const s = createFighterState(this.roster, 0), v = newView(); s.stance = f.stance; s.react.mag = 0; v.s = s; v.x = f.x; v.z = f.z; v.yaw = f.yaw; v.hx = f.hx; v.hy = f.hy; v.hz = f.hz; t.update(v, 1 / 60, undefined, vset(A2, f.ox, 1.58 * this.foe.k, f.oz), true); const p = new Pose(this.rig); p.copy(t.pose); guard.copy(t.g); return p;
  }
  private fallOf(v: FView): Fall {
    const s = v.s, r = s.react; let f = s.fall; // situations set up by hand (the gym, tests) have no record: they get one made from the state the moment it is first seen
    if (f.n === 0) { if (this.fell && this.fellBy === 'made') return this.fell; f = { n: 0, x: v.x, z: v.z, yaw: v.yaw, vx: v.vx, vz: v.vz, hx: 0, hy: 0, hz: 0, stance: s.stance, region: r.region, mag: r.mag, dx: r.dx, dy: r.dy, dz: r.dz, out: s.mode === Mode.KnockedDown ? 0 : 1, ox: v.x + Math.sin(v.yaw) * 1.1, oz: v.z + Math.cos(v.yaw) * 1.1, oyaw: v.yaw + Math.PI, rx: 9, rz: 9, seed: 0.6 }; }
    const key = f.n ? `${f.n}:${f.x}:${f.z}:${f.seed}:${f.out}` : 'made'; if (this.fell && this.fellBy === key) return this.fell;
    const at = { x: f.x, z: f.z, yaw: f.yaw } as FView, pose = (b: BodyPose): Pose => { this.aimPose.forget(); this.pose1(b, at, this.aimPose); const p = new Pose(this.rig); p.copy(this.aimPose.pose); return p; }; const guard = new Goals(), hands = new Goals(), c = catchOf(f)[0][0], start = this.standing(f, guard); toWorld(this.soloGoals(c).g, at, hands); const L = this.spot.lead === 1, post = [c.handL, c.handR].map((h) => h?.grip === 'post') as [boolean, boolean]; if (L) post.reverse(); this.fellBy = key; return (this.fell = new Fall(this.rig, { ...f }, this.foe, { start, guard, hands, post, catch: pose(c === WINDED ? FOLDED : c), lock: pose(LOCK) }));
  }
  /** Going down and staying down. Everything here is a function of the record and of `modeT`. */
  private fall(v: FView, dt: number, opp: CapsuleSet | undefined): void {
    void dt; this.spot.lead = (v.s.fall.n ? v.s.fall.stance : v.s.stance) === 0 ? 0 : 1; // whichever screen joins when: lying poses are for the side he stood on
    const f = v.s, out = f.mode !== Mode.KnockedDown, T = v.modeT / 60, slump = out && (f.fall.n ? f.fall.out === 0 : this.grounded0);
    if (!out) this.knelt = T; const side = slump && f.fall.n > 0 && f.fall.region === Region.Body, over = Math.max(smooth(SWING[0], SWING[1], this.knelt), smooth(0, 0.6, T)); let bare: Fall | null = null; // knocked out on his knees he goes over from there
    if (!slump) {
      const w = this.fallOf(v), keys = catchOf(w.f); w.goals(this.g, T); if (out || T <= keys[0][1] && !this.kicksUp(v)) bare = w; const dx = out ? 0 : v.x - w.f.x, dz = out ? 0 : v.z - w.f.z; /* a man who is out lies where he fell; the simulation goes there too (sim/combat/falling.ts) */ for (const p of [this.g.pelvis, ...this.g.pos]) { p[0] += dx; p[2] += dz; }
      if (!out) { this.solver.trunk(this.g); w.reach(this.solver, this.g, T); }
      if (!bare) this.lies(keys, v, T, this.g); // he has caught himself; then he covers up
    }
    else if (side) { toWorld(this.soloGoals(WINDED).g, v, this.gB); toWorld(this.soloGoals(SPENT).g, v, this.gA.g); this.g.blend(this.gB, this.gA.g, over); this.g.d[LID] = 1; this.g.d[JAW] = 0.35; }
    else { this.pose1(FLAT, v, this.aimPose); this.g.copy(this.gA.g); this.g.d[LID] = 1; this.g.d[JAW] = 0.35; } // he was on the canvas already: it goes out of him where he lies
    if (!out && !bare && this.kicksUp(v)) this.upkick(v, opp);
    this.solver.trunk(this.g); if (out) { this.layHead(); this.headSwing(); } this.physics = !!bare; if (bare) { bare.limbs(this.solver, this.g, out ? 0 : v.x - bare.f.x, out ? 0 : v.z - bare.f.z, !out); if (!out) for (let i = 0; i < 2; i++) this.solver.arm(this.g, i, opp); } else if (side) this.swing(WINDED, CURLED, over, opp); else if (T > SWING[0] && catchOf(this.fell!.f) === CATCH.winded && !slump) this.swing(WINDED, CURLED, smooth(SWING[0], SWING[1], T), opp); else this.solver.limbs(this.g, opp); this.feet.snap(v.x, v.z, v.yaw, this.spot); this.lying = true; this.lieG.copy(this.g); this.lain = slump || out ? null : this.fell; this.lieT = T; this.lieAt.x = v.x; this.lieAt.z = v.z; this.lieAt.yaw = v.yaw;
  }
  /** He is on his back and kicks at the man over him. */ private kicksUp(v: FView): boolean { const a = v.s.action; return a.kind === ActionKind.Strike && STRIKES[a.strike].limb >= Limb.LeadLeg && a.startup > 0; }
  /** Knee to the chest, his hips come off the canvas, and the heel goes out through the man: at whatever of him the simulation counts it on. The other foot stays where it stands and pushes. */
  private upkick(v: FView, opp: CapsuleSet | undefined): void {
    const a = v.s.action, sd = STRIKES[a.strike], s = (sd.limb === Limb.RearLeg) === (this.spot.lead === 0) ? 1 : 0, e = s ? -1 : 1, g = this.g, S = this.solver, P = S.pose, k = this.rig.k, l = this.rig.leg[s], limb = FL + s, tau = v.t < a.startup ? -1 + v.t / a.startup : v.t < a.startup + a.active ? 0 : sat((v.t - a.startup - a.active) / Math.max(1, a.recovery));
    const out = sat((tau + 0.5) / 0.5), back = 1 - smooth(0.02, 0.6, tau), c = (tau < 0 ? out * out : 1) * back, drive = smooth(-0.62, 0.05, tau) * back, cock = smooth(-1, -0.45, tau) * (1 - smooth(0.2, 1, tau)), T = vset(this.tgt, v.tx, v.ty, v.tz); vsub(D, T, g.pelvis); D[1] = 0; if (norm(D) < 0.05) vset(D, Math.sin(v.yaw), 0, Math.cos(v.yaw));
    g.pelvis[1] += (0.03 * cock + 0.13 * drive) * k; for (const i of [0, 2]) g.pelvis[i] += D[i] * 0.09 * drive * k; vset(E3, -D[2], 0, D[0]); qaxis(Q1, E3[0], 0, E3[2], 0.45 * drive + 0.12 * cock); qmul(g.pelvisQ, Q1, g.pelvisQ); qaxis(Q1, E3[0], 0, E3[2], 0.12 * drive); qmul(g.chestQ, Q1, g.chestQ); // he rolls up onto his shoulders behind it
    S.trunk(g); P.fk(l.root); const root = P.P[l.root]; vsub(N3, T, root); norm(N3); if (opp) { this.landOn(T, N3, sd.zone === Zone.Head ? Zone.Head : opp.by.belly && T[1] > 0.75 * k ? Zone.Body : Zone.Legs, a.resolved < 0 ? HitResult.Clean : a.resolved, opp); vsub(N3, T, root); norm(N3); }
    vmad(B, T, N3, -(this.rig.ankleH + 0.01)); vsub(C, B, root); const far = norm(C), most = (l.a + l.b) * 0.985; vmad(B, root, C, Math.min(far, most)); vset(A, root[0] + D[0] * 0.2 * k + D[2] * e * 0.08 * k, root[1] + 0.36 * k, root[2] + D[2] * 0.2 * k - D[0] * e * 0.08 * k); // chambered over his hips
    for (let i = 0; i < 3; i++) g.pos[limb][i] = mix(mix(g.pos[limb][i], A[i], cock), B[i], c); vset(C, D[0] * -0.2 + D[2] * e * 0.35, 1, D[2] * -0.2 - D[0] * e * 0.35); norm(C); vlerp(g.pole[limb], g.pole[limb], C, Math.max(cock, c)); norm(g.pole[limb]); vset(A, 0, 1, 0); vsub(C, N3, vmul(A, A, 0)); qarc(Q1, vset(F3, 0, -1, 0), C); qaxis(Q2, 0, 1, 0, Math.atan2(D[0], D[2])); qmul(Q1, Q1, Q2); qslerp(g.q[limb], g.q[limb], Q1, Math.max(cock * 0.6, c)); g.d[lo(limb) + L_QW] = mix(g.d[lo(limb) + L_QW], 1, Math.max(cock * 0.6, c)); S.loose[limb] = tau < 0.3;
  }
  /** The neck of a man who is out holds nothing up: his head goes back, or to the side, until it lies on the canvas. */
  private layHead(): void {
    const S = this.solver, c = S.caps.by.head, g = this.g; S.caps.update();
    for (let i = 0; i < 2; i++) { const gap = Math.min(c.a[1], c.b[1]) - c.r - 0.004, w = 1 - smooth(0.16, 0.34, gap); if (gap <= 0 || w <= 0) return; vset(HU, 0, 1, 0); qrot(HU, g.headQ, HU); vset(A2, 0, -1, 0); cross(HX, HU, A2); const n = norm(HX); if (n < 0.05) return; qaxis(this.tilt, HX[0], HX[1], HX[2], Math.min(0.75, gap / 0.17) * w); qmul(g.headQ, this.tilt, g.headQ); S.trunk(g); S.caps.update(); }
  }
  private readonly tilt = q4(); /** This picture follows the one before it. */ private goesOn = false;
  /** Five kilos on a neck: the head of a man who lands whips over fast, but it does not change sides from one picture to the next. */
  private headSwing(): void { if (!this.goesOn) return; const g = this.g, was = this.last.W[this.rig.id.head], d = Math.min(1, Math.abs(g.headQ[0] * was[0] + g.headQ[1] * was[1] + g.headQ[2] * was[2] + g.headQ[3] * was[3])), a = 2 * Math.acos(d); if (a <= WHIP) return; qslerp(g.headQ, was, g.headQ, WHIP / a); this.solver.trunk(g); this.solver.caps.update(); }
  /** What he does on the canvas while he is still there, on top of how he came down: through these poses, one running into the next. */
  private lies(keys: Catch, v: FView, T: number, g: Goals): void {
    for (const [pose, a, b] of keys) { if (T <= a) return; toWorld(this.soloGoals(pose).g, v, this.gA.g); if (pose === DOWN) this.breatheDown(v); else if (pose === CURLED) this.suffer(v); g.blend(this.gB.copy(g), this.gA.g, smooth(a, b, T)); }
  }
  /** Legs that stay folded while the trunk rolls over them: carried from one pose to the other joint by joint, not by where the feet go, or the knees would have to find a way round. The trunk is solved already. */
  private swing(a: BodyPose, b: BodyPose, u: number, opp: CapsuleSet | undefined): void {
    const S = this.solver, A = this.posed(a), B = this.posed(b), W = S.pose.W[0], at = (bone: number, from: number): Quat => { qrel(SA, A.W[from], A.W[bone]); qrel(SB, B.W[from], B.W[bone]); return qslerp(SC, SA, SB, u); }, off = (p: Pose, x: number, y: number): Vec => { vsub(SV, p.P[y], p.P[x]); return qrotInv(SV, p.W[x], SV); };
    const g = this.g, legs = [0, 1].map((i) => { const l = this.rig.leg[i], th = qmul(q4(), W, at(l.root, 0)), m = qrot(v3(), th, off(A, l.root, l.mid)), sh = qmul(q4(), th, at(l.mid, l.root)), e = qrot(v3(), sh, off(A, l.mid, l.end)); qmul(g.q[2 + i], sh, at(l.end, l.mid)); S.pose.fk(l.root); return { m, e, y: S.pose.P[l.root][1] }; });
    let up = 0; for (const { m, e, y } of legs) up = Math.max(up, 0.07 - y - m[1], 0.08 - y - m[1] - e[1]); if (up > 0) { g.pelvis[1] += up; S.trunk(g); } // he rolls over his knee: it carries him
    for (let i = 0; i < 2; i++) { const l = this.rig.leg[i], { m, e } = legs[i]; S.pose.fk(l.root); const root = S.pose.P[l.root]; cross(SH, m, e); norm(SH); vadd(SM, root, m); vadd(SE, SM, e); vcopy(g.pos[2 + i], SE); vcopy(g.pole[2 + i], m); norm(g.pole[2 + i]); S.lay3(2 + i, root, SM, SE, SH, g); }
    S.caps.update(); for (let i = 0; i < 2; i++) S.arm(this.g, i, opp); S.caps.update();
  }
  /** One of these poses as it is solved with nothing before it. */
  private posed(b: BodyPose): Pose { const m = this.poses[this.spot.lead]; let p = m.get(b); if (!p) { this.aimPose.forget(); this.pose1(b, NOWHERE, this.aimPose); p = new Pose(this.rig); p.copy(this.aimPose.pose); m.set(b, p); } return p; }
  private readonly poses = [new Map<BodyPose, Pose>(), new Map<BodyPose, Pose>()];
  /** The other man comes down on him `t` seconds ago, before he had finished: he goes on with it, quicker, so that his legs are in front of him in time. */
  falling(t: number, out: Goals): void {
    out.copy(this.lieG); if (!this.lain || this.lain.f.region !== Region.Body) return; const T = this.lieT + 1.9 * t, keys = catchOf(this.lain.f), last = keys[keys.length - 1]; if (this.lieT >= last[2]) return;
    this.gS.copy(out); for (const [pose, a, b] of keys) { if (T <= a) break; toWorld(this.soloGoals(pose).g, this.lieAt, this.gA.g); this.gS.blend(this.gB.copy(this.gS), this.gA.g, smooth(Math.max(a, this.lieT - 0.01), b, T)); } out.copy(this.gS);
  }
  /** For how long he had been down when he was last seen awake. */ private knelt = 9;
  private lain: Fall | null = null; private lieT = 0; private readonly lieAt = { x: 0, z: 0, yaw: 0 };
  /** He was already off his feet when the lights went out. */ private grounded0 = false; /** what is drawn comes straight from the falling masses */ private physics = false;
  /** On his knees with no air: the back heaves, the head hangs. */
  private suffer(v: FView): void { const g = this.gA.g, b = Math.sin(v.breath * 6.283), n = Math.sin(v.tick * 0.031 + this.seed); g.d[HUNCH] += 0.1 * b; g.pelvis[1] += 0.012 * b; for (let i = 0; i < 2; i++) g.pos[i][1] += 0.008 * n; }
  /** On his back he watches the other man, breathes hard and keeps his feet busy. */
  private breatheDown(v: FView): void { const g = this.gA.g, t = v.tick / 60, b = Math.sin(v.breath * 6.283), y = v.yaw, c = Math.cos(y), s = Math.sin(y); g.d[HUNCH] += 0.05 * b; for (let i = 0; i < 2; i++) { g.pos[i][1] += 0.015 * b; const p = 0.05 * Math.sin(t * 2.3 + i * 2 + this.seed); g.pos[2 + i][0] += s * p; g.pos[2 + i][2] += c * p; g.pos[2 + i][1] += 0.03 * Math.max(0, Math.sin(t * 2.3 + i * 2 + 1.5)); } }
  /**
   * Back to his feet, in as long as the simulation gives him for it. From his back: up on a hand and the seat, then hips up and the back leg through under him, or, when it is hard,
   * a shin under him, a hand on the knee, and up. From his side: over his hip onto a knee, one foot, the hand on that knee, and up. The front foot goes down once, where he will stand on it.
   */
  private readonly gS = new Goals();
  private rise(v: FView, dt: number, oppPos: Vec, opp: CapsuleSet | undefined): void {
    const f = v.s, r = f.fall, u = sat(v.modeT / getUpTicks(f, this.def.weightClass)), knees = r.n > 0 && restOf(r) === CURLED, hard = f.body.trauma > 0.5 || (r.seed * 5.3) % 1 < 0.25 + 0.4 * r.mag, keys = knees ? FROM_SIDE : hard ? SLOWLY : QUICKLY;
    this.stance(v); this.update(v, dt, opp, oppPos, false); const stand = this.gB.copy(this.g), lead = this.spot.lead === 0 ? 2 : 3, rear = 5 - lead, down = keys.foot; toWorld(this.soloGoals(keys.from).g, v, this.g);
    for (const [pose, a, b] of keys.via) { toWorld(this.soloGoals(pose).g, v, this.gA.g); this.gA.g.d.set(stand.d.subarray(lo(lead), lo(lead + 1)), lo(lead)); this.g.blend(this.gS.copy(this.g), this.gA.g, smooth(a, b, u)); }
    this.g.blend(this.gS.copy(this.g), stand, smooth(keys.up, 1, u)); const k = this.rig.k; this.g.pos[lead][1] += down[2] * k * Math.sin(Math.PI * sat((u - down[0]) / (down[1] - down[0]))); this.g.pos[rear][1] += 0.05 * k * Math.sin(Math.PI * sat((u - 0.3) / 0.3)) * (knees ? 0 : 1);
    this.solver.trunk(this.g); if (knees && u < keys.up) this.swing(CURLED, KNEEL, smooth(0, 0.58, u), opp); else this.solver.limbs(this.g, opp);
  }

  private readonly at = v3(); /** The same as `quiet`, but it goes as slowly as it comes: what moves his weight is not dropped at a stroke. */ private idles = 0;
  /** Stance geometry from style. */
  private stance(v: FView): void {
    const st = this.def.style, k = this.rig.k, s = this.spot, tired = 1 - v.s.stamina, sw = v.s.action;
    // the simulation changes stance half way through the switch; the feet set off for it at once
    s.lead = v.s.stance === 0 ? 0 : 1; if (sw.kind === ActionKind.SwitchStance && sw.t < sw.startup) s.lead = 1 - s.lead; const w = st.stanceWidth;
    s.fwdLead = (0.21 + 0.1 * w) * k; s.fwdRear = -(0.235 + 0.11 * w) * k; s.side = (0.125 + 0.06 * w - 0.045 * st.bladed + 0.01 * tired) * k;
    s.toeLead = -(0.1 + 0.3 * st.bladed) + this.id.toeLead; s.toeRear = -(0.75 + 0.35 * st.bladed) - this.id.toeRear;
    s.fwdLead += 0.5 * this.id.long * k; s.fwdRear -= 0.5 * this.id.long * k; s.side = Math.max(0.095 * k, s.side + 0.5 * this.id.wide * k); if (this.idles > 0.02) { perch(this.at, v.tick / 60, this.id); const q = this.idles * (1 - 0.5 * this.heavy) * k; s.fwdLead += (this.at[0] + this.at[2]) * q; s.fwdRear += (this.at[0] - this.at[2]) * q; s.side += this.at[1] * q; } // he never stands on one spot for long: a few centimetres nearer, wider, longer
    if (this.stunW > 0.05) { const w = this.stunW * k; perch(this.at, v.tick / 34, REEL); s.fwdLead += (this.at[0] + this.at[2]) * w; s.fwdRear += (this.at[0] - this.at[2]) * w; s.side += (0.035 + this.at[1]) * w; } // his feet look for him
    { const sp = Math.hypot(v.vx, v.vz), on = sp > 0.05 ? Math.abs(v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw)) / sp : 0, q = 1 - (v.s.mode === Mode.Standing ? 0.24 - 0.1 * this.room : 0.24) * this.feet.walk * sat(sp / 1.4) * on * (sw.kind === ActionKind.Shoot ? 0 : 1); s.fwdLead *= q; s.fwdRear *= q; } // on the move his feet come closer together: a long stance and a long step on top of it are a split
    const r = this.relax; if (r > 0) { s.fwdLead = s.fwdLead * (1 - 0.85 * r) + 0.095 * k * r; s.fwdRear = s.fwdRear * (1 - 0.85 * r) + 0.095 * k * r; /* the balls of the feet, not the heels, are what is meant: standing easy, he stands over the middle of them */ s.side = mix(s.side, 0.115 * k, r); s.toeLead = mix(s.toeLead, 0.12, r); s.toeRear = mix(s.toeRear, -0.12, r); }
  }

  /** Fill this.g (world goals) and solve. opp: the other body as it was last solved. */
  update(v: FView, dt: number, opp: CapsuleSet | undefined, oppPos: Vec, cut: boolean): void { this.rival = opp;
    const f = v.s, st = this.def.style, k = this.rig.k, g = this.g, S = this.solver, a = f.action;
    this.room = smooth(0.95, 1.5, Math.hypot(oppPos[0] - v.x, oppPos[2] - v.z));
    { const to = f.mode === Mode.Walkout ? 1 - this.mood.set : this.mood.ease; this.relax = this.first || cut ? to : this.relax + (to - this.relax) * (1 - Math.exp(-dt * (to > this.relax ? 4 : 5))); } this.stance(v); const spot = this.spot, lead = spot.lead, e = lead ? -1 : 1, rear = 1 - lead;
    if (this.first || cut) { this.pivoted.fill(0); this.pivot.fill(0); this.shock.clear(); this.chain.clear(); this.ride.clear(); this.feet.snap(v.x, v.z, v.yaw, spot); this.first = false; this.leadBlend = e; this.guardW = f.guard === Guard.High ? 1 : 0; this.lowW = f.guard === Guard.Low ? 1 : 0; }
    const ease = (c: number, to: number, r: number): number => c + (to - c) * (1 - Math.exp(-dt * r));
    this.guardW = ease(this.guardW, f.guard === Guard.High ? 1 : 0, 22); this.lowW = ease(this.lowW, f.guard === Guard.Low ? 1 : 0, 18); this.leadBlend = ease(this.leadBlend, e, 13);
    this.stunW = ease(this.stunW, f.body.stunTicks > 0 ? Math.min(1, 0.35 + f.body.stun) : 0, 8);
    const tired = sat((0.75 - f.stamina) / 0.6), heavy = this.heavy = ease(this.heavy, tired, 2), wind = f.body.wind; this.hot = ease(this.hot, Math.max(tired * 0.8, wind), 1.5);
    const E = this.leadBlend, time = v.tick / 60;

    // ---------------------------------------------------------------- strike clock
    const striking = a.kind === ActionKind.Strike && a.strike > 0, feat = this.feat = striking && f.mode === Mode.Standing ? FEATS[a.strike as StrikeId] ?? KICKS[a.strike as StrikeId] : undefined, spec = striking && !feat ? SPECS[a.strike as StrikeId] : undefined, sd = STRIKES[a.strike];
    let tau = -2; if (spec) tau = v.t < a.startup ? -1 + v.t / a.startup : v.t < a.startup + a.active ? 0.09 * ((v.t - a.startup) / a.active) : 0.09 + 0.91 * sat((v.t - a.startup - a.active) / Math.max(1, a.recovery));
    const clip: Clip | undefined = spec ? this.lib.clips[spec.clip] : undefined, kick = !!spec && sd.limb >= Limb.LeadLeg, rearLimb = sd.limb === Limb.RearHand || sd.limb === Limb.RearLeg, limbSide = spec ? (rearLimb ? rear : lead) : 0;
    const box = this.box = spec && f.mode === Mode.Standing ? PUNCHES[a.strike as StrikeId] : undefined; /* a punch of a man who stands: punch.ts has the whole of him */
    if (spec) this.redraw(f.stats.thrown, a.strike); const V = this.vary, spin = spec?.spin ?? 0, B0 = this.B = spec ? beatOf(v.t, a.startup, a.active, a.recovery) : IDLE, U = spec ? B0.u : 0, hitIt = a.resolved > 0 && a.resolved !== HitResult.Slipped, env = spec ? (spin ? smooth(-0.5, -0.08, tau) * (1 - smooth(0.12, 0.5, tau)) : smooth(0, 0.55, U) * letGo(B0, 0.2, 0.92)) : 0, envC = spin ? env : spec ? smooth(0.03, 0.62, U) * letGo(B0, 0.16, 0.88) : 0;
    // the floor first, then the hips, then the shoulders
    const peak = spec ? smooth(-0.6, 0, tau) * (1 - smooth(0.12, 0.8, tau)) : 0, peakF = !spec || spin ? peak : smooth(0.02, 0.72, U) * letGo(B0, 0.18, 0.66), peakH = !spec || spin ? peak : through(B0, 0.1, 1.7, 1.5) * letGo(B0, 0.14, 0.85), peakC = !spec || spin ? peak : through(B0, 0.28, 2.1, 1.5) * letGo(B0, 0.12, 0.8), load = spec ? Math.sin(Math.PI * sat((tau + 1) / (spin ? 0.75 : 0.6))) ** 2 : 0, missed = a.resolved === HitResult.Miss || a.resolved < 0;
    // captured strikes are slower than fighters': spend less of the time arriving and more of it hidden
    const at = spec ? CONTACT[spec.clip] ?? -0.05 : 0, tc = spin ? (tau < 0 ? Math.max(-1, tau) * (kick ? 0.52 : 0.78) : kick ? Math.min(1, tau * 1.5) : tau) : kick && hitIt && B0.past > 0 ? at + 0.09 * (1 - Math.exp(-B0.past / 3)) : filmed(B0, at);
    const over = spec && missed ? smooth(0, 0.16, tau) * (1 - smooth(0.24, 0.8, tau)) : 0;

    // ---------------------------------------------------------------- feet
    const who = this.id, fresh = 1 - 0.75 * heavy; this.heel.fill(0.02); const stood0 = this.pivot[0], stood1 = this.pivot[1]; this.pivot.fill(0); this.heel[rear] = who.heelRear * fresh * (1 - this.relax); this.heel[lead] = who.heelLead * fresh * (1 - this.relax);
    // what he does with himself: only a man with nothing else to do has habits, and he drops them the moment something happens
    const moving = Math.min(1, Math.hypot(v.vx, v.vz) / 1.2), free = a.kind === ActionKind.None && !this.threat && !f.guard && f.react.t > 40 && f.body.stunTicks === 0 && f.crumpleT === 0 && (f.mode === Mode.Standing || f.mode === Mode.Walkout && this.mood.set > 0); this.quiet = ease(this.quiet, free ? 1 : 0, free ? 3 : 16); this.idles = ease(this.idles, free ? 1 : 0, 2.5); this.keen = ease(this.keen, this.foeHurt, 2); vsub(A, oppPos, vset(B, v.x, oppPos[1], v.z));
    const I = this.idle, beat = (I.at(time, k, heavy, this.keen, this.quiet * (1 - this.relax), 1 - smooth(1.9, 2.8, len(A)), moving, this.idles * (1 - this.relax)), I.beat);
    const bounce = I.bounce * (striking ? 0.2 : 1) * (f.guard ? 0.5 : 1) * (1 - this.relax);
    this.heel[lead] += 0.13 * bounce * (0.5 + 0.5 * beat) + 0.5 * bounce * Math.max(0, -I.step); this.heel[rear] += 0.16 * bounce * (0.5 + 0.5 * beat) + 0.3 * bounce * Math.max(0, I.step) + I.heel;
    // Between exchanges one sole is on the canvas: the foot that carries him while the other one steps, else the one with more of his weight on it. Only a man who bounces has both heels off, and hardly.
    if (!spec) { const F = this.feet.f, up = F[0].down === F[1].down ? -1 : F[0].down ? 1 : 0, m = up >= 0 ? 1 - up : this.heel[lead] <= this.heel[rear] ? lead : rear; this.heel[m] = Math.min(this.heel[m], up >= 0 ? 0.03 : 0.02 + 0.05 * smooth(0.55, 0.9, st.bounce)); const T = this.ride.trail; if (T >= 0) this.heel[T] = Math.max(this.heel[T], (0.16 + 0.34 * this.ride.push) * this.feet.walk * (1 - 0.6 * who.flat) * fresh); }
    if (box) this.boxToes(v, box, lead, e); else if (spec) {
      this.heel[rear] = mix(this.heel[rear], spec.rearHeel === undefined ? this.heel[rear] : spec.rearHeel * (spec.tip === 'elbow' ? 1 /* chest to chest he is up on it */ : HEEL), peakF); this.heel[lead] = mix(this.heel[lead], (spec.leadHeel ?? 0) * 0.8, peakF);
      this.pivot[rear] += e * (spec.rearPivot ?? 0) * peakF; this.pivot[lead] -= e * (spec.leadPivot ?? 0) * peakF;
      if (kick) { const sup = 1 - limbSide; this.heel[sup] = mix(0.05, 0.3, smooth(-0.6, -0.1, tau) * (1 - smooth(0.1, 0.5, tau))); this.pivot[sup] = (sup ? -1 : 1) * (spec.support ?? 0) * smooth(-0.85, -0.12, tau) * (1 - smooth(0.25, 0.95, tau)); }
    }
    this.lame[0] = f.body.leftLeg; this.lame[1] = f.body.rightLeg;
    const checking = a.kind === ActionKind.CheckKick, checkW = checking ? smooth(-1, 6, v.t) * (1 - smooth(a.startup + a.active + a.recovery - 8, a.startup + a.active + a.recovery - 0.5, v.t)) : 0; if (checking) this.heel[rear] = Math.max(this.heel[rear], 0.42 * checkW);
    if (spec?.jump) { // a hop behind a punch or a kick: thrown up, and gravity does the rest; the blow lands as he comes down
      const up = 0.05 * k, u0 = Math.sqrt(2 * GRAV * spec.jump * k), at0 = Math.max(6, a.startup - (box ? 0.92 : 0.68) * Hop.flight(up, u0, 0.02 * k) * 60); if (v.t < 2) this.hop.clear(); if (v.t < at0 || v.t < at0 + 1.5 || this.hop.free) { this.hop.go(v.t, at0 - 6, at0, 0.03 * k, up, u0, dt); if (v.t > at0 && this.hop.y <= 0.02 * k && this.hop.v < 0) this.hop.free = false; } else this.hop.step(dt, 0.02 * k); }
    const airborne = spec?.jump && this.hop.free ? smooth(0.035 * k, 0.1 * k, this.hop.y) : 0;
    const sprawlW = a.kind === ActionKind.Sprawl ? smooth(0, a.startup + 1, v.t) * (1 - smooth(a.startup + a.active, a.startup + a.active + a.recovery, v.t)) : 0; this.sprawl = sprawlW; if (sprawlW > 0) { spot.fwdLead = mix(spot.fwdLead, -0.72 * k, sprawlW); spot.fwdRear = mix(spot.fwdRear, -0.88 * k, sprawlW); spot.side = mix(spot.side, 0.27 * k, sprawlW); spot.toeLead = mix(spot.toeLead, 0.1, sprawlW); spot.toeRear = mix(spot.toeRear, 0.1, sprawlW); this.heel[0] = mix(this.heel[0], 0.95, sprawlW); this.heel[1] = mix(this.heel[1], 0.95, sprawlW); }
    this.foe0 = opp; if (feat) this.featFeet(v, feat, lead, e, dt); const spinStep = spin && !kick && tau > -0.72 && tau < 0.5, flying = airborne > 0.02 && !(this.hop.v < 0 && this.hop.y < 0.12 * k) || !!feat && this.aloft;
    this.flying = flying; if (kick) this.stepIn(v, spec!, tau, 1 - limbSide, true, limbSide); const waits = kick && !spin && !spec!.jump && this.waits(limbSide, tau, plantAt(a.startup)); if (kick) { if (this.leftOfKick !== this.thrown) { this.leftOfKick = this.thrown; this.leftAt = 0; } if (!waits && tau <= -0.89) this.leftAt = B0.u; else if (!waits && this.leftAt < 0.15) this.leftAt = 0; if (waits) { { const first = !this.feet.f[limbSide].down; this.feet.quick(first ? limbSide : 1 - limbSide, Math.max(1.5, (plantAt(a.startup) - (first ? 0.2 : 0) - tau) * a.startup) / 60, dt); } this.leftAt = B0.u; this.heel[limbSide] = Math.max(this.heel[limbSide], 0.9 * smooth(-0.85, -0.45, tau)); } } const held = kick && !waits && tau > -0.89 && tau < (spec!.tip === 'knee' ? 0.2 : 0.42) ? limbSide : spinStep ? rear : checking && checkW > 0.02 && checkW < 1.1 && v.t < a.startup + a.active + a.recovery - 4 ? lead : -1;
    if (!feat) for (let i = 0; i < 2; i++) { const want = held === i || flying; if (want || this.feet.f[i].held) { const t = this.solver.pose.P[this.rig.id[i ? 'toeR' : 'toeL']]; vcopy(A, t); A[1] -= this.rig.rest[this.rig.id.toeL * 3 + 1]; this.feet.hold(i, want, want ? A : undefined, want ? this.feet.f[i].yaw + (this.feet.f[i].held ? 0 : i ? stood1 : stood0) /* off the canvas the way it stood there */ : undefined, this.solver.pose.W[this.rig.leg[i].end], dt, spec?.jump ? 0 : spec ? Math.min(0.36, (0.8 * (a.startup + a.active + a.recovery - v.t)) / 60) : 0); } }
    this.stay = box && !spec!.jump ? box.share + 0.06 + this.boxOver : spec && !kick && !spin && !spec.jump && !this.flying ? 0.63 + 0.05 * sd.commit : 0; if (!this.stay || U < 0.5) this.followed = false; else if (box ? B0.past >= 1 : U > 0.62) this.follow(v); if (this.stay && this.stepped && !box) this.heel[rear] = Math.max(this.heel[rear], 0.42 * smooth(0.2, 0.7, U) * letGo(B0, 0.2, 0.66));
    if (!spec) this.stepped = false; else if (box) { if (!spec.jump) this.boxFeet(v, box, lead, dt); } else if (!kick) this.stepIn(v, spec, tau, lead, false, limbSide);
    // hips thrown past the back foot drag it up after them, on its toes, before the leg runs out of length
    if (spec && !spin && !spec.jump && !this.feet.walking) for (let i = 0; i < 2; i++) {
      const q = this.feet.f[i], P = this.solver.pose.P, id = this.rig.id, h = P[id[i ? 'thighR' : 'thighL']]; if (!q.down || q.held || Math.hypot(h[0] - q.ankle[0], h[1] - q.ankle[1], h[2] - q.ankle[2]) < this.rig.legLen * 0.968) continue; vsub(A, P[0], q.ankle); A[1] = 0; const l = len(A); if (l < 0.3 * k) continue; let m = Math.min(0.32, l - 0.2 * k); if (this.stay) m = Math.min(m, (box && Math.hypot(v.vx, v.vz) > 0.6 ? 0.34 : 0.14) * k, (v.x - q.x) * Math.sin(v.yaw) + (v.z - q.z) * Math.cos(v.yaw) + (i === lead ? spot.fwdLead : spot.fwdRear) + 0.07 * k); if (m < 0.03) continue; m /= l; if (this.feet.step(i, A[0] * m, A[2] * m, box && Math.hypot(v.vx, v.vz) < 0.6 ? 0.22 : box ? 0.14 : this.stay ? 0.25 : 0.19) && box) { q.lift = Math.max(q.lift, 0.06 * k); q.crisp = 1; } // behind a punch only as far as he can stand on it afterwards
    }
    for (let i = 0; i < 2; i++) { if (this.joints.over[i] > 16 || this.pulled[i] > 0.2 * k /* nobody sinks to the canvas because a foot of his is still where he was */) this.feet.peel(i); this.pulled[i] = 0; }
    if (box) this.strode = false; else if (!striking) this.strode = this.feet.walking; else if (this.outrun(v, LEFT)) this.strode = true; this.feet.stays = a.kind === ActionKind.Sprawl || (striking && !kick && !this.strode && !(box && v.t > a.startup + 4 && v.vx * v.vx + v.vz * v.vz > 0.35 /* it is thrown: he walks on */)); this.feet.hits = striking || f.mode !== Mode.Standing /* tied up with another man nobody glides: one foot at a time */; this.feet.update(dt, v.x, v.z, v.yaw, v.vx, v.vz, f.yawV, spot, a.kind === ActionKind.Burst || a.kind === ActionKind.Shoot || a.kind === ActionKind.Stumble || a.kind === ActionKind.Sprawl ? 1 : a.kind === ActionKind.SwitchStance ? 0.7 : striking ? 0.4 : 0, heavy, this.lame, this.heel, !!feat || !!box && v.t < a.startup + 3 || held >= 0 || waits || flying || (striking && tau > -0.5 && tau < 0.25 && (kick || !this.strode || this.feet.f[0].down && this.feet.f[1].down /* a step that has begun is ended */ && !this.outrun(v))), this.relax, stepBeat(this.cadence, Math.round(v.tick)), v.tick);
    for (let i = 0; i < 2; i++) { const p = this.feet.f[i].held ? 0 : this.pivoted[i], q = this.pivot[i] = p + clampN(this.pivot[i] - p, -PIVOT, PIVOT); this.pivoted[i] = q; } // a foot turns on its ball, it is not turned back at a stroke when the next thing begins
    if (spin) { this.pivot[lead] += e * this.spinAt(spin, tau); const q = this.feet.f[lead]; q.heel = Math.max(q.heel, 0.45 * smooth(-0.6, -0.3, tau) * (1 - smooth(0.2, 0.5, tau))); }
    this.feet.glide = clampN(0.35 + 0.75 * st.bounce - 0.5 * who.flat, 0, 1); this.ride.step(dt, this.feet, spot, v.yaw, v.vx, v.vz, (f.mode === Mode.Standing ? 1 : 0) * (1 - this.relax) * (spec ? 0 : a.kind === ActionKind.None || a.kind === ActionKind.Burst ? 1 : 0.4) * (f.guard ? 0.7 : 1) * (0.4 + 0.6 * this.room), (1 - 0.45 * who.flat) * (1 - 0.35 * heavy), this.room); const Y = this.ride;
    for (let k = 0; k < 4; k++) { this.tipWas[k] = this.tipNow[k]; this.tipNow[k] = 0; } for (let k = 0; k < 2; k++) { this.hungWas[k] = this.hung[k]; this.hung[k] = 0; }
    for (let i = 0; i < 2; i++) { this.feet.place(i, this.pivot[i]); const q = this.feet.f[i]; this.bears[i] = ease(this.bears[i], q.held || held === i || flying ? 0 : 1, 14); }

    // ---------------------------------------------------------------- trunk
    const easy = this.relax, crouch = st.crouch * (1 - easy), d = g.d; let pelYaw = -(0.34 + 0.55 * st.bladed), pelPitch = 0.05 + 0.16 * crouch, chYaw = pelYaw * 0.72, chPitch = 0.1 + 0.26 * crouch + 0.09 * heavy, chRoll = 0; pelYaw += who.hips; chYaw += who.chest; chPitch += who.lean; pelPitch += 0.55 * who.lean; pelYaw *= 1 - 0.85 * easy; chYaw *= 1 - 0.85 * easy; chPitch *= 1 - 0.7 * easy; pelPitch *= 1 - 0.7 * easy; chPitch -= 0.05 * easy; pelPitch -= 0.02 * easy; /* nobody is about to hit him: he stands up straight, chest open */
    // shoulders and hips are never quite still; drawn from several slow beats so it does not loop visibly
    const n1 = I.turn * 14, n2 = drift(time * 0.8, 977 + this.roster);
    chYaw += I.turn; pelYaw += 0.45 * I.turn + I.hips; chRoll += I.roll; chPitch += I.pitch; pelPitch += 0.4 * I.pitch;
    if (f.mode === Mode.Walkout) { const half = 4 * easy * (1 - easy), back = Math.max(0, -this.into) * (1 - 0.6 * easy); chPitch += 0.17 * half + 0.05 * easy + 0.16 * back; pelPitch += 0.07 * half + 0.02 * easy + 0.05 * back; } // knees soft and the chest over them: between standing about and his stance he must not hang back on his heels
    const act = easy > 0.01 ? this.mood.act : null; if (act) { chYaw += act.turn * easy * E; chPitch += act.pitch * easy; pelPitch += act.pitch * 0.35 * easy; }
    chYaw *= 1 - 0.45 * this.guardW;
    const breathe = Math.sin(v.breath * 6.283), bAmp = 0.35 + 0.65 * this.hot; chPitch -= 0.032 * breathe * this.hot; pelPitch -= 0.008 * breathe * this.hot; // out of breath, the whole trunk works
    let hipH = this.rig.leg[0].a + this.rig.leg[0].b + this.rig.ankleH; hipH *= 0.95 + 0.035 * easy - 0.085 * crouch - 0.035 * st.stanceWidth - 0.012 * heavy; hipH -= who.low * k * (1 - easy);
    const walk = Math.max(...this.feet.f.map((q) => (q.down || q.held ? 0 : Math.sin(Math.PI * sat(q.t / q.dur)))));
    vset(g.pelvis, v.x, hipH + k * (0.02 * bounce * beat + Y.y - 0.018 * who.flat * this.landed() * this.feet.walk * Math.min(1, moving * 1.3) - 0.016 * walk * moving * (1 - this.feet.walk) - (spec?.dip ?? 0) * load * (1 + 0.4 * V[4]) - (spec?.drop ?? 0) * peakF) - I.sink, v.z); { const b = (who.back * (1 - easy) * (1 - this.goneIn(spec ? (spin || spec.tip === 'knee' ? 1 : 0.85) * smooth(0, spin ? 0.5 : 0.9, U) * letGo(B0, 0.25, 0.98) : 0, !!box, dt) /* they go in behind a blow */) - I.rock * (1 - easy) - Y.over) * k; g.pelvis[0] -= Math.sin(v.yaw) * b; g.pelvis[2] -= Math.cos(v.yaw) * b; }
    { // the body goes where its feet have gone: it is carried over by each step and rests between them, it does not glide ahead of legs that run after it
      const p = this.feet.f[0], q = this.feet.f[1], mid = (spot.fwdLead + spot.fwdRear) / 2, sn = Math.sin(v.yaw), cs = Math.cos(v.yaw), w = p.held || q.held || flying ? 0 : 1; this.carry += (w - this.carry) * (1 - Math.exp(-dt * 9)); const c = this.carry * mix(spec ? 0.55 : 0.8, spec || f.mode !== Mode.Standing ? 0.5 : 0.5 + 0.12 * this.room, this.feet.walk) * (1 - 0.5 * easy), ox = (p.x + q.x) / 2 - v.x - sn * mid, oz = (p.z + q.z) / 2 - v.z - cs * mid, l = Math.hypot(ox, oz), m = l > 1e-6 ? (0.13 * k * Math.tanh(l / (0.13 * k))) / l : 0;
      this.carried[0] = ease(this.carried[0], ox * m * c, 16); this.carried[1] = ease(this.carried[1], oz * m * c, 16); g.pelvis[0] += this.carried[0]; g.pelvis[2] += this.carried[1]; }
    { // walking, his weight goes from the one foot onto the other, and he leans a touch into where he is going, no more
      const F = this.feet, w = 0.075 * F.side * F.walk, a0 = F.f[0], b0 = F.f[1], on = (v.vx * Math.sin(v.yaw) + v.vz * Math.cos(v.yaw)) * F.walk; g.pelvis[0] += (a0.x - b0.x) * w; g.pelvis[2] += (a0.z - b0.z) * w; this.into = ease(this.into, clampN(on, -1, 1.8), 6); chPitch += 0.012 * this.into + Y.on; pelPitch += 0.004 * this.into + 0.4 * Y.on; pelYaw -= Y.hip; chYaw -= Y.chest; }
    if (act) g.pelvis[1] -= (act.dip + act.bounce * 0.012 * (1 + Math.sin(time * 13.5))) * k * easy;
    // weight over the working foot
    const wL = this.feet.f[lead], wR = this.feet.f[rear], wgt = f.weight * 0.16 + (0.04 + 0.03 * who.flat) * this.feet.shift * (lead ? -1 : 1) + I.sway + 0.12 * (this.lame[rear] - this.lame[lead]); const slow = box ? 0.6 : this.inFor > 0 ? 1.2 : 99; this.leans = clampN(wgt, this.leans - slow * dt, this.leans + 2 * slow * dt); g.pelvis[0] += (wL.x - wR.x) * this.leans; g.pelvis[2] += (wL.z - wR.z) * this.leans;
    qeuler(g.pelvisQ, v.yaw + E * pelYaw, pelPitch, -0.45 * Y.side); qeuler(g.chestQ, v.yaw + E * chYaw, chPitch, E * chRoll - Y.side);
    d[HUNCH] = 0.2 - 0.17 * easy + 0.14 * crouch + who.round * (1 - easy) * (1 - 0.7 * envC) + 0.12 * this.guardW + 0.03 * breathe * bAmp + 0.08 * heavy; for (let i = 0; i < 2; i++) { d[CLAV + i * 2] = 0.16 - 0.15 * easy + 0.08 * this.guardW; d[CLAV + i * 2 + 1] = (i === lead ? 0.08 : 0.05) * (1 - 1.2 * easy) + who.shrug[i === lead ? 0 : 1] * (1 - easy) * (1 - 0.6 * heavy) + (0.045 + 0.07 * this.hot) * breathe * bAmp + 0.1 * this.guardW - 0.05 * heavy + I.shrug[i === lead ? 0 : 1]; I.hand[i === lead ? 0 : 1][1] += Y.hands * k; I.hand[i === lead ? 0 : 1][2] += (i === lead ? 1 : -0.6) * Y.swing * k; }

    if (!feat && !spec?.jump) this.hop.step(dt, 0.02 * k); g.pelvis[1] += this.hop.y; if (!feat?.kick) this.kicker.ebb(dt); if (feat) this.featHips(v, feat, lead, e, opp); else if (Math.abs(this.wind) > 0.004) { this.wind *= Math.exp(-dt * 11); this.turnAll(this.wind, this.wind, this.wind); } else this.wind = 0; // broken off in the middle of a turn he comes round to his man the short way
    // heading of the strike: straight at the point it is going to
    let H = v.yaw; if (spec) { const hx = v.tx - v.x, hz = v.tz - v.z; if (hx * hx + hz * hz > 0.04) H = v.yaw + clampN(wrap(Math.atan2(hx, hz) - v.yaw), -0.5, 0.5) * smooth(-0.9, -0.3, tau) * (1 - smooth(0.4, 1, tau)); }
    qaxis(QH, 0, 1, 0, H);
    if (!box && this.fl.rest(dt)) { this.boxW *= Math.exp(-dt * 12); this.boxPose(v.yaw, E, pelYaw, chYaw, pelPitch, chPitch, chRoll); }
    if (box) this.boxTrunk(v, box, H, E, pelYaw, chYaw, pelPitch, chPitch, chRoll, limbSide, over, opp); else if (spec && clip) {
      const free = !!spec.free, m = lead === 1, spinYaw = this.spinAt(spin, tau);
      if (spin) { qaxis(Q1, 0, 1, 0, e * spinYaw); qmul(g.pelvisQ, Q1, g.pelvisQ); qmul(g.chestQ, Q1, g.chestQ); }
      const ex = (o: Quat, key: 'pq' | 'cq', add: readonly number[] | undefined, extraYaw: number, peak: number, env: number): void => {
        clip.quat(Q1, key, tc, m); const y = add ? add[0] + (spin ? 0 : 0.07 * V[0]) : 0, p = add ? add[1] + 0.05 * V[1] : 0, r = add ? add[2] + 0.05 * V[2] : 0; qeuler(Q2, e * (y * peak + extraYaw), p * peak, e * r * peak); qmul(Q1, Q2, Q1); if (free) { qeuler(Q2, 0, p * peak, e * r * peak); qmul(o, o, Q2); return; } qmul(Q1, QH, Q1); qslerp(o, o, Q1, env);
      };
      const sgn = rearLimb ? 1 : -1; ex(g.pelvisQ, 'pq', spec.pel, sgn * (over * (spec.over ?? 0) * 1.4 - load * (spec.load ?? 0) * (0.5 + 0.2 * V[3])), peakH, env); ex(g.chestQ, 'cq', spec.chest, sgn * (over * (spec.over ?? 0) * 2.2 - load * (spec.load ?? 0) * (1 + 0.35 * V[3])), peakC, envC);
      if (free) vset(A, 0, 0, 0); else clip.vec(A, 'pelvis', tc, m); if (free) vset(B, 0, 0, 0); else clip.vec(B, 'pelvis', -1, m); g.pelvis[1] += clampN(A[1] - B[1], -0.09, 0.05) * this.rig.legLen * env * (kick ? 0.6 : 1);
      if (kick && !spin) { const sf = this.feet.f[1 - limbSide], w = smooth(0.04, 0.7, U) * letGo(B0, 0.22, 0.95) * 0.82 * (1 - airborne); g.pelvis[0] += clampN(sf.x - g.pelvis[0], -0.4, 0.4) * w; g.pelvis[2] += clampN(sf.z - g.pelvis[2], -0.4, 0.4) * w; const go = (spec.tip === 'knee' ? 0.09 : spec.tip === 'shin' ? 0.15 : 0.1) * k * windUp(U, 0.35, 2) * letGo(B0, 0.12, 0.72) * (1 - airborne); g.pelvis[0] += Math.sin(H) * go; g.pelvis[2] += Math.cos(H) * go; } // all his weight goes onto the standing leg first, and then through it into the other man: a kick without hips is a leg that is held out
      else if (kick) { const sf = this.feet.f[1 - limbSide], w = env * 0.55 * (1 - airborne); g.pelvis[0] += clampN(sf.x - g.pelvis[0], -0.3, 0.3) * w; g.pelvis[2] += clampN(sf.z - g.pelvis[2], -0.3, 0.3) * w; if (spec.tip === 'shin') { const drive = 0.13 * k * peak; g.pelvis[0] += Math.sin(H) * drive; g.pelvis[2] += Math.cos(H) * drive; } } // the hips go through the target, the leg follows them
    }
    if (over > 0 && !kick && !spin && sd.commit > 0.3) { // nothing was there to stop him: trunk and head go on down after the hand, over the front knee, and he has to run after them
      const w = over * sat((sd.commit - 0.25) / 0.3); g.pelvis[1] -= 0.06 * w * k; g.pelvis[0] += Math.sin(H) * 0.1 * w * k; g.pelvis[2] += Math.cos(H) * 0.1 * w * k; vset(E3, Math.cos(H), 0, -Math.sin(H)); vmul(C, E3, 0.5 * w); qexp(Q1, C); qmul(g.chestQ, Q1, g.chestQ); vmul(C, E3, 0.24 * w); qexp(Q1, C); qmul(g.pelvisQ, Q1, g.pelvisQ); d[HUNCH] += 0.15 * w; }
    this.chain.step(g.pelvis, g.pelvisQ, g.chestQ, this.flowNow(v, spec, feat, limbSide)); // out of one blow into the next (chainflow.ts)
    if (a.kind === ActionKind.Shoot || this.shot > 0) { const w = this.shot || smooth(0, a.startup, v.t); g.pelvis[1] -= 0.3 * k * w; g.pelvis[0] -= Math.sin(v.yaw) * 0.15 * k * w; g.pelvis[2] -= Math.cos(v.yaw) * 0.15 * k * w; /* he drops under the hands with his back flat and his hips behind him, he does not squat */ qeuler(Q1, v.yaw, 0.95, 0); qslerp(g.chestQ, g.chestQ, Q1, w); qeuler(Q1, v.yaw, 0.62, 0); qslerp(g.pelvisQ, g.pelvisQ, Q1, w); }
    if (a.kind === ActionKind.Stumble) { // legs gone: they buckle in turn, the trunk trails the way he is thrown, the hands forget the guard
      const T = Math.max(8, a.recovery), w = smooth(0, 5, v.t) * (1 - smooth(T * 0.7, T, v.t)), dip = Math.abs(Math.sin(v.t * 0.31 + this.seed)), sx = Math.sin(v.yaw + a.dir), sz = Math.cos(v.yaw + a.dir); g.pelvis[1] -= (0.07 + 0.09 * dip) * w * k; g.pelvis[0] -= sx * 0.07 * w; g.pelvis[2] -= sz * 0.07 * w; d[HUNCH] += 0.12 * w;
      vset(E3, sz, 0, -sx); vmul(E3, E3, 0.3 * w); qexp(Q1, E3); qmul(g.chestQ, Q1, g.chestQ); qaxis(Q1, 0, 1, 0, 0.16 * w * Math.sin(v.t * 0.23)); qmul(g.chestQ, Q1, g.chestQ); this.loosen = w;
    } else this.loosen *= Math.exp(-dt * 7);
    if (f.guardOut > 0) this.loosen = Math.max(this.loosen, 0.9 * smooth(0, 14, f.guardOut)); // his guard is beaten open: the arms hang until he has them back
    if (sprawlW > 0) { const back = 0.34 * sprawlW; g.pelvis[0] -= Math.sin(v.yaw) * back * k; g.pelvis[2] -= Math.cos(v.yaw) * back * k; g.pelvis[1] = mix(g.pelvis[1], 0.43 * k, sprawlW); qeuler(Q1, v.yaw, 1.12, 0); qslerp(g.chestQ, g.chestQ, Q1, sprawlW); qeuler(Q1, v.yaw, 0.82, 0); qslerp(g.pelvisQ, g.pelvisQ, Q1, sprawlW); }
    if (checking) this.kicker.brace(v, lead, checkW);
    if (f.crumpleT > 0 || (a.kind === ActionKind.Stunned && a.dir < 0)) { const w = a.kind === ActionKind.Stunned ? smooth(0, 9, v.t) * (1 - smooth(a.recovery * 0.6, a.recovery, v.t)) : 0; d[HUNCH] += 0.35 * w; g.pelvis[1] -= 0.09 * w * k; qeuler(Q1, v.yaw + E * chYaw, 0.75, 0); qslerp(g.chestQ, g.chestQ, Q1, w); }
    if (this.stunW > 0.01) { // hurt: one knee gives and is caught, then the other; hips and shoulders go different ways and the head comes after them
      const w = this.stunW, s1 = drift(time * 3.4, 31 + this.roster), s2 = drift(time * 2.3, 57 + this.roster), s3 = drift(time * 1.9, 83 + this.roster), cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), gives = smooth(0.15, 0.85, Math.abs(s1)); g.pelvis[1] -= (0.025 + 0.065 * gives) * w * k; g.pelvis[0] += (0.105 * s2 * cy + 0.06 * s3 * sy) * w; g.pelvis[2] += (-0.105 * s2 * sy + 0.06 * s3 * cy) * w; const q = s1 > 0 ? lead : rear; vmad(this.shock.knee[q].v, this.shock.knee[q].v, vset(A, -cy * (lead ? -1 : 1), 0, sy * (lead ? -1 : 1)), 0.5 * w * gives); /* he sways, he does not bend: what folds a man is a blow to the body (shock.ts) */
      vset(E3, -sy * s2 + 0.8 * cy * s3, 0, -cy * s2 - 0.8 * sy * s3); vmul(E3, E3, 0.13 * w); qexp(Q1, E3); qmul(g.chestQ, Q1, g.chestQ); }

    // ---------------------------------------------------------------- blow reactions (closed form of react.t)
    this.keepLegs(held);

    // ---------------------------------------------------------------- head: exactly where the sim hurts it
    qeuler(g.headQ, v.yaw + E * chYaw * 0.18, 0.15 + who.chin * (1 - easy) + 0.06 * this.guardW + 0.03 * n1, 0); const tuck = spec && !kick && !spin ? 0.16 * Math.min(1, peakC) : 0;
    if (spin && Math.abs(tau) < 0.9) { const y = this.spinAt(spin, tau), lag = clampN(y, -7, 7); qaxis(Q1, 0, 1, 0, e * (lag < -Math.PI ? y : y * 0.9)); qmul(g.headQ, Q1, g.headQ); }
    this.lookAt(oppPos, v, spin !== 0 && Math.abs(tau) < 0.55 ? 0 : 1); if (feat || this.wind) { qaxis(Q1, 0, 1, 0, feat ? this.actHead : this.wind); qmul(g.headQ, Q1, g.headQ); }
    if (tuck > 0) { vset(E3, 1, 0, 0); qrot(E3, g.headQ, E3); qaxis(Q1, E3[0], E3[1], E3[2], tuck); qmul(g.headQ, Q1, g.headQ); }
    if (easy > 0.01) { const st2 = this.mood.stare; qeuler(Q1, v.yaw + 0.2 * n2 * (1 - st2), 0.06 + (act ? act.nod + act.pitch * 0.5 : 0) + 0.05 * st2, 0); qslerp(g.headQ, g.headQ, Q1, easy * (act ? 0.85 : 0.6) * (1 - 0.7 * this.mood.stare)); }
    if (this.mood.nod || this.mood.glance) { qaxis(Q1, 0, 1, 0, this.mood.glance); qmul(g.headQ, Q1, g.headQ); vset(E3, 1, 0, 0); qrot(E3, g.headQ, E3); qaxis(Q1, E3[0], E3[1], E3[2], this.mood.nod); qmul(g.headQ, Q1, g.headQ); }
    const nh = neutralHeadY(this.def), nf = neutralHeadForward(this.def), sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), bob = k * 0.017 * bounce * beat + k * Y.head + (0.006 + 0.004 * this.hot) * breathe * bAmp - 0.35 * I.sink;
    const ni = nf + (0.004 * this.into + Y.ahead) * k, al = Y.aside * k; vset(D, v.x + sy * (ni + v.hz) - cy * (v.hx - al), nh + v.hy + bob + this.hop.y, v.z + cy * (ni + v.hz) + sy * (v.hx - al));
    { const w = this.quiet * (1 - this.relax), side = clampN((0.3 * I.sway * E + 0.22 * I.roll * E) * k, -0.035, 0.035) * w, on = clampN(0.3 * I.sway + 0.35 * I.pitch + 0.75 * I.rock, -0.04, 0.04) * k * w; D[0] += cy * side + sy * on; D[2] += cy * on - sy * side; } // the head rides on the sway while nobody is hitting at it
    if (box) { S.trunk(g); this.headCentre(A, S.pose); vlerp(D, D, A, 0.36 * this.boxW); }
    if (!feat) this.placeHead(D, (this.wind ? 0.35 : 1) * (1 - 0.8 * sprawlW) * (spin ? 1 - 0.75 * env : kick ? 1 - 0.35 * env : 1) * (1 - easy), spec && !kick ? 0.8 * (this.rig.legLen + this.rig.ankleH) : 0);
    this.reactTrunk(v, true); this.reactHead(true); this.keepLegs(held); // on top of where he holds himself, so that nothing tries to correct it

    // ---------------------------------------------------------------- limbs
    this.turned = spin ? e * this.spinAt(spin, tau) : feat ? this.actTurn : this.wind; this.guardHands(v, E, lead, breathe * bAmp, n1, n2, heavy); this.coverUp(0); this.coverUp(1);
    if (this.mood.touch > 0) { const q = lead, w = this.mood.touch; vlerp(g.pos[q], g.pos[q], this.touchAt, w); g.d[CURL + q] = mix(g.d[CURL + q], 1, w); g.d[lo(q) + L_QW] *= 1 - w; }
    if (spec && !kick) { const o = 1 - limbSide, w = smooth(0, 0.35, U) * letGo(B0, 0.35, 0.95); vset(A, (o ? -1 : 1) * 0.082 * k, -0.075 * k, 0.115 * k); qrot(A, QG, A); vadd(A, A, HC); vlerp(g.pos[o], g.pos[o], A, w * mix(0.6, 0.95, who.held[o === lead ? 0 : 1]) * (1 - 0.35 * heavy)); vcopy(this.cheek, HC); vset(B, (o ? -1 : 1) * 0.3, -1, 0.05); qrot(B, QG, B); vlerp(g.pole[o], g.pole[o], B, w * 0.8); d[CLAV + limbSide * 2 + 1] += (spec.palm === 'up' ? 0.1 : 0.24) * peakC; d[CLAV + limbSide * 2] += 0.1 * peakC; }
    if (kick && !spin) { const o = 1 - limbSide, q = o ? -1 : 1, w = smooth(0.05, 0.5, U) * letGo(B0, 0.3, 0.95); vset(A, q * 0.05 * k, -0.15 * k, 0.27 * k); qrot(A, QG, A); vadd(A, A, HC); vlerp(g.pos[o], g.pos[o], A, w * 0.9); vset(B, q * 0.35, -1, 0); qrot(B, QG, B); vlerp(g.pole[o], g.pole[o], B, w * 0.9); } // the other hand stays between his face and the counter
    if (a.kind === ActionKind.Parry) this.parry(v, lead);
    if (kick && spec?.armSwing) { // the arm on the kicking side is thrown down and back past the hip: that is what the hips turn against
      const s = limbSide, q = s ? -1 : 1, m = spec.armSwing[0] / 0.4, w = spin ? peak : smooth(0.05, 0.8, U) * letGo(B0, 0.2, 0.85); qrot(A, g.chestQ, vset(A, 0, 0, 1)); qaxis(Q1, 0, 1, 0, Math.atan2(A[0], A[2])); vset(A, q * (0.14 + 0.16 * m) * k, (-0.3 - 0.16 * m) * k, (0.12 - 0.26 * m) * k); qrot(A, Q1, A); vadd(A, A, S.pose.P[this.rig.arm[s].root]);
      vset(B, q * 0.16 * k, -0.34 * k, 0.24 * k); qrot(B, Q1, B); vadd(B, B, S.pose.P[this.rig.arm[s].root]); for (let i = 0; i < 3; i++) g.pos[s][i] = arc(g.pos[s][i], B[i], A[i], w); vset(B, q * (0.4 + 0.4 * w), -1 + 0.6 * w, -0.35 - 0.3 * w); qrot(B, Q1, B); vlerp(g.pole[s], g.pole[s], B, smooth(0, 0.3, w)); /* the elbow stays under the shoulder all the way down: the arm swings, it does not wing out */ d[CLAV + s * 2] = mix(d[CLAV + s * 2], -0.05, w); d[CLAV + s * 2 + 1] = mix(d[CLAV + s * 2 + 1], -0.16, w); /* and the shoulder goes down with it */ d[lo(s) + L_QW] *= 1 - w * 0.8; }
    if (this.loosen > 0.01) for (let i = 0; i < 2; i++) { const sd = i ? -1 : 1, sh = S.pose.P[this.rig.arm[i].root]; vset(A, sd * (0.34 + 0.08 * Math.sin(v.t * 0.27 + i * 2)) * k, (-0.3 + 0.1 * Math.sin(v.t * 0.33 + i * 3)) * k, 0.2 * k); qrot(A, QG, A); vadd(A, A, sh); vlerp(g.pos[i], g.pos[i], A, 0.75 * this.loosen); d[CURL + i] = mix(d[CURL + i], 0.35, this.loosen); d[lo(i) + L_QW] *= 1 - this.loosen; }
    if (sprawlW > 0) for (let i = 0; i < 2; i++) { const sd = i ? -1 : 1; vset(A, sd * 0.2 * k, 0, 0.36 * k); qaxis(Q1, 0, 1, 0, v.yaw); qrot(A, Q1, A); vset(A, v.x + A[0], 0.14 * k, v.z + A[2]); vlerp(g.pos[i], g.pos[i], A, sprawlW); d[CURL + i] = mix(d[CURL + i], 0.25, sprawlW); d[lo(i) + L_QW] *= 1 - sprawlW; } // hands meet the canvas, or a man's shoulders
    if (a.kind === ActionKind.TieUp || a.kind === ActionKind.Shoot) this.reachOut(v, oppPos);
    this.legGoals(v, held, spinStep ? e * this.spinAt(spin, tau) : 0, airborne);
    if (checking) this.check(v, lead, checkW);
    for (let i = 0; i < 2; i++) S.plant[i] = held !== i && !flying && this.feet.f[i].down;
    for (let i = 0; i < 2; i++) vcopy(this.sat[i], S.pose.P[this.rig.arm[i].root]);
    if (feat) this.featLimbs(v, feat, lead, e, opp); else if (spec && clip && (!spin || !kick)) this.blow(v, spec, clip, limbSide, kick, tc, at, lead === 1, opp);
    else if (spec && clip) this.strike(v, spec, clip, tau, limbSide, kick, env, over, lead === 1, opp, e);
    else if (striking && !spec && this.pairStrike(v, opp)) this.weaponError = 0; // punching down at a man on the canvas
    else { S.trunk(g); S.limbs(g, opp); this.weaponError = 0; }
    if (held >= 0) this.wasHeld = held;
  }
  /** What runs on from one strike into the next. */ private readonly chain = new ChainFlow();
  private flowNow(v: FView, spec: StrikeSpec | undefined, feat: Feat | undefined, side: number): Link {
    const f = v.s, a = f.action, F = LINK, d = STRIKES[a.strike], on = !!(spec || feat); F.heading = v.yaw; F.x = v.x; F.z = v.z; F.blow = on ? f.stats.thrown : 0; F.S = Math.max(1, a.startup); F.past = v.t - F.S; F.u = sat(v.t / F.S);
    F.whole = !!feat; F.turns = !on || d.spinning ? 0 : side ? 1 : -1; const b = f.bufferT > 0 && f.offbeat === 0 ? f.buffer & STRIKE_BUTTONS : 0; const n = LIMB_BUTTON.findIndex((x) => (x & b) !== 0); F.next = !!spec && d.limb <= Limb.RearHand && n >= 0 && ((n ^ d.limb) & 1) === 1 /* the same side again has to be wound up again */ && goesOn(a.seq, n) && a.resolved > HitResult.Miss && a.resolved !== HitResult.Slipped; return F;
  }
  /** Spin angle over the strike: all the way round by the end. */
  private spinAt(spin: number, tau: number): number { if (!spin || tau < -1) return 0; const full = -2 * Math.PI; return tau < 0 ? spin * smooth(-1.05, 0.05, tau) : mix(spin, full, smooth(-0.05, 0.62, tau)) - (tau > 0.999 ? full : 0); }

  /** Things that happen to a held man as well as a free one: blows and breath. Acts on this.g between mixing and solving. */
  dressPair(v: FView, bodyAmp: number): void {
    const f = v.s, g = this.g, b = Math.sin(v.breath * 6.283), hot = Math.max(1 - f.stamina, f.body.wind); g.d[HUNCH] += 0.035 * b * (0.35 + hot) * bodyAmp; for (let i = 0; i < 2; i++) g.d[CLAV + i * 2 + 1] += 0.05 * b * (0.3 + hot);
    this.reactTrunk(v, false); this.reactHead();
    this.relax = 0;
  }
  /** A blow thrown while tied up or on the floor: cock the limb, drive it to the target point, take it back to its grip. */
  pairStrike(v: FView, opp: CapsuleSet | undefined): boolean {
    const a = v.s.action, sp = a.kind === ActionKind.Strike ? PAIR_SPECS[a.strike as StrikeId] ?? SPECS[a.strike as StrikeId] : undefined; if (!sp) return false;
    const sd = STRIKES[a.strike], kick = sd.limb >= Limb.LeadLeg, rearLimb = sd.limb === Limb.RearHand || sd.limb === Limb.RearLeg, lead = v.s.stance === 0 ? 0 : 1, s = rearLimb ? 1 - lead : lead, e = s ? -1 : 1, limb = kick ? FL + s : HL + s, g = this.g, S = this.solver, P = S.pose, k = this.rig.k, l = kick ? this.rig.leg[s] : this.rig.arm[s];
    const tau = v.t < a.startup ? -1 + v.t / a.startup : v.t < a.startup + a.active ? 0 : sat((v.t - a.startup - a.active) / Math.max(1, a.recovery)), go = sat((tau + 0.52) / 0.52), c = (tau < 0 ? go * go * (1.4 - 0.4 * go) : 1) * (1 - smooth(0.02, 0.5, tau)) /* still getting faster when it lands */, turn = smooth(-0.7, 0.04, tau) * (1 - smooth(0.06, 0.6, tau)), cock = smooth(-1, -0.55, tau) * (1 - smooth(0.2, 0.9, tau)), T = this.tgt; vset(T, v.tx, v.ty, v.tz);
    this.stooped = smooth(-1, -0.02, tau) * (1 - smooth(0.06, 1, tau)); vsub(D, T, P.P[l.root]); D[1] = 0; if (norm(D) < 0.05) { vset(D, 0, 0, 1); qrot(D, g.chestQ, D); D[1] = 0; norm(D); } qaxis(QH, 0, 1, 0, Math.atan2(D[0], D[2]));
    // the shoulders wind and unwind behind it
    vset(E3, 0, 1, 0); qrot(E3, g.chestQ, E3); const tw = e * ((sp.chest ? 1.3 * sp.chest[0] : 0.2) * turn - 0.4 * cock * (1 - turn)) * (kick ? -0.4 : 1); qaxis(Q1, E3[0], E3[1], E3[2], -tw); qmul(g.chestQ, Q1, g.chestQ); S.trunk(g);
    const root = P.P[l.root]; if (kick) { vset(A, e * 0.1, -0.35, -0.1); qrot(A, QH, A); vadd(A, A, root); vset(B, e * 0.3, 0.2, 1); qrot(B, QH, B); } else { vset(A, e * 0.2 * k, sd.arcUp > 0.3 ? -0.3 * k : -0.04 * k, 0.1 * k); qrot(A, g.chestQ, A); vadd(A, A, root); vset(B, e * (sp.pole ? sp.pole[0] : 0.75), sp.pole ? sp.pole[1] : -0.45, sp.pole ? sp.pole[2] : -0.5); qrot(B, g.chestQ, B); norm(B); } // chambered in front of the shoulder, elbow down and back: taken up past the ear the shoulder goes through its blind spot and the arm flips on the way down
    vlerp(g.pos[limb], g.pos[limb], A, cock); vlerp(g.pole[limb], g.pole[limb], B, cock); norm(g.pole[limb]); if (!kick) { g.d[CURL + s] = mix(g.d[CURL + s], 1, cock); g.d[THUMB + s] = mix(g.d[THUMB + s], 1, cock); g.d[lo(s) + L_QW] *= 1 - 0.7 * cock; }
    if (opp && v.s.mode === Mode.Standing) { // the man on the canvas is drawn on his back or curled up, the simulation knows only a point: hit what is there and can be reached, the head first
      const q = opp.by, reach = (l.a + l.b) * 1.12; let best = 9; vcopy(C, T); for (const [c2, more] of [[sd.zone === Zone.Body ? q.belly : q.head, 0], [sd.zone === Zone.Body ? q.chest : q.shoulders, 0.12], [q.chest, 0.2]] as const) { vlerp(A, c2.a, c2.b, 0.5); vsub(B, A, root); const d = norm(B) - c2.r, cost = more + Math.max(0, d - reach) * 4; if (cost < best) { best = cost; vmad(C, root, B, d); } } vcopy(T, C);
    } else { const rad = sd.zone === Zone.Head ? 0.085 : sd.zone === Zone.Body ? 0.12 : 0.075; vsub(N3, T, root); norm(N3); vmad(T, T, N3, -rad * k); }
    this.steer(T, v); if (c > 0.001) this.aim(sp, s, kick, limb, T, c, undefined, false); else { S.trunk(g); S.limbs(g, opp); } return true;
  }

  /** 0..1: arms swinging free of the guard; hips thrown back in a sprawl. */ private loosen = 0; private sprawl = 0;
  private stepped = false; /** 0..1 on his way down to a man who lies there: hips take the whole blow for that */ private stooped = 0;
  /** How this throw differs from the last one like it: five numbers -1..1 drawn from how many he has thrown, so both players see the same. */ private readonly vary = [0, 0, 0, 0, 0]; private thrown = -1;
  private redraw(n: number, strike: number): void { if (n === this.thrown) return; this.thrown = n; for (let i = 0; i < 5; i++) { const x = Math.sin(n * 91.7 + strike * 17.3 + i * 43.1 + this.seed) * 43758.5453; this.vary[i] = (x - Math.floor(x)) * 2 - 1; } }
  /** How far his hips are from what he hits when an arm lands on it, along the canvas; and how far they still have to go. */
  private ahead(v: FView): number {
    const a = v.s.action, sp = SPECS[a.strike as StrikeId], sd = STRIKES[a.strike]; if (!sp || this.box || sd.limb > Limb.RearHand || sp.spin || sp.jump) return 0; const R = this.rig, l = R.arm[0], joint = sp.tip === 'elbow', rise = Math.abs(v.ty - R.height * 0.81), L = (joint ? l.a : l.a + l.b) + 0.05 * R.k + (sd.zone === Zone.Head ? 0.085 : 0.12) * R.k, P = this.solver.pose.P[0];
    return Math.hypot(v.tx - P[0], v.tz - P[2]) - Math.sqrt(Math.max(0.05, L * L - rise * rise)) - (joint ? 0.12 : 0.25) * R.k;
  }
  /** The throw whose target has been found on the drawn man; and when the hand of this throw leaves (0..1 of the time there is). */ private aimed = -1; private left = 1; private leftOf = -1;
  /** A hand leaves late, while the body is already under way. But it is no quicker than hands are: the further it has to go, the sooner it leaves. */
  private leave(usual: number, end: number, way: number, b: Beat): number {
    if (this.leftOf !== this.thrown) { this.leftOf = this.thrown; this.left = usual; } if (b.past > -2) return this.left;
    const far = Math.max(0, way - 0.75 * Math.max(0, this.live.push.far)); this.left = Math.max(0.05, Math.min(this.left, 1 - (end * far * 60) / (HAND * b.S))); return this.left;
  }
  /** Out of range, a man steps in behind the blow: the lead foot with a punch, the standing foot with a kick. Once per strike, before the hips commit. */
  /** Of a kick: which one it is, and how far it was on its way when its foot left the canvas. */ private leftOfKick = -1; private leftAt = 0;
  /** One leg carries him. The foot that is going to kick stays where it is until the one he will stand on is down; one that was in the air already comes down first if there is time for it. */
  private waits(s: number, tau: number, plant: number): boolean { const f = this.feet.f[s], o = this.feet.f[1 - s]; return !f.held && tau > -1 && (!o.down && !o.held && tau < plant + 0.18 || !f.down && o.down && tau < plant - 0.1); }
  /** How far on its way the kicking leg is, 0..1, counted from when it left the canvas. */
  private away(u: number): number { return this.leftAt > 0 ? sat((u - this.leftAt) / (1 - this.leftAt)) : u; }
  /** Over which share of its way it goes from where it stood onto the road of the kick: five ticks at least. One that had to wait for the other foot (out of a punch) has no time for a swing back first, it comes the short way. */
  private offIn(): number { return this.leftAt > 0.3 ? clampN(5 / ((1 - this.leftAt) * this.B.S), 0.28, 1) : 0.28; }
  private stepIn(v: FView, sp: StrikeSpec, tau: number, foot: number, kick: boolean, s: number): void {
    if (tau < -0.9) { this.stepped = false; return; } if (this.stepped || tau > -0.35 || (sp.spin && (kick || tau > -0.75)) || sp.jump) return; const R = this.rig, l = kick ? R.leg[s] : R.arm[s], dx = v.tx - v.x, dz = v.tz - v.z, far = Math.hypot(dx, dz), sd = STRIKES[v.s.action.strike], rise = Math.abs(v.ty - (kick ? R.legLen + R.ankleH : R.height * 0.81));
    // how far the limb carries across the canvas from the hips, with the turn of the hips or shoulders behind it
    const joint = sp.tip === 'knee' || sp.tip === 'elbow', L = (joint ? l.a : l.a + l.b) + (joint ? 0.045 : kick ? 0.12 : 0.07) * R.k + (sd.zone === Zone.Head ? 0.085 : sd.zone === Zone.Body ? 0.12 : 0.075) * R.k, carry = Math.sqrt(Math.max(0.05, L * L - rise * rise)) * (sp.tip === 'shin' || sp.tip === 'ball' || sp.tip === 'heel' ? 0.86 /* no leg that pushes is straight, and the man behind it leans back */ : 1) + (kick ? 0.06 : 0.16) * R.k, f = this.feet.f[foot], behind = kick ? (dx * (v.tx - f.x) + dz * (v.tz - f.z)) / Math.max(0.05, far) - carry - 0.17 * R.k : 0, need = Math.max(far - carry - (joint ? 0.08 : 0), behind); /* a kick stands on its other leg, so that foot has to come up under the hips */ const out = sp.tip === 'shin' && foot === this.spot.lead; // a rear round kick begins with a step out and in: that is what brings the hips through
    if ((need < 0.03 && !out) || far < 0.3) return;
    const under = ((f.x - v.x) * dx + (f.z - v.z) * dz) / far; // where he kicks at nobody the foot he stands on still goes no further than his hips can follow
    const o = this.feet.f[1 - foot], apart = ((f.x - o.x) * dx + (f.z - o.z) * dz) / far, m = Math.min(kick ? Math.min(0.48, Math.max(0.05, 0.5 * R.k - under)) : Math.min(0.34 * R.k, Math.max(0.05, 1.02 * R.legLen - apart)) /* a man who stands long already has less of a step left: he does not do the splits for a jab */, Math.max((need + 0.03) * (kick ? 1 : 1.45), out ? 0.15 * R.k : 0)), wide = out ? (foot ? -1 : 1) * 0.09 * R.k : 0, dur = Math.max(kick ? 0.1 : 0.07, (((sp.spin ? -0.45 : kick ? plantAt(v.s.action.startup) : -0.1) - tau) * v.s.action.startup) / 60); // a spin turns on that foot, so it has to be down first
    this.stepped = this.feet.step(foot, (dx / far) * m + (dz / far) * wide, (dz / far) * m - (dx / far) * wide, dur); // while the other one is in the air it has to wait for its turn
  }

  /** A man who punches: how far along from his back foot to his front foot his hips may go, 0 when he does not. */ private stay = 0; private followed = false;
  /**
   * Balance. The weight goes towards the front leg behind a punch, about six parts in ten of it, and never past the knee: what is still
   * missing has to be stepped, or the punch falls short. A man who leans after it is falling, and looks it.
   */
  private overFeet(): void {
    const P = this.g.pelvis, F = this.feet.f, at = (i: number, o: Vec): Vec => { const f = F[i], going = !f.down && !Number.isNaN(f.gx), w = going ? smooth(0.1, 1, f.t / f.dur) : 0; return vset(o, going ? mix(f.x, f.gx, 0.5 + 0.5 * w) : f.x, 0, going ? mix(f.z, f.gz, 0.5 + 0.5 * w) : f.z); };
    const l = this.spot.lead; at(l, FA); at(1 - l, FB); vsub(FA, FA, FB); const w = norm(FA); if (w < 0.15) return; const s = (P[0] - FB[0]) * FA[0] + (P[2] - FB[2]) * FA[2], over = s - this.stay * w; if (over > 0) { P[0] -= FA[0] * over; P[2] -= FA[2] * over; }
  }
  /** The back foot is brought up under him by as much as the front one went: nobody stays in a split. */
  private follow(v: FView): void {
    const F = this.feet.f, S = this.spot, l = S.lead, a = F[l], b = F[1 - l]; if (this.followed || this.feet.walking || !a.down && (a.t < a.dur * 0.55 || Number.isNaN(a.gx)) || !b.down || b.held) return;
    const dx = (a.down ? a.x : a.gx) - b.x, dz = (a.down ? a.z : a.gz) - b.z, w = Math.hypot(dx, dz), more = w - Math.hypot(S.fwdLead - S.fwdRear, 2 * S.side), sn = Math.sin(v.yaw), cs = Math.cos(v.yaw);
    // no further than where it stands once the punch is over: the front foot comes back to him if he himself did not go with it
    const home = (v.x - b.x) * sn + (v.z - b.z) * cs + S.fwdRear + 0.05 * this.rig.k, m = Math.min(more * 0.85, home); if (m < 0.04) return; this.followed = true; this.feet.step(1 - l, (dx / w) * m, (dz / w) * m, 0.27);
  }

  /** How much of him each foot carries, 0..1. It comes and goes over some ticks, as weight does. */ private readonly bears = [1, 1]; /** how far it is tipped for each of them, back and out: last tick, and so far in this one */ private readonly tipWas = [0, 0, 0, 0]; private readonly tipNow = [0, 0, 0, 0]; /** how far his hips have been brought back over the one leg he stands on: last tick, in this one */ private readonly hungWas = [0, 0]; private readonly hung = [0, 0];
  /**
   * A thigh goes back some 25 degrees and out some 50 from the pelvis. A hip that is carried further past its standing foot tips the pelvis
   * after it: forward over the thigh behind him, down towards the leg he stands wide on. The back makes up for it.
   */
  private overHips(): void {
    const g = this.g, id = this.rig.id, r = this.rig.rest, late = (x: number): number => (x <= -0.14 ? 0 : x >= 0.14 ? x : ((x + 0.14) * (x + 0.14)) / 0.56); // begins softly before the end of the range
    // on one leg, with the other foot held off the canvas by the other man's: his hips go no further past that leg than it can follow
    for (let i = 0; i < 2; i++) { const f = this.feet.f[i], o = this.feet.f[1 - i], miss = this.joints.over[i] - 6; if (miss <= 0 || !f.down || o.down || o.held || this.flying) continue; const x = f.ankle[0] - g.pelvis[0], z = f.ankle[2] - g.pelvis[2], l = Math.hypot(x, z), more = Math.max(0, Math.min(0.16 * this.rig.k, miss * 0.007, l * 0.5, this.hungWas[i] + 0.02) - this.hung[i]) /* this is asked a dozen times a tick: all of them together, and it grows as he leans, or his hips jump half a metre and back */, m = more / Math.max(0.01, l); this.hung[i] += more; g.pelvis[0] += x * m; g.pelvis[2] += z * m; }
    for (let i = 0; i < 2; i++) {
      const off = 0.8 * (1 - this.bears[i]); const a = this.feet.f[i].ankle, e = i ? -1 : 1; vset(A, r[id[i ? 'thighR' : 'thighL'] * 3], 0, 0); qrot(A, g.pelvisQ, A); vadd(A, A, g.pelvis); vsub(A, a, A); qrotInv(A, g.pelvisQ, A); const l = norm(A), free = l < 0.2 || A[1] > -0.2 || off > 0.79;
      const knee = Math.acos(clampN(l / this.rig.legLen, 0, 1)), back = free ? 0 : late(Math.atan2(-A[2], -A[1]) - knee - 0.42 - off), out = free ? 0 : late(Math.asin(clampN(A[0] * e, -1, 1)) - 0.86 - off); for (let q = 0; q < 2; q++) { const k = i * 2 + q, was = this.tipWas[k], a = clampN(Math.max(0, q ? out : back), Math.max(0, was - 0.03 - this.tipNow[k]), Math.max(0, was + 0.03 - this.tipNow[k])); if (a <= 0) continue; this.tipNow[k] += a; if (q) qaxis(Q1, 0, 0, 1, a * e); else qaxis(Q1, 1, 0, 0, a); qmul(g.pelvisQ, g.pelvisQ, Q1); } // a pelvis is heavy: two degrees a tick, coming and going
    }
  }
  /** How far each standing foot, left too far from him, has pulled his hips down in the last tick, metres. */ private readonly pulled = [0, 0];
  /** Pelvis low enough for both planted legs, high enough not to fold them. */
  private keepLegs(held: number): void {
    if (this.flying) return; if (this.stay > 0) this.overFeet(); const g = this.g, id = this.rig.id, r = this.rig.rest; let max = 9; this.overHips();
    for (let i = 0; i < 2; i++) {
      if (i === held || this.feat && this.feet.f[i].held) continue; const f = this.feet.f[i]; vset(A, r[id[i ? 'thighR' : 'thighL'] * 3], 0, 0); qrot(A, g.pelvisQ, A);
      const dx = g.pelvis[0] + A[0] - f.ankle[0], dz = g.pelvis[2] + A[2] - f.ankle[2], L = this.rig.legLen * 0.992, h = Math.sqrt(Math.max(0.04, L * L - dx * dx - dz * dz)), top = f.ankle[1] + h - A[1]; max = Math.min(max, top); if (f.down) this.pulled[i] = Math.max(this.pulled[i], g.pelvis[1] - top);
    }
    const least = this.rig.legLen * 0.72 + this.rig.ankleH; if (g.pelvis[1] > max) g.pelvis[1] = Math.max(max, Math.min(g.pelvis[1], least));
  }

  // ---------------------------------------------------------------------------------------- a punch, all of him (punch.ts)
  private box: Punch | undefined; private readonly fl = new Flow(); private readonly fo = new Float64Array(FT.N); /** how much hips and chest are the punch's */ private boxW = 0; private readonly own = [0, 0];
  /** Where his hips will be when it lands, on the canvas, and the way he hits. */ private readonly boxAt = v3(); /** his shoulder then, and what he hits as his chest sees it from there */ private readonly boxSh = v3(); private readonly boxHit = v3(); private readonly boxQ = v3(); private readonly boxWay = v3(); private readonly boxWas = v3(); private boxFar = 0; private boxAside = 0; private boxRise = 0; /** he sits up behind it, radians: his weight goes over his front knee and his shoulders stay where the arm needs them */ private boxUp = 0; private boxOver = 0; /** nobody is near enough: he throws it as far as an arm goes and does not run after it */ private boxOut = false; /** where the other man is, for the simulation */ readonly foeAt = v3();
  private boxShort(T: Vec, l: { a: number; b: number }, s: number): void { const m = chord(l.a, l.b + this.fistLen(s) * 0.97, Math.max(12, this.box!.bend - 26)); vsub(A2, T, this.boxSh); const d = len(A2); if (d > m) vmad(T, this.boxSh, A2, m / d); } private trod = -1; /** a long step in pulls the back foot along as soon as the front one stands: by how much of it */ private boxDrag = 0;
  private boxToes(v: FView, p: Punch, lead: number, e: number): void {
    const a = v.s.action, S0 = a.startup, w = Math.min(1, (a.active + a.recovery) / (p.home + 1)), was = [this.heel[0], this.heel[1]]; read(KA, p.heel, v.t, S0, w); const on = smooth(0, 3, v.t) * (1 - smooth(S0 + 0.85 * p.home, S0 + p.home + 5, v.t)); this.heel[lead] = mix(was[lead], KA[0], on); this.heel[1 - lead] = mix(was[1 - lead], KA[1], on);
    read(KA, p.foot, v.t, S0, w); const way = STRIKES[a.strike].limb === Limb.RearHand ? e : -e; this.pivot[lead] = (way * KA[0] * Math.PI) / 180; this.pivot[1 - lead] = (way * KA[1] * Math.PI) / 180;
  }
  /** The front foot goes to where his weight will be on it, and is down before the hand is there. Whoever is on the move ends the step he is in first. */
  private boxFeet(v: FView, p: Punch, lead: number, dt: number): void {
    const a = v.s.action, F = this.feet, f = F.f[lead], b = F.f[1 - lead], k = this.rig.k; let left = a.startup - p.step[2] - v.t; if (left < 4 && Math.hypot(v.vx, v.vz) > 0.6) left = a.startup + 2.5 - v.t; /* on the march the other foot was in the air until now: better late than not at all */ if (v.t < 1.5) { this.trod = -1; this.stepped = false; this.boxDrag = 0; } if ((this.boxRise > 0.04 && this.pulled[1 - lead] > 0.03 * k || p.share >= 0.63 && SPECS[a.strike as StrikeId]!.tip === 'elbow' && this.pulled[1 - lead] > 0.005 * k) && this.boxDrag >= 0 && v.t > 0.35 * a.startup) this.boxDrag = Math.max(this.boxDrag, 0.2); /* he cannot come up to a taller man while his back foot holds him down */ if (this.boxDrag > 0.1 && f.down && b.down && (v.t > a.startup - p.step[2] - 1 || this.boxRise > 0.04) && v.t < a.startup + 1) { const m = Math.min(0.24, 0.85 * this.boxDrag - 0.02); if (F.step(1 - lead, Math.sin(this.boxH) * m * k, Math.cos(this.boxH) * m * k, 0.15)) { this.boxDrag = -1; this.followed = true; } } if (this.trod === this.thrown || v.t < 1.5 || left < 4 || f.held) return;
    if (!b.down && !b.held) { F.quick(1 - lead, 2.5 / 60, dt); if (b.t < b.dur * 0.8) return; }
    const sn = Math.sin(this.boxH), cs = Math.cos(this.boxH), at = (q: { x: number; z: number }): number => q.x * sn + q.z * cs, B = at(b), S = this.spot;
    if (at(f) - B < 0.62 * (S.fwdLead - S.fwdRear) && b.down && v.vx * sn + v.vz * cs < -0.15) { // he is on his way back and the other foot is still under him: that is the one that has to go, or he has nothing to push from
      const t = Math.max(0.1, Math.min(left, 0.6 * a.startup) / 60); F.spot(1 - lead, v.x + v.vx * t * 0.6, v.z + v.vz * t * 0.6, v.yaw, S, OF); const x = OF[0] - b.x, z = OF[2] - b.z; if (F.step(1 - lead, x, z, t)) { b.lift = Math.max(b.lift, 0.04 * k); b.crisp = 1; this.trod = this.thrown; } return; }
    const goal = B + (at({ x: this.boxAt[0], z: this.boxAt[2] }) - B) / p.share, room = v.tx * sn + v.tz * cs - 0.3 * k, on = v.vx * sn + v.vz * cs, march = smooth(0.35, 0.9, on); this.carries(v, Math.max(0, a.startup - v.t) / 60, F3); const next = at(v) + F3[0] * sn + F3[2] * cs + on * 0.16 + S.fwdLead; /* who keeps walking needs the foot where he will be a moment later */ let m = Math.min(mix(goal, Math.max(goal, next), march), room) - at(f);
    m = clampN(m, p.step[0] * k, Math.min((p.step[1] + 0.22 * march) * k, 1.04 * this.rig.legLen - (at(f) - B), 0.05 + (3.2 * left) / 60 /* a foot is no hand */)); if (m < 0.045 * k && !(p.step[0] > 0)) { if (f.down) this.trod = this.thrown; return; } m = Math.max(m, 0.03 * k);
    if (F.step(lead, sn * m, cs * m, left / 60)) { this.trod = this.thrown; this.stepped = true; if (this.boxDrag >= 0) this.boxDrag = m / k - 0.12; f.lift = Math.max(f.lift, 0.045 * k); f.crisp = 1; }
  }
  private boxH = 0; private inFor = 0; /** share of the way between his feet that he is off the middle: it comes back no faster than legs bring it */ private leans = 0;
  /** Hips that have gone in behind a punch come out of it no faster than legs bring them. */
  private goneIn(x: number, box: boolean, dt: number): number { this.inFor = Math.max(box ? x : 0, this.inFor - 3.3 * dt); return Math.max(x, this.inFor); }
  /** Hips and chest from the numbers of the punch, on top of how he stands. */
  private boxPose(H: number, E: number, pel: number, chest: number, pelOn: number, chOn: number, chR: number): void {
    const g = this.g, o = this.fo, k = this.rig.k, w = this.boxW, sn = Math.sin(H), cs = Math.cos(H), set = (q: Quat, yaw: number, on: number, right: number): void => { qaxis(Q2, 0, 1, 0, H + E * yaw); vset(E3, cs * on + sn * right, 0, -sn * on + cs * right); qexp(Q1, E3); qmul(Q2, Q1, Q2); qslerp(q, q, Q2, w); };
    set(g.pelvisQ, pel + o[FT.Pel], pelOn + o[FT.PelOn], E * o[FT.PelR]); set(g.chestQ, chest + o[FT.Chest], chOn + o[FT.ChOn], E * (chR + o[FT.ChR]));
    g.pelvis[0] += sn * o[FT.Go] + cs * (o[FT.Off] + E * o[FT.Side] * k); g.pelvis[2] += cs * o[FT.Go] - sn * (o[FT.Off] + E * o[FT.Side] * k); g.pelvis[1] += o[FT.Up] * k;
  }
  private boxTrunk(v: FView, p: Punch, H: number, E: number, pel: number, chest: number, pelOn: number, chOn: number, chR: number, s: number, over: number, opp: CapsuleSet | undefined): void {
    const a = v.s.action, S0 = a.startup, t = v.t, g = this.g, S = this.solver, R = this.rig, k = R.k, l = R.arm[s], sd = STRIKES[a.strike], joint = SPECS[a.strike as StrikeId]!.tip === 'elbow', fl = this.fl, o = this.fo; this.own[0] = pel; this.own[1] = chest; this.boxH = H; if (fl.begin(p, this.thrown, t, S0, a.active + a.recovery, 1 + 0.07 * this.vary[0])) { this.boxFar = this.boxAside = this.boxRise = this.boxUp = 0; this.boxLack.fill(0); this.boxHand = s; } else { vsub(C, this.boxGot, this.boxMeant); vlerp(this.boxLack, this.boxLack, C, 0.6); }
    if (t <= S0 + 0.5) { // where his hips have to be for it to land with the elbow bent as it should be
      const dt = Math.max(0, S0 - t) / 60, x = g.pelvis[0], z = g.pelvis[2], w = this.boxW, full = p.go.find((q) => q[0] === 0)![1]; this.stood0.copy(g); this.carries(v, dt, C); this.boxOut = Math.hypot(this.foeAt[0] - v.x - C[0], this.foeAt[2] - v.z - C[2]) > sd.maxRange * rangeScale(this.def, false) + 0.1 && !(this.course && t >= lockTick(S0)); g.pelvis[0] += C[0]; g.pelvis[2] += C[2]; this.boxW = 1; fl.at(o, S0, this.own, 0, 0, 0, this.boxRise, this.boxUp); this.boxPose(H, E, pel, chest, pelOn, chOn, chR); const Q = vset(this.actT, v.tx, v.ty, v.tz); vcopy(g.pos[s], Q); S.trunk(g); const root = S.pose.P[l.root], rad = sd.zone === Zone.Head ? 0.085 : 0.12;
      vsub(N3, Q, root); norm(N3); vmad(Q, Q, N3, -rad * k); if (opp && this.course) this.landOn(Q, N3, sd.zone, a.resolved, opp); vsub(D, Q, root); const sn = Math.sin(H), cs = Math.cos(H), on = D[0] * sn + D[2] * cs, off = D[0] * cs - D[2] * sn, G = this.live.ground.off, late = clampN(-0.8 * (G[0] * sn + G[2] * cs), 0, 0.2) /* he set off late and is not going to be all the way there */, fade = Math.exp(-dt * 60 / LACKS) /* most of what is lacking at the start he has made up by then */, lacks = Math.max(late, clampN(-fade * (this.boxLack[0] * sn + this.boxLack[2] * cs), 0, 0.2)), need = (bend: number): number => { const L = joint ? l.a + 0.035 : chord(l.a, l.b + this.fistLen(s) * 0.97, bend); return on + lacks - Math.sqrt(Math.max(0.01, L * L - D[1] * D[1] - off * off * 0.8)); }, F = this.feet.f, at = (q: { down: boolean; x: number; z: number; gx: number; gz: number }): number => (q.down || Number.isNaN(q.gx) ? q.x * sn + q.z * cs : q.gx * sn + q.gz * cs), B = at(F[1 - this.spot.lead]), A1_ = at(F[this.spot.lead]), now = g.pelvis[0] * sn + g.pelvis[2] * cs;
      // as far as the blow needs him; but his weight goes over in any case, and what is too much then the elbow keeps, as long as there is room for it
      { // a shoulder that is too far below what it hits, or above it: the legs and the back see to that, not the arm
        const y = D[1] / k + this.boxRise, up = sd.zone !== Zone.Head ? -0.1 : sd.arcUp > 0.2 ? 0.3 : joint || sd.arcUp < -0.2 ? 0.06 : sd.arcSide > 0.2 ? 0.14 : 0.26, down = sd.zone !== Zone.Head ? -0.42 : sd.arcUp > 0.2 ? -0.05 : -0.14, r = clampN(y > up ? 0.75 * (y - up) : y < down ? 0.75 * (y - down) : 0, -0.14, SPECS[a.strike as StrikeId]!.jump ? 0.1 : 0.23); this.boxRise += (r - this.boxRise) * (t < 2 ? 1 : 0.3); }
      const most = need(joint ? 0 : Math.min(118, p.bend + p.keeps)), want = Math.min(B + p.share * (A1_ - B) - now, 0.16 * k); if (late > 0.05 || this.boxUp < 0) this.boxUp += (-Math.min(0.24, 2.2 * Math.max(0, late - 0.05)) - this.boxUp) * (t < 2 ? 1 : 0.35); /* his legs are behind: he bends after it */ else if (p.share > 0.6) this.boxUp = clampN(this.boxUp + ((want - most) / (0.55 * k)) * (t < 2 ? 1 : 0.35), 0, 0.21);
      const m = clampN(Math.max(need(p.bend), Math.min(want, most)), -0.12, this.boxOut ? 0.1 : 0.5) / full, q = t < 2 ? 1 : 0.5; this.boxFar += (m - this.boxFar) * q; this.boxAside = 0;
      vmad(this.boxSh, root, vset(E3, sn, 0, cs), this.boxFar * full); vmad(this.boxSh, this.boxSh, this.boxLack, fade); if (this.boxOut) this.boxShort(Q, l, s); vcopy(this.boxQ, Q); vsub(this.boxHit, Q, this.boxSh); qrotInv(this.boxHit, S.pose.W[R.id.upper], this.boxHit); { // the feet have not got far enough for that: then he leans after it, as far as a man does
        const w = Math.max(0.3 * k, A1_ - B), over = (now + this.boxFar * full - B) / w - p.share - 0.06; this.boxOver = clampN(over, 0, 0.17); }
      vset(this.boxAt, g.pelvis[0] + sn * this.boxFar * full, 0, g.pelvis[2] + cs * this.boxFar * full); g.copy(this.stood0); g.pelvis[0] = x; g.pelvis[2] = z; this.boxW = w; }
    this.boxW += ((t < S0 + p.home ? 1 : 0) - this.boxW) * 0.3; fl.at(o, t, this.own, this.boxFar, this.boxAside, over, this.boxRise, this.boxUp); fl.is(o); this.boxPose(H, E, pel, chest, pelOn, chOn, chR); this.stood0.copy(g); S.trunk(g); vcopy(this.boxMeant, S.pose.P[l.root]); g.copy(this.stood0);
  }
  /** Where the shoulder behind the punch was meant to be in this tick, where it was in the end, and how far that is off: feet, legs and the other man have their say after the plan, and the arm has to know. */ private readonly boxMeant = v3(); private readonly boxGot = v3(); private readonly boxLack = v3(); private boxHand = 0;
  /** From the wrist to what lands. */ private fistLen(s: number): number { const R = this.rig; vmad(A2, R.knuckle[s], R.fingerDir[s], 0.03); return len(A2); }
  /** How far the simulation is going to carry him until it lands (move.ts): he steps in as far as it is useful. */
  private carries(v: FView, left: number, o: Vec): void { const d = STRIKES[v.s.action.strike], dx = v.tx - v.x, dz = v.tz - v.z, far = Math.hypot(dx, dz) || 1, want = d.bestRange * 0.97 * rangeScale(this.def, false) - neutralHeadForward(this.def), sp = Math.max(v.vx * dx + v.vz * dz, 0) / far, more = clampN(Math.max(sp * left, (d.step / STRIKES[v.s.action.strike].startup) * 60 * 0.75 * Math.max(0, left - 0.03)), 0, Math.max(0, far - want)); vset(o, v.vx * left, 0, v.vz * left); const has = (o[0] * dx + o[2] * dz) / far; if (more > has) { o[0] += (dx / far) * (more - has); o[2] += (dz / far) * (more - has); } }
  /** The hand is brought to where it is thrown from, as the chest sees it: from then on the chest carries it. */
  private boxCock(p: Punch, s: number, root: number, u: number): void { const c = p.cock, P = this.solver.pose, L = this.rig.armLen, g = this.g; vset(E3, (s ? -1 : 1) * c[0] * L, c[1] * L, c[2] * L); qrot(E3, P.W[this.rig.id.upper], E3); vadd(E3, E3, P.P[root]); vlerp(g.pos[s], g.pos[s], E3, c[3] * smooth(0, 0.42, u)); }
  /** A blow that comes round: the arm is a hook on a turning chest. The hand stays where it is, seen from there, and opens onto the target as the chest brings it round. */
  private boxRound(o: Vec, p: Punch, from: Vec, T: Vec, s: number, root: number, b: Beat): void {
    const P = this.solver.pose, W = P.W[this.rig.id.upper], r = p.round!, sd = s ? -1 : 1, k = this.rig.k, V = this.vary, q = windUp(b.u, r[3], 2); vsub(E3, from, P.P[root]); qrotInv(E3, W, E3); vcopy(F3, this.boxHit); vset(A2, F3[0] + sd * (r[0] + 0.03 * V[1]) * k, F3[1] + (r[1] + 0.03 * V[2]) * k, F3[2] + r[2] * k); for (let i = 0; i < 3; i++) o[i] = arc(E3[i], A2[i], F3[i], q);
    qrot(o, W, vcopy(E3, o)); vadd(o, o, P.P[root]); qrot(F3, W, vcopy(E3, F3)); vadd(F3, F3, P.P[root]); if (b.past < -0.01) vsub(F3, T, this.boxQ); else vsub(F3, T, F3); vmad(o, o, F3, q); // what is still wrong about where he thought he would be
  }
  /** When a straight hand leaves, 0..1 of the time there is: so that it is as fast as it should be when it lands, and has been getting faster all the way. */
  private boxLeaves(p: Punch, T: Vec, from: Vec, b: Beat): number {
    if (p.round) return p.round[3]; if (this.leftOf !== this.thrown) { this.leftOf = this.thrown; this.left = 0.5; } if (b.past > -2) return this.left; const c = Math.max(0.2, dist(T, from) - 0.06 * this.rig.k); const l = this.rig.arm[0], far = dist(T, this.boxSh) / (l.a + l.b + this.fistLen(0)); this.left = clampN(1 - (2 * c * 60) / (p.fast * mix(1, 0.9, smooth(0.9, 1, far)) /* at the end of his reach the elbow is nearly open: it slows down */ * b.S), 0.15, 0.72); return this.left;
  }

  // ---------------------------------------------------------------------------------------- the whole body (feats.ts)
  private feat: Feat | undefined; /** nothing of him touches the canvas */ private aloft = false; private readonly hop = new Hop(); /** What is left of a turn that was broken off, radians. */ private wind = 0; private actTurn = 0; private actHead = 0; private actSlow = 1; private land = 0;
  /** Which time off the canvas each foot is in, and from where. */ private readonly fly = [{ id: -1, x: 0, y: 0, z: 0, yaw: 0 }, { id: -1, x: 0, y: 0, z: 0, yaw: 0 }]; private readonly airW = [0, 0]; private readonly shift = v3(); private readonly actT = v3();
  /** His feet: where they stand they stand, whatever the stick does; the rest of the time they are on a road of their own to a place that is worked out from where he will be. */
  private featFeet(v: FView, feat: Feat, lead: number, e: number, dt: number): void { if (feat.kick) { this.aloft = this.kicker.feet(v, feat.kick, STRIKES[v.s.action.strike].limb === Limb.RearLeg ? 1 - lead : lead, dt, this.foe0); this.actTurn = this.actHead = 0; return; }
    const a = v.s.action, S0 = a.startup, t = v.t, F = this.feet, k = this.rig.k, slow = this.actSlow = Math.min(1, (a.active + a.recovery) / 31), J = feat.jump, at = J ? when(J.at, S0, slow) : 0, o = this.spot; if (this.actOf !== this.thrown || t < this.lastAct) { this.fly[0].id = this.fly[1].id = -1; this.shift.fill(0); this.hop.clear(); } this.actOf = this.thrown; this.lastAct = t;
    if (J) { this.land = at + Hop.flight(0.1 * k, J.v, 0.03 * k) * 60; if (t < at || this.hop.free || t <= at + 1.5) { this.hop.go(t, Math.max(1, at - 7), at, J.dip * k, 0.1 * k, J.v, dt); if (t > at && this.hop.y <= 0.03 * k && this.hop.v < 0) this.hop.free = false; } else this.hop.step(dt, 0.03 * k); } else this.hop.step(dt, 0);
    if (feat.foot) read(KA, feat.foot, t, S0, slow); else KA.fill(0); const turn = [KA[0], KA[1]]; if (feat.heel) { read(KA, feat.heel, t, S0, slow); this.heel[lead] = KA[0]; this.heel[1 - lead] = KA[1]; }
    for (let i = 0; i < 2; i++) {
      const f = F.f[i], isLead = i === lead, way = -e * feat.way, list = isLead ? feat.lead : feat.rear, q = this.fly[i]; this.airW[i] = 0; let on = 0, off = 0, n = -1; for (let j = 0; j < list.length; j++) { const l = list[j], a0 = when(l.off, S0, slow), b0 = J && l.air ? this.land + l.on : when(l.on, S0, slow); if (t >= a0 && t < b0) { n = j; off = a0; on = b0; } }
      const yk = (turnBy: number): number => v.yaw + (isLead ? o.toeLead : o.toeRear) * (o.lead ? -1 : 1) + way * turnBy;
      if (n < 0) { if (q.id >= 0) { F.put(i); q.id = -1; } if (f.down && feat.way) f.yaw += clampN(wrap(yk(turn[isLead ? 0 : 1]) - f.yaw), -0.42, 0.42); continue; }
      if (q.id !== n) { q.id = n; q.x = f.x; q.y = f.y; q.z = f.z; q.yaw = f.yaw; } const l = list[n], u = sat((t - off) / Math.max(1, on - off)), s = u * u * (3 - 2 * u), left = (on - t) / 60, x = v.x + v.vx * Math.min(left, 0.3), z = v.z + v.vz * Math.min(left, 0.3), sn = Math.sin(v.yaw), cs = Math.cos(v.yaw), own = i ? -1 : 1; let px: number, pz: number;
      if (l.to === 'home') { F.spot(i, x, z, v.yaw, o, OF); px = OF[0]; pz = OF[2]; } else if ('spot' in l.to) { const side = own * (o.side * 0.5 + l.to.spot[0] * k), fw = l.to.spot[1] * k; px = x + sn * fw + cs * side; pz = z + cs * fw - sn * side; }
      else { const c = F.f[1 - i]; F.spot(i, 0, 0, v.yaw + way * l.to.round, o, OF); px = OF[0]; pz = OF[2]; F.spot(1 - i, 0, 0, v.yaw + way * l.to.round, o, OF); px = c.x + (px - OF[0]) * l.to.r; pz = c.z + (pz - OF[2]) * l.to.r; }
      let gx = mix(q.x, px, s), gz = mix(q.z, pz, s);
      if (feat.way && !isLead) { // round the foot he turns on, not across it
        const c = F.f[1 - i], a0 = Math.atan2(q.x - c.x, q.z - c.z), r0 = Math.hypot(q.x - c.x, q.z - c.z), r1 = Math.hypot(px - c.x, pz - c.z); let da = Math.atan2(px - c.x, pz - c.z) - a0; da -= 2 * Math.PI * Math.round(da / (2 * Math.PI)); if (da * way < -0.6) da += 2 * Math.PI * way; const r = mix(r0, r1, s) * (1 - 0.18 * Math.sin(Math.PI * u)), an = a0 + da * s; gx = c.x + Math.sin(an) * r; gz = c.z + Math.cos(an) * r; }
      const was = f.yaw, yaw = feat.way ? was + clampN(wrap(yk(turn[isLead ? 0 : 1]) - was), -0.5, 0.5) : q.yaw + wrap(yk(0) - q.yaw) * s; F.carry(i, gx, mix(q.y, 0, s) + (l.lift ?? 0.05) * k * Math.sin(Math.PI * u) ** 2 * (l.air ? 1.5 : 1), gz, yaw, dt);
      if (l.air) this.airW[i] = smooth(0, Math.min(7, 0.4 * (on - off)), t - off) * (1 - smooth(on - 8, on - 0.5, t));
    }
    this.aloft = !F.f[0].down && !F.f[1].down && !!J && t >= at;
  }
  private actOf = -1; private lastAct = 0; private foe0: CapsuleSet | undefined;
  /** Kicks and knees (kick.ts) and what they need of him. */ private readonly kicker = ((f: FighterAnim) => new Kicker({ get rig() { return f.rig; }, get solver() { return f.solver; }, get g() { return f.g; }, get feet() { return f.feet; }, get spot() { return f.spot; }, get heel() { return f.heel; }, get vary() { return f.vary; }, get tgt() { return f.tgt; }, get kneeKick() { return f.kneeKick; }, redraw: (v) => f.redraw(v.s.stats.thrown, v.s.action.strike), head: (o, v) => { const n = neutralHeadForward(f.def) + v.hz, sy = Math.sin(v.yaw), cy = Math.cos(v.yaw); vset(o, v.x + sy * n - cy * v.hx, neutralHeadY(f.def) + v.hy, v.z + cy * n + sy * v.hx); }, headAt: (o) => f.headCentre(o, f.solver.pose), course: () => f.course, landOn: (T, d, z, r, o) => f.landOn(T, d, z, r, o), passBy: (T, d, z, o, c) => f.passBy(T, d, z, o, c), steer: (T, v) => f.steer(T, v), kickFoot: (tip, s, w) => { if (w > 0) f.kickFoot({ tip } as StrikeSpec, s, FL + s, w); }, tip: (o, tip, s, at) => { f.shinAt = at; f.tip(o, { tip } as StrikeSpec, s); } }))(this);
  private turnAll(pel: number, chest: number, _head: number): void { const g = this.g; qaxis(Q1, 0, 1, 0, pel); qmul(g.pelvisQ, Q1, g.pelvisQ); qaxis(Q1, 0, 1, 0, chest); qmul(g.chestQ, Q1, g.chestQ); }
  /** Hips and trunk at tick `t`, put on top of how he stands. */
  private actPose(v: FView, feat: Feat, t: number, lead: number, e: number): void {
    const g = this.g, a = v.s.action, S0 = a.startup, w = this.actSlow, k = this.rig.k, way = -e * feat.way, one = (K: Feat['pel']): number => (K ? read(KA, K, t, S0, w)[0] : 0), H = this.actH, sn = Math.sin(H), cs = Math.cos(H), rearLimb = STRIKES[a.strike].limb === Limb.RearHand || STRIKES[a.strike].limb === Limb.RearLeg, hit = rearLimb ? e : -e;
    const pel = way * one(feat.pel), chest = way * one(feat.chest); this.actTurn = chest; this.actHead = way * one(feat.head); this.actPel = pel;
    { // whoever does it, and however he likes to stand: by the time he goes he is in one and the same position for it
      const c = smooth(0, 0.5 * S0, t) * (1 - smooth(S0 + 7, S0 + 20, t)); if (c > 0) { qeuler(Q2, H - e * 0.56, 0.1, 0); qslerp(g.pelvisQ, g.pelvisQ, Q2, c); qeuler(Q2, H - e * 0.4, 0.2, 0); qslerp(g.chestQ, g.chestQ, Q2, c); g.d[HUNCH] *= 1 - 0.6 * c; } }
    if (feat.hips) { const h = read(KA, feat.hips, t, S0, w), f = this.feet.f[lead], over = h[2] * (f.held ? 0.5 : 1); g.pelvis[1] += h[0] * k; g.pelvis[0] += (f.x - g.pelvis[0]) * over + sn * h[1] * k; g.pelvis[2] += (f.z - g.pelvis[2]) * over + cs * h[1] * k; }
    if (feat.bend) { const b = read(KA, feat.bend, t, S0, w), tilt = (q: Quat, pitch: number, twist: number, turn: number): void => { qaxis(Q2, 0, 1, 0, turn + hit * twist); qmul(q, Q2, q); const y = H + turn; qaxis(Q2, Math.cos(y), 0, -Math.sin(y), pitch); qmul(q, Q2, q); }; const c2 = b[2], c3 = b[3]; tilt(g.pelvisQ, b[0], b[1], pel); tilt(g.chestQ, c2, c3, chest); } else this.turnAll(pel, chest, 0);
    if (feat.away) { const b = read(KA, feat.away, t, S0, w); qaxis(Q2, cs, 0, -sn, -b[0]); qmul(g.pelvisQ, Q2, g.pelvisQ); qaxis(Q2, cs, 0, -sn, -b[1]); qmul(g.chestQ, Q2, g.chestQ); }
  }
  private readonly wrote = v3(); private actH = 0; private actPel = 0; private readonly stood0 = new Goals();
  /** Where a limb of the feat wants its end at tick `t`: out, up, forward from its joint as the turning hips or chest see it, and the way the knee or elbow points. */
  private actLimb(o: Vec, pole: Vec, K: NonNullable<Feat['legL']>, v: FView, t: number, i: number, arm: boolean): number {
    const q = read(KB, K, t, v.s.action.startup, this.actSlow), sd = i ? -1 : 1, l = arm ? this.rig.armLen : this.rig.legLen, P = this.solver.pose, c = arm ? 1 : 0; vset(o, sd * q[0] * l, q[1] * l, q[2] * l); vset(pole, sd * q[3 + c], q[4 + c], q[5 + c]);
    if (arm) { qrot(o, this.g.chestQ, o); qrot(pole, this.g.chestQ, pole); } else { qaxis(Q1, 0, 1, 0, this.actH + this.actPel); qrot(o, Q1, o); qrot(pole, Q1, pole); } norm(pole); vadd(o, o, P.P[arm ? this.rig.arm[i].root : this.rig.leg[i].root]); return arm ? q[3] : 1;
  }
  private featHips(v: FView, feat: Feat, lead: number, e: number, opp: CapsuleSet | undefined): void { if (feat.kick) { this.kicker.hips(v, opp, this.lastDt); return; }
    const g = this.g, S = this.solver, P = S.pose, R = this.rig, k = R.k, a = v.s.action, sp = SPECS[a.strike as StrikeId]!, sd = STRIKES[a.strike], t = v.t, S0 = a.startup, rearLimb = sd.limb === Limb.RearHand || sd.limb === Limb.RearLeg, s = rearLimb ? 1 - lead : lead, kick = sd.limb >= Limb.LeadLeg, l = kick ? R.leg[s] : R.arm[s], joint = sp.tip === 'knee' || sp.tip === 'elbow', J = feat.jump;
    { const hx = v.tx - v.x, hz = v.tz - v.z; this.actH = v.yaw + (hx * hx + hz * hz > 0.04 ? clampN(wrap(Math.atan2(hx, hz) - v.yaw), -0.5, 0.5) * smooth(0, 0.5 * S0, t) * (1 - smooth(S0 + 6, S0 + 18, t)) : 0); }
    const stopped = a.resolved > 0 && a.resolved !== HitResult.Slipped;
    if (t <= S0 + (stopped ? 0.5 : 3)) { // how far the hips have to bring him so that it reaches: seen for the tick in which it lands
      this.stood0.copy(g); const y = this.hop.y, dt = Math.max(0, S0 - t) / 60, T = vset(this.actT, v.tx, v.ty, v.tz); g.pelvis[0] += v.vx * dt; g.pelvis[2] += v.vz * dt; if (J && t < S0) { const s1 = (S0 - when(J.at, S0, this.actSlow)) / 60; g.pelvis[1] += 0.1 * k + J.v * s1 - (GRAV / 2) * s1 * s1 - y; } this.actPose(v, feat, Math.max(t, S0), lead, e); S.trunk(g); if (kick) P.fk(l.root);
      const root = P.P[l.root], rad = sd.zone === Zone.Head ? 0.085 : sd.zone === Zone.Body ? 0.12 : 0.075; vsub(N3, T, root); norm(N3); vmad(T, T, N3, -rad * k); if (opp) { if (this.course) this.landOn(T, N3, sd.zone, a.resolved, opp); else this.passBy(T, N3, sd.zone, opp, (kick && !joint ? 0.12 : 0.07) * k); } this.steer(T, v); vcopy(this.tgt, T);
      vsub(D, T, root); const L = joint ? l.a + (kick ? 0.05 : 0.035) * k : kick ? (l.a + l.b) * 0.975 + 0.05 * k : chord(l.a, l.b + this.fistLen(s) * 0.97, 34) /* with something left in the elbow: a straight arm has stopped */, flat = Math.hypot(D[0], D[2]), rise = J ? 0 /* gravity decides */ : clampN(D[1] - (kick ? 0.72 : 0.62) * L, 0, 0.2) /* up onto his toes for a tall man */, need = Math.sqrt(Math.max(joint ? 0.03 : 0.09, L * L - (D[1] - rise) ** 2)), m = clampN(flat - need, joint || !kick ? -0.3 : -0.12, 0.42) / Math.max(1e-6, flat); vset(this.shift, D[0] * m, rise, D[2] * m); if (sp.tip === 'fist') { vadd(this.boxSh, root, this.shift); vcopy(this.boxQ, T); vsub(this.boxHit, T, this.boxSh); qrotInv(this.boxHit, P.W[R.id.upper], this.boxHit); }
      if (kick) { // where the kick as it is written has heel or knee when it lands: it goes past there at the speed it has, and is not waited with
        const K = s === lead ? feat.legL : feat.legR; for (let q = 0; q < 3; q++) g.pelvis[q] += this.shift[q]; S.trunk(g); P.fk(l.root); this.actLimb(A, B, K!, v, S0, s, false); vcopy(g.pos[FL + s], A); vcopy(g.pole[FL + s], B); S.leg(g, s, undefined); if (!joint) { this.kickFoot(sp, s, FL + s, 1); S.leg(g, s, undefined); } this.tip(this.wrote, sp, s); }
      g.copy(this.stood0); }
    this.actPose(v, feat, t, lead, e); const w = smooth(0.2 * S0, S0, t) * (1 - smooth(S0 + 3, S0 + 18, t)); g.pelvis[0] += this.shift[0] * w; g.pelvis[2] += this.shift[2] * w; g.pelvis[1] += this.shift[1] * w; if (w > 0 && !J) this.heel[lead] = Math.max(this.heel[lead], this.shift[1] * 4 * w); this.wind = wrap(this.actTurn);
  }
  private featLimbs(v: FView, feat: Feat, lead: number, e: number, opp: CapsuleSet | undefined): void { if (feat.kick) { this.kicker.limbs(v, opp); this.landW = 0; this.leftAt = 0; this.weaponError = this.kicker.error(STRIKES[v.s.action.strike].limb === Limb.RearLeg ? 1 - lead : lead); return; }
    const g = this.g, S = this.solver, P = S.pose, R = this.rig, k = R.k, d = g.d, a = v.s.action, sp = SPECS[a.strike as StrikeId]!, sd = STRIKES[a.strike], t = v.t, S0 = a.startup, rearLimb = sd.limb === Limb.RearHand || sd.limb === Limb.RearLeg, s = rearLimb ? 1 - lead : lead, kick = sd.limb >= Limb.LeadLeg, limb = (kick ? FL : HL) + s, T = this.tgt; void e;
    const stopped = a.resolved > 0 && a.resolved !== HitResult.Slipped, w = smooth(0.52 * S0, S0, t) ** 1.4 * (stopped ? 1 - smooth(S0 + 1.5, S0 + 8, t) : 1 - smooth(S0 + 0.5, S0 + 6, t)), near = smooth(0.5 * S0, 0.9 * S0, t) * (1 - smooth(S0 + 2, S0 + 10, t)); S.loose[limb] = t > 0.35 * S0 && t < S0 + 9; if (feat.way && this.feet.f[1 - lead].held) S.loose[FL + 1 - lead] = true; if (this.aloft && this.hop.v < 0) S.loose[FL] = S.loose[FL + 1] = true; // a foot that is carried round goes as fast as a kick, and so do legs that reach for the canvas
    qaxis(QH, 0, 1, 0, this.actH); S.trunk(g); for (let i = 0; i < 2; i++) P.fk(R.leg[i].root);
    for (let i = 0; i < 2; i++) { const L = FL + i, K = i === lead ? feat.legL : feat.legR, f = this.feet.f[i], y = f.yaw; vcopy(g.pos[L], f.ankle); qcopy(g.q[L], f.q); d[lo(L) + L_QW] = 1; vset(g.pole[L], Math.sin(y), 0, Math.cos(y)); const b = this.airW[i]; if (b > 0 && K) { this.actLimb(A, B, K, v, t, i, false); vlerp(g.pos[L], g.pos[L], A, b); vlerp(g.pole[L], g.pole[L], B, b); norm(g.pole[L]); d[lo(L) + L_QW] = 1 - 0.85 * b; } vmad(g.pole[L], g.pole[L], this.kneeKick[i], 1); }
    for (let h = 0; h < 2; h++) { const own = kick ? h === s : h === s, K = own ? feat.handS : feat.handO; if (!K) continue; const b = this.actLimb(A, B, K, v, own && sp.tip === 'fist' && t < S0 + 2 ? Math.min(t, GOES * S0) /* it is thrown from there */ : t, h, true); vlerp(g.pos[h], g.pos[h], A, b); vlerp(g.pole[h], g.pole[h], B, b); norm(g.pole[h]); if (b > 0.5 && Math.hypot(A[0] - P.P[R.arm[h].root][0], A[2] - P.P[R.arm[h].root][2]) > 0) d[lo(h) + L_QW] *= 1 - 0.6 * b; }
    if (kick) S.leg(g, s, undefined); else { d[CURL + s] = mix(d[CURL + s], FIST[0], near); d[THUMB + s] = mix(d[THUMB + s], FIST[1], near); S.arm(g, s, undefined); }
    const l = kick ? R.leg[s] : R.arm[s], root = P.P[l.root];
    if (w > 0.001 || sp.tip === 'fist' && t > GOES * S0 && t < S0) {
      if (sp.tip === 'knee' || sp.tip === 'elbow') { // the joint goes to the place, the segment behind it stays folded
        const fo = feat.fold!, q = s ? -1 : 1; { this.tip(A, sp, s); vsub(C, T, root); if (kick && t < S0) { vsub(A, A, this.wrote); vmad(C, C, A, Math.min(1, (S0 - t) / 1.5)); } } /* on its way as it is written, but to him */ norm(C); if (!kick) { qrotInv(BALL, P.W[R.id.upper], C); const most = 0.3; if (BALL[2] < -most) { const h = Math.sqrt(1 - most * most) / Math.max(1e-3, Math.hypot(BALL[0], BALL[1])); vset(BALL, BALL[0] * h, BALL[1] * h, -most); qrot(C, P.W[R.id.upper], BALL); } } /* it goes round with him: no arm is left far behind its own chest, he turns until he is there */ vset(B, q * fo[0], fo[1], fo[2]); if (kick) { qaxis(Q1, 0, 1, 0, this.actH + this.actPel); qrot(B, Q1, B); } else qrot(B, g.chestQ, B); norm(B); S.joint(g, limb, C, B, w, w); if (!kick) d[lo(s) + L_QW] *= 1 - w; }
      else { if (!kick) this.fistTurn(sp, s, near); else this.kickFoot(sp, s, limb, near); if (kick) S.leg(g, s, undefined); else S.arm(g, s, undefined); this.tip(A, sp, s); if (sp.tip === 'fist') { this.featFist(L1, A, T, s, l.root, t, S0, stopped, w, sp.spin !== undefined || !!feat.way); if (sp.spin) { vset(C, (s ? -1 : 1) * 0.7, 0.1, -0.15); qrot(C, P.W[R.id.upper], C); norm(C); vlerp(g.pole[limb], g.pole[limb], C, smooth(0.5 * S0, 0.75 * S0, t) * (1 - smooth(S0 + 2, S0 + 9, t))); norm(g.pole[limb]); } /* the elbow leads round at the height of his shoulder */ } else if (kick && !(stopped && t > S0)) { vadd(L1, T, A); vsub(L1, L1, this.wrote); vlerp(L1, A, L1, w); vlerp(L1, L1, T, smooth(S0 - 3, S0, t)); /* what is left of a turn from the blow before is not in the plan */ } else vlerp(L1, A, T, w); for (let it = 0; it < 4; it++) { if (it) this.tip(A, sp, s); vsub(B, L1, A); if (len(B) < 0.003) break; vadd(g.pos[limb], g.pos[limb], B); if (kick) { S.leg(g, s, undefined); this.kickFoot(sp, s, limb, near); S.leg(g, s, undefined); } else S.arm(g, s, undefined); } }
    } else if (kick) this.kickFoot(sp, s, limb, near * this.airW[s]);
    for (let i = 0; i < 2; i++) if (this.airW[i] > 0.3 && !(kick && i === s && near > 0.3)) this.kickFoot(HANGS, i, FL + i, 0.8 * this.airW[i]); if (!kick && !feat.way && t > 0.4 * S0 && this.airW[1 - lead] > 0.5) S.loose[FL + 1 - lead] = true; // toes hang; and the leg that is kicked back behind a punch goes as fast as a kick, all the way and not only the end of it
    this.landW = 0; S.limbs(g, opp, kick || w > 0.001 && sp.tip === 'elbow' ? limb : -1); this.tip(A, sp, s); this.weaponError = dist(A, T); this.leftAt = 0;
    for (let i = 0; i < 2; i++) if (this.airW[i] > 0.05) { const f = this.feet.f[i], p = P.P[R.id[i ? 'toeR' : 'toeL']]; f.vx = (p[0] - this.toeWas[i][0]) * 60; f.vy = (p[1] - this.toeWas[i][1]) * 60; f.vz = (p[2] - this.toeWas[i][2]) * 60; f.x = p[0]; f.z = p[2]; f.y = Math.max(0, p[1] - R.rest[R.id.toeL * 3 + 1]); qcopy(f.from, P.W[R.leg[i].end]); }
    for (let i = 0; i < 2; i++) vcopy(this.toeWas[i], P.P[R.id[i ? 'toeR' : 'toeL']]);
  }
  private readonly toeWas = [v3(), v3()];
  /** A fist on a body that flies or turns: it stays folded where his chest carries it and is let go late, so that both, the turn and the arm, are at their fastest when it lands. */
  private featFist(o: Vec, from: Vec, T: Vec, s: number, root: number, t: number, S0: number, stopped: boolean, w: number, /** a backfist, not a flying punch */ spins = false): void {
    const P = this.solver.pose, W = P.W[this.rig.id.upper], q = windUp(t / S0, GOES, 2); if (t > S0 + 0.01) { if (stopped || t > S0 + 4) { vlerp(o, from, T, w); return; } qrot(E3, W, this.boxHit); vadd(E3, E3, P.P[root]); vlerp(o, from, E3, w); return; } // nothing was there: it goes on round with him
    vsub(E3, from, P.P[root]); qrotInv(E3, W, E3); vlerp(o, E3, this.boxHit, q); qrot(o, W, vcopy(E3, o)); vadd(o, o, P.P[root]); if (t < S0 - 0.01) vsub(F3, T, this.boxQ); else { qrot(F3, W, this.boxHit); vadd(F3, F3, P.P[root]); vsub(F3, T, F3); } vmad(o, o, F3, q); this.boxHand = s; if (spins) this.opensOut(o, this.rig.arm[s], S0 - t);
  }

  private lookAt(o: Vec, v: FView, w: number): void {
    if (w <= 0) return; vset(A, o[0] - v.x, 0, o[2] - v.z); if (norm(A) < 0.2) return; const y = Math.atan2(A[0], A[2]), h = neutralHeadY(this.def) + v.hy, pitch = clampN((h - o[1]) * 0.7, -0.35, 0.6);
    qeuler(Q1, y, 0.15 + this.id.chin * (1 - this.relax) + pitch, 0.05 * this.leadBlend); qslerp(this.g.headQ, this.g.headQ, Q1, w * 0.85);
  }

  /** Move hips and bend the trunk until the head is at `t`. */
  placeHead(t: Vec, w: number, /** how low the knees let the hips go, metres: what is missing comes out of the back */ floor = 0): void {
    const g = this.g, S = this.solver, P = S.pose, id = this.rig.id;
    for (let it = 0; it < 6; it++) {
      S.trunk(g); this.headCentre(A, P); vsub(B, t, A); vmul(B, B, w); const el = len(B); if (el < 0.004) break; if (el > 0.5) vmul(B, B, 0.5 / el);
      // knees take the height, hips a little of the travel, the spine the rest
      const down = B[1] < 0 ? (g.pelvis[1] <= floor + 0.002 ? 0 : 0.62) : 0.8; g.pelvis[0] += B[0] * 0.24; g.pelvis[2] += B[2] * 0.24; g.pelvis[1] += B[1] * down; if (B[1] < 0 && g.pelvis[1] < floor) g.pelvis[1] = Math.min(floor, g.pelvis[1] - B[1] * down);
      vsub(C, A, P.P[id.spine1]); const lever = Math.max(0.35, len(C)); vset(D2, B[0] * 0.76, B[1] * (1 - down), B[2] * 0.76); cross(E3, C, D2); vmul(E3, E3, 1 / (lever * lever));
      qexp(Q1, E3); qmul(g.chestQ, Q1, g.chestQ); vmul(E3, E3, 0.4); qexp(Q1, E3); qmul(g.pelvisQ, Q1, g.pelvisQ);
      // ducking folds at the hips and rounds the back rather than sinking like a lift
      if (B[1] < -0.02) { vset(E3, 1, 0, 0); qrot(E3, g.pelvisQ, E3); const q = Math.min(0.5, -B[1] * 0.9); qaxis(Q1, E3[0], E3[1], E3[2], q); qmul(g.chestQ, Q1, g.chestQ); vset(E3, 0, 0, 1); qrot(E3, g.pelvisQ, E3); g.pelvis[0] -= E3[0] * q * 0.22; g.pelvis[2] -= E3[2] * q * 0.22; }
      this.keepLegs(this.feet.f[0].held ? 0 : this.feet.f[1].held ? 1 : -1);
    }
  }
  headCentre(o: Vec, P: Pose): Vec { const c = this.solver.caps.pose.rig.capsules.find((q) => q.name === 'head')!; vlerp(o, c.a, c.b, 0.5); return P.point(o, c.bone, o); }

  /** How far a spinning strike has carried him round, radians. */ private turned = 0;
  /** Where the hands live when they are not hitting anybody. */
  private guardHands(v: FView, E: number, lead: number, br: number, n1: number, n2: number, heavy: number): void {
    const g = this.g, S = this.solver, P = S.pose, k = this.rig.k, f = v.s, hi = this.guardW, low = this.lowW;
    S.trunk(g); this.headCentre(HC, P); vcopy(NB, P.P[this.rig.id.neck]); 
    // The guard faces mostly the other man and a little the way the chest does. In a spin it goes round with the chest:
    // half way between "where he was looking" and "half a turn from there" has no answer, and used to fling an arm over his head.
    const turn = this.turned, wsp = smooth(0.1, 0.8, Math.abs(turn)) * smooth(0.1, 0.8, 2 * Math.PI - Math.abs(turn)); qrot(A, g.chestQ, vset(A, 0, 0, 1)); qaxis(QG, 0, 1, 0, v.yaw + turn + mix(mix(0.35, 0.8, this.B === IDLE ? 0 : smooth(0, 0.5, this.B.u) * letGo(this.B, 0.2, 0.95)), 1, wsp) * wrap(Math.atan2(A[0], A[2]) - v.yaw - turn));
    // Tired, hurt or beaten through, the hands come down from where he likes them; how far says how bad it is.
    const sag = 0.42 * heavy + 0.15 * f.guardWear + 0.4 * this.stunW, who = this.id;
    for (let s = 0; s < 2; s++) {
      const L = s === lead, q0 = L ? 0 : 1, sd = s ? -1 : 1, hurt = s ? f.body.rightArm : f.body.leftArm, h = 1 - sat(sag + 0.25 * hurt), at = who.hand[q0];
      // his own guard: it hangs on his head or on his chest
      vset(A, 0, 0.158 * k, 0.05 * k); qrot(A, QG, A); vadd(A, A, NB); vlerp(A, A, HC, who.held[q0]); vset(B, sd * at[0] * k, at[1] * k, at[2] * k); qrot(B, QG, B); vadd(A, A, B);
      // by the chest and hips, when it is late
      vset(B, sd * (L ? 0.17 : 0.13) * k, (L ? -0.34 : -0.24) * k, (L ? 0.36 : 0.2) * k);
      vset(C, sd * 0.088 * k, -0.045 * k, 0.12 * k); vset(D, sd * 0.1 * k, -0.17 * k, 0.17 * k);
      qrot(B, QG, B); vadd(B, B, NB); qrot(C, QG, C); vadd(C, C, HC); qrot(D, QG, D); vadd(D, D, HC);
      vlerp(g.pos[s], B, A, h); vlerp(g.pos[s], g.pos[s], C, hi); vlerp(g.pos[s], g.pos[s], D, low);
      const live = (1 - hi) * (1 - low); const q = this.idle.hand[L ? 0 : 1]; vset(F3, sd * q[0], q[1] + 0.01 * br, q[2]); qrot(F3, QG, F3); vmad(g.pos[s], g.pos[s], F3, live);
      vadd(g.pos[s], g.pos[s], this.armKick[s]);
      if (this.relax > 0.01) { // hands down by the thighs, swinging with the walk; or both fists in the air
        const w = this.relax, sh = P.P[this.rig.arm[s].root], ft = this.feet.f[1 - s], step = ft.down ? 0 : Math.sin(Math.PI * sat(ft.t / ft.dur)), act = this.mood.act; vset(A, sd * (0.115 + 0.01 * Math.sin(v.tick / 55 + s)) * k, (-0.968 * this.rig.armLen - 0.071 * k) * (1 - 0.05 * step), (0.045 + 0.13 * step + 0.008 * Math.sin(v.tick / 67 + 2 * s)) * k); qrot(A, QG, A); vadd(A, A, sh); /* they hang, all but straight, a little ahead of his thighs */
        if (act && act.w[s] > 0) { vset(B, act.h[s][0] * k, act.h[s][1] * k, act.h[s][2] * k); qrot(B, QG, B); vadd(B, B, NB); vlerp(A, A, B, act.w[s]); }
        if (this.mood.lifted === s) { const u = this.mood.lift, top = Math.min(0.5 * k, 1.98 - sh[1]) /* no higher than the referee can reach */; vset(B, sd * mix(0.24, 0.17, u) * k, mix(-0.585 * k, top, u), mix(0.12, 0.06, u) * k); B[0] += sd * 0.04 * k * Math.sin(Math.PI * u); B[2] += 0.3 * k * Math.sin(Math.PI * u); qrot(B, QG, B); vadd(B, B, sh); vlerp(A, A, B, this.mood.grip); } // the referee has him by the wrist, and up it goes
        vlerp(g.pos[s], g.pos[s], A, w);
      }
      const wide = Math.max(hi, low); vset(F3, sd * mix(who.elbow[q0] + 0.25 * heavy, 0.12, wide), -1, mix(-0.1, 0.12, hi)); const act = this.relax > 0.01 ? this.mood.act : null; if (this.relax > 0) { vset(E3, sd * 0.5, 0, -1); if (act) vlerp(E3, E3, act.pole[s], act.w[s]); if (this.mood.lifted === s) { vset(C, sd * mix(0.5, 1, this.mood.lift), -0.4, mix(-1, -0.1, this.mood.lift)); vlerp(E3, E3, C, this.mood.grip); } vlerp(F3, F3, E3, this.relax); } qrot(g.pole[s], QG, F3);
      // palms in, turned slightly to the face
      const flat = who.open[q0] * live; vset(F3, -sd * (1 - 0.45 * flat), -0.15 - 0.3 * flat, mix(-0.35 - 0.3 * hi, 0.45, flat)); qrot(F3, QG, F3); vset(E3, 0, 1, 0.35 + 0.5 * flat); qrot(E3, QG, E3); handFromPalm(g.q[s], this.rig, s, F3, E3); g.d[lo(s) + L_QW] = 0.8 * (1 - this.relax); if (this.relax > 0.01) { vsub(E3, g.pos[s], P.P[this.rig.arm[s].root]); norm(E3); vset(F3, -sd, 0, -0.35); qrot(F3, QG, F3); handFromPalm(Q1, this.rig, s, F3, E3); qslerp(g.q[s], g.q[s], Q1, this.relax); g.d[lo(s) + L_QW] = mix(0.8, 0.75, this.relax); } /* palms to his thighs */
      const c = mix(mix(0.95, 0.3, flat), 0.97, hi) - 0.16 * heavy; g.d[CURL + s] = c * (1 - this.idle.open[L ? 0 : 1]); g.d[THUMB + s] = c * 0.8 * (1 - this.idle.open[L ? 0 : 1]);
      if (act && this.relax > 0.01) { const w = this.relax; g.d[CURL + s] = mix(c, act.curl[s], w); g.d[THUMB + s] = mix(c * 0.8, act.curl[s] * 0.8, w); if (act.pw[s] > 0) { vsub(D, g.pos[s], P.P[this.rig.arm[s].root]); norm(D); qrot(F3, QG, act.palm[s]); handFromPalm(Q1, this.rig, s, F3, vset(E3, D[0], D[1] + 0.5, D[2])); qslerp(g.q[s], g.q[s], Q1, act.pw[s] * w); g.d[lo(s) + L_QW] = mix(g.d[lo(s) + L_QW], 0.9, act.pw[s] * w); } }
    }
  }

  private parry(v: FView, lead: number): void {
    const a = v.s.action, w = Math.sin(Math.PI * sat(v.t / Math.max(6, a.startup + a.active + a.recovery))) , s = 1 - lead, sd = s ? -1 : 1; vset(A, -sd * 0.14, -0.03, 0.16); qrot(A, QG, A); vmad(this.g.pos[s], this.g.pos[s], A, w * this.rig.k); this.g.d[CURL + s] = mix(this.g.d[CURL + s], 0.25, w);
  }
  private reachOut(v: FView, o: Vec): void {
    const a = v.s.action, w = smooth(0, Math.max(3, a.startup), v.t), shoot = a.kind === ActionKind.Shoot, g = this.g, P = this.solver.pose;
    for (let s = 0; s < 2; s++) { const sd = s ? -1 : 1; vset(A, o[0] + sd * Math.cos(v.yaw) * (shoot ? 0.2 : 0.09), shoot ? 0.62 * this.rig.k : o[1] - 0.12, o[2] - sd * Math.sin(v.yaw) * (shoot ? 0.2 : 0.09)); const sh = P.P[this.rig.arm[s].root]; vsub(B, A, sh); const l = norm(B); vmad(A, sh, B, Math.min(l, this.rig.armLen * 0.93)); vlerp(g.pos[s], g.pos[s], A, w); g.d[CURL + s] = mix(g.d[CURL + s], 0.2, w); g.d[THUMB + s] = mix(g.d[THUMB + s], 0.05, w); }
  }

  private legGoals(v: FView, held: number, around: number, air: number): void {
    const g = this.g, hipYaw = Math.atan2(2 * (g.pelvisQ[0] * g.pelvisQ[2] + g.pelvisQ[3] * g.pelvisQ[1]), 1 - 2 * (g.pelvisQ[0] * g.pelvisQ[0] + g.pelvisQ[1] * g.pelvisQ[1]));
    for (let i = 0; i < 2; i++) {
      const f = this.feet.f[i], l = FL + i, sd = i ? -1 : 1; if (f.down && !f.held && !air && !(around && held === i)) { // hips that turn further than the socket lets them take the foot round with them, on its ball
        const t = wrap(hipYaw - f.yaw - this.pivot[i]) * sd, past = (v: number): number => (v <= -0.15 ? 0 : v >= 0.15 ? v : ((v + 0.15) * (v + 0.15)) / 0.6), x = past(t - 0.7) - past(-t - 0.95); if (x) { this.pivot[i] += x * sd; this.feet.place(i, this.pivot[i]); } }
      vcopy(g.pos[l], f.ankle); qcopy(g.q[l], f.q); g.d[lo(l) + L_QW] = 1; let y = f.yaw + this.pivot[i];
      if (around && held === i) { // spinning: the free foot is carried round close to the canvas
        const w = Math.sin(Math.PI * sat((Math.abs(around) - 0.2) / 5.6)); y = v.yaw + around + (i === this.spot.lead ? 0 : (this.spot.lead ? -1 : 1) * this.spot.toeRear); vset(A, sd * this.spot.side, 0, this.spot.fwdRear * 0.8); qaxis(Q1, 0, 1, 0, v.yaw + around); qrot(A, Q1, A); vset(g.pos[l], v.x + A[0], this.rig.ankleH + 0.06 * w, v.z + A[2]); qeuler(g.q[l], y, 0.25 * w, 0);
      } else if (air > 0.02) { { const front = i === this.spot.lead, L = this.rig.legLen; vset(A, sd * 0.09 * L, (front ? -0.86 : -0.84) * L, (front ? 0.1 : -0.24) * L); } /* a hop: the legs hang under him as he took off, they are not tucked up */ qaxis(Q1, 0, 1, 0, v.yaw); qrot(A, Q1, A); vadd(A, A, g.pelvis); vlerp(g.pos[l], g.pos[l], A, air); qeuler(Q2, v.yaw, 0.8, 0); qslerp(g.q[l], g.q[l], Q2, air); }
      // knee over the toes, pulled a little by the hips
      y += clampN(wrap(hipYaw + sd * 0.12 - y) * 0.28, -0.6, 0.6); vset(g.pole[l], Math.sin(y), 0, Math.cos(y));
      vmad(g.pole[l], g.pole[l], this.kneeKick[i], 1);
    }
    void v;
  }
  private check(v: FView, lead: number, w: number): void { this.kicker.shield(v, lead, w); }

  // ------------------------------------------------------------------ strikes
  /** The clock of the blow being thrown. */ private B: Beat = IDLE;
  /**
   * Every blow that does not spin. The striking point follows a road that ends on the skin of the target exactly when the simulation
   * says so, at full speed, is stopped by it (or swings on through where he was), and comes home.
   */
  private blow(v: FView, sp: StrikeSpec, clip: Clip, s: number, kick: boolean, tc: number, at: number, m: boolean, opp: CapsuleSet | undefined): void {
    const g = this.g, S = this.solver, P = S.pose, R = this.rig, k = R.k, d = g.d, sd = s ? -1 : 1, limb = kick ? FL + s : HL + s, a = v.s.action, sdg = STRIKES[a.strike], b = this.B, u = b.u, V = this.vary, l = kick ? R.leg[s] : R.arm[s], root = P.P[l.root];
    const joint_ = sp.tip !== 'fist'; S.trunk(g); if (kick) P.fk(l.root); this.landing = b.past < 2; S.loose[limb] = b.past < 2.5;
    // where it lands: skin of the target, not its centre
    const T = vset(this.tgt, v.tx, v.ty, v.tz), rad = sdg.zone === Zone.Head ? 0.085 : sdg.zone === Zone.Body ? 0.12 : 0.075, stopped = a.resolved !== HitResult.Miss && a.resolved >= 0 && a.resolved !== HitResult.Slipped; vsub(N3, T, root); norm(N3); vmad(T, T, N3, -rad * k); if (opp) { if (b.past < (stopped ? 1.5 : this.box ? 1 : 4)) { if (this.course) this.landOn(T, N3, sdg.zone, a.resolved, opp); else this.passBy(T, N3, sdg.zone, opp, (sp.tip === 'shin' ? 0.12 : sdg.arcSide > 0.2 ? 0.055 : 0.06 + (sp.over ?? 0.06) * 1.5) * k); this.steer(T, v); if (this.box && this.boxOut && !joint_) this.boxShort(T, l, s); vcopy(this.struck, T); this.aimed = this.thrown; } else vcopy(T, this.struck); } // the hand lets go of him where it hit him: it does not go after a head that is on its way
    // a kick that lies goes low until his hands have followed it, an axe goes up past him and comes down
    if (sp.feint && b.past <= 0) T[1] = Math.max(0.12, T[1] + sp.feint * k * (1 - (sp.feint < 0 ? smooth(0.6, 0.95, u) : sat((u - 0.8) / 0.2) ** 2)) * smooth(0.1, 0.4, u));
    const quick = sp.tip === 'knee', back = this.box ? Math.min(b.R * 0.95, this.box.back) : Math.min(b.R * 0.98, sp.jump ? b.R * 0.55 /* in the air until then */ : quick ? 16 : 13 + 0.55 * b.S) /* a hand is home a third of a second after it has landed (captured boxers: 0.32), however long he needs to be ready again */, clean = a.resolved === HitResult.Clean, home = homeward(b.past, back + (stopped ? 0 : 2), !stopped ? (this.box ? 1.5 : 2.5) : clean ? 0.5 + 1.6 * sdg.commit /* a heavy one goes on through him as his head gives way */ : a.resolved === HitResult.Partial ? 0.8 : 0 /* off the guard it bounces */), hold = 1 - home, reach = smooth(0.3, 0.97, u) * hold;
    if (!kick) { const w = smooth(0, 0.3, u) * hold; d[CURL + s] = mix(d[CURL + s], FIST[0], w); d[THUMB + s] = mix(d[THUMB + s], FIST[1], w); }
    if (sp.tip === 'shin') { this.roundKick(v, sp, clip, s, tc, at, T, u, stopped, reach, opp, m); return; }
    if (sp.tip === 'ball' || sp.tip === 'heel') { this.pushKick(sp, clip, s, tc, at, T, u, stopped, reach, opp, m); return; }
    // hands, elbows and knees: an arc from where the thing is to where it lands, with its corner on the side the blow comes from
    const joint = sp.tip !== 'fist', bx = joint ? undefined : this.box, usual = sdg.limb === Limb.LeadHand && sdg.arcSide < 0.05 && sdg.arcUp < 0.1 ? 0.34 : kick ? 0.12 : sp.spin ? 0.45 : joint ? 0.4 /* an elbow has the shoulder behind it all the way: it does not leave at the last moment */ : 0.52, end = kick || joint && !sp.spin || sdg.commit < 0.2 ? 2 : 2.5, from = bx ? this.boxLeaves(bx, T, P.P[l.end], b) : joint || sp.spin || kick ? usual : this.leave(usual, end, dist(T, P.P[l.end]), b), p = windUp(u, from, bx ? 2 : end), H0 = this.roadA, C0 = this.roadC, Q0 = this.roadP, T0 = this.roadT; vcopy(T0, T);
    if (bx) { H0_.fill(0); if (b.past <= 0) this.boxCock(bx, s, l.root, u); } else if (!kick && !sp.spin && b.past <= 0) { vsub(D, T0, root); norm(D); vmad(H0_, ZERO, D, -(0.03 + 0.1 * sdg.commit) * k * Math.sin(Math.PI * sat(u / (from + 0.22))) ** 2); } else H0_.fill(0); // a hand that is going to hit is drawn back a little first, and stays back while the body is already on its way
    if (sp.spin && !(stopped && b.past > 0)) { // seen from a turning body the target comes round to meet the arm: until then the arm is simply carried
      const y = this.turned - (this.spot.lead ? -1 : 1) * sp.spin, c = Math.cos(y), n = Math.sin(y); vsub(D, T, g.pelvis); T0[0] = g.pelvis[0] + D[0] * c + D[2] * n; T0[2] = g.pelvis[2] - D[0] * n + D[2] * c; }
    if (joint) { if (kick) { vcopy(H0, this.feet.f[s].ankle); S.leg(g, s); } else S.arm(g, s, undefined); vcopy(H0, P.P[l.mid]); } else { S.arm(g, s, undefined); this.fistTurn(sp, s, 0); this.tip(H0, sp, s); }
    vadd(H0, H0, H0_);
    if (bx) { if (!bx.round) { vlerp(C0, H0, T0, 0.5); C0[1] -= 0.02 * k; vset(F3, V[0] * 0.03 * k, V[1] * 0.025 * k, 0); qrot(F3, QH, F3); vadd(C0, C0, F3); } else if (b.past > 0) vmad(C0, T0, this.boxWay, -0.3); } else { const across = sdg.arcSide > 0.2 && !(sp.spin && joint) /* there the turn itself is the arc */, below = sdg.arcUp > 0.2, above = sdg.arcUp < -0.2; if (across || below || above) { vset(C0, sd * (across ? sdg.arcSide * 0.95 : 0.05) * k, (below ? -sdg.arcUp * 0.8 : above ? 0.26 : sp.tip === 'fist' ? -0.02 : -0.08) * k, (below ? -0.16 : -0.1) * k); if (sp.spin) { C0[0] *= -1; C0[2] -= 0.12 * k; } /* a man who has spun comes from the other side */ C0[0] += V[0] * 0.03 * k; C0[1] += V[1] * 0.03 * k; qrot(C0, QH, C0); if (sp.spin) { qaxis(Q1, 0, 1, 0, this.turned - (this.spot.lead ? -1 : 1) * sp.spin); qrot(C0, Q1, C0); } vadd(C0, C0, T0); } else { vlerp(C0, H0, T0, 0.5); C0[1] -= 0.03 * k; vset(F3, V[0] * 0.03 * k, V[1] * 0.025 * k, 0); qrot(F3, QH, F3); vadd(C0, C0, F3); } }
    if (bx?.round && b.past <= 0) this.boxRound(Q0, bx, H0, T0, s, l.root, b); else for (let i = 0; i < 3; i++) Q0[i] = arc(H0[i], C0[i], T0[i], p); if (bx && b.past <= 0) { vsub(D, Q0, this.boxWas); if (u > 0.3 && len(D) > 1e-3) { vcopy(this.boxWay, D); norm(this.boxWay); } vcopy(this.boxWas, Q0); }
    if (sp.circle && b.past <= 0) { const t = sat(u / 0.78), y = 2 * Math.PI * t, r = sp.circle * k * Math.sin(Math.PI * t) ** 0.6; vset(F3, sd * 0.35 * r * (1 - Math.cos(y)) * 0.5, r * Math.sin(y) * 0.9, -r * (1 - Math.cos(y)) * 0.55); qrot(F3, QH, F3); vadd(Q0, Q0, F3); } // round once: up behind him, over and down, and in from below
    if (b.past > 0) { vsub(F4, T0, C0); norm(F4); const far = !stopped ? ((sp.over ?? 0.06) * 1.5 + 0.03) * k : clean ? (0.045 + 0.085 * sdg.commit) * k : a.resolved === HitResult.Partial ? 0.05 * k : 0.018 * k; vsub(D2, T0, C0); const sp0 = (2 * end * len(D2)) / ((1 - from) * b.S); const on = 1 - Math.exp((-b.past * sp0) / far); vmad(Q0, Q0, F4, far * on); if (stopped && a.resolved === HitResult.Partial && !joint) { vset(D2, F4[2], 0, -F4[0]); norm(D2); vmad(Q0, Q0, D2, -sd * 0.075 * k * on); Q0[1] += 0.03 * k * on; } /* it slides off along him */ vlerp(Q0, Q0, H0, home); if (bx && !bx.round) Q0[1] += 0.07 * k * Math.sin(Math.PI * home) ** 2; /* back at the height of the shoulder: it does not drop */ }
    if (!joint && !bx) { // the shoulder comes through before the hand has left: it carries the fist ahead of it, it does not run into it
      vsub(D, Q0, root); const near = R.armLen * 0.72; vsub(C, T0, root); norm(C); vmad(Q0, Q0, C, near * 1.1 * Math.exp((-2.1 * len(D)) / near) * smooth(0, 0.3, u) * (1 - p) * hold); }
    if (joint && kick && this.homing(s)) { this.keepLegs(-1); S.trunk(g); this.bring(); S.limbs(g, opp); this.weaponError = 0; return; }
    if (joint) { this.landJoint(sp, s, limb, Q0, T, (sp.spin ? smooth(0.55, 0.95, u) * (1 - smooth(0.02, 0.3, b.q)) : this.box ? smooth(0.4, 0.96, u) /* folded as he likes it until the elbow is on its way */ : smooth(0.02, kick && this.leftAt > 0 ? 0.65 : 0.4, kick ? this.away(u) : u)) * hold, reach, opp, p); return; }
    const w = smooth(0, 0.12, u) * (1 - smooth(0.8, 1, home)); this.landW = smooth(0.2, 0.95, u) * hold; this.landArm = s; vsub(B, Q0, H0); vadd(B, B, H0_); vadd(g.pos[limb], g.pos[limb], B); if (sp.pole) { vset(C, sd * sp.pole[0] + V[3] * 0.12, sp.pole[1] + V[4] * 0.1, sp.pole[2]); qrot(C, QH, C); norm(C); vlerp(g.pole[limb], g.pole[limb], C, (sp.spin ? smooth(0.55, 0.95, u) : smooth(0.05, 0.6, u)) * hold * 0.92); norm(g.pole[limb]); }
    this.lean(T, bx ? chord(l.a, l.b + this.fistLen(s) * 0.97, bx.bend * 0.8) / 0.985 : l.a + l.b + 0.07 * k, bx ? smooth(0.8, 1, u) ** 2 * hold : reach, bx ? 0.12 : 0.3, l.root);
    qcopy(this.guardQ, g.q[s]); const held = g.d[lo(s) + L_QW]; // every pass turns the fist from where the guard had it, not from where the last pass left it
    for (let it = 0; it < 6; it++) {
      if (it) this.keepLegs(-1); S.trunk(g); if (it === 0) S.caps.update(); S.arm(g, s, undefined); qcopy(g.q[s], this.guardQ); g.d[lo(s) + L_QW] = held; this.fistTurn(sp, s, smooth(0.3, 0.95, u) * hold); S.arm(g, s, undefined); this.tip(A, sp, s); if (sp.spin) vcopy(Q1_, Q0); else { this.beforeShoulder(Q1_, Q0, l.root); if (bx && (b.past > 0 || !bx.round)) this.unfold(Q1_, H0, T0, l, -b.past); else if (b.past <= 0 && !bx?.round) this.opened(Q1_, T0, l, -b.past, dist(T0, P.P[l.root])); } vsub(B, Q1_, A); this.weaponError = len(B); if (this.weaponError < 0.003 || it === 5) break; vmad(g.pos[limb], g.pos[limb], B, w);
      if (it > 0 && S.miss[limb] > 0.003 && u > 0.98 && stopped) { vcopy(C, B); const q = norm(C), mv = Math.min(0.06, q) * 0.6 * hold; g.pelvis[0] += C[0] * mv; g.pelvis[2] += C[2] * mv; } if (w < 0.999 && it > 0) break;
    }
    this.keepLegs(-1); S.trunk(g); this.homeHand(1 - s); S.limbs(g, opp); this.tip(A, sp, s); this.weaponError = dist(A, T);
  }
  /**
   * A fist passes in front of its own shoulder, never through it. The hips drive in under a hand that has not left yet, and a road written down in the world
   * then runs through the joint, where an arm has no direction and turns over. Whatever comes nearer than a folded arm slides past on the front, seen from the chest.
   */
  private beforeShoulder(o: Vec, at: Vec, root: number): void {
    const P = this.solver.pose, W = P.W[this.rig.id.upper], m = this.rig.armLen * 0.5; vsub(o, at, P.P[root]); qrotInv(o, W, vcopy(D2, o)); const r2 = o[0] * o[0] + o[1] * o[1], r = Math.sqrt(r2), least = r < m ? Math.sqrt(m * m - r2) : m - r, k = 0.03, d = o[2] - least; o[2] = least + (d + Math.sqrt(d * d + 4 * k * k)) / 2; qrot(o, W, vcopy(D2, o)); vadd(o, o, P.P[root]);
  }
  /**
   * An elbow opens only so fast. However far the shoulder still has to come, the arm is by now as open as it must be to be at the target
   * when the blow lands: `left` ticks from now. Without this a jab out of a kick is kept folded for the hips and has two ticks to unfold in.
   */
  private opened(o: Vec, T: Vec, l: { root: number; a: number; b: number }, left: number, /** from shoulder to target when it lands */ then: number, OPEN = SLOWLY_OPEN): void {
    const P = this.solver.pose.P[l.root], b = l.b + 0.1 * this.rig.k /* to the knuckles */, S = l.a * l.a + b * b, D2_ = 2 * l.a * b, d1 = Math.min(then, (l.a + b) * 0.995), end = Math.acos(clampN((d1 * d1 - S) / D2_, -1, 1)), least = Math.sqrt(Math.max(0, S + D2_ * Math.cos(Math.min(Math.PI, end + OPEN * left)))), d = dist(o, P); if (d >= least) return;
    vsub(C, T, o); const far = norm(C); vsub(D, o, P); norm(D); vmad(o, o, C, Math.min(far, (least - d) / Math.max(0.35, dot(C, D))));
  }
  /**
   * The same for a punch of punch.ts, both ways. Going out the elbow opens faster and faster, by `UNFOLDS` in its last tick; coming back it bends no faster than
   * that from how it was drawn last. Reckoned from where the shoulder is seen, not from where it is wanted: the arm has to make up the difference.
   */
  private unfold(o: Vec, from: Vec, T: Vec, l: { root: number; a: number; b: number }, left: number): void { this.unfolds(o, from, T, l, left); this.noFaster(o, l); }
  /** Whatever the plan says, an elbow does not open further than this in a tick: what is missing, a few centimetres, comes in the next one. */
  private noFaster(o: Vec, l: { root: number; a: number; b: number }): void {
    const by = this.bent - 0.7; if (by <= 0.02) return; const P = vadd(D2, this.solver.pose.P[l.root], this.live.ground.off), b = l.b + 0.1 * this.rig.k, most = Math.sqrt(l.a * l.a + b * b + 2 * l.a * b * Math.cos(by)); vsub(D, o, P); if (norm(D) > most) vmad(o, P, D, most);
  }
  /** The arm of a backfist opens outwards while the body comes round: so far open it has to be by now. */
  private opensOut(o: Vec, l: { root: number; a: number; b: number }, left: number): void {
    const P = this.solver.pose.P[l.root], b = l.b + 0.1 * this.rig.k, S = l.a * l.a + b * b, M = 2 * l.a * b, d = len(this.boxHit), by = Math.acos(clampN((d * d - S) / M, -1, 1)) + 0.62 * left; if (by >= Math.PI) return;
    const least = Math.sqrt(Math.max(0, S + M * Math.cos(by))); vsub(D, o, P); if (norm(D) < least) vmad(o, P, D, least);
  }
  private unfolds(o: Vec, from: Vec, T: Vec, l: { root: number; a: number; b: number }, left: number): void {
    const P = vadd(D2, this.solver.pose.P[l.root], this.live.ground.off), b = l.b + 0.1 * this.rig.k, S = l.a * l.a + b * b, M = 2 * l.a * b, bend = (d: number): number => Math.acos(clampN((d * d - S) / M, -1, 1)); let by: number;
    if (left < 0) by = this.bent + 0.36; else { const end = bend(Math.min(Math.max(dist(T, this.boxSh), dist(T, P) - 0.035 * left /* so much nearer it still comes in a tick, not more */), dist(T, P))), open = Math.max(0, bend(dist(from, P)) - end), n = Math.max(2.5, 1 / (1 - Math.sqrt(1 - Math.min(0.9, UNFOLDS / Math.max(0.1, open))))); by = end + open * (1 - Math.max(0, 1 - left / n) ** 2); }
    if (by >= Math.PI) return; const least = Math.sqrt(Math.max(0, S + M * Math.cos(by))), d = dist(o, P); if (d >= least) return; if (left < 0) { vsub(D, o, P); if (norm(D) > 1e-5) vmad(o, P, D, least); return; }
    vsub(C, T, o); const far = norm(C); vsub(D, o, P); const m = dot(D, C); vmad(o, o, C, Math.min(far, Math.sqrt(Math.max(0, m * m + least * least - d * d)) - m));
  } /** how far the elbow of the punching arm was bent when it was last drawn */ private bent = 0;
  /** Where the blow landed. */ private readonly struck = v3();
  private readonly sat = [v3(), v3()];
  /** Hips that go in behind a kick or a knee take shoulders, guard and swinging arm along. Left where he stood, a hand ends up inside his shoulder and the arm winds itself round him. */
  private bring(): void { const P = this.solver.pose.P; for (let i = 0; i < 2; i++) { const r = P[this.rig.arm[i].root]; vsub(B, r, this.sat[i]); vadd(this.g.pos[i], this.g.pos[i], B); vcopy(this.sat[i], r); } }
  private readonly cheek = v3();
  /** The guard was put by the cheek before the body went in behind the blow: take it along. */
  private homeHand(o: number): void { const w = smooth(0, 0.35, this.B.u) * letGo(this.B, 0.35, 0.95); this.headCentre(A, this.solver.pose); vsub(B, A, this.cheek); vmad(this.g.pos[o], this.g.pos[o], B, w); }
  private readonly roadA = v3(); private readonly roadC = v3(); private readonly roadP = v3(); private readonly roadT = v3(); private readonly kUp = v3(); private readonly kLo = v3();
  /** Weight behind the blow: a target further than the limb is long is reached with the hips, and they set off long before the limb arrives. */
  private lean(T: Vec, length: number, w: number, most: number, root: number): void { const g = this.g; vsub(C, T, this.solver.pose.P[root]); const short = norm(C) - length * 0.985; if (short > 0) { const mv = Math.min(short, most) * w; g.pelvis[0] += C[0] * mv; g.pelvis[2] += C[2] * mv; g.pelvis[1] += C[1] * mv * 0.5; } }
  /** Thigh and shin directions of the captured leg at a moment, on this body, in the frame of the blow. */
  private legAt(clip: Clip, s: number, tc: number, m: boolean, up: Vec, low: Vec): void {
    const l = this.rig.leg[s], L = s ? 'R' : 'L'; clip.vec(A, ('f' + L) as 'fL', tc, m); clip.vec(B, ('fp' + L) as 'fpL', tc, m); qrot(A, QH, A); qrot(B, QH, B); const c = clampN(norm(A) * this.rig.legLen, (l.a + l.b) * 0.36, (l.a + l.b) * 0.998); perp(B, A);
    const x = (c * c + l.a * l.a - l.b * l.b) / (2 * c), h = Math.sqrt(Math.max(0, l.a * l.a - x * x)); for (let i = 0; i < 3; i++) { up[i] = A[i] * x + B[i] * h; low[i] = A[i] * c - up[i]; } norm(up); norm(low);
  }
  /** Leg set from two directions, off the canvas it left. */
  private setLeg(s: number, u: number): void { if (this.homing(s)) return; const g = this.g, l = this.rig.leg[s], limb = FL + s, root = this.solver.pose.P[l.root], w = smooth(0, this.offIn(), this.away(u)); vmad(A, root, this.kUp, l.a); vmad(A, A, this.kLo, l.b); vsub(B, A, root); norm(B); vmul(C, this.kFold, -1); /* the kneecap: where the thigh would point to, had the shin not turned back. Known for a straight leg too */ perp(C, B); vlerp(g.pos[limb], this.feet.f[s].ankle, A, w); vlerp(g.pole[limb], g.pole[limb], C, w); norm(g.pole[limb]); }
  /** The kick is over and the foot is on its way back to the canvas: footwork has it, not the blow. */ private homing(s: number): boolean { return this.B.past > 0 && !this.feet.f[s].held; }
  /** How the captured leg moves on after contact: a stopped shin gives a little, folds and drops; a missed one swings on through. */
  private after(tc: number, at: number, stopped: boolean): number { const b = this.B; return b.past <= 0 || !stopped ? tc : at + 0.015 * (1 - Math.exp(-b.past / 1.2)) - 0.26 * smooth(0.06, 0.62, b.q); }
  /**
   * Round kicks: the captured leg, turned as a whole so that the shin arrives on the target. As a whole: thigh, shin and the way the knee
   * faces go together, so the hip and the knee stay what they were in the man who was filmed. The knee arrives first and the shin lags
   * behind it, never the other way round. How far the knee is still bent makes the length fit; what is missing after that, the hips bring.
   * What the leg has to be turned by, the pelvis shares: a high kick is a pelvis lying on its side, not a hip out of its socket.
   */
  private roundKick(v: FView, sp: StrikeSpec, clip: Clip, s: number, tc: number, at: number, T: Vec, u: number, stopped: boolean, reach: number, opp: CapsuleSet | undefined, m: boolean): void {
    const g = this.g, S = this.solver, P = S.pose, R = this.rig, l = R.leg[s], limb = FL + s, K = this.kUp, W = this.kLo, F = this.kFold, w = smooth(0.12, 0.9, u), hold = 1 - smooth(0.1, 0.55, this.B.q), share = sp.tilt ?? 0; void v;
    const leg = (t: number): number => { this.legAt(clip, s, t, m, K, W); vcopy(F, W); const n = perp(F, K); if (n < 0.02) { vset(F, 0, 0, -1); qrot(F, g.pelvisQ, F); perp(F, K); } return Math.atan2(n, dot(W, K)); }, f0 = leg(at); let f1 = f0;
    vcopy(kK, K); vcopy(kF, F); if (share > 0) { qcopy(kP, g.pelvisQ); qcopy(kC, g.chestQ); }
    for (let it = 0; it < 4; it++) {
      if (it) this.keepLegs(s); S.trunk(g); P.fk(l.root); const root = P.P[l.root]; vsub(D, T, root); const far = norm(D);
      // the middle of the shin with the knee as it was filmed if there is a choice; else the knee opens or closes, else another part of the shin
      let q = 0.68; const open = (x: number): number => (far * far - l.a * l.a - x * x * l.b * l.b) / (2 * l.a * x * l.b); let c = open(q); if (c > 0.966) { q = Math.min(1.02, (-l.a * 0.966 + Math.sqrt(Math.max(0, l.a * l.a * (0.966 * 0.966 - 1) + far * far))) / l.b); c = open(q); } else if (c < 0.5) { q = Math.max(0.5, far * far - l.a * l.a > 0 ? (-l.a * 0.5 + Math.sqrt(l.a * l.a * (0.25 - 1) + far * far)) / l.b : 0.5); c = open(q); }
      this.shinAt = q; f1 = Math.acos(clampN(c, 0.5, 0.966)); const x = l.a + q * l.b * Math.cos(f1), y = q * l.b * Math.sin(f1), long = Math.hypot(x, y); for (let i = 0; i < 3; i++) C[i] = (kK[i] * x + kF[i] * y) / long; qarc(Q1, C, D); this.most(Q1); if (sp.roll) { qaxis(Q2, D[0], D[1], D[2], (s ? -1 : 1) * sp.roll); qmul(Q1, Q2, Q1); }
      if (share > 0 && it < 3) { qslerp(Q2, ID, Q1, share * w * hold); qmul(g.pelvisQ, Q2, kP); qslerp(Q2, ID, Q1, share * 0.55 * w * hold); qmul(g.chestQ, Q2, kC); }
      const short = far - long; if (Math.abs(short) < 0.003 && !share || it === 3) break; const mv = clampN(short, -0.12, 0.34) * (it ? 0.85 : 1) * reach; g.pelvis[0] += D[0] * mv; g.pelvis[2] += D[2] * mv; g.pelvis[1] += D[1] * mv * 0.45;
    }
    qslerp(Q1, ID, Q1, w); const f = Math.max(0.03, leg(this.after(tc, at, stopped)) + (f1 - f0) * w * hold); qrot(K, Q1, K); qrot(F, Q1, F); for (let i = 0; i < 3; i++) W[i] = K[i] * Math.cos(f) + F[i] * Math.sin(f);
    this.setLeg(s, u); S.caps.update(); if (this.homing(s)) { this.bring(); S.limbs(g, opp); this.weaponError = 0; return; } S.leg(g, s, undefined); this.kickFoot(sp, s, limb, smooth(0.1, 0.4, this.away(u))); this.bring(); S.limbs(g, opp); this.tip(A, sp, s); vsub(B, T, A); this.weaponError = len(B);
    if (stopped && u >= 1 && this.B.past < 1.5) for (let it = 0; it < 2; it++) { vmad(g.pos[limb], g.pos[limb], B, (1 - smooth(0.5, 1.5, this.B.past)) * Math.min(1, 0.1 / Math.max(1e-6, len(B)))) /* the last hand's breadth, not a leap */; S.leg(g, s, undefined); this.kickFoot(sp, s, limb, 1); S.leg(g, s, undefined); this.tip(A, sp, s); vsub(B, T, A); this.weaponError = len(B); }
  }
  /** A leg is turned only so far from the kick that was filmed: at somebody who stands on his foot he kicks past him, he does not wind it round himself. */ private most(q: Quat): void { const a = 2 * Math.acos(clampN(Math.abs(q[3]), 0, 1)); if (a <= 1.1) return; qslerp(q, ID, q, (1.1 + 0.4 * Math.tanh((a - 1.1) / 0.4)) / a); }
  private readonly kFold = v3();
  /** Kicks that go straight in: the captured leg, shifted so that the sole arrives on the target. */
  private pushKick(sp: StrikeSpec, clip: Clip, s: number, tc: number, at: number, T: Vec, u: number, stopped: boolean, reach: number, opp: CapsuleSet | undefined, m: boolean): void {
    const g = this.g, S = this.solver, P = S.pose, R = this.rig, l = R.leg[s], limb = FL + s, L = s ? 'R' : 'L', axe = (sp.feint ?? 0) > 0, w = smooth(0.1, axe ? 0.8 : 0.95, u), hold = 1 - smooth(0.1, 0.5, this.B.q);
    this.lean(T, l.a + l.b + 0.1 * R.k, reach, 0.45, l.root); this.keepLegs(this.homing(s) ? -1 : s); S.trunk(g); if (this.homing(s)) { this.bring(); S.limbs(g, opp); this.weaponError = 0; return; } P.fk(l.root); const root = P.P[l.root]; vsub(D, T, root); norm(D); // ankle at contact: sole flat on him, ball a little higher than the heel
    vmad(E3, T, D, -R.ankleH); if (sp.tip === 'ball') E3[1] -= 0.12 * R.k; clip.vec(A, ('f' + L) as 'fL', at, m); vmul(A, A, R.legLen); qrot(A, QH, A); vadd(A, A, root); vsub(E3, E3, A);
    clip.vec(A, ('f' + L) as 'fL', this.after(tc, at, stopped), m); vmul(A, A, R.legLen); qrot(A, QH, A); vadd(A, A, root); vmad(A, A, E3, w * hold); clip.vec(B, ('fp' + L) as 'fpL', tc, m); qrot(B, QH, B); const off = this.leftAt > 0 ? sat(this.away(u) / 0.5) : smooth(0, 0.28, u); vlerp(g.pos[limb], this.feet.f[s].ankle, A, off); vlerp(g.pole[limb], g.pole[limb], B, off); norm(g.pole[limb]); S.caps.update(); S.leg(g, s, undefined); this.kickFoot(sp, s, limb, smooth(0.15, 0.6, this.away(u)));
    const c = smooth(axe ? 0.3 : 0.45, axe ? 0.88 : 1, u) * (1 - smooth(1, 5, this.B.past)); for (let it = 0; it < 6; it++) { S.leg(g, s, undefined); this.kickFoot(sp, s, limb, smooth(0.15, 0.6, this.away(u))); S.leg(g, s, undefined); this.tip(A, sp, s); if (u < 1 && it === 0) { this.weaponError = dist(A, T); if (c <= 0) break; vsub(B, T, A); const near = axe ? c * c : c * c * c; vmad(g.pos[limb], g.pos[limb], B, near); S.leg(g, s, undefined); break; } vsub(B, T, A); this.weaponError = len(B); if (this.weaponError < 0.004) break; vmad(g.pos[limb], g.pos[limb], B, c); if (it > 0 && S.miss[limb] > 0.003 && stopped) { vcopy(C, B); const q = Math.min(0.1, norm(C)) * 0.8 * c; g.pelvis[0] += C[0] * q; g.pelvis[2] += C[2] * q; this.keepLegs(s); S.trunk(g); } }
    this.keepLegs(s); S.trunk(g); this.bring(); S.limbs(g, opp); this.tip(A, sp, s); this.weaponError = dist(A, T);
  }
  /** Elbows and knees land with the joint: the upper segment points down its road, the outer one folds out of the way, the body carries it the rest. */
  private landJoint(sp: StrikeSpec, s: number, limb: number, at: Vec, T: Vec, w: number, reach: number, opp: CapsuleSet | undefined, /** 0..1 how far along its road the joint is */ gone: number): void {
    const g = this.g, S = this.solver, P = S.pose, arm = limb < 2, l = arm ? this.rig.arm[s] : this.rig.leg[s], sd = s ? -1 : 1, tip = arm ? 0.035 : 0.055 * this.rig.k, f = sp.fold!; vset(F3, sd * f[0], f[1], f[2]); qrot(F3, QH, F3); norm(F3); vcopy(R0_, P.P[l.root]); let left = 0.45, rest = NaN; // the body carries the joint as far as the blow has come: all of the way when it lands, and no jump at the end
    for (let it = 0; it < 7; it++) {
      if (it) this.keepLegs(arm ? -1 : s); S.trunk(g); if (!arm) P.fk(l.root); vsub(C, T, P.P[l.root]); const e0 = norm(C) - l.a - tip; if (it === 0) rest = e0 * (1 - reach); const e = e0 - rest; if (Math.abs(e) < 0.003) break; const mv = clampN(e, -0.1, Math.min(0.16, left)); left -= Math.max(0, mv); const lean = arm ? 0.55 : 0.2; for (let q = 0; q < 3; q++) g.pelvis[q] += C[q] * mv * (1 - lean) * (q === 1 && arm ? 0.5 : 1);
      vsub(D, P.P[l.root], g.pelvis); const lv = Math.max(0.3, len(D)); vset(E3, 0, 1, 0); cross(D, E3, C); vmul(D, D, (mv * lean) / lv); if (!arm) vmul(D, D, -1); qexp(Q1, D); qmul(g.chestQ, Q1, g.chestQ);
    }
    this.keepLegs(arm ? -1 : s); S.trunk(g); S.caps.update(); if (!arm) P.fk(l.root); if (arm) this.homeHand(1 - s); vlerp(R0_, R0_, P.P[l.root], sat(gone)); vsub(C, at, R0_); /* an elbow that has not left yet comes along with the shoulder */ norm(C); vsub(D, T, P.P[l.root]); norm(D); if (arm) { qarc(Q1, D, C); qrot(F4, Q1, F3); } else vcopy(F4, F3); /* the fold of an arm belongs to the upper arm and travels with it; a shin hangs */ if (!arm && this.away(this.B.u) <= 0) S.leg(g, s, undefined); /* it still stands */ else S.joint(g, limb, C, F4, smooth(0, arm || this.leftAt <= 0 ? 0.12 : 0.5, arm ? this.B.u : this.away(this.B.u)), w); if (!arm) this.bring(); S.limbs(g, opp, limb); this.tip(A, sp, s); this.weaponError = dist(A, T);
  }
  /** The blow is on its way in or just arrived. Afterwards the limb is only going home and is smoothed like any other. */ private landing = false;
  private flying = false; private readonly tgt = v3(); private shinAt = 0.68;
  private strike(v: FView, sp: StrikeSpec, clip: Clip, tau: number, s: number, kick: boolean, env: number, over: number, m: boolean, opp: CapsuleSet | undefined, e: number): void {
    const g = this.g, S = this.solver, P = S.pose, R = this.rig, k = R.k, d = g.d, sd = s ? -1 : 1, limb = kick ? FL + s : HL + s, L = s ? 'R' : 'L', a = v.s.action, sdg = STRIKES[a.strike];
    this.landing = tau < 0.12; S.trunk(g); const def = kick ? R.leg[s] : R.arm[s], reach = kick ? R.legLen : R.armLen, root = P.P[def.root];
    // the free path: the captured limb, hung on this body
    const kk = kick ? ('f' + L) as 'fL' : ('h' + L) as 'hL', pk = kick ? ('fp' + L) as 'fpL' : ('hp' + L) as 'hpL', we = kick ? smooth(-0.92, -0.5, tau) * (1 - smooth(0.3, 0.75, tau)) : smooth(-0.9, -0.4, tau) * (1 - smooth(0.3, 0.85, tau));
    const tc = tau < 0 ? Math.max(-1, tau) * (kick ? 0.52 : 0.78) : kick ? Math.min(1, tau * 1.5) : tau; const lt = sp.spin ? Math.max(tc, -0.55) : tc; clip.vec(A, kk, lt, m); vmul(A, A, reach); clip.vec(B, pk, kick ? lt : tc, m); if (kick) { clip.quat(Q1, 'pq', lt, m); qrotInv(A, Q1, A); qrotInv(B, Q1, B); qrot(A, g.pelvisQ, A); qrot(B, g.pelvisQ, B); } else { qrot(A, QH, A); qrot(B, QH, B); } /* a leg hangs on its pelvis, and turns with it when he spins */ vadd(A, A, root);
    if (sp.free) { qaxis(Q1, 0, 1, 0, v.yaw + e * this.spinAt(sp.spin!, tau)); const open = smooth(-0.55, 0, tau); vset(A, sd * mix(-0.04, 0.45, open), -0.06, mix(0.2, 0.05, open)); qrot(A, Q1, A); vadd(A, A, root); vset(B, sd * 0.9, -0.25, 0.1); qrot(B, Q1, B); }
    if (sp.spin && tau < -0.3) { const w = 1 - smooth(-0.6, -0.3, tau); vlerp(A, A, kick ? this.feet.f[s].ankle : g.pos[s], w); if (kick) { qaxis(Q1, 0, 1, 0, e * this.spinAt(sp.spin, tau)); vset(C, sd * 0.13 * k, 0.12 * k, -0.12 * k); qrot(C, Q1, C); vadd(C, C, vset(F3, v.x, 0, v.z)); vlerp(A, A, C, w * smooth(-0.95, -0.7, tau)); } }
    if (!kick && sp.pole) { vset(C, sd * sp.pole[0], sp.pole[1], sp.pole[2]); qrot(C, QH, C); norm(C); vlerp(B, B, C, sp.palm === 'down' ? 0.96 : 0.8); }
    if (kick) { const f = this.feet.f[s]; vlerp(g.pos[limb], f.ankle, A, tau < 0 ? we : Math.min(1, we)); } else vlerp(g.pos[limb], g.pos[limb], A, we);
    if (!sp.spin) { const V = this.vary, o = we * (1 - smooth(-0.35, -0.05, tau)); vset(F3, V[0] * 0.035 * k, V[1] * 0.035 * k, V[2] * 0.02 * k); qrot(F3, QH, F3); vmad(g.pos[limb], g.pos[limb], F3, o); vset(F3, V[3] * 0.16, V[4] * 0.12, 0); qrot(F3, QH, F3); vadd(B, B, F3); } // never quite the same road twice
    vlerp(g.pole[limb], g.pole[limb], B, we); norm(g.pole[limb]);
    // arrival: skin of the target, not its centre
    const T = vset(this.tgt, v.tx, v.ty, v.tz), rad = sdg.zone === Zone.Head ? 0.085 : sdg.zone === Zone.Body ? 0.12 : 0.075; vsub(N3, T, root); norm(N3); vmad(T, T, N3, -rad * k); if (opp && !this.course) this.passBy(T, N3, sdg.zone, opp, (kick ? 0.1 : 0.09) * k); else if (opp && over <= 0) this.landOn(T, N3, sdg.zone, a.resolved, opp); this.steer(T, v); const reached = a.resolved !== HitResult.Miss && a.resolved >= 0;
    if (over > 0) { vset(C, -sd * sdg.arcSide, sdg.arcUp > 0.3 ? 0.8 : -Math.min(0, sdg.arcUp) * -1.5, sdg.arcSide > 0.2 ? 0.15 : 0.5); qrot(C, QH, C); norm(C); vmad(T, T, C, over * (sp.over ?? 0.05) * k); }
    else if (reached && tau > 0) vmad(T, T, N3, 0.035 * k * Math.sin(Math.PI * sat(tau / 0.12)));
    // closing on the target like something thrown: slow to leave the captured path, fastest as it lands
    const cu = sat((tau + (sdg.arcSide > 0.2 || kick ? 0.6 : 0.75)) / (sdg.arcSide > 0.2 || kick ? 0.6 : 0.75)), c = cu * cu * (1 - smooth(0.13, 0.5, tau));
    if (!kick) { d[CURL + s] = mix(d[CURL + s], FIST[0], we); d[THUMB + s] = mix(d[THUMB + s], FIST[1], we); }
    this.landW = kick ? 0 : c; this.landArm = s; if (c > 0.001) this.aim(sp, s, kick, limb, T, c, opp);
    else { if (!kick) this.fistTurn(sp, s, we); else this.kickFoot(sp, s, limb, we); S.trunk(g); S.limbs(g, opp); }
      }
  /**
   * The simulation hits a simplified man; the picture shows one who leans, crouches and covers up. Move the landing point onto the skin
   * that is drawn, or onto the arms that stopped it. Beyond a hand's breadth it is a miss and stays one.
   */
  private readonly aim0 = v3(); private aimT = -1; private aimS = -1;
  /** What he goes for moves as the other man moves. It does not change from one leg of his to the other, or from his head to his arms, between two ticks: a limb on its way could not follow. */
  private steer(T: Vec, v: FView): void { const a = v.s.action, q = this.aim0; if (a.strike === this.aimS && v.t >= this.aimT && this.aimT >= 0) { vsub(D2, T, q); const m = len(D2), top = 0.06 * this.rig.k; if (m > top) vmad(T, q, D2, top / m); } this.aimS = a.strike; this.aimT = v.t; vcopy(q, T); }
  private landOn(T: Vec, dir: Vec, zone: number, res: number, opp: CapsuleSet): void {
    const stopped = res === HitResult.Blocked || res === HitResult.Parried || res < 0 && (this.foeGuard === Guard.High && zone === Zone.Head || this.foeGuard === Guard.Low && zone === Zone.Body), by = opp.by, set = stopped && zone !== Zone.Legs ? opp.arms : zone === Zone.Head ? [by.head] : zone === Zone.Body ? [by.chest, by.belly, by.pelvis] : opp.legs; let best = 9; vset(L1, 0, 0, 0);
    for (const c of set) {
      vsub(L2, c.b, c.a); vsub(L3, T, c.a); const l = L2[0] * L2[0] + L2[1] * L2[1] + L2[2] * L2[2], u = l > 1e-9 ? sat((L2[0] * L3[0] + L2[1] * L3[1] + L2[2] * L3[2]) / l) : 0; vmad(L2, c.a, L2, u); vsub(L3, T, L2); const d = len(L3); if (d - c.r >= best) continue; best = d - c.r;
      // outside him: straight in to the nearest skin. Inside: back out the way the blow came.
      const q = smooth(0.4, 1, d / c.r); vmul(L3, L3, q / Math.max(1e-6, d)); vmad(L3, L3, dir, -(1 - q)); norm(L3); vmad(L1, L2, L3, c.r);
    }
    vlerp(T, T, L1, 1 - smooth(0.35, 0.6, Math.abs(best))); // it goes for where he is drawn from the start: not past him and then back
    if (this.box && !stopped && zone === Zone.Head && Math.abs(best) < 0.35) this.between(T, dir, by.head, opp.arms);
  }
  /** A punch that gets through goes between his gloves or over them, not onto one that is held in front of the face. */
  private between(T: Vec, dir: Vec, head: { a: Vec; b: Vec; r: number }, arms: readonly { a: Vec; b: Vec; r: number }[]): void {
    const k = this.rig.k, room = 0.05 * k; for (let n = 0; n < 3; n++) {
      let near = 9; for (const c of arms) { vsub(L2, c.b, c.a); vsub(L3, T, c.a); const l = dot(L2, L2), u = l > 1e-9 ? sat(dot(L2, L3) / l) : 0; vmad(L2, c.a, L2, u); vsub(L3, T, L2); const d = len(L3) - c.r; if (d < near) { near = d; vcopy(L1, L3); } }
      if (near >= room) return; vmad(L1, L1, dir, -dot(L1, dir)); L1[1] += 0.03 * k; if (norm(L1) < 1e-6) vset(L1, 0, 1, 0); vmad(T, T, L1, 0.7 * (room - near)); // aside, rather up than down, as seen along the blow
      vsub(L2, head.b, head.a); vsub(L3, T, head.a); const l = dot(L2, L2), u = l > 1e-9 ? sat(dot(L2, L3) / l) : 0; vmad(L2, head.a, L2, u); vsub(L3, T, L2); vmad(L3, L3, dir, -0.35 * head.r); norm(L3); vmad(T, L2, L3, head.r); // and back onto the skin, on the side the blow comes from
    }
  }
  /** What the simulation is not going to count is not allowed to touch him either: it stops short of the place it was meant for, or passes in front of it. */
  private passBy(T: Vec, dir: Vec, zone: number, opp: CapsuleSet, clear: number): void {
    const by = opp.by, set = zone === Zone.Head ? [by.head, by.neck, ...opp.arms] : zone === Zone.Body ? [by.chest, by.belly, by.pelvis, ...opp.arms] : opp.legs;
    for (let n = 0; n < 2; n++) for (const c of set) { vsub(L2, c.b, c.a); vsub(L3, T, c.a); const l = dot(L2, L2), u = l > 1e-9 ? sat(dot(L2, L3) / l) : 0; vmad(L2, c.a, L2, u); vsub(L3, T, L2); const d = len(L3), want = c.r + clear; if (d >= want) continue;
      const q = smooth(0.4, 1, d / c.r); vmul(L3, L3, q / Math.max(1e-6, d)); vmad(L3, L3, dir, -(1 - q)); if (this.box) L3[1] *= 0.3; /* a fist goes past beside him, it is not thrown up over him */ norm(L3); vmad(T, L2, L3, want);
    }
  }
  /** The simulation is going to count the blow he is throwing, as things stand (onCourse). */ course = true;
  private fistTurn(sp: StrikeSpec, s: number, w: number): void {
    if (w <= 0 || sp.tip !== 'fist') return; const P = this.solver.pose, R = this.rig, l = R.arm[s], sd = s ? -1 : 1, g = this.g; vsub(D, P.P[l.end], P.P[l.mid]); if (norm(D) < 1e-6) return;
    const n = sp.palm ?? 'down'; vset(F3, n === 'in' ? -sd : n === 'chop' ? -sd * 0.6 : 0, n === 'down' ? -1 : n === 'up' ? 0.75 : n === 'chop' ? -0.6 : -0.12, n === 'up' ? -1 : 0); qrot(F3, QH, F3); if (sp.spin && this.B.past <= 0) { qaxis(Q1, 0, 1, 0, this.turned - (this.spot.lead ? -1 : 1) * sp.spin); qrot(F3, Q1, F3); } vcopy(BALL, F3); if (perp(F3, D) < 0.25) vcopy(F3, BALL); /* knuckles in line with the forearm, whichever way that slopes: a fist that lands with the wrist bent is a slap, and a broken hand */ handFromPalm(Q1, R, s, F3, D); this.solver.turnHand(g.q[s], Q1, s, w); g.d[lo(s) + L_QW] = mix(g.d[lo(s) + L_QW], 1, w);
  }
  private kickFoot(sp: StrikeSpec, s: number, limb: number, w: number): void {
    // instep pointed for a round kick, toes pulled back for a teep, heel driven for a back kick
    const P = this.solver.pose, l = this.rig.leg[s], g = this.g; vsub(D, P.P[l.end], P.P[l.mid]); norm(D); qrot(A, P.W[l.mid], vset(A, 0, 0, 1)); const point = sp.tip === 'shin' ? 0.8 : sp.tip === 'knee' ? 0.55 : sp.tip === 'ball' ? -0.12 : -0.3;
    qcopy(Q1, P.W[l.mid]); qaxis(Q2, 1, 0, 0, point); qmul(Q1, Q1, Q2); qslerp(g.q[limb], g.q[limb], Q1, w); g.d[lo(limb) + L_QW] = 1;
  }
  /** World position of the striking surface. */
  tip(o: Vec, sp: StrikeSpec, s: number): Vec {
    const R = this.rig, P = this.solver.pose, l = sp.tip === 'fist' || sp.tip === 'elbow' ? R.arm[s] : R.leg[s];
    if (sp.tip === 'fist') { vmad(o, R.knuckle[s], R.fingerDir[s], 0.03); return P.point(o, l.end, o); }
    if (sp.tip === 'elbow') { vsub(o, P.P[l.mid], P.P[l.root]); norm(o); return vmad(o, P.P[l.mid], o, 0.035); }
    if (sp.tip === 'knee') { vset(o, 0, 0.01, 0.055 * R.k); return P.point(o, l.mid, o); }
    if (sp.tip === 'shin') { vsub(A2, P.P[l.end], P.P[l.mid]); vmad(o, P.P[l.mid], A2, this.shinAt); vset(A2, 0, 0, 0.04 * R.k); qrot(A2, P.W[l.mid], A2); return vadd(o, o, A2); }
    const h = R.ankleH; vset(o, 0, -h, sp.tip === 'ball' ? 0.14 * R.k : -0.03 * R.k); return P.point(o, l.end, o);
  }
  private aim(sp: StrikeSpec, s: number, kick: boolean, limb: number, T: Vec, c: number, opp: CapsuleSet | undefined, standing = true): void {
    const g = this.g, S = this.solver, P = S.pose, R = this.rig, l = kick ? R.leg[s] : R.arm[s], sd = s ? -1 : 1, two = (): void => { S.loose[limb] = this.landing || !standing; if (kick) S.leg(g, s, undefined); else S.arm(g, s, undefined); };
    if (sp.tip === 'elbow' || sp.tip === 'knee') { this.aimJoint(sp, s, limb, T, c, opp, standing); return; }
    if (sp.tip !== 'shin') {
      // A target beyond the limb is reached with the hips, and hips take the whole extension to get there. Left to the
      // exact pass below they would cover the distance in the one frame in which the blow lands.
      const root = P.P[l.root]; vsub(C, T, root); const short = norm(C) - (l.a + l.b + (kick ? 0.1 : 0.07) * R.k) * 0.985;
      if (short > 0.004) { const mv = Math.min(short, kick ? 0.45 : 0.3) * (standing ? Math.sqrt(c) : this.stooped); g.pelvis[0] += C[0] * mv; g.pelvis[2] += C[2] * mv; g.pelvis[1] += C[1] * mv * 0.5; }
    }
    for (let it = 0; it < 8; it++) {
      if (standing && it) this.keepLegs(kick ? s : -1); S.trunk(g); if (it === 0) S.caps.update(); two(); if (!kick) { this.fistTurn(sp, s, c); two(); } else { this.kickFoot(sp, s, limb, 1); two(); }
      this.tip(A, sp, s); vsub(B, T, A); this.weaponError = len(B); if (this.weaponError < 0.004) break;
      vmad(g.pos[limb], g.pos[limb], B, it === 0 ? c : c * 0.95);
      const miss = S.miss[limb]; if (it > 0 && miss > 0.003) { vcopy(C, B); const q = norm(C), mv = Math.min(kick ? 0.1 : 0.06, q) * (kick ? 0.8 : 0.6) * c; g.pelvis[0] += C[0] * mv; g.pelvis[2] += C[2] * mv; g.pelvis[1] += C[1] * mv * 0.5; vset(D, 1, 0, 0); qrot(D, g.chestQ, D); if (!kick) { qaxis(Q1, D[0], D[1], D[2], Math.min(0.05, mv)); qmul(g.chestQ, Q1, g.chestQ); } }
      if (c < 0.999) break; // only a blow that is landing has to be exact
    }
    if (standing) this.keepLegs(kick ? s : -1); S.trunk(g); if (kick) this.bring(); S.limbs(g, opp); this.tip(A, sp, s); this.weaponError = dist(A, T);
  }

  /** Elbows and knees: the joint itself lands, so the body carries it there and the outer segment folds out of the way. */
  private aimJoint(sp: StrikeSpec, s: number, limb: number, T: Vec, c: number, opp: CapsuleSet | undefined, standing: boolean): void {
    const g = this.g, S = this.solver, P = S.pose, arm = limb < 2, l = arm ? this.rig.arm[s] : this.rig.leg[s], sd = s ? -1 : 1, tip = arm ? 0.035 : 0.055 * this.rig.k, f = sp.fold!; vset(F3, sd * f[0], f[1], f[2]); qrot(F3, QH, F3); norm(F3); let left = 0.34;
    for (let it = 0; it < 7; it++) {
      if (standing && it) this.keepLegs(arm ? -1 : s); S.trunk(g); if (!arm) P.fk(l.root); vsub(C, T, P.P[l.root]); const e = norm(C) - l.a - tip; if (Math.abs(e) < 0.003) break;
      const mv = clampN(e, -0.1, Math.min(0.14, left)) * c; left -= Math.max(0, mv); const lean = arm ? 0.55 : 0.2; for (let k = 0; k < 3; k++) g.pelvis[k] += C[k] * mv * (1 - lean) * (k === 1 && arm ? 0.5 : 1);
      // the rest of the distance comes from folding the trunk over the blow
      vsub(D, P.P[l.root], g.pelvis); const lv = Math.max(0.3, len(D)); vset(E3, 0, 1, 0); cross(D, E3, C); vmul(D, D, (mv * lean) / lv); if (!arm) vmul(D, D, -1); qexp(Q1, D); qmul(g.chestQ, Q1, g.chestQ);
    }
    if (standing) this.keepLegs(arm ? -1 : s); S.trunk(g); S.loose[limb] = this.landing || !standing; S.caps.update(); if (!arm) P.fk(l.root); vsub(C, T, P.P[l.root]); norm(C); vcopy(F4, F3); S.joint(g, limb, C, F4, c); S.limbs(g, opp, limb); this.tip(A, sp, s); this.weaponError = dist(A, T);
  }

  // ------------------------------------------------------------------ being hit
  /** What blows are doing to him (shock.ts), and that in the terms of the pose: each hand, each knee. */
  private readonly idle: Idle; private quiet = 0; private keen = 0; /** 0..1 the other man is in trouble */ foeHurt = 0; /** he has just been hit and is still reeling from it: the next blow goes for where his head really is, and not where he would hold it */ shaken = false; /** the other man is throwing something: be where the simulation hits him */ threat = false; /** how he covers up: a blow is thrown at his arms then, before anybody says that they have stopped it */ foeGuard = 0;
  readonly shock = new Shock(); private readonly armKick = [v3(), v3()]; private readonly kneeKick = [v3(), v3()];
  private reactTrunk(v: FView, standing: boolean): void {
    const q = this.shock, g = this.g, k = this.rig.k; q.step(v.s, Math.round(v.tick - v.ahead), v.yaw, DT, this.stunW); this.inertia.jolt = q.jolt;
    if (standing) { vcopy(this.live.twist, q.trunk.x); vmul(E3, q.over, 0.62 * q.fold); } else vmad(E3, q.trunk.x, q.over, 0.62 * q.fold); qexp(Q1, E3); qmul(g.chestQ, Q1, g.chestQ); vmul(E3, E3, 0.3); qexp(Q1, E3); qmul(g.pelvisQ, Q1, g.pelvisQ); // the hips tip a little with the trunk
    g.d[HUNCH] += 0.42 * q.fold; vadd(g.pelvis, g.pelvis, q.hips.x); cross(C, q.over, UP); vmad(g.pelvis, g.pelvis, C, -0.1 * k * q.fold); g.pelvis[1] -= Math.max(-0.015, q.give) + 0.1 * k * q.fold; // folding forward sends the hips back and the knees give
    vset(A, 0, 0.13 * k, 0); cross(D, q.neck.x, A);
    for (let i = 0; i < 2; i++) { vmad(this.armKick[i], q.arm[i].x, D, -0.7); vcopy(this.kneeKick[i], q.knee[i].x); } // hands belong to the shoulders: they do not snap back with the head
    if (!standing) return;
    for (let i = 0; i < 2; i++) if (q.spare[i] > 0.01) { const o = this.feet.f[1 - i], w = 0.42 * q.spare[i]; if (o.held) continue; g.pelvis[0] += (o.x - g.pelvis[0]) * w; g.pelvis[2] += (o.z - g.pelvis[2]) * w; const f = this.feet.f[i]; if (f.down) f.heel = Math.max(f.heel, 0.34 * q.spare[i]); }
    if (q.swept >= 0) { const f = this.feet.f[q.swept]; if (f.down && !f.held && this.feet.f[1 - q.swept].down) { const l = Math.max(0.02, Math.hypot(q.sweep[0], q.sweep[2])), v = Math.min(3.4, l * 21) / l; this.feet.knock(q.swept, q.sweep[0], q.sweep[2], q.sweep[0] * v, q.sweep[2] * v, l * 13, 0.36); } }
  }
  private reactHead(standing = false): void { const q = this.shock; if (standing) { vmad(this.live.snap, q.neck.x, q.trunk.x, 0.6); vmul(E3, q.over, 0.4 * q.fold); } else { vmad(E3, q.neck.x, q.trunk.x, 0.6); vmad(E3, E3, q.over, 0.4 * q.fold); } qexp(QE, E3); qmul(this.g.headQ, QE, this.g.headQ); }
  /** The elbow comes down over the place that hurts. */
  private coverUp(s: number): void { const w = this.shock.cover[s]; if (w < 0.01) return; const g = this.g, sd = s ? -1 : 1, k = this.rig.k; vset(A, sd * 0.03 * k, -0.17 * k, 0.24 * k); qrot(A, g.chestQ, A); vadd(A, A, this.solver.pose.P[this.rig.arm[s].root]); vlerp(g.pos[s], g.pos[s], A, 0.7 * w); vset(B, sd * 0.12, -1, -0.12); qrot(B, g.chestQ, B); vlerp(g.pole[s], g.pole[s], B, 0.8 * w); norm(g.pole[s]); }
}
/**
 * How a man who is still there catches himself, and when, in seconds after the blow: the masses let go of him, he has caught himself, he begins to cover up, he has.
 * What knocks him over hard he takes on his back before he gets an elbow under him; from the rest he sits down on his hands. No two times the same.
 */
type Catch = readonly (readonly [pose: BodyPose, from: number, to: number])[];
const CATCH: Record<'winded' | 'sat' | 'propped' | 'laid', Catch> = { winded: [[WINDED, 0.55, 0.95], [CURLED, 1.02, 1.72]], sat: [[SAT, 0.24, 0.5], [DOWN, 0.9, 1.65]], propped: [[PROPPED, 0.3, 0.6], [DOWN, 0.95, 1.7]], laid: [[DOWN, 0.48, 1.15]] };
const catchOf = (f: FallState): Catch => { if (f.region === Region.Body) return CATCH.winded; const u = (f.seed * 13.7) % 1, hard = f.region === Region.Head ? sat((f.mag - 0.5) / 0.7) : 0; return u < 0.6 - 0.35 * hard ? CATCH.sat : u < 0.9 - 0.25 * hard ? CATCH.propped : CATCH.laid; };
/** Ways up: from where, through what and when (each runs into the next), when he starts to stand, and when and how high the front foot steps. Shares of the time it takes. */
interface Way { from: BodyPose; via: readonly (readonly [BodyPose, number, number])[]; up: number; foot: readonly [number, number, number] }
const QUICKLY: Way = { from: DOWN, via: [[SIT, 0, 0.32], [RISE, 0.2, 0.64]], up: 0.5, foot: [0, 0.26, 0.04] }, SLOWLY: Way = { from: DOWN, via: [[SIT, 0, 0.26], [SHIN, 0.17, 0.5], [KNEEL, 0.42, 0.7]], up: 0.6, foot: [0, 0.22, 0.03] }, FROM_SIDE: Way = { from: CURLED, via: [[KNEEL, 0, 0.58]], up: 0.5, foot: [0.2, 0.55, 0.05] };
/** Where a conscious man stays until he gets up: on his back facing the other one, or curled round his liver. */ const restOf = (f: FallState): BodyPose => (f.region === Region.Body ? CURLED : DOWN);
/** A hurt man's feet: wide, quick, never where he meant them. */ const REEL = { rest: 0.2, seed: 77, shuffle: 0.1 };
/** How far up on its toes the back foot comes behind a punch, of what the techniques ask for: heel a hand's breadth off, not on tiptoe. */ const HEEL = 0.62;
/** Fastest the head of a falling man turns, radians a tick. */ const WHIP = 0.4;
/** Fastest a standing foot turns on its ball, radians a tick. */ const PIVOT = 0.17;
/** When a fist on a flying or turning body is let go, share of the time until it lands. */ const GOES = 0.76;
const R0_ = v3(), H0_ = v3(), Q1_ = v3(), ZERO = v3(), kK = v3(), kF = v3(), kP = q4(), kC = q4();
const KA = new Float64Array(8), KB = new Float64Array(8), OF = v3(), HANGS = { tip: 'knee' } as StrikeSpec;
const STAND = [false, false], TRAIL = [false, false], BALL = v3(), ID = q4(), IDLE: Beat = { u: 0, past: -99, q: 0, S: 1, R: 1 };
const FA = v3(), FB = v3(), L1 = v3(), L2 = v3(), L3 = v3(), D2 = v3(), F4 = v3(), A2 = v3(), HC = v3(), NB = v3(), QG = q4();
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const qrotY = (o: Vec, a: Vec, y: number): Vec => { const c = Math.cos(y), s = Math.sin(y); return vset(o, a[0] * c + a[2] * s, a[1], -a[0] * s + a[2] * c); };
const NOWHERE = { x: 0, z: 0, yaw: 0 } as FView, SA = q4(), SB = q4(), SC = q4(), SV = v3(), SM = v3(), SE = v3(), SH = v3();
/** When a man on his knees goes over, s after the blow. */ const SWING = [1.02, 1.72] as const;
const HU = v3(), HX = v3();
const LINK: Link = { heading: 0, x: 0, z: 0, blow: 0, u: 0, past: 0, S: 1, turns: 0, next: false, whole: false };
