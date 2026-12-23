/**
 * Paired poses: PairPose data (anim/grapple/poses) -> goals for both bodies, with grips that stay on the
 * other body. Frame: see grapple/poseSpec.ts. Pure TypeScript, runs in Node.
 */
import { type Quat, type Vec, cross, dot, len, norm, perp, q4, qangle, qaxis, qbasis, qconj, qcopy, qexp, qlog, qlook, qmul, qrot, qrel, qrotInv, qset, qslerp, smooth, twistAngle, v3, vadd, vcopy, vmad, vmul, vset, vsub } from '../core/q';
import type { BodyPose, LimbGoal, PairPose, V3 } from './grapple/poseSpec';
import { CURL, FL, Goals, L_QW, THUMB, lo } from './goals';
import { BodySolver, type CapsuleSet, LIMITS } from './solver';
import { closest, segSeg } from './collide';
import type { Rig } from '../body/rig';
import { Press } from './grapple/press';
import { R2D, RANGE, armCost, hipRange, legCost, socket } from './anatomy';

export interface Frame { x: number; z: number; yaw: number }
/** A limb held to a point on a body: 0 none, 1 own body, 2 the opponent. */
export interface Hold { who: 0 | 1 | 2; anchor: string; off: Vec; hasOff: boolean; dir: Vec | null; planted: boolean; /** goals already carry a finished orientation (they come from the standing layer) */ raw?: boolean }
export interface BodyGoals { g: Goals; hold: Hold[] }
export const GRIPS: Record<string, [curl: number, thumb: number]> = { open: [0.16, 0.12], fist: [1, 1], cup: [0.34, 0.1], hook: [0.6, 0.05], clasp: [0.62, 0.55], post: [0.06, 0.1] };
const swapLR = (n: string): string => (n.endsWith('L') ? n.slice(0, -1) + 'R' : n.endsWith('R') ? n.slice(0, -1) + 'L' : n);
const A = v3(), B = v3(), C = v3(), D = v3(), E3 = v3(), Q1 = q4(), Q2 = q4(), HIT = closest();

export const newBodyGoals = (): BodyGoals => ({ g: new Goals(), hold: [0, 1, 2, 3].map(() => ({ who: 0, anchor: '', off: v3(), hasOff: false, dir: null, planted: false })) });

/** Author data -> goals in the grapple frame. `mirror` = side 1. */
export function poseToGoals(p: BodyPose, rig: Rig, mirror: boolean, out: BodyGoals): BodyGoals {
  const m = mirror ? -1 : 1, k = rig.k, g = out.g, set = (o: Vec, v: V3, s = 1): Vec => vset(o, v[0] * m * s, v[1] * s, v[2] * s);
  set(g.pelvis, p.pelvis.at, k); qlook(g.pelvisQ, set(A, p.pelvis.fwd), set(B, p.pelvis.up)); qlook(g.chestQ, set(A, p.chest.fwd), set(B, p.chest.up));
  set(A, p.head.look); if (p.head.up) set(B, p.head.up); else set(B, p.chest.up); qlook(g.headQ, A, B);
  const L: LimbGoal[] = mirror ? [p.handR, p.handL, p.footR, p.footL] : [p.handL, p.handR, p.footL, p.footR];
  for (let i = 0; i < 4; i++) {
    const s = L[i], h = out.hold[i], q = lo(i) + L_QW, side = i & 1, e = side ? -1 : 1; h.dir = s.dir ? set(v3(), s.dir) : null; h.planted = false;
    if (Array.isArray(s.at)) { h.who = 0; set(g.pos[i], s.at, k); h.planted = i >= FL && s.at[1] * k < 0.11; }
    else { const [who, name] = s.at.on.split('.'); h.who = who === 'own' ? 1 : 2; h.anchor = mirror ? swapLR(name) : name; h.hasOff = !!s.at.off; if (s.at.off) set(h.off, s.at.off); else vset(h.off, 0, 0, 0); vset(g.pos[i], 0, 0, 0); }
    // unspecified elbows hang down and out, unspecified knees go with the hips
    if (s.pole) { set(g.pole[i], s.pole); norm(g.pole[i]); }
    else if (i < 2) { vset(A, 0.55 * e, -0.75, -0.35); qrot(g.pole[i], g.chestQ, A); } else { vset(A, 0.3 * e, 0, 1); qrot(g.pole[i], g.pelvisQ, A); norm(g.pole[i]); }
    g.d[q] = h.dir || h.who === 2 && i < 2 ? 1 : 0;
    if (i < 2) { const c = GRIPS[s.grip ?? (h.who ? 'cup' : 'open')]; g.d[CURL + i] = c[0]; g.d[THUMB + i] = c[1]; }
  }
  return out;
}
/** Grapple frame -> world. */
export function toWorld(l: Goals, f: Frame, out: Goals): void {
  if (out !== l) out.copy(l); const c = Math.cos(f.yaw), s = Math.sin(f.yaw); Q1[0] = 0; Q1[1] = Math.sin(f.yaw / 2); Q1[2] = 0; Q1[3] = Math.cos(f.yaw / 2);
  const pt = (v: Vec, x: number, z: number): void => { const a = v[0], b = v[2]; v[0] = a * c + b * s + x; v[2] = -a * s + b * c + z; };
  pt(out.pelvis, f.x, f.z); for (const q of [out.pelvisQ, out.chestQ, out.headQ, ...out.q]) qmul(q, Q1, q);
  for (let i = 0; i < 4; i++) { pt(out.pos[i], f.x, f.z); pt(out.pole[i], 0, 0); }
}
export function dirToWorld(o: Vec, d: Vec, yaw: number): Vec { const c = Math.cos(yaw), s = Math.sin(yaw); return vset(o, d[0] * c + d[2] * s, d[1], -d[0] * s + d[2] * c); }

/** World rotation that points the palm along n with the fingers continuing the forearm. */
export function handFromPalm(o: Quat, rig: Rig, s: number, n: Vec, forearm: Vec, was?: Vec | null): Quat {
  const y = vmul(C, n, -1); norm(y); const z = vcopy(D, forearm); // an arm that comes straight at the surface says nothing about where the fingers go: then they stay where they are
  if (was) { vcopy(E3, was); perp(E3, y); vadd(z, z, vmul(E3, E3, 0.55)); } if (perp(z, y) < 0.2) { vset(E3, 0, 1, 0); vmad(z, z, E3, 0.3); perp(z, y); } cross(E3, y, z); qbasis(Q1, E3, y, z); qconj(Q2, rig.handFrame[s]); return qmul(o, Q1, Q2);
}

const HP = v3(), HQ4 = q4(), WAS = v3();
/** Where one hold wants a limb right now: position into HP, orientation into HQ4, returns the orientation weight. */
function holdTarget(h: Hold, i: number, g: Goals, me: BodySolver, opp: BodySolver, dirYaw: number): number {
  const s = i & 1, limb = i < 2 ? me.rig.arm[s] : me.rig.leg[s], P = me.pose; vcopy(HP, g.pos[i]); if (h.raw) { qcopy(HQ4, g.q[i]); return g.d[lo(i) + L_QW]; }
  if (h.who) {
    const t = h.who === 1 ? me : opp, an = t.rig.anchors[h.anchor]; vadd(A, an.off, h.off); t.pose.point(HP, an.bone, A);
    if (i >= FL && h.who === 2 && !h.hasOff) { surfaceNormal(B, t, h.anchor); vmad(HP, HP, B, 0.045); } // an ankle hooked on somebody sits its own radius off the skin
  }
  vsub(D, P.P[limb.end], P.P[limb.mid]); norm(D); qset(HQ4, 0, 0, 0, 1);
  const was = i < 2 && me.placed(i) ? qrot(WAS, P.W[limb.end], me.rig.fingerDir[s]) : null;
  if (i < 2) {
    if (h.dir) { dirToWorld(A, h.dir, dirYaw); vcopy(B, D); handFromPalm(HQ4, me.rig, s, A, B, was); return 1; }
    if (h.who) { surfaceNormal(A, h.who === 1 ? me : opp, h.anchor); vmul(A, A, -1); vcopy(B, D); handFromPalm(HQ4, me.rig, s, A, B, was); return h.who === 2 ? 0.85 : 0.6; }
  } else if (h.dir) {
    dirToWorld(A, h.dir, dirYaw); norm(A); vmul(B, D, -1);
    if (h.planted && Math.abs(A[1]) < 0.35) { const w = smooth(0.14, 0.34, P.P[limb.mid][1]); A[1] *= 1 - w; norm(A); vset(C, 0, 1, 0); for (let q = 0; q < 3; q++) B[q] += (C[q] - B[q]) * w; } // a knee up means a flat sole, a knee down means laces on the mat
    qlook(HQ4, A, B); return 1;
  }
  return 0;
}
/** Put anchored limbs where the live bodies are, and orient hands and feet. dirYaw = rotation of the grapple frame. */
export function updateHolds(b: BodyGoals, me: BodySolver, opp: BodySolver, dirYaw: number): void {
  for (let i = 0; i < 4; i++) { b.g.d[lo(i) + L_QW] = holdTarget(b.hold[i], i, b.g, me, opp, dirYaw); vcopy(b.g.pos[i], HP); qcopy(b.g.q[i], HQ4); }
}
const AX = v3();
/** Outward direction of the skin at an anchor (away from the bone it sits on). */
export function surfaceNormal(o: Vec, b: BodySolver, name: string): Vec {
  const a = b.rig.anchors[name], r = b.rig.rest, i = a.bone; let child = -1; for (let j = i + 1; j < b.rig.n; j++) if (b.rig.parent[j] === i && /^(hand|farm|shin|foot|neck|head|spine|chest|upper)/.test(b.rig.names[j])) { child = j; break; }
  vcopy(o, a.off); if (child >= 0) { vset(AX, r[child * 3] - r[i * 3], r[child * 3 + 1] - r[i * 3 + 1], r[child * 3 + 2] - r[i * 3 + 2]); norm(AX); if (perp(o, AX) < 0.012) vset(o, 0, 0, 1); } else norm(o);
  return qrot(o, b.pose.W[i], o);
}

/** Push torsos apart and off the canvas. Returns the largest overlap found. */
export function separate(top: BodySolver, bot: BodySolver, gt: Goals, gb: Goals, slack = 0.04): number {
  let worst = 0; vset(A, 0, 0, 0); let n = 0;
  for (const p of top.caps.torso) for (const q of bot.caps.torso) {
    if (p.name === 'neck' || q.name === 'neck') continue; segSeg(HIT, p.a, p.b, q.a, q.b); const d = p.r + q.r - slack - HIT.d; if (d > 0) { if (d > worst) worst = d; vmad(A, A, HIT.n, d * d); n++; }
  }
  if (n) { norm(A); const share = Math.max(0.5, Math.abs(A[1])); vmad(gt.pelvis, gt.pelvis, A, Math.min(worst, 0.08) * share); if (share < 1) vmad(gb.pelvis, gb.pelvis, A, -Math.min(worst, 0.08) * (1 - share)); }
  for (const [s, g] of [[top, gt], [bot, gb]] as const) { const f = floorPush(s.caps); if (f > 0) g.pelvis[1] += f; }
  return worst;
}
/** How far any torso volume is below the canvas. */
export function floorPush(c: CapsuleSet): number { let f = 0; for (const t of c.torso) { const y = t.r * (t.name === 'head' ? 0.9 : 1) - 0.012 - Math.min(t.a[1], t.b[1]); if (y > f) f = y; } return f; }

/** Arms and legs half bent in front of him, whatever this body was solved for before. */
function neutral(s: BodySolver, g: Goals): void { for (let i = 0; i < 4; i++) { const e = i & 1 ? -1 : 1, q = i < 2 ? g.chestQ : g.pelvisQ; vset(A, 0.12 * e, i < 2 ? -0.22 : -0.45, i < 2 ? 0.3 : 0.4); qrot(A, q, A); vadd(g.pos[i], s.pose.P[i < 2 ? s.rig.arm[i].root : s.rig.leg[i - 2].root], A); g.d[lo(i) + L_QW] = 0; } s.limbs(g); s.forget(); }

/** Solve one static pair pose into both solvers. Goals come back in world space inside `gt`/`gb`. */
export function solvePair(pose: PairPose, mirror: boolean, f: Frame, top: BodySolver, bot: BodySolver, gt = newBodyGoals(), gb = newBodyGoals(), passes = 6): { top: BodyGoals; bottom: BodyGoals } {
  poseToGoals(pose.top, top.rig, mirror, gt); poseToGoals(pose.bottom, bot.rig, mirror, gb); toWorld(gt.g, f, gt.g); toWorld(gb.g, f, gb.g);
  const moved = [v3(), v3()], S = [top, bot], G = [gt, gb];
  top.trunk(gt.g); bot.trunk(gb.g); top.caps.update(); bot.caps.update();
  // arms and legs start from the same place whatever these two bodies were solved for before: grips on each other's wrists have more than one answer, and it must not depend on the order in which poses are asked for
  for (let b = 0; b < 2; b++) { const g = G[b].g, s = S[b]; for (let i = 0; i < 4; i++) if (G[b].hold[i].who) { const e = i & 1 ? -1 : 1, q = i < 2 ? g.chestQ : g.pelvisQ; vset(A, 0.12 * e, i < 2 ? -0.22 : -0.45, i < 2 ? 0.3 : 0.4); qrot(A, q, A); vadd(g.pos[i], s.pose.P[i < 2 ? s.rig.arm[i].root : s.rig.leg[i - 2].root], A); g.d[lo(i) + L_QW] = 0; } s.limbs(g); s.forget(); }
  for (let it = 0; it < passes; it++) {
    updateHolds(gt, top, bot, f.yaw); updateHolds(gb, bot, top, f.yaw); top.limbs(gt.g, bot.caps); bot.limbs(gb.g, top.caps);
    if (it >= passes - 2) continue; // the last passes only settle grips
    for (let b = 0; b < 2; b++) { // a hold that is out of reach pulls the body in, within reason
      // standing men bend their knees to a shorter one; nobody is lifted off the canvas, or pulled down onto the other man, by his own reach
      vset(B, 0, 0, 0); let w = 0;
      for (let i = 0; i < 4; i++) { const miss = S[b].miss[i]; if (miss < 0.004 || G[b].hold[i].who !== 2) continue; const l = i < 2 ? S[b].rig.arm[i & 1] : S[b].rig.leg[i & 1]; vsub(C, G[b].g.pos[i], S[b].pose.P[l.root]); norm(C); vmad(B, B, C, miss); w++; }
      if (!w) continue; vmul(B, B, 0.7 / w); const left = 0.16 - len(moved[b]); if (left <= 0) continue; const m = len(B); if (m > left) vmul(B, B, left / m); const h = G[b].g.pelvis[1]; B[1] *= h < 0.24 ? 0 : h < 0.65 ? 0.25 : 0.6; vadd(moved[b], moved[b], B); vadd(G[b].g.pelvis, G[b].g.pelvis, B);
    }
    for (let k = 0; k < 3; k++) { const deep = separate(top, bot, gt.g, gb.g); top.trunk(gt.g); bot.trunk(gb.g); top.caps.update(); bot.caps.update(); if (deep < 0.004) break; }
  }
  updateHolds(gt, top, bot, f.yaw); updateHolds(gb, bot, top, f.yaw); top.limbs(gt.g, bot.caps); bot.limbs(gb.g, top.caps);
  return { top: gt, bottom: gb };
}

/** A pose solved once for a given couple, in the grapple frame. by[i] = goals of FIGHTER i. */
export interface PairKeyGoals { by: [BodyGoals, BodyGoals]; /** which side of each other's trunk everything lies on (grapple/press.ts); missing = standing men */ sides?: Float32Array }
/** The same thing on the other side: two bodies are alike left and right. */
export function mirrorKey(k: PairKeyGoals): PairKeyGoals { return { by: k.by.map((b) => ({ g: new Goals().mirror(b.g), hold: [1, 0, 3, 2].map((l) => { const h = b.hold[l]; return { ...h, anchor: swapLR(h.anchor), off: v3(-h.off[0], h.off[1], h.off[2]), dir: h.dir ? v3(-h.dir[0], h.dir[1], h.dir[2]) : null }; }) })) as PairKeyGoals['by'] }; }
/** Solved keys by pose, then by role assignment and side. Shared between players of the same couple. */
export type KeyCache = Map<PairPose, PairKeyGoals[]>;
/** How high, metres. */ const LIFT = 0.3;
const ORIGIN: Frame = { x: 0, z: 0, yaw: 0 };
/**
 * Plays between two pair keys on live bodies. Trunks blend, grips are re-aimed at the bodies as they are
 * this frame, so hands stay on the wrist they hold all the way through a transition.
 */
export class PairPlayer {
  /** Keys nobody had solved when they were needed: each one cost a frame. */ late = 0;
  private readonly wa: [BodyGoals, BodyGoals] = [newBodyGoals(), newBodyGoals()]; private readonly wb: [BodyGoals, BodyGoals] = [newBodyGoals(), newBodyGoals()];
  readonly out: [Goals, Goals]; private readonly press: Press; private readonly kpress: Press; /** keys are solved on spare bodies: the live ones hold the picture on screen */ private readonly ks: [BodySolver, BodySolver];
  /** `out`: the fighters' own goal buffers, so whatever acts on a standing man (blows, breath) also acts on a held one. */
  constructor(readonly s: [BodySolver, BodySolver], out: [Goals, Goals] = [new Goals(), new Goals()], private readonly cache: KeyCache = new Map()) { this.out = out; this.ks = [new BodySolver(s[0].rig), new BodySolver(s[1].rig)]; for (const k of this.ks) k.close = true; this.press = new Press(s); this.kpress = new Press(this.ks); }
  /** Solved once per pose object, role assignment and side. `_id` is only for the caller's own readability. */
  key(_id: string, pose: PairPose, top: number, mirror: boolean): PairKeyGoals {
    let c = this.cache.get(pose); if (!c) this.cache.set(pose, (c = [])); const k = top * 2 + (mirror ? 1 : 0); let r = c[k];
    if (!r) { this.late++; for (const k of this.ks) k.forget(); const t = newBodyGoals(), b = newBodyGoals(); solvePair(pose, mirror, ORIGIN, this.ks[top], this.ks[1 - top], t, b); r = { by: top === 0 ? [t, b] : [b, t] }; this.firm(r); c[k] = r; }
    return r;
  }
  /** A solved key: nobody inside anybody, and a note of who is on which side of what. */
  private firm(r: PairKeyGoals): void {
    const K = this.ks, by = r.by, P = this.kpress, G: [Goals, Goals] = [by[0].g, by[1].g], aim = (i: number): void => { updateHolds(by[i], K[i], K[1 - i], 0); roomy(G[i], K[i]); }; P.between(null, null, 0);
    P.project(G, aim, by.map((x) => x.hold.map((h, l) => firmness(h, l, x.g.pos[l]))), 5, 3, false);
    // free limbs keep what the bodies made of them; what is held is found again on the live bodies every frame
    for (let i = 0; i < 2; i++) for (let l = 0; l < 4; l++) if (!by[i].hold[l].who) { vadd(G[i].pos[l], G[i].pos[l], P.off[i][l]); P.off[i][l].fill(0); }
    for (let p = 0; p < 3; p++) for (let i = 0; i < 2; i++) { aim(i); this.bend(G[i], P, i, K[i]); K[i].limbs(G[i], K[1 - i].caps); } r.sides = P.sides(); for (const k of K) k.led.fill(false);
  }
  private bend(g: Goals, P: Press, i: number, s: BodySolver): void { for (let l = 0; l < 4; l++) { vadd(g.pos[l], g.pos[l], P.off[i][l]); const b = P.bend[i][l], on = b[0] !== 0 || b[1] !== 0 || b[2] !== 0; s.led[l] = on; if (on) vcopy(g.pole[l], b); } roomy(g, s); for (let l = 0; l < 4; l++) bearable(g, s, l); for (let q = 0; q < 2; q++) easy(g, s, q); }
  /** Goals only: u = 0 at a, 1 at b. Call finish() afterwards (possibly after adding motion on top). */
  mix(a: PairKeyGoals, fa: Frame, b: PairKeyGoals, fb: Frame, u: number): void {
    for (let i = 0; i < 2; i++) { toWorld(a.by[i].g, fa, this.wa[i].g); this.wa[i].hold = a.by[i].hold; toWorld(b.by[i].g, fb, this.wb[i].g); this.wb[i].hold = b.by[i].hold; }
    this.press.between(a.sides ?? null, b.sides ?? null, u); this.start(fa, fb, u);
  }
  /** A man on his back who turns over to get at a leg lifts his hips to do it: turned where they lie, his own thighs would have to go through the canvas. */
  turnOver(): void { const u = this.u, w = (4 * u * (1 - u)) ** 1.5; if (w > 0.01) for (let i = 0; i < 2; i++) { const o = this.out[i]; o.pelvis[1] += LIFT * w * smooth(0.7, 1.8, qangle(this.wa[i].g.pelvisQ, this.wb[i].g.pelvisQ)) * (1 - smooth(0.3, 0.5, o.pelvis[1])); } }
  private start(fa: Frame, fb: Frame, u: number): void { this.fa = fa; this.fb = fb; this.u = u; for (let i = 0; i < 2; i++) { const o = this.out[i], a = this.wa[i].g, b = this.wb[i].g; o.blend(a, b, u); spine(o, a, b, u); if (u > 0 && u < 1) for (let l = 0; l < 4; l++) turnPole(o.pole[l], a, b, o, l, u); } }
  /** Coming together or letting go: one end of the blend is the standing layer (world goals), the other a pair key. */
  mixStanding(stand: [Goals, Goals], b: PairKeyGoals, fb: Frame, u: number): void {
    for (let i = 0; i < 2; i++) { this.wa[i].g.copy(stand[i]); this.wa[i].hold = RAW; toWorld(b.by[i].g, fb, this.wb[i].g); this.wb[i].hold = b.by[i].hold; } this.press.between(null, b.sides ?? null, u); this.start(fb, fb, u);
  }
  private fa: Frame = ORIGIN; private fb: Frame = ORIGIN; private u = 0;
  /** Re-aim grips and solve both bodies. */
  finish(top: number, passes = 3, dt = 0): void {
    const S = this.s, G = this.out, P = this.press; void top;
    for (let i = 0; i < 2; i++) { S[i].trunk(G[i]); S[i].caps.update(); }
    const aim = (i: number): void => { this.aim(i); if (this.nudge) for (let l = 0; l < 4; l++) { const n = this.nudge[i][l]; if (n[0] || n[1] || n[2]) { vadd(G[i].pos[l], G[i].pos[l], n); if (l >= FL && G[i].pos[l][1] < 0.06) G[i].pos[l][1] = 0.06; } } for (let s = 0; s < 2; s++) if (this.feet?.[i][s]) this.feet[i][s]!(G[i]); roomy(G[i], S[i]); }, u = this.u;
    for (let i = 0; i < 2; i++) { aim(i); S[i].led.fill(true); S[i].limbs(G[i], S[1 - i].caps); for (let l = 0; l < 4; l++) this.tight[i][l] = l >= FL && this.feet?.[i][l - FL] ? 1 : firmness(this.wa[i].hold[l], l, this.wa[i].g.pos[l]) * (1 - u) + firmness(this.wb[i].hold[l], l, this.wb[i].g.pos[l]) * u; }
    P.play(G, aim, this.tight, dt);
    for (let p = 1; p < passes; p++) for (let i = 0; i < 2; i++) { if (p === 1 && tip(G[i], S[i])) { S[i].trunk(G[i]); S[i].caps.update(); } aim(i); this.bend(G[i], P, i, S[i]); S[i].limbs(G[i], S[1 - i].caps); }
  }
  /** Somebody else has put the bodies there: what presses on what is asked for again from here. */ adopt(): void { this.press.forget(); for (const s of this.s) s.led.fill(false); }
  set calm(v: number) { this.press.calm = v; }
  /** They were not holding each other: nothing carries over. */ forget(): void { this.press.forget(); }
  private readonly tight = [[0, 0, 0, 0], [0, 0, 0, 0]];
  /** A man who has leaned into a blow, taken back out of the man he hits. */
  clear(i: 0 | 1): number { return this.press.clear(i, this.out[i]); }
  /** Metres added to each hand and foot after it has been aimed (grapple/effort.ts). */ nudge: readonly (readonly Vec[])[] | null = null;
  /** Overrides for planted feet: [fighter][foot] writes the foot goal after grips are aimed. */
  feet: (((g: Goals) => void) | null)[][] | null = null;
  /**
   * From grip a to grip b. Straight, unless the straight line would drag the hand or foot close past its own shoulder or
   * hip, where a limb would have to whip round: then it goes round at full length (`front` = by which way).
   */
  private arc(o: Vec, a: Vec, b: Vec, root: Vec, front: Vec, u: number): void {
    vsub(A, a, root); vsub(B, b, root); const la = len(A), lb = len(B); vsub(C, B, A); const cc = C[0] * C[0] + C[1] * C[1] + C[2] * C[2], t = cc > 1e-8 ? Math.max(0, Math.min(1, -(A[0] * C[0] + A[1] * C[1] + A[2] * C[2]) / cc)) : 0; vmad(D, A, C, t); const w = 1 - smooth(0.45, 0.8, len(D) / Math.max(1e-4, Math.min(la, lb))); for (let k = 0; k < 3; k++) o[k] = a[k] + (b[k] - a[k]) * u; if (w <= 0 || la < 1e-3 || lb < 1e-3) return;
    vmul(A, A, 1 / la); vmul(B, B, 1 / lb); between(C, A, B, front, u); const L = la + (lb - la) * u; for (let k = 0; k < 3; k++) o[k] += (root[k] + C[k] * L - o[k]) * w; if (o[1] < 0.06) o[1] = 0.06;
  }
  /** For laying out a whole movement (grapple/track.ts): every hand and foot goes in its own time, and through the air. [man * 4 + limb] */ readonly phase = new Float64Array(8); /** ...and by a way of its own, metres: x, y, z for every hand and foot, then for both pairs of hips */ readonly lift = new Float64Array(30); private apart = false;
  /** A key as it is written, before anybody is pushed out of anybody: the same whatever was solved before. */
  raw(pose: PairPose, top: number): PairKeyGoals { const t = newBodyGoals(), b = newBodyGoals(); for (const k of this.s) { k.forget(); k.led.fill(false); } solvePair(pose, false, ORIGIN, this.s[top], this.s[1 - top], t, b, 4); return { by: top === 0 ? [t, b] : [b, t] }; }
  /** Rough: trunks where the keys have them at u, limbs at their own `phase` between what they hold and what they are to hold. Contact comes later. */
  sketch(a: PairKeyGoals, fa: Frame, b: PairKeyGoals, fb: Frame, u: number): void {
    this.mix(a, fa, b, fb, u); this.turnOver(); this.apart = true; const V = this.lift; for (let i = 0; i < 2; i++) { for (let k = 0; k < 3; k++) this.out[i].pelvis[k] += V[24 + i * 3 + k]; const S = this.s[i], o = this.out[i], was = [0, 1, 2, 3].map((l) => vcopy(v3(), o.pos[l])); S.forget(); S.led.fill(false); S.trunk(o); neutral(S, o); for (let l = 0; l < 4; l++) vcopy(o.pos[l], was[l]); S.trunk(o); S.caps.update(); }
    for (let n = 0; n < 2; n++) for (let i = 0; i < 2; i++) { this.aim(i); for (let l = 0; l < 4; l++) for (let k = 0; k < 3; k++) this.out[i].pos[l][k] += V[(i * 4 + l) * 3 + k]; roomy(this.out[i], this.s[i]); for (let l = 0; l < 4; l++) bearable(this.out[i], this.s[i], l); for (let q = 0; q < 2; q++) easy(this.out[i], this.s[i], q); this.s[i].limbs(this.out[i]); } this.apart = false;
  }
  /** Where a limb's two ends of the way are right now: what it holds and what it is to hold. */
  ways(i: number, l: number, o0: Vec, o1: Vec): void { const me = this.s[i], opp = this.s[1 - i]; holdTarget(this.wa[i].hold[l], l, this.wa[i].g, me, opp, this.fa.yaw); vcopy(o0, HP); holdTarget(this.wb[i].hold[l], l, this.wb[i].g, me, opp, this.fb.yaw); vcopy(o1, HP); }
  private aim(i: number): void {
    const me = this.s[i], opp = this.s[1 - i], g = this.out[i];
    for (let l = 0; l < 4; l++) {
      const u = this.apart ? this.phase[i * 4 + l] : this.u; const ha = this.wa[i].hold[l], hb = this.wb[i].hold[l]; let w: number;
      if (u <= 0 || ha === hb) { w = holdTarget(ha, l, this.wa[i].g, me, opp, this.fa.yaw); vcopy(g.pos[l], HP); qcopy(g.q[l], HQ4); }
      else if (u >= 1) { w = holdTarget(hb, l, this.wb[i].g, me, opp, this.fb.yaw); vcopy(g.pos[l], HP); qcopy(g.q[l], HQ4); }
      else {
        const wa = holdTarget(ha, l, this.wa[i].g, me, opp, this.fa.yaw); vcopy(KP, HP); qcopy(KQ, HQ4); const wb = holdTarget(hb, l, this.wb[i].g, me, opp, this.fb.yaw);
        this.arc(g.pos[l], KP, HP, me.pose.P[l < 2 ? me.rig.arm[l & 1].root : me.rig.leg[l & 1].root], ahead(E3, l, l < 2 ? g.chestQ : g.pelvisQ), u); if (!wa) qcopy(KQ, HQ4); else if (!wb) qcopy(HQ4, KQ); qslerp(g.q[l], KQ, HQ4, u); w = wa + (wb - wa) * u;
      }
      g.d[lo(l) + L_QW] = w;
    }
  }
}
/** How firmly a limb stays where the pose puts it when bodies push: a post or a grip a good deal, a limb in the air hardly. */
const firmness = (h: Hold, l: number, p: Vec): number => (h.raw ? 0.3 : h.who ? 0.85 : h.planted || p[1] < 0.11 ? 0.75 : 0.25);
/**
 * Chest and head between two poses: the chest turns with the hips and the head with the chest, each end no further than a spine or a neck
 * goes. Blended in the world a man who turns about could be more than half a turn from his own hips on the way, and a joint stopped at its
 * limit then goes from one side to the other at once.
 */
function spine(o: Goals, a: Goals, b: Goals, u: number): void {
  hang(o.chestQ, o.pelvisQ, a.pelvisQ, a.chestQ, b.pelvisQ, b.chestQ, u, 1.5); hang(o.headQ, o.chestQ, a.chestQ, a.headQ, b.chestQ, b.headQ, u, LIMITS.neck);
}
function hang(o: Quat, on: Quat, a0: Quat, a1: Quat, b0: Quat, b1: Quat, u: number, most: number): void {
  const rel = (q: Quat, x: Quat, y: Quat): void => { qrel(q, x, y); qlog(A, q); const n = len(A); if (n > most) { vmul(A, A, most / n); qexp(q, A); } }; rel(Q1, a0, a1); rel(Q2, b0, b1); qslerp(Q1, Q1, Q2, u); qmul(o, on, Q1);
}
/**
 * A hand cannot be at its own shoulder nor a foot at its own hip: closer than a folded limb it slides past on the front of the body.
 * Going through the joint is what makes an arm whip round. `least` as shares of the limb's length.
 */
const FOLD = [0.44, 0.5];
function roomy(g: Goals, S: BodySolver): void {
  for (let l = 0; l < 4; l++) {
    const arm = l < 2, d = arm ? S.rig.arm[l] : S.rig.leg[l - 2], m = (d.a + d.b) * FOLD[arm ? 0 : 1], q = arm ? g.chestQ : g.pelvisQ, e = l & 1 ? -1 : 1; vsub(PA, g.pos[l], S.pose.P[d.root]);
    if (arm) { // across his own body a hand passes in front of it, and above the shoulder it is not behind the back
      qrotInv(PC, q, PA); const in_ = smooth(0.06, -0.1, PC[0] * e), high = smooth(-0.1, 0.08, PC[1]), z = Math.max((0.15 * S.rig.k + 0.3) * in_ - 0.3, 0.26 * high - 0.3); if (PC[2] < z) { PC[2] = z; qrot(PA, q, PC); vadd(g.pos[l], S.pose.P[d.root], PA); }
    } const r2 = PA[0] * PA[0] + PA[1] * PA[1] + PA[2] * PA[2]; if (r2 >= m * m) continue;
    if (arm) vset(PB, 0.25 * e, -0.3, 0.92); else vset(PB, 0.15 * e, -0.6, 0.78); qrot(PB, q, PB); norm(PB); const c = PA[0] * PB[0] + PA[1] * PB[1] + PA[2] * PB[2]; vmad(g.pos[l], g.pos[l], PB, -c + Math.sqrt(Math.max(0, m * m - r2 + c * c)));
  }
}
/**
 * An elbow or a knee that no shoulder or hip could hold out there: it swings round the line from the root to the hand or foot, no further than it must,
 * to where one can. The hand stays on its grip. Left to the net at the end (joints.ts) the arm is unrolled instead, and from half a turn away either way round.
 */
function bearable(g: Goals, S: BodySolver, l: number): void {
  const arm = l < 2, s = l & 1, e = s ? -1 : 1, d = arm ? S.rig.arm[s] : S.rig.leg[s], P = S.pose, R0 = P.P[d.root], base = P.W[arm ? S.rig.id.upper : S.rig.id.hips];
  vsub(BD, g.pos[l], R0); if (arm) { P.point(BO, d.end, S.rig.palmPoint[s]); vsub(BO, BO, P.P[d.end]); vsub(BD, BD, BO); } const c = Math.max((d.a + d.b) * 0.3, Math.min(norm(BD), (d.a + d.b) * 0.9985)); vcopy(BU, g.pole[l]); if (perp(BU, BD) < 0.05) return;
  const x = (c * c + d.a * d.a - d.b * d.b) / (2 * c), h = Math.sqrt(Math.max(0, d.a * d.a - x * x)); if (h < 0.02) return; const bend = Math.acos(Math.max(-1, Math.min(1, (c * c - d.a * d.a - d.b * d.b) / (2 * d.a * d.b)))) * R2D, low = ((arm ? 0.045 : 0.06) - R0[1] - BD[1] * x) / h; const upY = BU[1]; cross(BV, BD, BU); const sideY = BV[1]; qrotInv(BD, base, BD); qrotInv(BU, base, BU); qrotInv(BV, base, BV);
  const cost = (a: number): number => { const cs = Math.cos(a), sn = Math.sin(a), y = (low - upY * cs - sideY * sn) * h * 100; for (let i = 0; i < 3; i++) { const m = BU[i] * cs + BV[i] * sn; BA[i] = (BD[i] * x + m * h) / d.a; BF[i] = -m; } perp(BF, BA); return (arm ? armCost(BA, BF, e, 1) : legCost(BA, BF, e, bend, 1)) + (y > 0 ? 2 * y * y : 0) + 60 * (1 - cs); };
  let k = cost(0), a = 0; if (k < 1) return; for (let i = 1; i < 24; i++) { const q = (i * Math.PI) / 12, w = cost(q); if (w < k) { k = w; a = q; } } for (let st = Math.PI / 24; st > 0.004; st /= 2) for (const q of [a - st, a + st]) { const w = cost(q); if (w < k) { k = w; a = q; } }
  cost(a); vcopy(BG, BA); for (let i = 0; i < 3; i++) BA[i] = BU[i] * Math.cos(a) + BV[i] * Math.sin(a); qrot(g.pole[l], base, BA); const w = smooth(30, 200, k); if (w <= 0) return;
  // no place for the elbow at all: then that is no place for the hand. It comes to where the arm, brought back into its socket and onto the mat, would have it
  const bd = bend / R2D, drop = (arm ? 0.045 : 0.06) - R0[1]; for (let n = 0; n < 3; n++) { socket(arm, BG, BF, e, bend, 1); qrot(BD, base, BG); const y = Math.max(-1, Math.min(1, drop / d.a)); if (BD[1] >= y) break; const f = Math.sqrt(1 - y * y) / (Math.hypot(BD[0], BD[2]) || 1e-6); vset(BD, BD[0] * f, y, BD[2] * f); qrotInv(BG, base, BD); perp(BF, BG); }
  qrot(BD, base, BG); qrot(BV, base, BF); for (let i = 0; i < 3; i++) BA[i] = R0[i] + BD[i] * (d.a + d.b * Math.cos(bd)) + BV[i] * d.b * Math.sin(bd) + (arm ? BO[i] : 0); if (BA[1] < 0.06) BA[1] = 0.06; for (let i = 0; i < 3; i++) { g.pos[l][i] += (BA[i] - g.pos[l][i]) * w; BU[i] = -BV[i]; }
  vsub(BD, BA, R0); if (arm) vsub(BD, BD, BO); norm(BD); if (perp(BU, BD) > 0.05) { for (let i = 0; i < 3; i++) g.pole[l][i] += (BU[i] - g.pole[l][i]) * w; norm(g.pole[l]); }
}
const BG = v3();
/** A grip that would need more wrist than there is: the forearm winds and the wrist bends as far as they go without strain, the palm lies as flat as that leaves it. */
function easy(g: Goals, S: BodySolver, s: number): void {
  if (g.d[lo(s) + L_QW] <= 0.01) return; const F = S.fore[s], a = S.rig.arm[s].dLo, e = s ? -1 : 1, an = S.an, W = RANGE.wrist, T = RANGE.forearm; qrel(Q1, F, g.q[s]); if (Q1[3] < 0) for (let i = 0; i < 4; i++) Q1[i] *= -1; const raw = twistAngle(Q1, a); if (Math.abs(raw) > 2.4) return; // half a turn away there is no near side: the solver lets such a hand go
  qaxis(Q2, a[0], a[1], a[2], -raw); qmul(Q1, Q2, Q1); qlog(BO, Q1); const p = (an.thumb[s] - raw * e) * R2D, x = an.hx[s], y = an.hy[s], f0 = an.wrist[s] * R2D, d0 = an.wristSide[s] * R2D, f = f0 - e * dot(BO, x) * R2D, d = d0 - e * dot(BO, y) * R2D, cap = (v: number, l: number, h: number): number => Math.max(l, Math.min(h, v));
  const p1 = cap(p, 4 - T.out, T.in - 2), f1 = cap(f, 6 - W.ext, W.flex - 10), d1 = cap(d, 4 - W.ulnar, W.radial - 2); if (Math.abs(p - p1) + Math.abs(f - f1) + Math.abs(d - d1) < 0.01) return;
  for (let i = 0; i < 3; i++) BO[i] = (-e * (x[i] * (f1 - f0) + y[i] * (d1 - d0))) / R2D; qexp(Q1, BO); qaxis(Q2, a[0], a[1], a[2], (an.thumb[s] - p1 / R2D) * e); qmul(Q1, Q2, Q1); qmul(g.q[s], F, Q1);
}
/** A thigh further behind or out to the side than a hip lets it: the pelvis goes after it, and the back takes that up. The knee stays on the canvas. */
function tip(g: Goals, S: BodySolver): boolean {
  let back = 0, side = 0; const h = RANGE.hip, P = S.pose, W = P.W[S.rig.id.hips]; for (let s = 0; s < 2; s++) {
    const l = S.rig.leg[s], e = s ? -1 : 1; vsub(BD, P.P[l.mid], P.P[l.root]); norm(BD); vsub(BU, P.P[l.end], P.P[l.mid]); norm(BU); const knee = Math.acos(Math.max(-1, Math.min(1, dot(BD, BU)))) * R2D; qrotInv(BD, W, BD); hipRange(BD[0] * e, BD[1], BD[2], knee, HIP); const b = Math.asin(Math.max(-1, Math.min(1, -BD[2]))) * R2D - h.ext - 2, o = Math.asin(Math.max(-1, Math.min(1, BD[0] * e))) * R2D;
    if (b > 0 && b > back) back = b; const up = Math.acos(Math.max(-1, Math.min(1, -BD[1]))) * R2D - HIP.up - h.more; if (up > 0 && back <= 0) back = Math.min(back, -up); if (o > HIP.out) side += (o - HIP.out) * e; else if (o < -HIP.across) side += (o + HIP.across) * e;
  }
  if (Math.abs(back) + Math.abs(side) < 0.1) return false; const lim = (v: number): number => 24 * Math.tanh(v / 24); qaxis(Q1, 1, 0, 0, lim(back) / R2D); qaxis(Q2, 0, 0, 1, lim(side) / R2D); qmul(Q1, Q1, Q2); qmul(g.pelvisQ, g.pelvisQ, Q1); return true;
}
const HIP = { up: 0, back: 0, out: 0, across: 0, in: 0, turnOut: 0 };
const BD = v3(), BU = v3(), BV = v3(), BA = v3(), BF = v3(), BO = v3();
const PA = v3(), PB = v3(), PC = v3(), PD = v3();
/**
 * A direction between two others, both unit. The further apart they are the more it goes by way of `via`: between opposites every way
 * round is as short as the next, and the shortest would be another one each frame, as the bodies under it move.
 */
export function between(o: Vec, a: Vec, b: Vec, via: Vec, u: number): Vec {
  const c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2], w = smooth(0.3, -0.7, c) * 4 * u * (1 - u); for (let i = 0; i < 3; i++) o[i] = a[i] * (1 - u) + b[i] * u + via[i] * w; if (norm(o) < 1e-3) vcopy(o, via); return o;
}
/** The way round for a hand, seen from its shoulder: in front of him; for a foot, seen from its hip: a leg let down straight. */
export function ahead(o: Vec, l: number, q: Quat): Vec { const e = l & 1 ? -1 : 1; if (l < 2) vset(PC, 0.35 * e, -0.35, 0.87); else vset(PC, 0.3 * e, -0.9, 0.31); return qrot(o, q, PC); }
/**
 * Which way an elbow or knee points between two poses: turned with the ribcage or the hips from the one to the other, never blended
 * through nothing. Half a turn apart it goes the way joints go: elbows down and out, knees forward.
 */
function turnPole(o: Vec, a: Goals, b: Goals, now: Goals, l: number, u: number): void {
  const arm = l < 2, e = l & 1 ? -1 : 1; qrotInv(PA, arm ? a.chestQ : a.pelvisQ, a.pole[l]); qrotInv(PB, arm ? b.chestQ : b.pelvisQ, b.pole[l]); if (norm(PA) < 1e-4 || norm(PB) < 1e-4) return;
  if (arm) vset(PC, 0.7 * e, -0.7, 0.1); else vset(PC, 0.35 * e, 0, 0.95); norm(PC); between(PD, PA, PB, PC, u); qrot(o, arm ? now.chestQ : now.pelvisQ, PD);
}
const KP = v3(), KQ = q4();
const RAW: Hold[] = [0, 1, 2, 3].map(() => ({ who: 0, anchor: '', off: v3(), hasOff: false, dir: null, planted: false, raw: true }));
