/** The operator. Keeps both men in frame with the local fighter on the left, moves with weight, cuts only when told to. */
import * as THREE from 'three';
import type { CameraMode } from '../../shared/renderer';
import type { MatchState } from '../../shared/state';
import { MatchPhase } from '../../shared/ids';
import { INTRO, introBeat } from '../../sim/match/timing';

export interface Subject { x: number; z: number; /** highest point of the body */ top: number; yaw: number; /** hips to head on the canvas plane, metres */ sx: number; sz: number }
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));

export class Operator {
  readonly cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 90); mode: CameraMode = 'broadcast'; reduced = false;
  /** Look direction in the shared yaw convention, for the input layer. */ yaw = Math.PI / 2;
  private vYaw = 0; private readonly at = new THREE.Vector3(0, 1, 0); private readonly vAt = new THREE.Vector3(); private readonly want = new THREE.Vector3();
  private d = 6; private vd = 0; private h = 2.1; private t = 0; private kick = 0; private first = true; private replayYaw = 0; private modeT = 0; private lastBeat = '';

  set(mode: CameraMode): void { if (mode === this.mode) return; this.mode = mode; this.modeT = 0; this.first = true; this.replayYaw = this.yaw + 0.9; }
  shake(p: number): void { this.kick = Math.min(1, this.kick + p); }
  cut(): void { this.first = true; }

  update(dt: number, S: [Subject, Subject], local: 0 | 1, st: MatchState, ground: number): void {
    this.t += dt; this.modeT += dt; dt = Math.min(dt, 0.05);
    const a = S[local], b = S[1 - local], cx = (a.x + b.x) / 2, cz = (a.z + b.z) / 2, dx = b.x - a.x, dz = b.z - a.z, sep = Math.hypot(dx, dz), cam = this.cam;
    // Side-on to the pair. In a clinch or on the floor side-on stops meaning much, so the angle is held more loosely,
    // and it never whips round to the far side because two men rolled over.
    const long = Math.hypot(a.sx, a.sz) > Math.hypot(b.sx, b.sz) ? a : b; let goal = sep > 0.25 ? Math.atan2(dz, -dx) : this.yaw;
    // on the floor the longest body lies across the picture, seen from whichever side we are already on
    if (ground > 0.5 && Math.hypot(long.sx, long.sz) > 0.3) { goal = Math.atan2(long.sz, -long.sx); if (Math.abs(wrap(goal - this.yaw)) > Math.PI / 2) goal += Math.PI; }
    const err = wrap(goal - this.yaw), dead = ground > 0.5 ? 0.45 : sep < 0.75 ? 0.75 : 0.2, push = Math.abs(err) > dead && !(Math.abs(err) > 2.4 && ground > 0.5) ? err - Math.sign(err) * dead : 0;
    this.vYaw = Math.max(-1.7, Math.min(1.7, this.vYaw + (push * 9 - 5.2 * this.vYaw) * dt)); if (this.first) { this.yaw = goal; this.vYaw = 0; } this.yaw = wrap(this.yaw + this.vYaw * dt);
    // graphics cover the top 9% and bottom 16%, so the subject fills the middle three quarters
    const tan = Math.tan((15 * Math.PI) / 180), top = Math.max(a.top, b.top); let yaw = this.yaw, fov = 30, x = cx, z = cz, d = Math.max((sep + 1.05) / (2 * tan * cam.aspect * 0.8), (top + 0.12) / (2 * tan * 0.7));
    d = Math.max(ground > 0.5 ? 3.6 : 4.4, Math.min(9.5, d)); let h = 1.5 + 0.12 * (d - 4.4) + ground * 0.45, ty = ground > 0.5 && top < 1.3 ? 0.36 : Math.max(0.5, top * 0.5 - 0.02); // one down, one standing: frame the standing man, raised gloves included
    if (this.mode === 'intro' || st.phase === MatchPhase.Intro) {
      const beat = introBeat(st.phaseT); if (beat !== this.lastBeat && (beat === 'blue' || beat === 'red' || beat === 'centre')) this.first = true; this.lastBeat = beat;
      if (beat === 'blue' || beat === 'red') { const i = beat === 'blue' ? 0 : 1, s = S[i], u = Math.min(1, (st.phaseT - (i ? INTRO.red : INTRO.blue)) / 300); yaw = s.yaw + Math.PI + (0.5 - u * 0.8) * (i ? -1 : 1); x = s.x; z = s.z; fov = 26 - 5 * u; d = 3.6 - 1.5 * u; h = s.top - 0.25 + 0.1 * u; ty = s.top - 0.35 + 0.12 * u; }
      else if (beat === 'touch') { const k = Math.min(1, Math.max(0, (sep - 1.5) / 0.9)); d = Math.max(3.4, d * (0.72 + 0.28 * k)); ty += (top * 0.72 - ty) * (1 - k); h += (1.75 - h) * (1 - k); fov = 28 + 2 * k; } // tight on the gloves, wide again as they walk back to their marks
    } else if (this.mode === 'corner') { const s = S[local]; yaw = Math.atan2(s.x, s.z) + 0.55; x = s.x * 0.97; z = s.z * 0.97; d = 3.1; h = s.top * 0.9 + 0.15 * Math.sin(this.t * 0.2); ty = s.top * 0.7; }
    else if (this.mode === 'overhead') { d = 0.01; h = 7.2; ty = 0; fov = 42; }
    else if (this.mode === 'replay') { yaw = this.replayYaw + this.modeT * 0.12; d = ground > 0.3 ? 3.4 : 3.9; h = 0.95 + 0.3 * Math.sin(this.modeT * 0.3); ty = Math.max(0.45, top * 0.6); fov = 32; }
    if (this.first) { this.at.set(x, ty, z); this.vAt.set(0, 0, 0); this.d = d; this.vd = 0; this.h = h; cam.fov = fov; this.first = false; }
    const spring = (p: number, v: number, g: number, w: number): [number, number] => { v += (w * w * (g - p) - 2 * w * v) * dt; return [p + v * dt, v]; }, w = this.mode === 'broadcast' ? 3.4 : 5;
    [this.at.x, this.vAt.x] = spring(this.at.x, this.vAt.x, x, w); [this.at.y, this.vAt.y] = spring(this.at.y, this.vAt.y, ty, 2.6); [this.at.z, this.vAt.z] = spring(this.at.z, this.vAt.z, z, w); [this.d, this.vd] = spring(this.d, this.vd, d, d > this.d ? 3.2 : 1.7);
    this.h += (h - this.h) * Math.min(1, dt * 1.8); cam.fov += (fov - cam.fov) * Math.min(1, dt * 2);
    // hands on the camera: slow drift, a nudge on a big shot
    this.kick *= Math.exp(-dt * 7); const j = this.reduced ? 0 : 1, n = (f: number, p: number): number => Math.sin(this.t * f + p) * 0.6 + Math.sin(this.t * f * 2.17 + p * 1.7) * 0.4;
    cam.position.set(this.at.x - Math.sin(yaw) * this.d, this.h + 0.012 * n(0.9, 1) * j, this.at.z - Math.cos(yaw) * this.d);
    this.want.set(this.at.x + (0.012 * n(0.7, 3) + this.kick * 0.035 * Math.sin(this.t * 71)) * j, this.at.y + (0.01 * n(1.1, 5) + this.kick * 0.03 * Math.sin(this.t * 83 + 1)) * j, this.at.z + 0.012 * n(0.8, 8) * j);
    if (this.mode === 'overhead') cam.up.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); else cam.up.set(0, 1, 0); cam.lookAt(this.want); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
}
