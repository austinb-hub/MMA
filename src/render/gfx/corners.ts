/**
 * The minute between rounds: stools, buckets, and three men in each corner, at work. The coach talks with his hands, the cutman goes to the cut, stands back and goes in again, the second
 * holds the ice and leans in. Every one of them has four poses (crewPose.ts) and moves between them by the clock of the break, so both screens show the same.
 * Shown while a man rests, gone when he stands up (the picture is on the crowd then).
 */
import * as THREE from 'three';
import { surface } from './lite';
import { MatchPhase } from '../../shared/ids';
import type { MatchState } from '../../shared/state';
import { BREAK } from '../../sim/match/timing';
import { tended } from '../anim/stage';
import { Pile, linear } from './kit3';
import { v3, vset } from '../core/q';
import { Face } from '../anim/face';
import { Pose } from '../anim/solver';
import { JOBS, mixStand, standUp } from './crewPose';
import type { FighterMesh } from './fighterMesh';

interface Member { mesh: FighterMesh; pose: Pose; face: Face; at: THREE.Vector3 }

/** Where each stands, in the resting man's own frame: ahead of him, to his left; which way he faces from there. */
const CREW: { who: string; ahead: number; left: number; face: number }[] = [
  { who: 'coach', ahead: 0.80, left: 0.92, face: Math.PI + 0.86 }, { who: 'cutman', ahead: 0.34, left: -0.60, face: Math.PI / 2 + 0.12 }, { who: 'second', ahead: -0.52, left: 0.12, face: 0 }];
/** Ticks into the break at which they are in place (the corner camera cuts in then) and gone. */
const IN = 90, OUT = BREAK.clear;
const ease = (a: number, b: number, t: number): number => { const u = Math.max(0, Math.min(1, (t - a) / (b - a))); return u * u * u * (10 - 15 * u + 6 * u * u); };
/** Who does what when: from, to (seconds of the break), which pose. Between them he is in his first one. */
const COACH: [number, number, number][] = [[5.6, 7.2, 0], [7.9, 10.1, 1], [10.9, 12.6, 2], [13.3, 14.6, 0], [15.2, 17.4, 1], [18.0, 19.2, 0], [19.8, 21.6, 2]], SECOND: [number, number, number][] = [[6.4, 9.2, 0], [10.2, 12.4, 1], [13.2, 15.2, 2], [16.2, 18.6, 0], [19.4, 21.4, 1]];
/** Writes how much of each further pose he is in, three numbers. `n`: which corner; no two do the same at the same time. */
export function crewAt(who: number, n: number, tick: number, o: number[], at: number): void {
  const t = tick / 60, w = [0, 0, 0], q = t - n * 0.45; if (who === 1) { const on = tended(tick), press = ease(7.6, 8.1, t) * (1 - ease(9.2, 9.7, t)) + ease(17, 17.5, t) * (1 - ease(18.4, 18.9, t)); w[1] = 1 - on; w[2] = on * press; w[0] = on * (1 - press) * (0.5 + 0.5 * Math.sin(t * 4.3 + 0.8 * Math.sin(t * 1.3 + n))); }
  else { for (const [a, b, k] of who ? SECOND : COACH) w[k] = Math.max(w[k], ease(a, a + 0.55, q) * (1 - ease(b, b + 0.5, q))); if (!who) { const s = w[0] + w[1] + w[2]; w[0] += Math.max(0, 1 - s) * 0.3 * (0.5 + 0.5 * Math.sin(q * 6.1)) ; w[2] *= 0.86 + 0.14 * Math.sin(q * 5.2); w[1] *= 0.9 + 0.1 * Math.sin(q * 7); } else w[0] += 0.12 * Math.sin(q * 2.1) * (1 - w[0]) * (1 - w[1]); }
  for (let k = 0; k < 3; k++) o[at + k] = w[k];
}
export class Corners {
  readonly group = new THREE.Group(); private readonly teams: Member[][] = [[], []]; private readonly tools: THREE.Mesh[] = []; private readonly stools: THREE.Mesh[] = []; private readonly junk: { dispose(): void }[] = [];
  /** The six of a fight: people like the fighters, dressed (crew.ts, own.ts). */
  staff(all: readonly { mesh: FighterMesh; corner: number }[]): void { for (const t of this.teams) { for (const m of t) { this.group.remove(m.mesh.group); m.mesh.dispose(); } t.length = 0; } for (const { mesh, corner } of all) { this.teams[corner].push({ mesh, pose: new Pose(mesh.a.rig), face: new Face(corner * 3 + this.teams[corner].length + 11), at: new THREE.Vector3() }); this.group.add(mesh.group); mesh.group.visible = false; } }
  constructor() {
    const keep = <T extends { dispose(): void }>(x: T): T => { this.junk.push(x); return x; };
    for (const i of [0, 1]) {
      const P = new Pile(), T = new THREE.Matrix4(), seat = linear(i ? 0x6b1218 : 0x16305e), steel = linear(0x8b8f98); P.add(new THREE.CylinderGeometry(0.19, 0.18, 0.065, 20), T.makeTranslation(0, 0.385, 0), seat); for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283 + 0.5; P.add(new THREE.CylinderGeometry(0.014, 0.014, 0.40, 6), new THREE.Matrix4().makeTranslation(Math.sin(a) * 0.14, 0.18, Math.cos(a) * 0.14).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), 0.28)), steel); } P.add(new THREE.TorusGeometry(0.13, 0.010, 5, 18), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.14, 0), steel);
      // bucket with ice, and a bottle beside it
      P.add(new THREE.CylinderGeometry(0.155, 0.12, 0.27, 18, 1, true), T.makeTranslation(-0.42, 0.135, 0.46), linear(0xc9ccd0)); P.add(new THREE.CylinderGeometry(0.145, 0.145, 0.02, 18), T.makeTranslation(-0.42, 0.23, 0.46), linear(0xa9c2d4)); P.add(new THREE.CylinderGeometry(0.036, 0.036, 0.17, 10), T.makeTranslation(-0.20, 0.085, 0.62), linear(0xb9cbd6)); P.add(new THREE.CylinderGeometry(0.014, 0.03, 0.05, 10), T.makeTranslation(-0.20, 0.195, 0.62), linear(0x1d4fb0));
      const sm = keep(surface({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, forceSinglePass: true })), q = new THREE.Mesh(keep(P.build()), sm); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; this.stools.push(q); this.group.add(q);
      // water for the coach, a swab for the cutman, ice for the second
      const tool = (g: (p: Pile) => void): void => { const p = new Pile(); g(p); const m = new THREE.Mesh(keep(p.build()), sm); m.castShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; this.tools.push(m); this.group.add(m); };
      tool((p) => { p.add(new THREE.CylinderGeometry(0.031, 0.031, 0.17, 12), new THREE.Matrix4(), linear(0xb9cbd6)); p.add(new THREE.CylinderGeometry(0.012, 0.027, 0.045, 12), new THREE.Matrix4().makeTranslation(0, 0.105, 0), linear(0x1d4fb0)); }); tool((p) => { p.add(new THREE.CylinderGeometry(0.003, 0.003, 0.13, 6), new THREE.Matrix4(), linear(0xe8e4da)); p.add(new THREE.SphereGeometry(0.008, 8, 6), new THREE.Matrix4().makeTranslation(0, 0.066, 0), linear(0xf2efe6)); }); tool((p) => p.add(new THREE.SphereGeometry(0.06, 12, 8), new THREE.Matrix4().makeScale(1.05, 0.75, 0.6), linear(0xc4d6e2)));
    } this.show(false);
  }
  private readonly w = [0, 0, 0];
  private show(on: boolean): void { for (const o of [...this.teams.flat().map((m) => m.mesh.group), ...this.tools, ...this.stools]) o.visible = on; }
  /** Shown for the pre-warm. */
  warm(on: boolean): void { this.show(on); }
  /** `heads`: where the resting men have theirs. */
  update(s: MatchState, tick: number, dt: number, heads: readonly ArrayLike<number>[]): void {
    const rest1 = s.phase === MatchPhase.RoundBreak && s.phaseT > IN && s.phaseT < BREAK.bare, on = rest1 && s.phaseT < OUT;
    for (let i = 0; i < 2; i++) {
      const f = s.fighters[i], z = i ? 1 : -1, rest = rest1 && Math.abs(f.z - z * 3.65) < 0.1 && Math.hypot(f.vx, f.vz) < 0.05, turn = i ? Math.PI : 0; for (const m of this.teams[i]) m.mesh.group.visible = on; for (let k = 0; k < 3; k++) this.tools[i * 3 + k].visible = on && k < this.teams[i].length;
      this.stools[i].visible = rest1 && (rest || s.phaseT < 400 || s.phaseT > BREAK.up); if (!rest1) continue; this.stools[i].position.set(0, 0, z * 3.65); this.stools[i].rotation.y = turn; if (!on) continue;
      this.teams[i].forEach((m, n) => {
        crewAt(n, i, s.phaseT, this.w, 0); const c = CREW[n], x = c.left * (i ? -1 : 1), d = c.ahead * (i ? -1 : 1); m.at.set(x, 0, z * 3.65 + d); standUp(m.pose, mixStand(JOBS[n], this.w, 0), m.at, c.face + turn);
        m.face.update(m.pose, null, 0, dt, vset(this.look, heads[i][0], heads[i][1], heads[i][2]), 0); if (n === 0 && this.w[0] + this.w[1] + this.w[2] > 0.3) m.face.lips = Math.max(0, 0.5 * Math.sin(tick * 0.19) * Math.sin(tick * 0.047 + i)); m.mesh.update(m.pose, dt, null, { sweat: 0.1, flush: 0.1 }, m.face);
        const id = m.mesh.a.rig.id, h = id[n === 2 ? 'handL' : 'handR'], q = this.Q.set(...(m.pose.W[h] as unknown as [number, number, number, number])), g = m.mesh.a.rig, p = this.V.set(...(g.palmPoint[n === 2 ? 0 : 1] as unknown as [number, number, number])).applyQuaternion(q).add(this.U.set(m.pose.P[h][0], m.pose.P[h][1], m.pose.P[h][2])), t = this.tools[i * 3 + n]; if (n === 0) q.identity(); if (n === 1) q.multiply(this.R.setFromAxisAngle(this.U.set(1, 0, 0), 1.2)); t.matrix.compose(p, q, this.U.set(1, 1, 1));
      });
    }
  }
  private readonly look = v3(); private readonly Q = new THREE.Quaternion(); private readonly R = new THREE.Quaternion(); private readonly V = new THREE.Vector3(); private readonly U = new THREE.Vector3();
  dispose(): void { this.staff([]); for (const d of this.junk) d.dispose(); }
}
