/**
 * The operator. Keeps both men in the part of the picture the graphics leave free, with the local fighter on the left.
 * Framing is solved, not guessed: the bodies' real joints are projected and the nearest camera that holds them all
 * inside the free area is computed exactly. Springs then make it move like something with weight.
 */
import * as THREE from 'three';
import type { Pose } from '../anim/solver';
import { type CameraMode, SAFE_AREA } from '../../shared/renderer';
import type { MatchState } from '../../shared/state';
import { MatchPhase } from '../../shared/ids';
import { INTRO, introBeat } from '../../sim/match/timing';

export interface Subject {
  x: number; z: number; /** highest point of the body */ top: number; yaw: number; /** hips to head on the canvas plane, metres */ sx: number; sz: number;
  /** x, y, z, radius of everything that must stay in the picture. The first `core` of them set the framing; the rest (hands, a kicking leg) only push it when they would leave. */
  pts: Float64Array; n: number; core: number;
}
export const subject = (): Subject => ({ x: 0, z: 0, top: 1.8, yaw: 0, sx: 0, sz: 0, pts: new Float64Array(16 * 4), n: 0, core: 0 });
/** Free part of the picture as fractions of its size, measured in from each edge. */
export interface Frame { l: number; r: number; t: number; b: number }
/** What must stay in the picture: the frame of the body first, then the limbs it may throw out. Radii in metres. */
const CORE: [string, number][] = [['hips', 0.16], ['upper', 0.16], ['shinL', 0.08], ['shinR', 0.08]], REACH: [string, number][] = [['footL', 0.1], ['footR', 0.1], ['toeL', 0.09], ['toeR', 0.09], ['handL', 0.09], ['handR', 0.09], ['farmL', 0.07], ['farmR', 0.07]];
export function outline(s: Subject, p: Pose, x: number, z: number): void {
  const id = p.rig.id; let n = 0; const add = (a: ArrayLike<number>, r: number, up = 0): void => { const o = n++ * 4; s.pts[o] = a[0]; s.pts[o + 1] = a[1] + up; s.pts[o + 2] = a[2]; s.pts[o + 3] = r; };
  // a man on his feet is framed for his full height, so the picture does not bob every time he ducks
  const up = p.P[id.hips][1] > 0.62 * p.rig.k; add(p.P[id.head], 0.15, 0.08); if (up) { add([x, p.rig.height - 0.1, z], 0.12); add([x, 0.05, z], 0.14); }
  for (const [b, r] of CORE) add(p.P[id[b]], r); if (!up) for (const [b, r] of REACH) add(p.P[id[b]], r); s.core = n; if (up) for (const [b, r] of REACH) add(p.P[id[b]], r); s.n = n;
}
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));

export class Operator {
  readonly cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 90); mode: CameraMode = 'broadcast'; reduced = false;
  /** Look direction in the shared yaw convention, for the input layer. */ yaw = Math.PI / 2;
  /** True for the one frame after a cut: whatever eases with the picture should jump with it. */ cutNow = true;
  /** The camera stands in the hall and shows all of it. */ open = false; /** Below 1 the picture fades to black. */ dim = 1; /** How far out of focus the hall is, share of the picture height. */ soft = 0.0085;
  private vYaw = 0; private readonly at = new THREE.Vector3(0, 1, 0); private readonly vAt = new THREE.Vector3(); private readonly want = new THREE.Vector3(); private readonly was = new THREE.Vector3(); private readonly flow = new THREE.Vector3();
  private d = 6; private vd = 0; private pitch = 0.13; private shot = Math.PI / 2; private t = 0; private kick = 0; private first = true; private replayYaw = 0; private modeT = 0; private lastBeat = '';
  private readonly R = new THREE.Vector3(); private readonly U = new THREE.Vector3(); private readonly F = new THREE.Vector3(); private readonly M = new THREE.Matrix4();
  private fitD = 6; private readonly fitAt = new THREE.Vector3();

  set(mode: CameraMode): void { if (mode === this.mode) return; this.mode = mode; this.modeT = 0; this.first = true; this.replayYaw = this.yaw + 0.9; }
  shake(p: number): void { this.kick = Math.min(1, this.kick + p); }
  cut(): void { this.first = true; }

  private basis(yaw: number, pitch: number): void { const s = Math.sin(yaw), c = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch); this.F.set(s * cp, -sp, c * cp); this.R.set(-c, 0, s); this.U.set(s * sp, cp, c * sp); }
  /**
   * The nearest camera, looking along the current basis, that holds every point inside `f`. A point is inside when
   * -left*(z+d) <= x-cx <= right*(z+d), which is linear in the centre and the distance, so both have closed forms.
   * With `d` given the distance is kept if it can be and only the centre moves, by as little as possible.
   */
  private fit(S: [Subject, Subject], all: boolean, f: Frame, fov: number, min: number, max: number, keep: { at: THREE.Vector3; d: number } | null): void {
    const th = Math.tan((fov * Math.PI) / 360), tw = th * this.cam.aspect, L = tw * (1 - 2 * f.l), Rr = tw * (1 - 2 * f.r), T = th * (1 - 2 * f.t), B = th * (1 - 2 * f.b), o = keep ? keep.at : this.want.set((S[0].x + S[1].x) / 2, 0.9, (S[0].z + S[1].z) / 2), R = this.R, U = this.U, F = this.F;
    let xa = -1e9, xb = 1e9, ya = -1e9, yb = 1e9;
    for (const s of S) for (let i = 0; i < (all ? s.n : s.core); i++) {
      const X = s.pts[i * 4] - o.x, Y = s.pts[i * 4 + 1] - o.y, Z = s.pts[i * 4 + 2] - o.z, q = s.pts[i * 4 + 3], x = X * R.x + Z * R.z, y = X * U.x + Y * U.y + Z * U.z, z = X * F.x + Y * F.y + Z * F.z;
      xa = Math.max(xa, x + q - Rr * z); xb = Math.min(xb, x - q + L * z); ya = Math.max(ya, y + q - T * z); yb = Math.min(yb, y - q + B * z);
    }
    let d = Math.max((xa - xb) / (L + Rr), (ya - yb) / (T + B)); d = keep ? Math.max(d, keep.d) : clamp(d, min, max);
    // what is left over is shared out evenly when framing, and left alone when only correcting
    const x0 = xa - Rr * d, x1 = xb + L * d, y0 = ya - T * d, y1 = yb + B * d, cx = keep && x0 <= x1 ? clamp(0, x0, x1) : (x0 + x1) / 2, cy = keep && y0 <= y1 ? clamp(0, y0, y1) : (y0 + y1) / 2;
    this.fitD = d; this.fitAt.copy(o).addScaledVector(R, cx).addScaledVector(U, cy);
  }

  update(dt: number, S: [Subject, Subject], local: 0 | 1, st: MatchState, ground: number): void {
    this.t += dt; this.modeT += dt; dt = Math.min(dt, 0.3);
    const a = S[local], b = S[1 - local], cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2, dx = b.x - a.x, dz = b.z - a.z, sep = Math.hypot(dx, dz), cam = this.cam, top = Math.max(a.top, b.top), n = Math.max(1, Math.ceil(dt * 60 - 0.01)), h = dt / n;
    // Side-on to the pair. In a clinch or on the floor side-on stops meaning much, so the angle is held more loosely,
    // and it never whips round to the far side because two men rolled over.
    const long = Math.hypot(a.sx, a.sz) > Math.hypot(b.sx, b.sz) ? a : b; let goal = sep > 0.25 ? Math.atan2(dz, -dx) : this.yaw;
    // on the floor the longest body lies across the picture, seen from whichever side we are already on
    if (ground > 0.5 && Math.hypot(long.sx, long.sz) > 0.3) { goal = Math.atan2(long.sz, -long.sx); if (Math.abs(wrap(goal - this.yaw)) > Math.PI / 2) goal += Math.PI; }
    if (this.first) { this.yaw = goal; this.vYaw = 0; }
    for (let i = 0; i < n; i++) {
      const err = wrap(goal - this.yaw), dead = ground > 0.5 ? 0.45 : sep < 0.75 ? 0.75 : 0.2, push = Math.abs(err) > dead && !(Math.abs(err) > 2.4 && ground > 0.5) ? err - Math.sign(err) * dead : 0;
      this.vYaw = clamp(this.vYaw + (push * 9 - 5.2 * this.vYaw) * h, -1.7, 1.7); this.yaw = wrap(this.yaw + this.vYaw * h);
    }

    let yaw = this.yaw, pitch = 0.125 + 0.27 * ground, fov = 30, min = 4.4 - 0.9 * ground, solve = true, x = cx, z = cz, ty = 1, d = 5;
    const top0 = SAFE_AREA.top, bot = SAFE_AREA.bottom, free: Frame = { l: 0.06, r: 0.06, t: top0 + 0.01, b: bot + 0.02 }, side = Math.min(SAFE_AREA.side / cam.aspect, Math.max(0.06, (1 - 1.05 / cam.aspect) / 2)); // a narrow window has no room to spare for the panels
    if (st.grapple.pos !== 0) free.l = free.r = side;
    const level = (H: number, y: number): void => { pitch = Math.atan2(H - y, d); d = Math.hypot(d, H - y); ty = y; solve = false; };
    if (this.mode === 'intro' || st.phase === MatchPhase.Intro) {
      const beat = introBeat(st.phaseT); if (beat !== this.lastBeat && (beat === 'blue' || beat === 'red' || beat === 'centre')) this.first = true; this.lastBeat = beat;
      if (beat === 'blue' || beat === 'red') { const i = beat === 'blue' ? 0 : 1, s = S[i], u = Math.min(1, (st.phaseT - (i ? INTRO.red : INTRO.blue)) / 300); yaw = s.yaw + Math.PI + (0.5 - u * 0.8) * (i ? -1 : 1); x = s.x; z = s.z; fov = 26 - 5 * u; d = 3.6 - 1.5 * u; level(s.top - 0.25 + 0.1 * u, s.top - 0.35 + 0.12 * u); }
      else if (beat === 'touch' && sep < 2.1) { fov = 28; d = 3.4; level(1.62, top * 0.72); } // tight on the gloves, wide again as they walk back to their marks
    } else if (this.mode === 'corner') { const s = S[local]; yaw = Math.atan2(s.x, s.z) + 0.55; x = s.x * 0.97; z = s.z * 0.97; d = 3.1; level(s.top * 0.9 + 0.15 * Math.sin(this.t * 0.2), s.top * 0.7); }
    else if (this.mode === 'overhead') { pitch = Math.PI / 2; min = 6; fov = 36; }
    else if (this.mode === 'replay') { yaw = this.replayYaw + this.modeT * 0.12; pitch = 0.03 + 0.16 * ground; fov = 32; min = 3.4; }
    if (this.first) { this.pitch = pitch; cam.fov = fov; this.shot = yaw; }
    const e = (r: number): number => 1 - Math.exp(-dt * r); this.pitch += (pitch - this.pitch) * e(2.4); cam.fov += (fov - cam.fov) * e(2); this.shot = yaw;
    this.basis(this.shot, this.pitch);
    if (solve) { this.fit(S, false, free, cam.fov, min, 11, null); this.want.copy(this.fitAt); d = this.fitD; } else this.want.set(x, ty, z);
    if (this.first) { this.at.copy(this.want); this.vAt.set(0, 0, 0); this.was.copy(this.want); this.flow.set(0, 0, 0); this.d = d; this.vd = 0; }
    // The spring is told how fast the action is moving, so in a steady chase it keeps up instead of trailing by its own lag.
    this.R.subVectors(this.want, this.was).multiplyScalar(1 / Math.max(dt, 1e-3)).clampLength(0, 3); this.flow.lerp(this.R, e(9)); this.was.copy(this.want);
    const w = 5.2; for (let i = 0; i < n; i++) {
      for (const k of ['x', 'y', 'z'] as const) { const q = k === 'y' ? 3.6 : w; this.vAt[k] += (q * q * (this.want[k] - this.at[k]) + 2 * q * (this.flow[k] - this.vAt[k])) * h; this.at[k] += this.vAt[k] * h; }
      const q = d > this.d ? 5 : 3; this.vd += (q * q * (d - this.d) - 2 * q * this.vd) * h; this.d += this.vd * h;
    }
    if (solve) {
      // A limb near the edge draws the picture after it; nothing is ever allowed under the graphics or off the side.
      this.basis(this.shot, this.pitch); const soft: Frame = { l: 0.03, r: 0.03, t: top0 * 0.7, b: bot + 0.01 }, hard: Frame = { l: 0.004, r: 0.004, t: top0 * 0.35, b: bot };
      this.fit(S, true, soft, cam.fov, 0, 0, { at: this.at, d: this.d }); this.at.lerp(this.fitAt, e(8)); // recentre only: zooming out for every kick would leave the picture wide for good
      this.fit(S, true, hard, cam.fov, 0, 0, { at: this.at, d: this.d }); this.at.copy(this.fitAt); this.d = this.fitD;
    }
    // hands on the camera: slow drift, a nudge on a big shot
    this.kick *= Math.exp(-dt * 7); const j = this.reduced ? 0 : 1, nz = (f: number, p: number): number => Math.sin(this.t * f + p) * 0.6 + Math.sin(this.t * f * 2.17 + p * 1.7) * 0.4, far = 1 / Math.max(3, this.d);
    this.basis(this.shot + (0.011 * nz(0.7, 3) + this.kick * 0.03 * Math.sin(this.t * 71)) * far * j, this.pitch + (0.01 * nz(1.1, 5) + this.kick * 0.026 * Math.sin(this.t * 83 + 1)) * far * j);
    cam.position.copy(this.at).addScaledVector(this.F, -this.d); this.M.makeBasis(this.R, this.U, this.want.copy(this.F).negate()); cam.quaternion.setFromRotationMatrix(this.M);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(); this.cutNow = this.first; this.first = false;
  }
}
