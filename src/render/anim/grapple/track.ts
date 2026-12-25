/**
 * From key poses to a movement. The keys of a transition say where two men are at a few moments; this file lays out everything between them, has it
 * settled as one piece (weave.ts) and plays it back at whatever moment the simulation has got to, forwards or backwards.
 *
 * Laying out is where people come from: nobody moves everything at once. Hips lead and the rest comes after them. A foot that stands stays until the
 * other one has been set down, then is lifted and put somewhere else. A hand lets go, reaches and takes hold while the other one keeps its grip.
 */
import { type Quat, type Vec, dist, dot, len, norm, perp, q4, qarc, qconj, qcopy, qdot, qexp, qlog, qmul, qrel, qrot, qrotInv, qslerp, sat, smooth, v3, vadd, vcopy, vmad, vset, vsub } from '../../core/q';
import type { Rig } from '../../body/rig';
import { CURL, FL, GOALS_N, Goals, L_QW, THUMB, lo } from '../goals';
import { type Frame, type Hold, type KeyCache, type PairKeyGoals, PairPlayer, mirrorKey, surfaceNormal, toWorld } from '../pair';
import { BodySolver } from '../solver';
import type { PairPose } from './poseSpec';
import type { Movement } from './mats';
import { WAYS } from './ways';
import { K, Weave, type WeaveReport } from './weave';

const ROUNDS = 110;
/** What a bone is made of, for a grip on it to be kept: points of weave.ts. */
function pointsOf(bone: string): number[] {
  const s = bone.endsWith('R') ? 1 : 0, b = bone.replace(/[LR]$/, ''); if (/^(uarm|uarmT|delt)$/.test(b)) return [K.ShL + s, K.ElbL + s]; if (/^(farm|farmT|hand|f\d)/.test(b)) return [K.ElbL + s, K.WrL + s]; if (b === 'thigh') return [K.HipL + s, K.KnL + s]; if (b === 'shin') return [K.KnL + s, K.AnL + s]; if (b === 'foot' || b === 'toe') return [K.AnL + s, K.ToL + s];
  if (/^(hips|spine1|glute)/.test(b)) return [K.HipL, K.HipR, K.PelT, K.PelF]; if (/^spine2/.test(b)) return [K.PelT, K.RibB, K.PelF, K.RibF]; if (/^(neck|head|jaw|eye)/.test(b)) return [K.Skull, K.HeadF, K.HeadT, K.HeadS]; return [K.RibB, K.RibF, K.RibS, K.RibU];
}
/** A hand on his own arm or leg: a lock is only a lock while it stays closed. In `Track.grip` such a bone is counted from here on. */ const onLimb = (anchor: string): boolean => /^(wrist|biceps?|elbow|hand|shin|ankle)/.test(anchor); export const OWN = 1000;
/** A detour: around `t` (0..1 of the movement, `w` to each side) a hand or foot, or somebody's hips, go by way of somewhere else. who = man in the role: 0 top, 1 bottom; part = 0..3 limb, 4 hips. Found by tools/grapple-ways.ts. */
export type Via = readonly [who: number, part: number, t: number, w: number, x: number, y: number, z: number];
export interface TrackKey { t: number; key: PairKeyGoals; f: Frame }
export interface Track { /** goals of fighter 0 and 1 at every moment, in the frame the movement starts from: [moment * 2 + man][goals.ts] */ d: Float32Array; n: number; /** the settled poses it begins and ends with */ first: PairKeyGoals; last: PairKeyGoals; /** which bone of the other man every hand and foot holds at every moment, or of his own (OWN + bone), or -1: [moment * 8 + man * 4 + limb] */ grip: Int16Array; /** progress at which it ends: before 1 when standing men take over */ until: number; report?: WeaveReport }
const ORIGIN: Frame = { x: 0, z: 0, yaw: 0 };
const A = v3(), B = v3(), C = v3(), D = v3(), Q: Quat = q4(), Q2: Quat = q4(), Q3: Quat = q4();

/** The same movement on the other side. */
export function mirrorTrack(t: Track, bones: readonly [Rig, Rig]): Track { const swap = (r: Rig, b: number): number => { if (b < 0) return b; if (b >= OWN) return OWN + swap(r === bones[0] ? bones[1] : bones[0], b - OWN); const n = r.names[b], m = n.endsWith('L') ? n.slice(0, -1) + 'R' : n.endsWith('R') ? n.slice(0, -1) + 'L' : n; return r.id[m] ?? b; }, grip = new Int16Array(t.grip.length); for (let q = 0; q < grip.length; q++) grip[q] = swap(bones[q & 4 ? 0 : 1], t.grip[q ^ 1]); const d = new Float32Array(t.d.length), a = new Goals(), b = new Goals(); for (let k = 0; k < t.n * 2; k++) { read(t, k, a); d.set(b.mirror(a).d, k * GOALS_N); } return { d, n: t.n, grip, until: t.until, first: mirrorKey(t.first), last: mirrorKey(t.last) }; }
const read = (t: Track, k: number, o: Goals): Goals => { o.d.set(t.d.subarray(k * GOALS_N, (k + 1) * GOALS_N)); return o; };
const FOUR = [new Goals(), new Goals(), new Goals(), new Goals()];

export class Loom {
  private readonly S: [BodySolver, BodySolver]; private readonly pp: PairPlayer; readonly w: Weave;
  constructor(a: Rig, b: Rig, cache?: KeyCache) { this.S = [new BodySolver(a), new BodySolver(b)]; for (const s of this.S) s.closeUp(); this.pp = new PairPlayer(this.S, undefined, cache); this.w = new Weave(this.S); }
  /** The whole movement through these keys. The first and the last are kept exactly. */
  make(keys: readonly TrackKey[], n: number, vias: readonly Via[] = [], top = 0, rounds = ROUNDS, /** a submission: grips are closed, not only kept */ tight = false): Track {
    const { pp, S, w } = this, segs = keys.length - 1, end = keys[segs].t, plan: { w0: number; w1: number; same: boolean; h: number }[][] = [], P = pp.phase, grip = new Int16Array(n * 8).fill(-1), loose = new Float64Array(8); w.begin(n);
    for (let s = 0; s < segs; s++) plan.push(this.windows(keys[s], keys[s + 1]));
    const low = keys.map((k) => { pp.phase.fill(0); pp.lift.fill(0); pp.sketch(k.key, k.f, k.key, k.f, 0); w.put(0); return [w.gapUnder(0, 0) < 0.035, w.gapUnder(0, 1) < 0.035]; });
    const local: Goals[][] = []; for (let f = 0; f < n; f++) {
      const p = (f / (n - 1)) * end; let s = 0; while (s < segs - 1 && p >= keys[s + 1].t) s++; const a = keys[s], b = keys[s + 1], v = sat((p - a.t) / (b.t - a.t)), u = through(v, s > 0 ? 1 : 0, s < segs - 1 ? 1 : 0), W = plan[s];
      for (let k = 0; k < 8; k++) { const q = W[k], h = q.same ? v : smooth(q.w0, q.w1, v); P[k] = q.same ? u : h; pp.lift[k * 3] = pp.lift[k * 3 + 2] = 0; pp.lift[k * 3 + 1] = q.h * 4 * h * (1 - h); } pp.lift.fill(0, 24); loose.fill(0); const ends = smooth(0, 0.2, p / end) * (1 - smooth(0.8, 1, p / end)); /* he begins where he is and arrives where he should be: no detour leaps */ for (const [who, part, t, wide, x, y, z] of vias) { const m = who ? 1 - top : top, d = Math.abs(p / end - t) / wide; if (d >= 1) continue; const b = (1 - d * d) ** 2 * ends, at = part > 3 ? 24 + m * 3 : (m * 4 + part) * 3; pp.lift[at] += x * b; pp.lift[at + 1] += y * b; pp.lift[at + 2] += z * b; if (part < 4) loose[m * 4 + part] = Math.max(loose[m * 4 + part], b); } pp.sketch(a.key, a.f, b.key, b.f, u); w.put(f); for (let i = 0; i < 2; i++) w.down[f * 2 + i] = low[s][i] && low[s + 1][i] ? 1 : 0;
      local.push([this.keep(0), this.keep(1)]);
      for (let i = 0; i < 2; i++) for (let l = 0; l < 4; l++) {
        const q = W[i * 4 + l], h = P[i * 4 + l], near = (q.same ? 1 : Math.max(1 - h * 12, 1 - (1 - h) * 12)) - 6 * loose[i * 4 + l]; if (near <= 0) continue; const hold = (h < 0.5 ? a : b).key.by[i].hold[l], other = (h < 0.5 ? b : a).key.by[i].hold[l], end0 = w.at(f, i, l < 2 ? K.WrL + l : K.AnL + l - 2), G = pp.out[i], lost = S[i].miss[l];
        if (tight && hold.who && (hold.who === 2 || onLimb(hold.anchor))) { const an = S[hold.who === 1 ? i : 1 - i].rig.anchors[hold.anchor]; if (near > 0.6) grip[f * 8 + i * 4 + l] = an.bone + (hold.who === 1 ? OWN : 0); this.close(f, i, l, hold, 0.3 * near); continue; }
        if (hold.who === 2) { if (lost > 0.03) continue; const an = S[1 - i].rig.anchors[hold.anchor]; if (near > 0.6) grip[f * 8 + i * 4 + l] = an.bone; for (const j of pointsOf(S[1 - i].rig.names[an.bone])) w.tie(f, end0, w.at(f, 1 - i, j), 0.22 * near); }
        else if (hold.who === 1 && onLimb(hold.anchor)) { if (lost > 0.03) continue; const an = S[i].rig.anchors[hold.anchor]; if (near > 0.6) grip[f * 8 + i * 4 + l] = OWN + an.bone; for (const j of pointsOf(S[i].rig.names[an.bone])) w.tie(f, end0, w.at(f, i, j), 0.3 * near); }
        else if (hold.who === 0 && (hold.planted || l < 2 && G.pos[l][1] < 0.09) && (!q.same || other.planted || l < 2) && lost < 0.02) { w.pin(f, end0, 0.45 * near); if (l >= FL) w.pin(f, w.at(f, i, K.ToL + l - 2), 0.45 * near); }
      }
    }
    w.start([true, !tight]); const out: [Goals, Goals][] = [], parts = [0, 0.4, 0.7, 0.9, 1];
    for (let q = 1; q < parts.length; q++) { w.run(Math.round(rounds * parts[q - 1]), Math.round(rounds * parts[q]), rounds); for (let f = 0; f < n; f++) { out[f] = [this.goals(f, 0, local[f][0]), this.goals(f, 1, local[f][1])]; if (q < parts.length - 1) for (let i = 0; i < 2; i++) { S[i].trunk(this.palms(S[i], out[f][i])); w.shoulders(f, i); } } }
    for (let i = 0; i < 2; i++) for (let l = 0; l < 4; l++) { calm(out.map((g) => g[i].q[l])); for (let f = 0; f < n; f++) this.aim(f, i, l, out[f][i]); }
    for (let f = 0; f < n; f++) for (let i = 0; i < 2; i++) this.able(i, out[f][i]); const d = new Float32Array(n * 2 * GOALS_N); for (let f = 0; f < n; f++) for (let i = 0; i < 2; i++) d.set(out[f][i].d, (f * 2 + i) * GOALS_N); return { d, n, first: keys[0].key, last: keys[segs].key, until: end, grip };
  }
  private readonly stills = new Map<PairPose, PairKeyGoals[]>();
  private still(p: PairPose, top: number, tight: boolean): PairKeyGoals { let c = this.stills.get(p); if (!c) this.stills.set(p, (c = [])); return (c[top] ??= this.key(p, top, tight)); }
  /** A movement of the list. */
  lay(m: Movement, vias: readonly Via[] = WAYS[m.way] ?? [], rounds = ROUNDS): Track { const hold = m.marks !== undefined; return this.make(m.keys.map((k, n) => { const q = this.still(k.pose, k.top, hold && n > 0); return { t: k.t, key: k.flip ? mirrorKey(q) : q, f: k.f }; }), m.moments, vias, m.top, rounds, hold); }
  /** A pose of the book, for these two. */ key(p: PairPose, top: number, tight = false): PairKeyGoals { return this.settle(this.pp.raw(p, top), tight ? 200 : 150, tight); }
  /** One key on its own: two men who lie on and round each other, not in each other. Grips are taken where the hands have come to. */
  settle(k: PairKeyGoals, rounds = 150, tight = false): PairKeyGoals {
    const { pp, S, w } = this; w.begin(1); pp.phase.fill(0); pp.lift.fill(0); pp.sketch(k, ORIGIN, k, ORIGIN, 0); w.put(0); const was = [this.keep(0), this.keep(1)];
    for (let i = 0; i < 2; i++) for (let l = 0; l < 4; l++) { const h = k.by[i].hold[l], e = w.at(0, i, l < 2 ? K.WrL + l : K.AnL + l - 2); if (tight && h.who && (h.who === 2 || onLimb(h.anchor))) { this.close(0, i, l, h, 0.3); continue; } if (h.who === 2 && S[i].miss[l] < 0.08) { const an = S[1 - i].rig.anchors[h.anchor]; for (const j of pointsOf(S[1 - i].rig.names[an.bone])) w.tie(0, e, w.at(0, 1 - i, j), 0.06); } else if (h.who === 1 && onLimb(h.anchor) && S[i].miss[l] < 0.08) { for (const j of pointsOf(S[i].rig.names[S[i].rig.anchors[h.anchor].bone])) w.tie(0, e, w.at(0, i, j), 0.12); } else if (h.who === 0 && (h.planted || l < 2 && k.by[i].g.pos[l][1] < 0.09)) { w.pin(0, e, 0.06); } }
    for (let i = 0; i < 2; i++) w.lies[i] = S[i].pose.P[0][1] < 0.24 * S[i].rig.k;
    w.start([false, false]); let g = was; for (let q = 0; q < 3; q++) { w.run(Math.round((rounds * q) / 3), Math.round((rounds * (q + 1)) / 3), rounds); g = [this.goals(0, 0, was[0]), this.goals(0, 1, was[1])]; for (let i = 0; i < 2; i++) { pose(S[i], g[i]); w.shoulders(0, i); } }
    const by = [0, 1].map((i) => {
      const o = new Goals().copy(k.by[i].g), G = g[i], P = S[i].pose, hold = k.by[i].hold.map((h) => ({ ...h, off: v3(h.off[0], h.off[1], h.off[2]) })); vcopy(o.pelvis, G.pelvis); qcopy(o.pelvisQ, G.pelvisQ); qcopy(o.chestQ, G.chestQ); qcopy(o.headQ, G.headQ);
      for (let l = 0; l < 4; l++) { const d = l < 2 ? S[i].rig.arm[l] : S[i].rig.leg[l - 2]; if (l < 2) P.point(A, d.end, S[i].rig.palmPoint[l]); else vcopy(A, P.P[d.end]); vcopy(o.pos[l], A); vcopy(o.pole[l], G.pole[l]); qcopy(o.q[l], P.W[d.end]); const h = hold[l]; if (!h.who) continue; const t = h.who === 1 ? S[i] : S[1 - i], an = t.rig.anchors[h.anchor]; vsub(A, A, t.pose.P[an.bone]); qrotInv(A, t.pose.W[an.bone], A); vsub(h.off, A, an.off); h.hasOff = true; }
      return { g: o, hold };
    }) as PairKeyGoals['by']; return { by, sides: k.sides };
  }
  /** Hand or foot l of man i, brought to what it is to hold and kept there: the points of that bone at the distance they have from it once the grip is closed. Legs round the small of a back only lie there. */
  private close(f: number, i: number, l: number, h: Hold, weight: number): void {
    const { S, w } = this, me = S[i], t = h.who === 1 ? me : S[1 - i], an = t.rig.anchors[h.anchor], d = l < 2 ? me.rig.arm[l] : me.rig.leg[l - 2], end = w.at(f, i, l < 2 ? K.WrL + l : K.AnL + l - 2); vadd(A, an.off, h.off); t.pose.point(B, an.bone, A);
    if (l < 2) me.pose.point(A, d.end, me.rig.palmPoint[l]); else { vcopy(A, me.pose.P[d.end]); if (!h.hasOff) { surfaceNormal(C, t, h.anchor); vmad(B, B, C, 0.045); } } vsub(D, B, A); const far = norm(D), most = Math.min(far, 0.35); for (let k = 0; k < 3; k++) D[k] *= most;
    for (const j of pointsOf(t.rig.names[an.bone])) w.tie(f, end, w.at(f, h.who === 1 ? i : 1 - i, j), l < 2 || h.anchor !== 'lowerBack' ? weight : weight * 0.4, w.gapFrom(end, D, w.at(f, h.who === 1 ? i : 1 - i, j)));
  }
  /** When each hand and foot goes, within the way from one key to the next. */
  private windows(a: TrackKey, b: TrackKey): { w0: number; w1: number; same: boolean; h: number }[] {
    const { pp, S } = this, M = 7, o: { w0: number; w1: number; same: boolean; h: number }[] = [], far = Array.from({ length: 8 }, () => [new Float64Array(M), new Float64Array(M), new Float64Array(M)]); pp.lift.fill(0);
    for (let m = 0; m < M; m++) { const u = m / (M - 1); pp.phase.fill(u); pp.sketch(a.key, a.f, b.key, b.f, u); for (let i = 0; i < 2; i++) for (let l = 0; l < 4; l++) { pp.ways(i, l, A, B); const d = l < 2 ? S[i].rig.arm[l] : S[i].rig.leg[l - 2], r = S[i].pose.P[d.root], q = far[i * 4 + l], L = d.a + d.b + (l < 2 ? 0.06 : 0); q[0][m] = dist(A, r) / L; q[1][m] = dist(B, r) / L; q[2][m] = dist(A, B); } }
    for (let i = 0; i < 2; i++) for (const [x, y] of [[0, 1], [2, 3]]) {
      const q = [x, y].map((l) => { const ha = a.key.by[i].hold[l], hb = b.key.by[i].hold[l], F = far[i * 4 + l], travel = F[2].reduce((p, c) => p + c, 0) / M, low = (h: typeof ha, g: Goals): boolean => h.who === 0 && (h.planted || l < 2 && g.pos[l][1] < 0.09), same = ha === hb || travel < 0.07 || ha.who !== 0 && ha.who === hb.who && ha.anchor === hb.anchor && travel < 0.12; let leave = 0, arrive = M - 1; while (leave < M - 1 && F[0][leave + 1] < 1) leave++; while (arrive > 0 && F[1][arrive - 1] < 1) arrive--;
        return { l, same, travel, leave: leave / (M - 1), arrive: arrive / (M - 1), ground: low(ha, a.key.by[i].g) && low(hb, b.key.by[i].g), held: ha.who !== 0 || low(ha, a.key.by[i].g) }; });
      // who goes first: the one that will be pulled off what it is on sooner; a limb that is in the air already is on its way
      const first = q[0].held !== q[1].held ? (q[0].held ? 1 : 0) : q[0].leave !== q[1].leave ? (q[0].leave < q[1].leave ? 0 : 1) : q[0].travel >= q[1].travel ? 0 : 1, both = !q[0].same && !q[1].same;
      q.forEach((c, n) => { const lead = n === first; let w0 = both ? (lead ? 0.02 : 0.36) : 0.1, w1 = both ? (lead ? 0.62 : 0.98) : 0.9; w0 = Math.min(w0, Math.max(0, c.leave - 0.05)); w1 = Math.max(w1, Math.min(1, c.arrive + 0.1)); if (w1 - w0 < 0.4) { if (w0 > 0.6) w0 = w1 - 0.4; else w1 = Math.min(1, w0 + 0.4); } o[i * 4 + c.l] = { w0, w1, same: c.same, h: c.same ? 0 : c.ground ? Math.min(0.13, Math.max(0.04, c.travel * 0.22)) : 0 }; });
    } return o;
  }
  /** What the points do not know: hands, fingers, the way feet are turned. */
  private keep(i: number): Goals { const S = this.S[i], g = new Goals().copy(this.pp.out[i]); for (let l = 0; l < 4; l++) { const d = l < 2 ? S.rig.arm[l] : S.rig.leg[l - 2]; qcopy(g.q[l], S.pose.W[d.end]); vsub(A, S.pose.P[d.end], S.pose.P[d.mid]); vcopy(g.pos[l], l < 2 ? A : this.toe(S, l - 2, B)); } return g; }
  private toe(S: BodySolver, s: number, o: Vec): Vec { return vsub(o, S.pose.P[S.rig.id[s ? 'toeR' : 'toeL']], S.pose.P[S.rig.leg[s].end]); }
  /** A foot points from ankle to toes, whatever was made of its turning; a hand on the canvas lies on it. */
  private aim(f: number, i: number, l: number, g: Goals): void {
    const { w } = this, R = this.S[i].rig, q = g.q[l]; if (l < 2) { qrot(D, q, R.knuckle[l]); const n = norm(D), low = (0.038 - g.pos[l][1]) / n; if (D[1] >= low) return; const y = Math.min(0.95, low), h = Math.hypot(D[0], D[2]) || 1e-6, k = Math.sqrt(1 - y * y) / h; vset(E, D[0] * k, y, D[2] * k); qarc(Q, D, E); qmul(Q2, Q, q); qcopy(q, Q2); return; }
    const x = w.x, a = w.at(f, i, K.AnL + l - 2), b = w.at(f, i, K.ToL + l - 2), t = R.id[l & 1 ? 'toeR' : 'toeL'] * 3, e = R.leg[l - 2].end * 3; vset(E, x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]); vset(D, R.rest[t] - R.rest[e], R.rest[t + 1] - R.rest[e + 1], R.rest[t + 2] - R.rest[e + 2]); qrot(D, q, D); norm(D); norm(E); qarc(Q, D, E); qmul(Q2, Q, q); qcopy(q, Q2);
  }
  /** Hands and feet as wrists and ankles let them stand; an ankle comes up rather than that a foot goes into the canvas. */
  private able(i: number, g: Goals): void { const S = this.S[i]; pose(S, g); for (let l = 0; l < 4; l++) { S.able(l, g.q[l]); if (l > 1) S.sole(l - 2, g.q[l], g.pos[l]); } }
  /** The shoulders look at where the hand is, not the wrist: the same goals with hands. */ private readonly tmp = new Goals();
  private palms(S: BodySolver, g: Goals): Goals { const o = this.tmp.copy(g); for (let l = 0; l < 2; l++) { qrot(A, g.q[l], S.rig.palmPoint[l]); vadd(o.pos[l], g.pos[l], A); } return o; }
  /** Points back into goals. `was`: what `keep` has kept of the first layout. */
  private goals(f: number, i: number, was: Goals): Goals {
    const { w } = this, S = this.S[i], R = S.rig, r = R.rest, id = R.id, g = new Goals().copy(was), x = w.x, o = w.at(f, i, 0), p = (v: Vec, k: number): Vec => vset(v, x[o + k * 3], x[o + k * 3 + 1], x[o + k * 3 + 2]);
    qcopy(g.pelvisQ, w.frame(o, false)); p(A, K.HipL); p(B, K.HipR); for (let k = 0; k < 3; k++) g.pelvis[k] = (A[k] + B[k]) / 2; vset(C, r[id.hips * 3] - (r[id.thighL * 3] + r[id.thighR * 3]) / 2, r[id.hips * 3 + 1] - r[id.thighL * 3 + 1], r[id.hips * 3 + 2] - r[id.thighL * 3 + 2]); qrot(C, g.pelvisQ, C); vadd(g.pelvis, g.pelvis, C);
    qcopy(g.chestQ, w.frame(o, true)); qcopy(g.headQ, w.face(o));
    for (let l = 0; l < 4; l++) {
      const arm = l < 2, s = l & 1, root = (arm ? K.ShL : K.HipL) + s, mid = (arm ? K.ElbL : K.KnL) + s, end = (arm ? K.WrL : K.AnL) + s; p(A, root); p(B, mid); p(C, end);
      if (arm) vsub(D, C, B); else { p(D, K.ToL + s); vsub(D, D, C); } vcopy(E, was.pos[l]); norm(E); norm(D); qarc(Q, E, D); qmul(Q2, Q, was.q[l]); qcopy(g.q[l], Q2); g.d[lo(l) + L_QW] = 1;
      vsub(D, C, A); norm(D); vsub(E, B, A); const bent = perp(E, D); if (bent < 0.03) { vcopy(E2, was.pole[l]); if (perp(E2, D) > 0.05) { const t = smooth(0.03, 0.006, bent); for (let k = 0; k < 3; k++) E[k] += (E2[k] - E[k]) * t; norm(E); } } vcopy(g.pole[l], E); vcopy(g.pos[l], C);
    } return g;
  }
}
const E = v3(), E2 = v3(), E3 = v3();
/** Turns of a hand or a foot over the whole movement, without a jerk. */
function calm(q: Quat[]): void { for (let f = 1; f < q.length; f++) if (qdot(q[f], q[f - 1]) < 0) for (let k = 0; k < 4; k++) q[f][k] *= -1; for (let it = 0; it < 4; it++) { let was = q4(); qcopy(was, q[0]); for (let f = 1; f < q.length - 1; f++) { qcopy(Q3, q[f]); let l = 0; for (let k = 0; k < 4; k++) { q[f][k] = was[k] * 0.25 + q[f][k] * 0.5 + q[f + 1][k] * 0.25; l += q[f][k] ** 2; } l = Math.sqrt(l) || 1; for (let k = 0; k < 4; k++) q[f][k] /= l; qcopy(was, Q3); } } }
/** From 0 to 1 with a given speed at each end. */
const through = (t: number, m0: number, m1: number): number => { const q = t * t, c = q * t; return (c - 2 * q + t) * m0 + 3 * q - 2 * c + (c - q) * m1; };

/** The movement at progress p, in the world. Limb positions are wrists and ankles. */
export function playTrack(t: Track, p: number, f: Frame, out: readonly [Goals, Goals]): void {
  const n = t.n, x = sat(p / t.until) * (n - 1), i = Math.min(n - 2, Math.floor(x)), u = x - i; for (let m = 0; m < 2; m++) {
    const a = read(t, Math.max(0, i - 1) * 2 + m, FOUR[0]), b = read(t, i * 2 + m, FOUR[1]), c = read(t, (i + 1) * 2 + m, FOUR[2]), d = read(t, Math.min(n - 1, i + 2) * 2 + m, FOUR[3]), o = out[m]; o.blend(b, c, u); const w0 = u * (1 - u) * (1 - u) * 0.5, w1 = -u * u * (1 - u) * 0.5; // a cubic through the moments: a tangent at each
    for (const k of SMOOTH) { const q0 = c.d[k] - a.d[k], q1 = d.d[k] - b.d[k], h = u * u * (3 - 2 * u); o.d[k] = b.d[k] + (c.d[k] - b.d[k]) * h + q0 * w0 + q1 * w1; }
    toWorld(o, f, o);
  }
}
const SMOOTH: number[] = [0, 1, 2]; for (let l = 0; l < 4; l++) for (let k = 0; k < 3; k++) SMOOTH.push(lo(l) + k);
/** What a man is different by from where a movement has him: he did not begin from the bare position (sat up to punch, still in a hold, on his feet a moment ago). It is let go of on the way. */
/** Where a hand is seen from his chest, a foot seen from his hips. */
const away = (o: Vec, g: Goals, l: number): void => { vsub(A, g.pos[l], g.pelvis); qrotInv(o, l < 2 ? g.chestQ : g.pelvisQ, A); }, LOC = [v3(), v3(), v3(), v3()];
export class Drift {
  private readonly v = Array.from({ length: 16 }, () => v3()); t = 9;
  /** `had`: where he is. `has`: where the movement would have him. Wrists and ankles in both. */
  take(had: Goals, has: Goals): void { const v = this.v, turn = (o: Vec, x: Quat, y: Quat): void => { qconj(Q2, x); qmul(Q, y, Q2); qlog(o, Q); }; vsub(v[0], had.pelvis, has.pelvis); turn(v[1], has.pelvisQ, had.pelvisQ); turn(v[2], has.chestQ, had.chestQ); turn(v[3], has.headQ, had.headQ); /* hands and feet go with the body they hang on, round it and not through it */ for (let l = 0; l < 4; l++) { away(C, had, l); away(D, has, l); vsub(v[4 + l], C, D); /* and the way knees, elbows, hands and feet point: a man who changes his mind halfway does not turn his leg over in an instant */ vcopy(A, had.pole[l]); norm(A); vcopy(B, has.pole[l]); norm(B); qarc(Q3, B, A); qlog(v[8 + l], Q3); turn(v[12 + l], has.q[l], had.q[l]); } let far = len(v[1]) / 2.4 + len(v[0]); for (let l = 0; l < 4; l++) far = Math.max(far, len(v[4 + l]) / 1.1); this.long = 1 + 1.3 * sat(far - 0.15); this.t = 0; }
  /** The further he is from where the movement would have him, the longer it takes. */ private long = 1;
  /** Still on his way from the one to the other, and a little after. */ busy(lasts0: number): boolean { return this.t < lasts0 * this.long + 0.2; }
  give(g: Goals, dt: number, lasts0: number): void { const lasts = lasts0 * this.long; if (this.t >= lasts) { if (this.t < 9) this.t += dt; return; } for (let l = 0; l < 4; l++) away(LOC[l], g, l); const w = 1 - smooth(0, lasts, this.t), v = this.v; this.t += dt; const turn = (q: Quat, o: Vec): void => { vset(A, o[0] * w, o[1] * w, o[2] * w); qexp(Q, A); qmul(Q2, Q, q); qcopy(q, Q2); }; vmad(g.pelvis, g.pelvis, v[0], w); turn(g.pelvisQ, v[1]); turn(g.chestQ, v[2]); turn(g.headQ, v[3]); for (let l = 0; l < 4; l++) { vmad(LOC[l], LOC[l], v[4 + l], w); qrot(A, l < 2 ? g.chestQ : g.pelvisQ, LOC[l]); vadd(g.pos[l], g.pelvis, A); if (g.pos[l][1] < 0.05) g.pos[l][1] = 0.05; const o = v[8 + l]; vset(A, o[0] * w, o[1] * w, o[2] * w); qexp(Q, A); qrot(g.pole[l], Q, g.pole[l]); turn(g.q[l], v[12 + l]); } }
}
/** A drawn body as goals with wrists and ankles. */
export function asGoals(S: BodySolver, o: Goals): void { const P = S.pose, id = S.rig.id; vcopy(o.pelvis, P.P[id.hips]); qcopy(o.pelvisQ, P.W[id.hips]); qcopy(o.chestQ, P.W[id.upper]); qcopy(o.headQ, P.W[id.head]); for (let l = 0; l < 4; l++) { const d = l < 2 ? S.rig.arm[l] : S.rig.leg[l - 2]; vcopy(o.pos[l], P.P[d.end]); qcopy(o.q[l], P.W[d.end]); vsub(A, P.P[d.mid], P.P[d.root]); vsub(B, P.P[d.end], P.P[d.root]); norm(B); perp(A, B); if (A[0] * A[0] + A[1] * A[1] + A[2] * A[2] > 0.5) vcopy(o.pole[l], A); } }
/** Bodies as a movement has them. */
export function pose(S: BodySolver, g: Goals): void { PALM.copy(g); for (let l = 0; l < 2; l++) { qrot(A, g.q[l], S.rig.palmPoint[l]); vadd(PALM.pos[l], g.pos[l], A); } S.trunk(PALM); for (let l = 0; l < 4; l++) if (l < 2) { hand(S, g, l); } else S.hang(l - 2, g.pos[l], g.q[l], g.pole[l]); S.caps.update(); }
function hand(S: BodySolver, g: Goals, l: number): void { S.hangArm(l, g.pos[l], ZERO, g.pole[l]); qrel(Q, S.fore[l], g.q[l]); if (Q[3] < 0) for (let k = 0; k < 4; k++) Q[k] *= -1; qcopy(Q3, Q); S.hangArm(l, g.pos[l], Q3, g.pole[l]); }
const ZERO = q4(), PALM = new Goals(); void CURL; void THUMB; void E3; void qslerp; void qrel;
