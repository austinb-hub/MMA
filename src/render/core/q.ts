/**
 * Small vector/quaternion kit for the animation runtime. Everything is out-parameter first and
 * allocation-free, because it runs for every bone of both fighters every frame. Quaternions are x,y,z,w.
 * Free of DOM and WebGL so the whole animation system can be exercised in Node.
 */
export type Vec = Float64Array;
export type Quat = Float64Array;
export const v3 = (x = 0, y = 0, z = 0): Vec => { const o = new Float64Array(3); o[0] = x; o[1] = y; o[2] = z; return o; };
export const q4 = (x = 0, y = 0, z = 0, w = 1): Quat => { const o = new Float64Array(4); o[0] = x; o[1] = y; o[2] = z; o[3] = w; return o; };
export type RO = ArrayLike<number>;

export const vset = (o: Vec, x: number, y: number, z: number): Vec => { o[0] = x; o[1] = y; o[2] = z; return o; };
export const vcopy = (o: Vec, a: RO): Vec => { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; return o; };
export const vadd = (o: Vec, a: RO, b: RO): Vec => { o[0] = a[0] + b[0]; o[1] = a[1] + b[1]; o[2] = a[2] + b[2]; return o; };
export const vsub = (o: Vec, a: RO, b: RO): Vec => { o[0] = a[0] - b[0]; o[1] = a[1] - b[1]; o[2] = a[2] - b[2]; return o; };
export const vmad = (o: Vec, a: RO, b: RO, k: number): Vec => { o[0] = a[0] + b[0] * k; o[1] = a[1] + b[1] * k; o[2] = a[2] + b[2] * k; return o; };
export const vmul = (o: Vec, a: RO, k: number): Vec => { o[0] = a[0] * k; o[1] = a[1] * k; o[2] = a[2] * k; return o; };
export const vlerp = (o: Vec, a: RO, b: RO, t: number): Vec => { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; };
export const dot = (a: RO, b: RO): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: RO): number => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const dist = (a: RO, b: RO): number => { const x = a[0] - b[0], y = a[1] - b[1], z = a[2] - b[2]; return Math.sqrt(x * x + y * y + z * z); };
export const cross = (o: Vec, a: RO, b: RO): Vec => {
  const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0];
  o[0] = x; o[1] = y; o[2] = z; return o;
};
/** Normalises; leaves a zero vector alone and returns its length. */
export const norm = (o: Vec): number => { const l = len(o); if (l > 1e-9) { o[0] /= l; o[1] /= l; o[2] /= l; } return l; };
/** Remove from o its component along unit n, then normalise. Returns the length before normalising. */
export const perp = (o: Vec, n: RO): number => { const d = dot(o, n); o[0] -= n[0] * d; o[1] -= n[1] * d; o[2] -= n[2] * d; return norm(o); };

export const qset = (o: Quat, x: number, y: number, z: number, w: number): Quat => { o[0] = x; o[1] = y; o[2] = z; o[3] = w; return o; };
export const qcopy = (o: Quat, a: RO): Quat => { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; o[3] = a[3]; return o; };
export const qmul = (o: Quat, a: RO, b: RO): Quat => {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; return o;
};
/** conj(a) * b : rotation from frame a to frame b, expressed in a. */
export const qrel = (o: Quat, a: RO, b: RO): Quat => {
  const ax = -a[0], ay = -a[1], az = -a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  o[0] = aw * bx + ax * bw + ay * bz - az * by; o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw; o[3] = aw * bw - ax * bx - ay * by - az * bz; return o;
};
export const qconj = (o: Quat, a: RO): Quat => { o[0] = -a[0]; o[1] = -a[1]; o[2] = -a[2]; o[3] = a[3]; return o; };
export const qnorm = (o: Quat): Quat => { const l = 1 / (Math.sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2] + o[3] * o[3]) || 1); o[0] *= l; o[1] *= l; o[2] *= l; o[3] *= l; return o; };
export const qdot = (a: RO, b: RO): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
/** Rotate vector v by q. o may alias v. */
export const qrot = (o: Vec, q: RO, v: RO): Vec => {
  const x = q[0], y = q[1], z = q[2], w = q[3], a = v[0], b = v[1], c = v[2];
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  o[0] = a + w * tx + y * tz - z * ty; o[1] = b + w * ty + z * tx - x * tz; o[2] = c + w * tz + x * ty - y * tx; return o;
};
export const qrotInv = (o: Vec, q: RO, v: RO): Vec => {
  const x = -q[0], y = -q[1], z = -q[2], w = q[3], a = v[0], b = v[1], c = v[2];
  const tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a);
  o[0] = a + w * tx + y * tz - z * ty; o[1] = b + w * ty + z * tx - x * tz; o[2] = c + w * tz + x * ty - y * tx; return o;
};
export const qaxis = (o: Quat, x: number, y: number, z: number, ang: number): Quat => { const s = Math.sin(ang / 2); o[0] = x * s; o[1] = y * s; o[2] = z * s; o[3] = Math.cos(ang / 2); return o; };
/** Yaw (about Y), then pitch (about the body's own X, + leans forward), then roll (about its own Z, + leans to its right). */
const eA = q4(), eB = q4();
export const qeuler = (o: Quat, yaw: number, pitch: number, roll: number): Quat => {
  qaxis(eA, 0, 1, 0, yaw); qaxis(eB, 1, 0, 0, pitch); qmul(o, eA, eB); qaxis(eB, 0, 0, 1, roll); return qmul(o, o, eB);
};
/** Shortest-path slerp. Falls back to nlerp when nearly parallel. */
export const qslerp = (o: Quat, a: RO, b: RO, t: number): Quat => {
  let d = qdot(a, b), s = 1; if (d < 0) { d = -d; s = -1; }
  let ka = 1 - t, kb = t;
  if (d < 0.9995) { const th = Math.acos(d), si = 1 / Math.sin(th); ka = Math.sin((1 - t) * th) * si; kb = Math.sin(t * th) * si; }
  kb *= s;
  o[0] = a[0] * ka + b[0] * kb; o[1] = a[1] * ka + b[1] * kb; o[2] = a[2] * ka + b[2] * kb; o[3] = a[3] * ka + b[3] * kb; return qnorm(o);
};
export const qangle = (a: RO, b: RO): number => 2 * Math.acos(Math.min(1, Math.abs(qdot(a, b))));
/** Rotation vector (axis * angle, shortest). */
export const qlog = (o: Vec, q: RO): Vec => {
  const s = q[3] < 0 ? -1 : 1, l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]);
  const k = l < 1e-8 ? 2 * s : (2 * Math.atan2(l, q[3] * s) / l) * s; o[0] = q[0] * k; o[1] = q[1] * k; o[2] = q[2] * k; return o;
};
export const qexp = (o: Quat, v: RO): Quat => { const a = len(v); if (a < 1e-9) return qset(o, 0, 0, 0, 1); return qaxis(o, v[0] / a, v[1] / a, v[2] / a, a); };
/** Shortest rotation taking unit a to unit b. */
export const qarc = (o: Quat, a: RO, b: RO): Quat => {
  const d = dot(a, b);
  if (d < -0.99999) { const f = Math.abs(a[0]) > 0.7; o[0] = f ? -a[2] : 0; o[1] = f ? 0 : a[2]; o[2] = f ? a[0] : -a[1]; o[3] = 0; return qnorm(o); }
  o[0] = a[1] * b[2] - a[2] * b[1]; o[1] = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; o[3] = 1 + d; return qnorm(o);
};
/** Rotation whose columns are the orthonormal right-handed axes x,y,z. */
export const qbasis = (o: Quat, x: RO, y: RO, z: RO): Quat => {
  const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2], tr = m00 + m11 + m22;
  if (tr > 0) { const s = 0.5 / Math.sqrt(tr + 1); o[3] = 0.25 / s; o[0] = (m21 - m12) * s; o[1] = (m02 - m20) * s; o[2] = (m10 - m01) * s; }
  else if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); o[3] = (m21 - m12) / s; o[0] = 0.25 * s; o[1] = (m01 + m10) / s; o[2] = (m02 + m20) / s; }
  else if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); o[3] = (m02 - m20) / s; o[0] = (m01 + m10) / s; o[1] = 0.25 * s; o[2] = (m12 + m21) / s; }
  else { const s = 2 * Math.sqrt(1 + m22 - m00 - m11); o[3] = (m10 - m01) / s; o[0] = (m02 + m20) / s; o[1] = (m12 + m21) / s; o[2] = 0.25 * s; }
  return qnorm(o);
};
const lx = v3(), ly = v3(), lz = v3();
/** Rotation with +Z along fwd and +Y as close to up as possible. */
export const qlook = (o: Quat, fwd: RO, up: RO): Quat => {
  vcopy(lz, fwd); norm(lz); cross(lx, up, lz);
  if (norm(lx) < 1e-6) { vset(lx, 1, 0, 0); if (perp(lx, lz) < 1e-6) { vset(lx, 0, 1, 0); perp(lx, lz); } }
  cross(ly, lz, lx); return qbasis(o, lx, ly, lz);
};
/** Angle of q's twist about unit axis a, in (-PI, PI]. */
export const twistAngle = (q: RO, a: RO): number => { const t = 2 * Math.atan2(q[0] * a[0] + q[1] * a[1] + q[2] * a[2], q[3]); return t > Math.PI ? t - 2 * Math.PI : t <= -Math.PI ? t + 2 * Math.PI : t; };
export const clampN = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const sat = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number): number => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Reflect across the body's midline. */
export const vmir = (o: Vec, a: RO): Vec => { o[0] = -a[0]; o[1] = a[1]; o[2] = a[2]; return o; };
export const qmir = (o: Quat, a: RO): Quat => { o[0] = a[0]; o[1] = -a[1]; o[2] = -a[2]; o[3] = a[3]; return o; };
