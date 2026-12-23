/** The minute between rounds: stools, buckets, and three men in each corner. Shown while a man rests, gone when he stands up. */
import * as THREE from 'three';
import { surface } from './lite';
import { MatchPhase } from '../../shared/ids';
import type { MatchState } from '../../shared/state';
import { BREAK } from '../../sim/match/timing';
import { Pile, linear } from './kit3';
import { type People, type Placed, crowdOf, evenHems } from './people';
import { softShadow } from './softShadow';

/** Where each stands, in the resting man's own frame: ahead of him, to his left; which way he faces from there. */
const CREW: { who: string; ahead: number; left: number; face: number }[] = [
  { who: 'coach', ahead: 0.80, left: 0.92, face: Math.PI + 0.86 }, { who: 'cutman', ahead: 0.34, left: -0.60, face: Math.PI / 2 + 0.12 }, { who: 'second', ahead: -0.52, left: 0.12, face: 0 }];
/** Ticks into the break at which they are in place (the corner camera cuts in then) and gone. */
const IN = 90, OUT = BREAK.walkOut;
export class Corners {
  readonly group = new THREE.Group(); private readonly teams: THREE.Mesh[] = []; private readonly stools: THREE.Mesh[] = []; private readonly junk: { dispose(): void }[] = [];
  constructor(people: People) {
    people = Object.fromEntries(CREW.map((q) => [q.who, evenHems(people[q.who])])); const keep = <T extends { dispose(): void }>(x: T): T => { this.junk.push(x); return x; };
    for (const i of [0, 1]) {
      const team = linear(i ? 0x76161c : 0x183a7a), list: Placed[] = CREW.map((q, k) => ({ who: q.who, x: q.left, y: 0, z: q.ahead, yaw: q.face, top: team, beat: 0.17 + k * 0.31 + i * 0.13 })), g = keep(crowdOf(people, list));
      const m = keep(surface({ vertexColors: true, roughness: 0.82 })), uT = { value: 0 }; m.userData.uT = uT; m.onBeforeCompile = (s) => { s.uniforms.uT = uT; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 life; uniform float uT; varying float vAo;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo = life.x; { float k = smoothstep(.4, 1.5, life.z), a = uT * (1.1 + life.y) + life.y * 37.; transformed += k * vec3(sin(a) * .012, sin(a * 1.7) * .005, cos(a * .8) * .014); }'); s.fragmentShader = softShadow(s.fragmentShader).replace('#include <common>', '#include <common>\nvarying float vAo;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vAo; reflectedLight.directDiffuse *= .35 + .65 * vAo;'); }; m.customProgramCacheKey = () => 'corner';
      const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.teams.push(o);
      const P = new Pile(), T = new THREE.Matrix4(), seat = linear(i ? 0x6b1218 : 0x16305e), steel = linear(0x8b8f98); P.add(new THREE.CylinderGeometry(0.19, 0.18, 0.065, 20), T.makeTranslation(0, 0.385, 0), seat); for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283 + 0.5; P.add(new THREE.CylinderGeometry(0.014, 0.014, 0.40, 6), new THREE.Matrix4().makeTranslation(Math.sin(a) * 0.14, 0.18, Math.cos(a) * 0.14).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), 0.28)), steel); } P.add(new THREE.TorusGeometry(0.13, 0.010, 5, 18), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.14, 0), steel);
      // bucket with ice, and a bottle beside it
      P.add(new THREE.CylinderGeometry(0.155, 0.12, 0.27, 18, 1, true), T.makeTranslation(-0.42, 0.135, 0.46), linear(0xc9ccd0)); P.add(new THREE.CylinderGeometry(0.145, 0.145, 0.02, 18), T.makeTranslation(-0.42, 0.23, 0.46), linear(0xa9c2d4)); P.add(new THREE.CylinderGeometry(0.036, 0.036, 0.17, 10), T.makeTranslation(-0.20, 0.085, 0.62), linear(0xb9cbd6)); P.add(new THREE.CylinderGeometry(0.014, 0.03, 0.05, 10), T.makeTranslation(-0.20, 0.195, 0.62), linear(0x1d4fb0));
      const sm = keep(surface({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, forceSinglePass: true })), q = new THREE.Mesh(keep(P.build()), sm); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; this.stools.push(q); this.group.add(o, q);
    } this.show(false);
  }
  private show(on: boolean): void { for (const o of [...this.teams, ...this.stools]) o.visible = on; }
  /** Shown for the pre-warm. */
  warm(on: boolean): void { this.show(on); }
  update(s: MatchState, tick: number): void {
    const on = s.phase === MatchPhase.RoundBreak && s.phaseT > IN && s.phaseT < OUT; for (let i = 0; i < 2; i++) { const f = s.fighters[i], z = i ? 1 : -1, rest = on && Math.abs(f.z - z * 3.65) < 0.1 && Math.hypot(f.vx, f.vz) < 0.05; this.teams[i].visible = on; this.stools[i].visible = on && (rest || s.phaseT < 400) || rest; if (!on) continue; this.teams[i].position.set(0, 0, z * 3.65); this.teams[i].rotation.y = i ? Math.PI : 0; this.stools[i].position.copy(this.teams[i].position); this.stools[i].rotation.y = this.teams[i].rotation.y; ((this.teams[i].material as THREE.Material).userData.uT as { value: number }).value = tick / 60; }
  }
  dispose(): void { for (const d of this.junk) d.dispose(); }
}
