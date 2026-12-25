/**
 * The minute between rounds: stools, a bucket, and three people in each corner, at work (crewPose.ts). Shown while a man rests, gone when he stands up (the picture is on the crowd then).
 */
import * as THREE from 'three';
import { surface } from './lite';
import { MatchPhase } from '../../shared/ids';
import type { MatchState } from '../../shared/state';
import { BREAK } from '../../sim/match/timing';
import { speaking } from '../anim/stage';
import { Pile, linear } from './kit3';
import { v3, vset } from '../core/q';
import { Face } from '../anim/face';
import { Pose } from '../anim/solver';
import { crewPose, type Held } from './crewPose';
import type { FighterMesh } from './fighterMesh';

interface Member { mesh: FighterMesh; pose: Pose; face: Face }

/** Ticks into the break at which they are in place (the corner camera cuts in then) and gone. */
const IN = 90, OUT = BREAK.clear;
export class Corners {
  readonly group = new THREE.Group(); private readonly teams: Member[][] = [[], []]; private readonly tools: THREE.Mesh[] = []; private readonly stools: THREE.Mesh[] = []; private readonly junk: { dispose(): void }[] = [];
  /** The six of a fight: people like the fighters, dressed (crew.ts, own.ts). */
  staff(all: readonly { mesh: FighterMesh; corner: number }[]): void { for (const t of this.teams) { for (const m of t) { this.group.remove(m.mesh.group); m.mesh.dispose(); } t.length = 0; } for (const { mesh, corner } of all) { this.teams[corner].push({ mesh, pose: new Pose(mesh.a.rig), face: new Face(corner * 3 + this.teams[corner].length + 11) }); this.group.add(mesh.group); mesh.group.visible = false; } }
  constructor() {
    const keep = <T extends { dispose(): void }>(x: T): T => { this.junk.push(x); return x; };
    for (const i of [0, 1]) {
      const P = new Pile(), T = new THREE.Matrix4(), seat = linear(i ? 0x6b1218 : 0x16305e), steel = linear(0x8b8f98); P.add(new THREE.CylinderGeometry(0.19, 0.18, 0.065, 20), T.makeTranslation(0, 0.385, 0), seat); for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283 + 0.5; P.add(new THREE.CylinderGeometry(0.014, 0.014, 0.40, 6), new THREE.Matrix4().makeTranslation(Math.sin(a) * 0.14, 0.18, Math.cos(a) * 0.14).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), 0.28)), steel); } P.add(new THREE.TorusGeometry(0.13, 0.010, 5, 18), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.14, 0), steel);
      // bucket with ice, and a bottle beside it
      P.add(new THREE.CylinderGeometry(0.155, 0.12, 0.27, 18, 1, true), T.makeTranslation(0.86, 0.135, -0.3), linear(0xc9ccd0)); P.add(new THREE.CylinderGeometry(0.145, 0.145, 0.02, 18), T.makeTranslation(0.86, 0.23, -0.3), linear(0xa9c2d4)); P.add(new THREE.CylinderGeometry(0.036, 0.036, 0.17, 10), T.makeTranslation(1.02, 0.085, 0.02), linear(0xb9cbd6)); P.add(new THREE.CylinderGeometry(0.014, 0.03, 0.05, 10), T.makeTranslation(1.02, 0.195, 0.02), linear(0x1d4fb0));
      const sm = keep(surface({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, forceSinglePass: true })), q = new THREE.Mesh(keep(P.build()), sm); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; this.stools.push(q); this.group.add(q);
      // water for the coach, a swab for the cutman, ice for the second
      const tool = (g: (p: Pile) => void): void => { const p = new Pile(); g(p); const m = new THREE.Mesh(keep(p.build()), sm); m.castShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; this.tools.push(m); this.group.add(m); };
      tool((p) => { p.add(new THREE.CylinderGeometry(0.031, 0.031, 0.17, 24), new THREE.Matrix4(), linear(0xb9cbd6)); p.add(new THREE.CylinderGeometry(0.012, 0.027, 0.045, 24), new THREE.Matrix4().makeTranslation(0, 0.105, 0), linear(0x1d4fb0)); }); tool((p) => { p.add(new THREE.CylinderGeometry(0.003, 0.003, 0.13, 6), new THREE.Matrix4(), linear(0xe8e4da)); p.add(new THREE.SphereGeometry(0.008, 8, 6), new THREE.Matrix4().makeTranslation(0, 0.066, 0), linear(0xf2efe6)); }); tool((p) => p.add(new THREE.SphereGeometry(0.06, 12, 8), new THREE.Matrix4().makeScale(1.05, 0.75, 0.6), linear(0xc4d6e2)));
    } this.show(false);
  }
  private show(on: boolean): void { for (const o of [...this.teams.flat().map((m) => m.mesh.group), ...this.tools, ...this.stools]) o.visible = on; }
  people(): FighterMesh[] { return this.teams.flat().map((m) => m.mesh); }
  /** Shown for the pre-warm. */
  warm(on: boolean): void { this.show(on); }
  /** `heads`: where the resting men have theirs. */
  update(s: MatchState, tick: number, dt: number, heads: readonly ArrayLike<number>[], men: readonly [Pose, Pose]): void {
    const rest1 = s.phase === MatchPhase.RoundBreak && s.phaseT > IN && s.phaseT < BREAK.bare, on = rest1 && s.phaseT < OUT;
    for (let i = 0; i < 2; i++) {
      const f = s.fighters[i], z = i ? 1 : -1, rest = rest1 && Math.abs(f.z - z * 3.65) < 0.1 && Math.hypot(f.vx, f.vz) < 0.05, turn = i ? Math.PI : 0; for (const m of this.teams[i]) m.mesh.group.visible = on; for (let k = 0; k < 3; k++) this.tools[i * 3 + k].visible = on && k < this.teams[i].length;
      this.stools[i].visible = rest1 && (rest || s.phaseT < 400 || s.phaseT > BREAK.up); if (!rest1) continue; this.stools[i].position.set(0, 0, z * 3.65); this.stools[i].rotation.y = turn; if (!on) continue;
      this.teams[i].forEach((m, n) => {
        if (!crewPose(m.pose, n, i, s, men, this.held)) return; m.face.update(m.pose, null, 0, dt, vset(this.look, heads[i][0], heads[i][1], heads[i][2]), 0); if (n === 0) m.face.gape = speaking(tick / 60, i); m.mesh.update(m.pose, dt, null, { sweat: 0.1, flush: 0.1 }, m.face);
      }); const H = this.held; [H.bottle, H.swab, H.ice].forEach((q, k) => { const t = this.tools[i * 3 + k]; t.matrix.copy(q); });
    }
  }
  private readonly look = v3(); private readonly held: Held = { bottle: new THREE.Matrix4(), swab: new THREE.Matrix4(), ice: new THREE.Matrix4() };
  dispose(): void { this.staff([]); for (const d of this.junk) d.dispose(); }
}
