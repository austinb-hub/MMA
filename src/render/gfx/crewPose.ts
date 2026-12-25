/**
 * The people who work the corners, posed on the man they work on: the coach on one knee in front of him with a hand on his leg, the cutman at his side with one hand behind his head and the other
 * on the cut, the third behind his shoulder with ice on his neck and water for him. Where the hands go is read from the resting man as he is drawn, so they are on him and not near him; the rest
 * of each body follows from its own bones. Everything goes by the clock of the break, so both screens show the same.
 */
import * as THREE from 'three';
import { Pose } from '../anim/solver';
import { handFromPalm } from '../anim/pair';
import { type Vec, q4, v3, vset } from '../core/q';
import { MatchPhase } from '../../shared/ids';
import type { MatchState } from '../../shared/state';
import { BREAK } from '../../sim/match/timing';
import { drinking, tended } from '../anim/stage';
const HQ = q4(), HN = v3(), HF = v3(), set3 = (o: Vec, v: THREE.Vector3): Vec => vset(o, v.x, v.y, v.z);

type V = readonly [number, number, number];
/** Feet and hands in metres on a man of 1.80 m; hands from between the shoulders, or from the floor under him with `abs`. */
export interface Stand { pelvis: V; lean: number; bend: number; twist: number; head: readonly [yaw: number, pitch: number]; hand: [V, V]; abs: boolean; elbow: [V, V]; roll: readonly [number, number]; curl: readonly [number, number]; foot: [V, V]; toe: [readonly [number, number], readonly [number, number]]; knee: [V, V] }
const E: [V, V] = [[0.5, -0.6, -0.6], [-0.5, -0.6, -0.6]], K: [V, V] = [[0.15, 0.1, 1], [-0.15, 0.1, 1]];
const plain: Stand = { pelvis: [0.985, 0, 0], lean: 0, bend: 0, twist: 0, head: [0, 0], hand: [[0.2, -0.6, 0.08], [-0.2, -0.6, 0.08]], abs: false, elbow: E, roll: [0, 0], curl: [0.5, 0.5], foot: [[0.11, 0, 0], [-0.11, 0, 0]], toe: [[0.18, 0], [-0.18, 0]], knee: K };
/** On one knee in front of him, eye to eye. */
const kneel: Stand = { ...plain, pelvis: [0.47, 0, -0.06], lean: 0.12, bend: 0.2, foot: [[0.17, 0, 0.34], [-0.12, 0.02, -0.36]], toe: [[0.12, 0], [-0.08, 0.95]], knee: [[0.18, 0.5, 1], [-0.2, -0.4, 1]], hand: [[0.18, -0.3, 0.42], [-0.19, -0.5, 0.2]], elbow: [[0.7, -0.7, -0.4], [-0.6, -0.8, -0.5]], curl: [0.35, 0.4] };
/** Bent over him from the side, one foot ahead. */
const over: Stand = { ...plain, pelvis: [0.93, 0, -0.14], lean: 0.3, bend: 0.22, foot: [[0.15, 0, 0.12], [-0.16, 0, -0.2]], toe: [[0.1, 0], [-0.35, 0]], elbow: [[0.8, -0.7, -0.2], [-0.8, -0.9, -0.1]], curl: [0.75, 1.3] };
/** A step back from it, looking at his work, hands in front of him. */
const back: Stand = { ...plain, pelvis: [0.98, 0, -0.18], lean: 0.05, bend: 0.12, foot: [[0.13, 0, -0.02], [-0.13, 0, -0.26]], toe: [[0.15, 0], [-0.4, 0]], hand: [[0.04, -0.42, 0.2], [-0.09, -0.36, 0.23]], elbow: [[0.8, -0.9, -0.3], [-0.8, -0.9, -0.3]], curl: [1.15, 1.2] };
/** Behind his shoulder, leaning in over it. */
const behind: Stand = { ...plain, pelvis: [0.97, 0, -0.1], lean: 0.16, bend: 0.24, foot: [[0.14, 0, 0.06], [-0.14, 0, -0.1]], hand: [[0.16, -0.36, 0.3], [-0.14, -0.3, 0.34]], elbow: [[0.8, -0.8, -0.3], [-0.8, -0.8, -0.3]], curl: [1.15, 0.8] };
function blend(a: Stand, b: Stand, t: number): Stand {
  if (t <= 0) return a; if (t >= 1) return b; const go = (x: any, y: any): any => (typeof x === 'number' ? x + (y - x) * t : Array.isArray(x) ? x.map((q, i) => go(q, y[i])) : x); const o: Record<string, unknown> = {}; for (const k of Object.keys(a) as (keyof Stand)[]) o[k] = go(a[k], b[k]); return o as unknown as Stand;
}
/** A hand on something: where the palm goes, what it faces, where the fingers point, all in the world, and how much of it he does. */
export interface Grab { at: THREE.Vector3; n: THREE.Vector3; f: THREE.Vector3; w: number }
const grab = (): Grab => ({ at: new THREE.Vector3(), n: new THREE.Vector3(0, -1, 0), f: new THREE.Vector3(0, 0, 1), w: 0 });

const Q = (): THREE.Quaternion => new THREE.Quaternion(), T = (a: ArrayLike<number>, o = 0): THREE.Vector3 => new THREE.Vector3(a[o], a[o + 1], a[o + 2]), rot = (x: number, y: number, z: number, a: number): THREE.Quaternion => Q().setFromAxisAngle(new THREE.Vector3(x, y, z), a), M = new THREE.Matrix4();
/** Turns that takes the bind direction `a` with its hinge to `d` with the hinge set by `pole`. */
function aim(d: THREE.Vector3, pole: THREE.Vector3, a: THREE.Vector3, bindPole: THREE.Vector3): THREE.Quaternion { const f = (v: THREE.Vector3, p: THREE.Vector3): THREE.Quaternion => { const x = v.clone().normalize(), n = x.clone().cross(p).normalize(); return Q().setFromRotationMatrix(M.makeBasis(x, n, x.clone().cross(n))); }; return f(d, pole).multiply(f(a, bindPole).invert()); }
/** Puts him there: `at` where he stands, `yaw` which way he faces. */
export function standUp(p: Pose, s: Stand, at: THREE.Vector3, yaw: number, grabs?: readonly [Grab, Grab], look?: THREE.Vector3): void {
  const home = rot(0, 1, 0, -yaw), local = (v: THREE.Vector3): THREE.Vector3 => v.clone().sub(at).applyQuaternion(home);
  const g = p.rig, id = g.id, k = g.k, W: Record<string, THREE.Quaternion> = {}, J = (n: string): THREE.Vector3 => T(g.rest, id[n] * 3), P: Record<string, THREE.Vector3> = {}, put = (n: string, from: string, q: THREE.Quaternion): void => { W[n] = q; P[n] = J(n).sub(J(from)).applyQuaternion(W[from]).add(P[from]); }, up = J('hips').y;
  W.hips = rot(1, 0, 0, s.lean); P.hips = new THREE.Vector3(s.pelvis[1], s.pelvis[0] * up, s.pelvis[2]);
  const turn = (q: THREE.Quaternion, y: number, x: number): THREE.Quaternion => q.clone().multiply(rot(0, 1, 0, y)).multiply(rot(1, 0, 0, x));
  put('spine1', 'hips', turn(W.hips, s.twist * 0.2, s.bend * 0.22)); put('spine2', 'spine1', turn(W.spine1, s.twist * 0.2, s.bend * 0.23)); put('spine3', 'spine2', turn(W.spine2, s.twist * 0.3, s.bend * 0.27)); put('chest', 'spine3', turn(W.spine3, s.twist * 0.3, s.bend * 0.28)); put('upper', 'chest', W.chest.clone());
  let H = rot(0, 1, 0, s.head[0]).multiply(rot(1, 0, 0, s.head[1])); if (look) { // his eyes are on the man, as far as a neck goes; the back has turned a little already
    const eye = J('eyeL').add(J('eyeR')).multiplyScalar(0.5).sub(J('upper')).applyQuaternion(W.upper).add(P.upper), to = local(look).sub(eye), c = (x: number, m: number): number => Math.max(-m, Math.min(m, x)); H = rot(0, 1, 0, c(Math.atan2(to.x, to.z), 0.95) + s.head[0]).multiply(rot(1, 0, 0, c(-Math.atan2(to.y, Math.hypot(to.x, to.z)), 0.7) + s.head[1])); } put('neck', 'upper', W.upper.clone().slerp(H, 0.5)); put('head', 'neck', H); for (const n of ['jaw', 'eyeL', 'eyeR']) put(n, 'head', H.clone());
  const mid = J('uarmL').add(J('uarmR')).multiplyScalar(0.5).sub(J('upper')).applyQuaternion(W.upper).add(P.upper);
  (['L', 'R'] as const).forEach((d, i) => {
    const e = i ? -1 : 1, want = T(s.hand[i]).multiplyScalar(k); if (!s.abs) want.applyQuaternion(W.upper).add(mid); const G = grabs?.[i], on = G ? G.w : 0; let turnTo: THREE.Quaternion | null = null; if (G && on > 0) { handFromPalm(HQ, g, i, set3(HN, G.n), set3(HF, G.f)); turnTo = home.clone().multiply(new THREE.Quaternion(HQ[0], HQ[1], HQ[2], HQ[3])); want.lerp(local(G.at).sub(T(g.palmPoint[i]).applyQuaternion(turnTo)), on); } const lift = Math.max(0, Math.min(1, (want.y - mid.y) / (0.55 * k)));
    put('clav' + d, 'upper', W.upper.clone().multiply(rot(0, 0, 1, e * 0.35 * lift))); const sh = J('uarm' + d).sub(J('clav' + d)).applyQuaternion(W['clav' + d]).add(P['clav' + d]);
    const two = (root: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, to: THREE.Vector3, bow: V): [THREE.Vector3, THREE.Vector3, THREE.Vector3] => { const la = a.length(), lb = b.length(), v = to.clone().sub(root), D = Math.min(v.length(), (la + lb) * 0.996); v.normalize(); const q = T(bow); q.addScaledVector(v, -q.dot(v)).normalize(); const c = Math.max(-1, Math.min(1, (la * la + D * D - lb * lb) / (2 * la * D))); return [root.clone().addScaledVector(v, la * c).addScaledVector(q, la * Math.sqrt(1 - c * c)), root.clone().addScaledVector(v, D), q]; };
    const ua = J('farm' + d).sub(J('uarm' + d)), fa = J('hand' + d).sub(J('farm' + d)), [el, wr, pole] = two(sh, ua, fa, want, s.elbow[i]), back = new THREE.Vector3(0, 0, -1), qu = aim(el.clone().sub(sh), pole, ua, back), lower = wr.clone().sub(el), qf = aim(lower, pole, fa, back), ax = lower.clone().normalize(), rolled = (t: number): THREE.Quaternion => Q().setFromAxisAngle(ax, t).multiply(qf);
    P['uarm' + d] = P['delt' + d] = sh; W['uarm' + d] = qu; W['delt' + d] = W['clav' + d].clone().slerp(qu, 0.5); put('uarmT' + d, 'uarm' + d, qu.clone()); P['farm' + d] = el; W['farm' + d] = rolled(s.roll[i] * 0.35); put('farmT' + d, 'farm' + d, rolled(s.roll[i] * 0.7)); P['hand' + d] = wr; W['hand' + d] = rolled(s.roll[i]); if (turnTo) { // the forearm rolls with the hand, and a wrist bends only so far
      const arm = W['hand' + d], q = arm.clone().slerp(turnTo, on), rel = qf.clone().invert().multiply(q), sw = fa.clone().normalize(), tw = 2 * Math.atan2(rel.x * sw.x + rel.y * sw.y + rel.z * sw.z, rel.w), t = Math.max(-1.5, Math.min(1.5, tw - 2 * Math.PI * Math.round(tw / (2 * Math.PI)))), base = rolled(t); W['farm' + d] = rolled(t * 0.35); put('farmT' + d, 'farm' + d, rolled(t * 0.7)); const a = 2 * Math.acos(Math.min(1, Math.abs(base.dot(q)))); W['hand' + d] = base.slerp(q, a > 1.05 ? 1.05 / a : 1); }
    // fingers curl about the line across the knuckles
    const across = J('f21' + d).sub(J('f51' + d)).normalize(); for (let f = 1; f < 6; f++) { let from = 'hand' + d, q = W[from].clone(); for (let n = 1; n < 4; n++) { const b = `f${f}${n}${d}`; q = q.clone().multiply(Q().setFromAxisAngle(across, (i ? -1 : 1) * (f === 1 ? 0.25 : 1) * s.curl[i] * (n === 1 ? 1.1 : 1.0))); put(b, from, q); from = b; } }
    const hp = J('thigh' + d).sub(J('hips')).applyQuaternion(W.hips).add(P.hips), a = J('shin' + d).sub(J('thigh' + d)), b = J('foot' + d).sub(J('shin' + d)), ank = T(s.foot[i]).multiplyScalar(k); ank.y += J('foot' + d).y; if (s.toe[i][1]) { ank.y += Math.sin(s.toe[i][1]) * 0.13 * k; }
    const fore = new THREE.Vector3(0, 0, 1), [kn, an, bow] = two(hp, a, b, ank, s.knee[i]), qt = aim(kn.clone().sub(hp), bow, a, fore), foot = rot(0, 1, 0, s.toe[i][0]).multiply(rot(1, 0, 0, s.toe[i][1]));
    P['thigh' + d] = P['glute' + d] = hp; W['thigh' + d] = qt; W['glute' + d] = W.hips.clone().slerp(qt, 0.5); P['shin' + d] = kn; W['shin' + d] = aim(an.clone().sub(kn), bow, b, fore); P['foot' + d] = an; W['foot' + d] = foot; put('toe' + d, 'foot' + d, s.toe[i][1] ? rot(0, 1, 0, s.toe[i][0]) : foot.clone());
  });
  const face = rot(0, 1, 0, yaw); for (const n in W) { const i = id[n]; if (i === undefined) continue; const q = face.clone().multiply(W[n]).normalize(), v = P[n].clone().applyQuaternion(face).add(at); p.W[i][0] = q.x; p.W[i][1] = q.y; p.W[i][2] = q.z; p.W[i][3] = q.w; p.P[i][0] = v.x; p.P[i][1] = v.y; p.P[i][2] = v.z; }
}

/** Where each stands, in the resting man's own frame: ahead of him, to his left. */
const PLACE: readonly (readonly [ahead: number, left: number])[] = [[0.92, 0.56], [0.18, -0.54], [-0.4, 0.4]];
/** Ticks into the break at which they are in place and gone. */
const IN = 90, OUT = BREAK.clear;
const ease = (a: number, b: number, t: number): number => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * u * (10 - 15 * u + 6 * u * u); }, during = (a: number, b: number, t: number, soft = 0.5): number => ease(a, a + soft, t) * (1 - ease(b, b + soft, t));
/** What the coach's free hand says, seconds: open hand; a jab from the chin; up to his temple; a pat on the leg with both hands on him. */
const SAYS: readonly (readonly [from: number, to: number, what: 0 | 1 | 2 | 3])[] = [[4.6, 6.6, 0], [7.1, 8.8, 1], [9.4, 10.8, 2], [11.4, 13.4, 0], [13.9, 15.4, 1], [16, 17.6, 0], [18.1, 19.2, 2], [19.7, 21.8, 3]];
const G: [Grab, Grab] = [grab(), grab()], look = new THREE.Vector3(), hq = new THREE.Quaternion(), mid = new THREE.Vector3(), at = new THREE.Vector3(), F = new THREE.Vector3(), L = new THREE.Vector3();
/** What is in a hand just now, for corners.ts: where, which way up. */
export interface Held { bottle: THREE.Matrix4; swab: THREE.Matrix4; ice: THREE.Matrix4 } const one = new THREE.Vector3(1, 1, 1), qa = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), va = new THREE.Vector3(), vb = new THREE.Vector3(), spout = new THREE.Vector3(), way = new THREE.Vector3();
/** Poses member `n` (coach, cutman, third) of corner `c` on the man who sits there. False when nobody is there to be seen. */
export function crewPose(p: Pose, n: number, c: number, s: MatchState, men: readonly [Pose, Pose], held?: Held): boolean {
  if (s.phase !== MatchPhase.RoundBreak || s.phaseT <= IN || s.phaseT >= OUT) return false; const t = s.phaseT / 60 - c * 0.35, e = c ? 1 : -1, m = men[c], id = m.rig.id, pt = (name: string, o: THREE.Vector3): THREE.Vector3 => o.set(m.P[id[name]][0], m.P[id[name]][1], m.P[id[name]][2]), sits = Math.abs(m.P[id.hips][2] - e * 3.65) < 0.35 && m.P[id.hips][1] < 0.7 * m.rig.k + 0.1, k = m.rig.k, breath = Math.sin(t * 1.9 + n * 2 + c), z = e * 3.65;
  // his frame: he looks to the middle
  F.set(0, 0, -e); L.set(-e, 0, 0); const [ahead, left] = PLACE[n]; at.set(0, 0, z).addScaledVector(F, ahead).addScaledVector(L, left); const yaw = Math.atan2(-at.x + (n === 0 ? L.x * 0.1 : 0), z - at.z);
  hq.fromArray(m.W[id.head] as unknown as number[]); pt('eyeL', look).add(pt('eyeR', va)).multiplyScalar(0.5); mid.copy(look).add(va.set(0, 0.02 * k, -0.085 * k).applyQuaternion(hq)); /* the middle of his skull */ const inHead = (x: number, y: number, q: number, o: THREE.Vector3): THREE.Vector3 => o.set(x * k, y * k, q * k).applyQuaternion(hq).add(mid), dir = (x: number, y: number, q: number, o: THREE.Vector3): THREE.Vector3 => o.set(x, y, q).applyQuaternion(hq);
  G[0].w = G[1].w = 0; let stand: Stand, side: V = [0, 0, 0]; const on = sits ? 1 : 0, set = (i: number, w: number): Grab => { G[i].w = w * on; return G[i]; }; void side;
  if (n === 0) {
    const w = [0, 0, 0, 0]; for (const [a, b, q] of SAYS) w[q] = Math.max(w[q], during(a, b, t)); const beat = Math.sin(t * 5.2) + 0.5 * Math.sin(t * 8.3), jab = Math.max(0, Math.sin(t * 6.4)) ** 3, h = [-0.19, -0.5 + 0.01 * breath, 0.2], to = (x: number, y: number, q: number, a: number): void => { h[0] += (x - h[0]) * a; h[1] += (y - h[1]) * a; h[2] += (q - h[2]) * a; };
    to(-0.27 - 0.03 * beat, -0.2 + 0.05 * beat, 0.4 + 0.02 * beat, w[0]); to(-0.12, -0.02 - 0.02 * jab, 0.2 + 0.3 * jab, w[1]); to(-0.13, 0.17, 0.12, w[2]); const talk = Math.max(w[0], w[1], w[3]);
    stand = { ...kneel, hand: [kneel.hand[0], h as unknown as V], curl: [0.35, 0.4 - 0.25 * w[0] + 0.55 * w[1] - 0.1 * w[2]], roll: [0, 0.9 * w[0] - 0.3 * w[2]], lean: kneel.lean + 0.05 * talk + 0.012 * breath, bend: kneel.bend + 0.03 * beat * 0.4 * talk, twist: -0.12 * w[1] * jab + 0.05 * Math.sin(t * 0.8), head: [0.03 * Math.sin(t * 1.3), 0.05 * beat * talk] };
    // a hand on his leg, just above the knee, that pats it now and then
    const q = set(0, 1), pat = 0.035 * Math.max(0, Math.sin(t * 11)) * during(9.6, 10.6, t, 0.2); pt('shinL', q.at).lerp(pt('thighL', va), 0.2); q.at.y += (0.085 + pat) * k; q.at.addScaledVector(L, 0.02); q.n.set(0, -1, 0).addScaledVector(L, -0.25); q.f.copy(F).multiplyScalar(-1).addScaledVector(L, -0.5);
    const r = set(1, w[3]); pt('shinL', r.at).lerp(pt('thighL', va), 0.12); r.at.y += 0.03 * k; r.at.addScaledVector(L, 0.085 * k); r.n.copy(L).multiplyScalar(-1).addScaledVector(up, -0.4); r.f.copy(F).multiplyScalar(-1).addScaledVector(up, 0.3);
  } else if (n === 1) {
    const work = tended(s.phaseT), press = during(7.4, 9, t) + during(16.8, 18.2, t), rub = (1 - press) * work; stand = blend(back, over, work); stand = { ...stand, lean: stand.lean + 0.01 * breath, bend: stand.bend + 0.01 * breath + 0.02 * press, head: [0, 0.04 + 0.03 * Math.sin(t * 1.1)] };
    const a = set(0, work); inHead(-0.05, 0.0, -0.105, a.at); dir(0.35, 0, 1, a.n); dir(0.75, 0.55, -0.1, a.f); // behind his head
    const b = set(1, work), q = t * 7; inHead(-0.12 + 0.008 * Math.sin(q) * rub, -0.015 + 0.008 * Math.cos(q * 0.9) * rub, 0.15 - 0.02 * press, b.at); dir(0.25, 0.1, -0.9, b.n); dir(0.9, 0.35, 0.1, b.f); // on the brow
  } else {
    const drink = drinking(s.phaseT); at.addScaledVector(F, 0.13 * drink).addScaledVector(L, 0.03 * drink); stand = { ...behind, lean: behind.lean + 0.12 * drink + 0.012 * breath, bend: behind.bend + 0.12 * drink, head: [0, 0.02 * breath] };
    const a = set(1, 1); pt('neck', a.at); a.at.addScaledVector(F, -0.085 * k).addScaledVector(L, 0.035 * k).addScaledVector(up, (0.03 + 0.012 * Math.sin(t * 1.6)) * k); a.n.copy(F).addScaledVector(up, -0.25); a.f.copy(L).multiplyScalar(-1).addScaledVector(up, 0.2); a.at.addScaledVector(a.n.normalize(), -0.03); // ice on the back of his neck
    const b = set(0, drink); inHead(0.004, -0.108, 0.108, b.at); spout.copy(b.at); va.copy(L).multiplyScalar(0.8).addScaledVector(F, 0.5).addScaledVector(up, 0.3).normalize(); way.copy(va).multiplyScalar(-1); b.at.addScaledVector(va, 0.15).addScaledVector(up, -0.02); b.n.copy(L).multiplyScalar(-0.5).addScaledVector(F, 0.6).addScaledVector(up, 0.1).cross(va).cross(va).multiplyScalar(-1).normalize(); b.f.copy(va).cross(b.n).normalize(); if (b.f.y < 0) b.f.multiplyScalar(-1);
  }
  standUp(p, stand, at, yaw, G, n === 0 || n === 1 ? look.copy(mid) : mid);
  if (held) { const P = p.rig, palm = (i: number, o: THREE.Vector3): THREE.Vector3 => { const h = P.id[i ? 'handR' : 'handL']; qa.fromArray(p.W[h] as unknown as number[]); return o.set(P.palmPoint[i][0], P.palmPoint[i][1], P.palmPoint[i][2]).applyQuaternion(qa).add(vb.fromArray(p.P[h] as unknown as number[])); };
    if (n === 1) { palm(1, va); const d = G[1].w; vb.set(0, 0.8, 0.6).applyQuaternion(qa).lerp(inHead(-0.04, 0.022, 0.088, spout).sub(va), d > 0.02 ? d * 0.98 : 0).normalize(); va.addScaledVector(vb, 0.045); held.swab.compose(va, new THREE.Quaternion().setFromUnitVectors(up, vb), one); }
    if (n === 2) { palm(1, va).addScaledVector(G[1].n, 0.022); held.ice.compose(va, qa, one); palm(0, va); const d = G[0].w; vb.copy(way).lerp(up, 1 - d).normalize(); if (d > 0) va.lerp(spout.addScaledVector(way, -0.128), d * d); held.bottle.compose(va, new THREE.Quaternion().setFromUnitVectors(up, vb), one); } }
  return true;
}
