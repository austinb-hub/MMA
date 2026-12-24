/**
 * Poses for the people who work the corners: where the hips are, how the back bends, where hands and feet go; the rest follows from their own bones, so the same pose fits a tall coach and a
 * small one. The numbers are those of tools/assets/people.py. Between two poses it is the numbers that are mixed and not the bodies, so hands travel and elbows stay elbows.
 */
import * as THREE from 'three';
import { Pose } from '../anim/solver';

type V = readonly [number, number, number];
/** Feet and hands in metres on a man of 1.80 m; hands from between the shoulders, or from the floor under him with `abs`. */
export interface Stand { pelvis: V; lean: number; bend: number; twist: number; head: readonly [yaw: number, pitch: number]; hand: [V, V]; abs: boolean; elbow: [V, V]; roll: readonly [number, number]; curl: readonly [number, number]; foot: [V, V]; toe: [readonly [number, number], readonly [number, number]]; knee: [V, V] }
const E: [V, V] = [[0.5, -0.6, -0.6], [-0.5, -0.6, -0.6]], K: [V, V] = [[0.15, 0.1, 1], [-0.15, 0.1, 1]];
const plain: Stand = { pelvis: [1, 0, 0], lean: 0, bend: 0, twist: 0, head: [0, 0], hand: [[0.22, -0.62, 0.06], [-0.22, -0.62, 0.06]], abs: false, elbow: E, roll: [0, 0], curl: [0.5, 0.5], foot: [[0.11, 0, 0], [-0.11, 0, 0]], toe: [[0.18, 0], [-0.18, 0]], knee: K };
const coach: Stand = { ...plain, pelvis: [0.4, 0, -0.1], lean: 0.25, bend: 0.12, foot: [[0.2, 0, 0.22], [-0.16, 0.02, -0.34]], toe: [[0.18, 0], [-0.1, 0.7]], knee: [[0.3, 0.5, 1], [-0.2, -0.3, 1]], hand: [[0.3, -0.1, 0.44], [-0.16, -0.14, 0.4]], roll: [-0.8, 0], curl: [0.15, 0.75], head: [0, -0.35] };
const cutman: Stand = { ...plain, pelvis: [0.9, 0, -0.18], lean: 0.38, bend: 0.22, hand: [[0.1, 1.24, 0.46], [-0.06, 1.19, 0.5]], abs: true, curl: [0.35, 0.75], elbow: [[0.9, -0.4, 0], [-0.9, -0.4, 0]], head: [0, 0.3], foot: [[0.2, 0, 0.1], [-0.18, 0, -0.16]] };
const second: Stand = { ...plain, lean: 0.2, bend: 0.26, hand: [[0.05, 1.08, 0.36], [-0.17, 1.06, 0.34]], abs: true, curl: [0.6, 0.8], head: [0, 0.3], foot: [[0.15, 0, 0.06], [-0.15, 0, -0.05]] };
/** Coach, cutman, second: the first pose and the three he goes into from it (`crewAt` in corners.ts says when). */
export const JOBS: readonly (readonly Stand[])[] = [
  [coach, { ...coach, hand: [[0.13, 0.02, 0.5], [-0.2, -0.22, 0.36]], curl: [0.1, 0.75], roll: [-0.3, 0], lean: 0.34, head: [0, -0.3] }, { ...coach, hand: [[0.13, -0.03, 0.27], [-0.12, -0.05, 0.26]], elbow: [[0.7, -1, 0], [-0.7, -1, 0]], curl: [0.95, 0.75], roll: [0, 0], lean: 0.2, twist: 0.12, head: [0, -0.32] }, { ...coach, hand: [[0.34, -0.36, 0.36], [-0.14, -0.3, 0.4]], curl: [0.3, 0.75], lean: 0.42, bend: 0.2, head: [0, -0.42] }],
  [cutman, { ...cutman, hand: [[0.12, 1.22, 0.45], [-0.03, 1.21, 0.48]], head: [0.05, 0.34] }, { ...cutman, lean: 0.1, bend: 0.1, pelvis: [0.98, 0, -0.24], foot: [[0.17, 0, 0.02], [-0.13, 0, -0.3]], hand: [[0.07, 1.06, 0.09], [-0.05, 1.1, 0.1]], elbow: [[1, -0.3, -0.2], [-1, -0.3, -0.2]], head: [0, 0.24], curl: [0.6, 0.75] }, { ...cutman, hand: [[0.02, 1.3, 0.47], [-0.22, 1.12, 0.22]], curl: [0.25, 0.75], elbow: [[0.9, -0.6, 0], [-0.9, -0.4, 0]], head: [0.05, 0.3] }],
  [second, { ...second, hand: [[0.07, 1.17, 0.3], [-0.15, 1.12, 0.32]], head: [0, 0.22] }, { ...second, lean: 0.34, bend: 0.34, hand: [[0.12, 1.1, 0.4], [-0.17, 1.1, 0.38]], head: [0.25, 0.42] }, { ...second, lean: 0.1, bend: 0.12, hand: [[0.17, 1.02, 0.34], [-0.17, 1.02, 0.34]], head: [-0.15, 0.15] }],
];
/** list[0] and the share w[k] of each further one. */
export function mixStand(list: readonly Stand[], w: ArrayLike<number>, at: number): Stand {
  const go = (f: (s: Stand) => unknown): any => { const a = f(list[0]); if (typeof a === 'number') { let v = a; for (let k = 0; k < 3; k++) v += w[at + k] * ((f(list[k + 1]) as number) - a); return v; } return (a as unknown[]).map((_, i) => go((s) => (f(s) as unknown[])[i])); };
  return { pelvis: go((s) => s.pelvis), lean: go((s) => s.lean), bend: go((s) => s.bend), twist: go((s) => s.twist), head: go((s) => s.head), hand: go((s) => s.hand), abs: list[0].abs, elbow: go((s) => s.elbow), roll: go((s) => s.roll), curl: go((s) => s.curl), foot: go((s) => s.foot), toe: go((s) => s.toe), knee: go((s) => s.knee) };
}
const Q = (): THREE.Quaternion => new THREE.Quaternion(), T = (a: ArrayLike<number>, o = 0): THREE.Vector3 => new THREE.Vector3(a[o], a[o + 1], a[o + 2]), rot = (x: number, y: number, z: number, a: number): THREE.Quaternion => Q().setFromAxisAngle(new THREE.Vector3(x, y, z), a), M = new THREE.Matrix4();
/** Turns that takes the bind direction `a` with its hinge to `d` with the hinge set by `pole`. */
function aim(d: THREE.Vector3, pole: THREE.Vector3, a: THREE.Vector3, bindPole: THREE.Vector3): THREE.Quaternion { const f = (v: THREE.Vector3, p: THREE.Vector3): THREE.Quaternion => { const x = v.clone().normalize(), n = x.clone().cross(p).normalize(); return Q().setFromRotationMatrix(M.makeBasis(x, n, x.clone().cross(n))); }; return f(d, pole).multiply(f(a, bindPole).invert()); }
/** Puts him there: `at` where he stands, `yaw` which way he faces. */
export function standUp(p: Pose, s: Stand, at: THREE.Vector3, yaw: number): void {
  const g = p.rig, id = g.id, k = g.k, W: Record<string, THREE.Quaternion> = {}, J = (n: string): THREE.Vector3 => T(g.rest, id[n] * 3), P: Record<string, THREE.Vector3> = {}, put = (n: string, from: string, q: THREE.Quaternion): void => { W[n] = q; P[n] = J(n).sub(J(from)).applyQuaternion(W[from]).add(P[from]); }, up = J('hips').y;
  W.hips = rot(1, 0, 0, s.lean); P.hips = new THREE.Vector3(s.pelvis[1], s.pelvis[0] * up, s.pelvis[2]);
  const turn = (q: THREE.Quaternion, y: number, x: number): THREE.Quaternion => q.clone().multiply(rot(0, 1, 0, y)).multiply(rot(1, 0, 0, x));
  put('spine1', 'hips', turn(W.hips, s.twist * 0.2, s.bend * 0.22)); put('spine2', 'spine1', turn(W.spine1, s.twist * 0.2, s.bend * 0.23)); put('spine3', 'spine2', turn(W.spine2, s.twist * 0.3, s.bend * 0.27)); put('chest', 'spine3', turn(W.spine3, s.twist * 0.3, s.bend * 0.28)); put('upper', 'chest', W.chest.clone());
  const H = rot(0, 1, 0, s.head[0]).multiply(rot(1, 0, 0, s.head[1])); put('neck', 'upper', W.upper.clone().slerp(H, 0.5)); put('head', 'neck', H); for (const n of ['jaw', 'eyeL', 'eyeR']) put(n, 'head', H.clone());
  const mid = J('uarmL').add(J('uarmR')).multiplyScalar(0.5).sub(J('upper')).applyQuaternion(W.upper).add(P.upper);
  (['L', 'R'] as const).forEach((d, i) => {
    const e = i ? -1 : 1, want = T(s.hand[i]).multiplyScalar(k); if (!s.abs) want.applyQuaternion(W.upper).add(mid); const lift = Math.max(0, Math.min(1, (want.y - mid.y) / (0.55 * k)));
    put('clav' + d, 'upper', W.upper.clone().multiply(rot(0, 0, 1, e * 0.35 * lift))); const sh = J('uarm' + d).sub(J('clav' + d)).applyQuaternion(W['clav' + d]).add(P['clav' + d]);
    const two = (root: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, to: THREE.Vector3, bow: V): [THREE.Vector3, THREE.Vector3, THREE.Vector3] => { const la = a.length(), lb = b.length(), v = to.clone().sub(root), D = Math.min(v.length(), (la + lb) * 0.996); v.normalize(); const q = T(bow); q.addScaledVector(v, -q.dot(v)).normalize(); const c = Math.max(-1, Math.min(1, (la * la + D * D - lb * lb) / (2 * la * D))); return [root.clone().addScaledVector(v, la * c).addScaledVector(q, la * Math.sqrt(1 - c * c)), root.clone().addScaledVector(v, D), q]; };
    const ua = J('farm' + d).sub(J('uarm' + d)), fa = J('hand' + d).sub(J('farm' + d)), [el, wr, pole] = two(sh, ua, fa, want, s.elbow[i]), back = new THREE.Vector3(0, 0, -1), qu = aim(el.clone().sub(sh), pole, ua, back), lower = wr.clone().sub(el), qf = aim(lower, pole, fa, back), ax = lower.clone().normalize(), rolled = (t: number): THREE.Quaternion => Q().setFromAxisAngle(ax, t).multiply(qf);
    P['uarm' + d] = P['delt' + d] = sh; W['uarm' + d] = qu; W['delt' + d] = W['clav' + d].clone().slerp(qu, 0.5); put('uarmT' + d, 'uarm' + d, qu.clone()); P['farm' + d] = el; W['farm' + d] = rolled(s.roll[i] * 0.35); put('farmT' + d, 'farm' + d, rolled(s.roll[i] * 0.7)); P['hand' + d] = wr; W['hand' + d] = rolled(s.roll[i]);
    // fingers curl about the line across the knuckles
    const across = J('f21' + d).sub(J('f51' + d)).normalize(); for (let f = 1; f < 6; f++) { let from = 'hand' + d, q = W[from].clone(); for (let n = 1; n < 4; n++) { const b = `f${f}${n}${d}`; q = q.clone().multiply(Q().setFromAxisAngle(across, (i ? -1 : 1) * (f === 1 ? 0.25 : 1) * s.curl[i] * (n === 1 ? 1.1 : 1.0))); put(b, from, q); from = b; } }
    const hp = J('thigh' + d).sub(J('hips')).applyQuaternion(W.hips).add(P.hips), a = J('shin' + d).sub(J('thigh' + d)), b = J('foot' + d).sub(J('shin' + d)), ank = T(s.foot[i]).multiplyScalar(k); ank.y += J('foot' + d).y; if (s.toe[i][1]) { ank.y += Math.sin(s.toe[i][1]) * 0.13 * k; }
    const fore = new THREE.Vector3(0, 0, 1), [kn, an, bow] = two(hp, a, b, ank, s.knee[i]), qt = aim(kn.clone().sub(hp), bow, a, fore), foot = rot(0, 1, 0, s.toe[i][0]).multiply(rot(1, 0, 0, s.toe[i][1]));
    P['thigh' + d] = P['glute' + d] = hp; W['thigh' + d] = qt; W['glute' + d] = W.hips.clone().slerp(qt, 0.5); P['shin' + d] = kn; W['shin' + d] = aim(an.clone().sub(kn), bow, b, fore); P['foot' + d] = an; W['foot' + d] = foot; put('toe' + d, 'foot' + d, s.toe[i][1] ? rot(0, 1, 0, s.toe[i][0]) : foot.clone());
  });
  const face = rot(0, 1, 0, yaw); for (const n in W) { const i = id[n]; if (i === undefined) continue; const q = face.clone().multiply(W[n]).normalize(), v = P[n].clone().applyQuaternion(face).add(at); p.W[i][0] = q.x; p.W[i][1] = q.y; p.W[i][2] = q.z; p.W[i][3] = q.w; p.P[i][0] = v.x; p.P[i][1] = v.y; p.P[i][2] = v.z; }
}
