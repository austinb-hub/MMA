/**
 * TWO HEAVY BODIES IN ONE PLACE. Between the blended pair goals and the limb solver: moves hips, ribcages, knees, elbows, hands and
 * feet of both men together until nobody is inside anybody, a man on his back lies on the canvas, and a man on the fence is on it.
 *
 * Every frame starts from the authored pose and runs the same few passes over the same constraints, so the result is a function of
 * the goals alone: no memory, any frame rate, the same on both screens.
 *
 * Which way out? When a thigh has to come from one side of a man's hips to the other, a straight blend takes it through him, and the
 * direction of least overlap turns round half way. So every key pose remembers on which side of each trunk volume every limb lies
 * (`sides`), and the way out goes round from the one side to the other as the move goes from key to key.
 */
import { CAGE_APOTHEM } from '../../../shared/constants';
import { CAGE_NORMALS_X as NX, CAGE_NORMALS_Z as NZ } from '../../../sim/cage';
import { type Quat, type Vec, clampN, cross, dot, len, norm, perp, q4, qconj, qcopy, qexp, qlog, qmul, qrot, qrotInv, sat, smooth, v3, vadd, vcopy, vmad, vmul, vset, vsub } from '../../core/q';
import { closest, segSeg } from '../collide';
import { FL, type Goals } from '../goals';
import type { BodySolver, WorldCapsule } from '../solver';

/** Trunk volumes: pelvis, belly, chest, shoulders, face, back of the head. */ const VOLS = 6, SEGS = 8;
/** Numbers in a key's record of who is on which side of what: limbs of 0 round trunk of 1, limbs of 1 round trunk of 0, trunk 0 round trunk 1. */
export const SIDES_N = (SEGS * VOLS * 2 + VOLS * VOLS) * 3;
const limbAt = (b: number, seg: number, vol: number): number => ((b * SEGS + seg) * VOLS + vol) * 3, trunkAt = (i: number, j: number): number => (SEGS * VOLS * 2 + i * VOLS + j) * 3;
/** How far flesh gives before it pushes back, metres. */ const GIVE = { trunk: 0.022, limb: 0.018, shin: 0.012 };

interface Side { s: BodySolver; vol: WorldCapsule[]; bone: number[]; seg: number[]; /** root, elbow or knee, wrist or ankle of each limb */ j: Vec[]; goal: Vec[]; was: Vec[]; hold: number[]; dP: Vec; dR: Vec; dH: Vec; kP: Vec; kR: Vec; kH: Vec; lying: number; mass: number }
/** The keys lead below the first share of the reach, the shortest way above the second. */ const LEAD = [0.5, 0.95] as const;
const CAP = 0.11;
const HIT = closest(), A = v3(), B = v3(), C = v3(), D = v3(), N = v3(), X = v3(), Y = v3(), Q: Quat = q4();

export class Press {
  readonly m: readonly [Side, Side];
  /** 1 while no movement is under way: then a man on his back rests on it, however high he carries his hips to choke somebody with his legs. */ calm = 0;
  constructor(s: readonly [BodySolver, BodySolver]) {
    this.m = s.map((o) => {
      const c = o.caps, id = o.rig.id, n = ['pelvis', 'belly', 'chest', 'shoulders', 'head'], bone = n.map((x) => o.rig.capsules.find((q) => q.name === x)!.bone);
      const vol = n.map((x) => c.by[x]); vol.push({ a: v3(), b: v3(), r: 0.072 * o.rig.k, name: 'skull' }); vol[5].b = vol[5].a; bone.push(id.head);
      return { s: o, vol, bone, seg: ['uarmL', 'farmL', 'uarmR', 'farmR', 'thighL', 'shinL', 'thighR', 'shinR'].map((x) => c.by[x].r), j: Array.from({ length: 12 }, () => v3()), goal: Array.from({ length: 4 }, () => v3()), was: Array.from({ length: 4 }, () => v3()), hold: [0, 0, 0, 0], dP: v3(), dR: v3(), dH: v3(), kP: v3(), kR: v3(), kH: v3(), lying: 0, mass: 1 };
    }) as unknown as [Side, Side];
  }
  /** Trunk volumes where the trunk is now. */
  private volumes(o: Side): void { o.s.caps.update(); const p = o.s.pose, a = p.rig.anchors.headBack; vset(A, a.off[0], a.off[1], a.off[2] + o.vol[5].r); p.point(o.vol[5].a, a.bone, A); }
  private joints(o: Side): void { const P = o.s.pose.P, R = o.s.rig; for (let l = 0; l < 4; l++) { const d = l < 2 ? R.arm[l] : R.leg[l - 2]; vcopy(o.j[l * 3], P[d.root]); vcopy(o.j[l * 3 + 1], P[d.mid]); vcopy(o.j[l * 3 + 2], P[d.end]); } }

  /** Which side of everything everything is on, for a solved key pose. In the frame of the trunk volume it is measured from. */
  sides(): Float32Array {
    const o = new Float32Array(SIDES_N), [p, q] = this.m; for (const x of this.m) { this.volumes(x); this.joints(x); }
    const put = (k: number, w: Side, vol: number, n: Vec, d: number): void => { qrotInv(X, w.s.pose.W[w.bone[vol]], n); for (let i = 0; i < 3; i++) o[k + i] = X[i] * d; };
    for (let b = 0; b < 2; b++) { const me = this.m[b], w = this.m[1 - b]; for (let g = 0; g < SEGS; g++) { const a = me.j[(g >> 1) * 3 + (g & 1)], e = me.j[(g >> 1) * 3 + (g & 1) + 1]; for (let v = 0; v < VOLS; v++) { segSeg(HIT, a, e, w.vol[v].a, w.vol[v].b); put(limbAt(b, g, v), w, v, HIT.n, HIT.d); } } }
    for (let i = 0; i < VOLS; i++) for (let j = 0; j < VOLS; j++) { segSeg(HIT, p.vol[i].a, p.vol[i].b, q.vol[j].a, q.vol[j].b); put(trunkAt(i, j), q, j, HIT.n, HIT.d); } return o;
  }
  private ka: Float32Array | null = null; private kb: Float32Array | null = null; private u = 0;
  /** The two keys this frame lies between. Either may be missing (standing men): then the other one says. */
  between(a: Float32Array | null, b: Float32Array | null, u: number): void { this.ka = a ?? b; this.kb = b ?? a; this.u = a && b ? u : 0; }
  /**
   * The way out for one touching pair into N, given the shortest one in HIT. The shortest way is right while they only just touch;
   * the deeper they are in each other the more the keys decide. `over`: a limb that has to change sides goes over a man who lies
   * under it, and under a man who is on top of it.
   */
  private wayOut(k: number, w: Side, vol: number, reach: number, over: number): void {
    vcopy(N, HIT.n); const a = this.ka, b = this.kb; if (!a || !b) return; const W = w.s.pose.W[w.bone[vol]]; vset(A, a[k], a[k + 1], a[k + 2]); vset(B, b[k], b[k + 1], b[k + 2]); if (norm(A) < 0.02 || norm(B) < 0.02) return;
    const c = dot(A, B), u = this.u, flip = smooth(-0.2, -0.95, c) * 4 * u * (1 - u); for (let i = 0; i < 3; i++) A[i] += (B[i] - A[i]) * u; qrot(A, W, A); A[1] += over * flip; if (norm(A) < 0.05) return;
    const f = HIT.d / reach, t = 1 - smooth(LEAD[0], LEAD[1], f); for (let i = 0; i < 3; i++) N[i] += (A[i] - N[i]) * t; if (norm(N) < 0.05) vcopy(N, A);
  }
  /** How far along N the first must go so that the two axes are `need` apart. */
  private far(need: number): number { const d = HIT.d; if (d >= need) return 0; const c = d * dot(HIT.n, N); return -c + Math.sqrt(Math.max(0, need * need - d * d + c * c)); }
  /** Push a trunk at a point: hips move, a ribcage also leans about the small of the back, a head gives with the neck. */
  private shove(o: Side, vol: number, at: Vec, dir: Vec, m: number): void {
    if (vol < 2) { vmad(o.dP, o.dP, dir, m); return; } const P = o.s.pose; vsub(C, at, P.P[P.rig.id.spine1]); const l = Math.max(0.2, len(C)); cross(D, C, dir); const s = len(D) / l, lean = (vol > 3 ? 0.42 : 0.55) * Math.min(1, s); vmad(o.dP, o.dP, dir, m * (1 - lean)); vmad(o.dR, o.dR, D, (m * lean) / (l * l));
    if (vol > 3) { vsub(C, at, P.P[P.rig.id.neck]); cross(D, C, dir); vmad(o.dH, o.dH, D, (m * 0.6) / Math.max(0.02, dot(C, C))); }
  }
  /** Move the trunks by what has been collected, and everything that hangs on them. */
  private settle(o: Side, g: Goals, gain: number, turnGain: number): void {
    const cap = (v: Vec, k: number, most: number): void => { vmul(v, v, k); const l = len(v); if (l > most) vmul(v, v, most / l); }; cap(o.dP, gain, 0.09); cap(o.dR, turnGain, 0.22); cap(o.dH, turnGain, 0.3);
    vadd(g.pelvis, g.pelvis, o.dP); if (len(o.dR) > 1e-5) { qexp(Q, o.dR); qmul(g.chestQ, Q, g.chestQ); qmul(g.headQ, Q, g.headQ); } if (len(o.dH) > 1e-5) { qexp(Q, o.dH); qmul(g.headQ, Q, g.headQ); }
    o.dP.fill(0); o.dR.fill(0); o.dH.fill(0); o.s.trunk(g); this.volumes(o);
  }
  /** Trunk on trunk, canvas and fence. Returns the deepest overlap of the two men. */
  private trunks(only = -1, world = true): number {
    const [p, q] = this.m; let worst = 0, all = 0; const wp = only === 1 ? 0 : p.mass, wq = only === 0 ? 0 : q.mass, sum = wp + wq || 1; for (const o of this.m) { vcopy(o.kP, o.dP); vcopy(o.kR, o.dR); vcopy(o.kH, o.dH); o.dP.fill(0); o.dR.fill(0); o.dH.fill(0); }
    for (let i = 0; i < VOLS; i++) for (let j = 0; j < VOLS; j++) {
      const a = p.vol[i], b = q.vol[j], reach = a.r + b.r; segSeg(HIT, a.a, a.b, b.a, b.b); const over = reach - GIVE.trunk - HIT.d; if (over <= 0) continue; if (over > worst) worst = over;
      this.wayOut(trunkAt(i, j), q, j, reach, 0); const t = Math.min(0.16, this.far(reach - GIVE.trunk)); for (let k = 0; k < 3; k++) { X[k] = a.a[k] + (a.b[k] - a.a[k]) * HIT.s; Y[k] = b.a[k] + (b.b[k] - b.a[k]) * HIT.t; }
      all += t; vcopy(B2, N); if (wp) this.shove(p, i, X, B2, (t * t * wp) / sum); if (wq) this.shove(q, j, Y, vmul(B2, B2, -1), (t * t * wq) / sum);
    }
    // they touch in several places at once and every one of them asks for the whole way: the deepest count most, together they get one way
    const k = all > 1e-6 ? 1 / all : 0; for (const o of this.m) { vmad(o.dP, o.kP, o.dP, k); vmad(o.dR, o.kR, o.dR, k); vmad(o.dH, o.kH, o.dH, k); }
    for (let b = 0; b < 2; b++) if (only < 0 || only === b) this.under(this.m[b], world); return worst;
  }
  private under(o: Side, world: boolean): void {
    let up = 0, gap = 9; for (let v = 0; v < 5; v++) { const c = o.vol[v], y = Math.min(c.a[1], c.b[1]) - c.r * (v === 4 ? 0.9 : 1); up = Math.max(up, -0.014 - y); gap = Math.min(gap, y + 0.014); }
    if (up > 0) o.dP[1] = Math.max(o.dP[1], up); else if (gap > 0 && o.dP[1] < 0.01) o.dP[1] -= gap * o.lying; // nothing holds a man up who is lying down
    if (world) for (let v = 0; v < 6; v++) { const c = o.vol[v]; if (c.a[0] * c.a[0] + c.a[2] * c.a[2] < 14) continue; for (let k = 0; k < NX.length; k++) { const d = Math.max(c.a[0] * NX[k] + c.a[2] * NZ[k], c.b[0] * NX[k] + c.b[2] * NZ[k]) + c.r - 0.03 - CAGE_APOTHEM; if (d > 0) { vset(B2, -NX[k], 0, -NZ[k]); this.shove(o, v, c.a, B2, d * 0.7); } } }
  }
  /** One man's trunk only: he has leaned into a blow and must not end up inside the man he hits. His hips give way; his ribcage hardly turns, or a dozen small pushes a frame would fold him past the man. */
  clear(b: 0 | 1, g: Goals, passes = 3): number { const o = this.m[b]; this.volumes(this.m[1 - b]); this.volumes(o); o.lying = 0; let w = 0; for (let i = 0; i < passes; i++) { w = this.trunks(b); if (w < 0.004) break; this.settle(o, g, 1, 0.15); } return w; }

  /**
   * The whole of it. Trunks must be solved and limbs roughly placed. `aim` re-reads where each hand and foot of a man wants to be
   * (grips ride on the other man, who is being moved); `tight[b][l]`: 1 = this foot stands or this hand holds and stays, 0 = free.
   * Leaves hips and ribcages in the goals, and what the limbs need in `off` (metres to add to each limb goal) and `bend` (where each
   * elbow and knee has to be, as a direction from the line it hangs on; zero = as authored).
   */
  readonly off = [0, 1].map(() => [0, 1, 2, 3].map(() => v3())); readonly bend = [0, 1].map(() => [0, 1, 2, 3].map(() => v3()));
  /** What the bodies did to the pose, as offsets that have weight: a push takes hold and lets go over a tenth of a second. */
  private readonly ez = [0, 1].map(() => Array.from({ length: 11 }, () => ({ x: v3(), v: v3() }))); private readonly raw = [0, 1].map(() => ({ p: v3(), c: q4(), h: q4() })); private fresh = true;
  /** Nothing is carried over: they were not holding each other. */ forget(): void { this.fresh = true; }
  private toward(i: number, k: number, want: Vec, dt: number): Vec { const e = this.ez[i][k], w = 42, q = Math.exp(-w * dt); for (let n = 0; n < 3; n++) { const d = e.x[n] - want[n], c = e.v[n] + w * d; e.x[n] = want[n] + (d + c * dt) * q; e.v[n] = (e.v[n] - c * w * dt) * q; } return e.x; }
  private readonly set = [0, 1].map(() => [false, false, false, false]);
  /** The same for a direction: it turns to where it is wanted, it never shortens on the way. Into `t`. Half a turn away it goes round by the front of the body. */
  private swing(b: number, l: number, t: Vec, dt: number): void {
    const e = this.ez[b][7 + l], w = 42, q = Math.exp(-w * dt); if (!this.set[b][l]) { this.set[b][l] = true; vcopy(e.x, t); e.v.fill(0); return; }
    cross(B, t, e.x); const sn = norm(B), cs = dot(t, e.x); if (sn < 0.05 && cs < 0) { vset(B, 0, 0, 1); if (perp(B, t) < 0.2) { vset(B, 0, 1, 0); perp(B, t); } cross(B, t, vcopy(C, B)); norm(B); }
    vmul(B, B, Math.atan2(sn, cs)); for (let n = 0; n < 3; n++) { const c = e.v[n] + w * B[n]; B[n] = (B[n] + c * dt) * q; e.v[n] = (e.v[n] - c * w * dt) * q; } qexp(Q, B); qrot(t, Q, t); norm(t); vcopy(e.x, t);
  }
  /** project(), with the result eased in time. dt = 0: outright, for poses that stand alone. */
  play(G: readonly [Goals, Goals], aim: (b: number) => void, tight: readonly (readonly number[])[], dt: number): void {
    if (dt <= 0) { this.project(G, aim, tight); return; } for (let b = 0; b < 2; b++) { const r = this.raw[b], g = G[b]; vcopy(r.p, g.pelvis); qcopy(r.c, g.chestQ); qcopy(r.h, g.headQ); }
    if (this.fresh) { for (const e of this.ez) for (const q of e) { q.x.fill(0); q.v.fill(0); } for (const a of this.set) a.fill(false); this.fresh = false; }
    this.project(G, aim, tight); for (let b = 0; b < 2; b++) {
      const r = this.raw[b], g = G[b], turn = (k: number, to: Quat, from: Quat): void => { qconj(Q, from); qmul(Q, to, Q); qlog(A, Q); qexp(Q, this.toward(b, k, A, dt)); qmul(to, Q, from); };
      vsub(A, g.pelvis, r.p); vadd(g.pelvis, r.p, this.toward(b, 0, A, dt)); turn(1, g.chestQ, r.c); turn(2, g.headQ, r.h); this.m[b].s.trunk(g);
      // elbows and knees are remembered against the trunk they hang on, or a turning man would drag them behind him
      for (let l = 0; l < 4; l++) { vcopy(this.off[b][l], this.toward(b, 3 + l, this.off[b][l], dt)); const q = l < 2 ? g.chestQ : g.pelvisQ, t = this.bend[b][l]; if (t[0] || t[1] || t[2]) { qrotInv(A, q, t); this.swing(b, l, A, dt); qrot(t, q, A); } else this.set[b][l] = false; }
    }
  }
  project(G: readonly [Goals, Goals], aim: (b: number) => void, tight: readonly (readonly number[])[], outer = 4, inner = 3, world = true): void {
    const M = this.m; for (let b = 0; b < 2; b++) { const o = M[b], k = o.s.rig.k; const y = G[b].pelvis[1] / k, q = G[b].chestQ, up = 2 * (q[1] * q[2] - q[3] * q[0]); o.lying = Math.max(1 - smooth(0.19, 0.3, y), this.calm * smooth(0.3, 0.6, up) * (1 - smooth(0.42, 0.58, y))); o.mass = 1 - 0.65 * o.lying; o.dP.fill(0); o.dR.fill(0); o.dH.fill(0); this.volumes(o); this.joints(o); this.start(b, G[b], tight[b]); }
    for (let it = 0; it < outer; it++) {
      this.trunks(-1, world);
      for (let n = 0; n < inner; n++) { for (let b = 0; b < 2; b++) this.limbs(b, n === 0); this.legs(); for (let b = 0; b < 2; b++) this.bones(b, G[b]); }
      const last = it === outer - 1; for (let b = 0; b < 2; b++) this.settle(M[b], G[b], last ? 0.9 : 0.75, last ? 0.8 : 0.65);
      if (!last) for (let b = 0; b < 2; b++) { const o = M[b], P = o.s.pose, R = o.s.rig; aim(b); for (let l = 0; l < 4; l++) { const r = P.P[l < 2 ? R.arm[l].root : R.leg[l - 2].root]; vsub(A, r, o.j[l * 3]); vcopy(o.j[l * 3], r); vmad(o.j[l * 3 + 1], o.j[l * 3 + 1], A, 0.6); vsub(A, G[b].pos[l], o.goal[l]); vcopy(o.goal[l], G[b].pos[l]); vadd(o.was[l], o.was[l], A); vmad(o.j[l * 3 + 2], o.j[l * 3 + 2], A, 1); } }
    }
    for (let i = 0; i < 2; i++) this.trunks(-1, world), this.settle(M[0], G[0], 0.8, 0.7), this.settle(M[1], G[1], 0.8, 0.7);
    // two men are never both off the canvas: whatever part of either is lowest rests on it
    let air = 9; for (let b = 0; b < 2; b++) { const o = M[b]; for (let v = 0; v < 5; v++) air = Math.min(air, Math.min(o.vol[v].a[1], o.vol[v].b[1]) - o.vol[v].r); for (let l = 0; l < 4; l++) air = Math.min(air, o.j[l * 3 + 1][1] - 0.055, o.j[l * 3 + 2][1] - (l < 2 ? 0.05 : 0.085)); }
    if (air > 0.005) for (let b = 0; b < 2; b++) { G[b].pelvis[1] -= air; for (let l = 0; l < 4; l++) M[b].j[l * 3 + 2][1] -= air * (1 - M[b].hold[l]); M[b].s.trunk(G[b]); }
    for (let b = 0; b < 2; b++) for (let l = 0; l < 4; l++) { const o = M[b], d = this.off[b][l]; vsub(d, o.j[l * 3 + 2], o.was[l]); const m = len(d), most = tight[b][l] > 0.9 ? 0 : 0.28; if (m > most) vmul(d, d, most / Math.max(1e-6, m)); vsub(X, o.j[l * 3 + 2], o.j[l * 3]); norm(X); vsub(this.bend[b][l], o.j[l * 3 + 1], o.j[l * 3]); if (perp(this.bend[b][l], X) < 0.015) this.bend[b][l].fill(0); }
  }
  /** Elbows and knees where the pose asks for them, ends where the first solve put them. */
  private start(b: number, g: Goals, tight: readonly number[]): void {
    const o = this.m[b], R = o.s.rig; for (let l = 0; l < 4; l++) {
      const d = l < 2 ? R.arm[l] : R.leg[l - 2], r = o.j[l * 3], m = o.j[l * 3 + 1], e = o.j[l * 3 + 2]; vcopy(o.goal[l], g.pos[l]); vcopy(o.was[l], e); o.hold[l] = tight[l];
      vsub(X, e, r); const c = Math.max(1e-4, norm(X)), x = clampN((c * c + d.a * d.a - d.b * d.b) / (2 * c), -d.a, d.a), h = Math.sqrt(Math.max(0, d.a * d.a - x * x)); vcopy(A, g.pole[l]); if (perp(A, X) < 0.05) continue; vmad(m, r, X, x); vmad(m, m, A, h);
    }
  }
  /** Limbs against the other man's trunk. */
  private limbs(b: number, first: boolean): void {
    const me = this.m[b], w = this.m[1 - b], over = me.lying > w.lying + 0.3 ? -1 : 1;
    for (let g = 0; g < SEGS; g++) {
      const l = g >> 1, low = g & 1, a = me.j[l * 3 + low], e = me.j[l * 3 + low + 1], r = me.seg[g];
      for (let v = 0; v < VOLS; v++) {
        const c = w.vol[v], give = low ? GIVE.shin : GIVE.limb, reach = r + c.r; segSeg(HIT, a, e, c.a, c.b); if (HIT.d >= reach - give) continue; if (!low && HIT.s < 0.12) continue; // a shoulder or hip belongs to its trunk
        this.wayOut(limbAt(b, g, v), w, v, reach, over); const t = Math.min(CAP, this.far(reach - give)), s = HIT.s, wa = low ? 1 : 0.16 * me.mass, we = low ? 1 - 0.85 * me.hold[l] : 1, ww = first ? 0.3 * w.mass : 0.12 * w.mass, q = t / (wa * (1 - s) * (1 - s) + we * s * s + ww + 1e-6);
        const da = q * wa * (1 - s); if (low) vmad(a, a, N, da); else this.shove(me, l < 2 ? 3 : 0, a, N, da * 0.8); vmad(e, e, N, q * we * s); for (let k = 0; k < 3; k++) Y[k] = c.a[k] + (c.b[k] - c.a[k]) * HIT.t; vmul(B2, N, -1); this.shove(w, v, Y, B2, q * ww * 0.8);
      }
    }
  }
  /** Shins and thighs of the two men against each other. */
  private legs(): void {
    const [p, q] = this.m; for (let g = 0; g < SEGS; g++) for (let h = 0; h < SEGS; h++) {
      if (g < 4 && h < 4 && !(g & 1) && !(h & 1)) continue; const gl = g >> 1, hl = h >> 1, a = p.j[gl * 3 + (g & 1)], b = p.j[gl * 3 + (g & 1) + 1], c = q.j[hl * 3 + (h & 1)], e = q.j[hl * 3 + (h & 1) + 1], need = p.seg[g] + q.seg[h] - 0.014; segSeg(HIT, a, b, c, e); if (HIT.d >= need || HIT.d < 1e-4) continue;
      const s = HIT.s, t = HIT.t, wa = g & 1 ? 1 : 0, wb = g & 1 ? 1 - 0.85 * p.hold[gl] : 1, wc = h & 1 ? 1 : 0, we = h & 1 ? 1 - 0.85 * q.hold[hl] : 1, m = ((need - HIT.d) * 0.7) / (wa * (1 - s) * (1 - s) + wb * s * s + wc * (1 - t) * (1 - t) + we * t * t + 0.15);
      vmad(a, a, HIT.n, m * wa * (1 - s)); vmad(b, b, HIT.n, m * wb * s); vmad(c, c, HIT.n, -m * wc * (1 - t)); vmad(e, e, HIT.n, -m * we * t);
    }
  }
  /** Bones keep their length, joints stay above the canvas, ends go back to what they hold. */
  private bones(b: number, g: Goals): void {
    const o = this.m[b], R = o.s.rig; for (let l = 0; l < 4; l++) {
      const d = l < 2 ? R.arm[l] : R.leg[l - 2], r = o.j[l * 3], m = o.j[l * 3 + 1], e = o.j[l * 3 + 2], h = o.hold[l], back = 0.12 + 0.78 * h, floor = l < 2 ? 0.05 : 0.06;
      for (let k = 0; k < 3; k++) e[k] += (o.was[l][k] - e[k]) * back; if (m[1] < floor) m[1] = floor; if (e[1] < 0.045) e[1] = 0.045;
      // out of reach: the body comes after the hand, a little
      vsub(X, e, r); const far = norm(X) - (d.a + d.b) * 0.995; if (far > 0) { this.shove(o, l < 2 ? 3 : 0, r, X, Math.min(far, 0.08) * (h > 0.4 ? 0.28 : 0.05)); vmad(e, e, X, -far * (1 - 0.9 * h)); }
      for (let i = 0; i < 2; i++) { vsub(X, m, r); if (norm(X) > 1e-4) vmad(m, r, X, d.a); vsub(X, m, e); const n = norm(X); if (n > 1e-4) { const q = (d.b - n) * 0.9, we = 0.35 * (1 - h); vmad(m, m, X, (q * 1) / (1 + we)); vmad(e, e, X, (-q * we) / (1 + we)); } }
    }
  }
}
const B2 = v3();
