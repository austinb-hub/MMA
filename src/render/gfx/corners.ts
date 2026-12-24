/**
 * The minute between rounds: stools, buckets, and three men in each corner, at work. The coach talks with his hands, the cutman goes to the cut, stands back and goes in again, the second
 * holds the ice and leans in. Every one of them has four poses (tools/assets/people.py) and moves between them by the clock of the break, so both screens show the same.
 * Shown while a man rests, gone when he stands up (the picture is on the crowd then).
 */
import * as THREE from 'three';
import { surface } from './lite';
import { MatchPhase } from '../../shared/ids';
import type { MatchState } from '../../shared/state';
import { BREAK } from '../../sim/match/timing';
import { tended } from '../anim/stage';
import { Pile, linear } from './kit3';
import { type People, type Placed, crowdOf, evenHems } from './people';
import { softShadow } from './softShadow';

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
/** Adds the further poses of everybody in `list` to the mesh `crowdOf` made of them. */
function poses(g: THREE.BufferGeometry, p: People, list: readonly Placed[]): void {
  const n = g.attributes.position.count, D = [0, 1, 2].map(() => new Float32Array(n * 3)), N = [0, 1, 2].map(() => new Float32Array(n * 3)), who = new Float32Array(n); let o = 0; list.forEach((q, w) => { const f = p[q.who], m = f.shade.length, c = Math.cos(q.yaw), s = Math.sin(q.yaw); for (let i = 0; i < m; i++) { who[o + i] = w; for (let k = 0; k < 3; k++) { const e = f.more?.[k]; for (const [from, to] of [[e?.d, D[k]], [e?.n ?? f.nor, N[k]]] as const) { if (!from) continue; const a = i * 3, b = (o + i) * 3; to[b] = from[a] * c + from[a + 2] * s; to[b + 1] = from[a + 1]; to[b + 2] = -from[a] * s + from[a + 2] * c; } } } o += m; });
  for (let k = 0; k < 3; k++) { g.setAttribute(`dp${k}`, new THREE.BufferAttribute(D[k], 3)); g.setAttribute(`np${k}`, new THREE.BufferAttribute(N[k], 3)); } g.setAttribute('who', new THREE.BufferAttribute(who, 1));
}
export class Corners {
  readonly group = new THREE.Group(); private readonly teams: THREE.Mesh[] = []; private readonly stools: THREE.Mesh[] = []; private readonly junk: { dispose(): void }[] = [];
  constructor(people: People) {
    people = Object.fromEntries(CREW.map((q) => [q.who, evenHems(people[q.who])])); const keep = <T extends { dispose(): void }>(x: T): T => { this.junk.push(x); return x; };
    for (const i of [0, 1]) {
      const team = linear(i ? 0x76161c : 0x183a7a), list: Placed[] = CREW.map((q, k) => ({ who: q.who, x: q.left, y: 0, z: q.ahead, yaw: q.face, top: team, beat: 0.17 + k * 0.31 + i * 0.13 })), g = keep(crowdOf(people, list)); poses(g, people, list);
      const m = keep(surface({ vertexColors: true, roughness: 0.82 })), uT = { value: 0 }, uP = { value: [0, 1, 2].map(() => new THREE.Vector3()) }; m.userData.uT = uT; m.userData.uP = uP; m.onBeforeCompile = (s) => { s.uniforms.uT = uT; s.uniforms.uP = uP; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 life, dp0, dp1, dp2, np0, np1, np2; attribute float who; uniform float uT; uniform vec3 uP[3]; vec3 crewW() { return who < .5 ? uP[0] : who < 1.5 ? uP[1] : uP[2]; } varying float vAo;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n{ vec3 w = crewW(); objectNormal = normalize(objectNormal * max(0., 1. - w.x - w.y - w.z) + np0 * w.x + np1 * w.y + np2 * w.z); }').replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 w = crewW(); transformed += dp0 * w.x + dp1 * w.y + dp2 * w.z; }\nvAo = life.x; { float k = smoothstep(.4, 1.5, life.z), a = uT * (1.1 + life.y) + life.y * 37.; transformed += k * vec3(sin(a) * .012, sin(a * 1.7) * .005, cos(a * .8) * .014); }'); s.fragmentShader = softShadow(s.fragmentShader).replace('#include <common>', '#include <common>\nvarying float vAo;').replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vAo; reflectedLight.directDiffuse *= .35 + .65 * vAo;'); }; m.customProgramCacheKey = () => 'corner';
      const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this.teams.push(o);
      const P = new Pile(), T = new THREE.Matrix4(), seat = linear(i ? 0x6b1218 : 0x16305e), steel = linear(0x8b8f98); P.add(new THREE.CylinderGeometry(0.19, 0.18, 0.065, 20), T.makeTranslation(0, 0.385, 0), seat); for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.283 + 0.5; P.add(new THREE.CylinderGeometry(0.014, 0.014, 0.40, 6), new THREE.Matrix4().makeTranslation(Math.sin(a) * 0.14, 0.18, Math.cos(a) * 0.14).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)), 0.28)), steel); } P.add(new THREE.TorusGeometry(0.13, 0.010, 5, 18), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.14, 0), steel);
      // bucket with ice, and a bottle beside it
      P.add(new THREE.CylinderGeometry(0.155, 0.12, 0.27, 18, 1, true), T.makeTranslation(-0.42, 0.135, 0.46), linear(0xc9ccd0)); P.add(new THREE.CylinderGeometry(0.145, 0.145, 0.02, 18), T.makeTranslation(-0.42, 0.23, 0.46), linear(0xa9c2d4)); P.add(new THREE.CylinderGeometry(0.036, 0.036, 0.17, 10), T.makeTranslation(-0.20, 0.085, 0.62), linear(0xb9cbd6)); P.add(new THREE.CylinderGeometry(0.014, 0.03, 0.05, 10), T.makeTranslation(-0.20, 0.195, 0.62), linear(0x1d4fb0));
      const sm = keep(surface({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide, forceSinglePass: true })), q = new THREE.Mesh(keep(P.build()), sm); q.castShadow = q.receiveShadow = true; q.frustumCulled = false; this.stools.push(q); this.group.add(o, q);
    } this.show(false);
  }
  private readonly w = [0, 0, 0];
  private show(on: boolean): void { for (const o of [...this.teams, ...this.stools]) o.visible = on; }
  /** Shown for the pre-warm. */
  warm(on: boolean): void { this.show(on); }
  update(s: MatchState, tick: number): void {
    const rest1 = s.phase === MatchPhase.RoundBreak && s.phaseT > IN && s.phaseT < BREAK.bare, on = rest1 && s.phaseT < OUT; for (let i = 0; i < 2; i++) { const f = s.fighters[i], z = i ? 1 : -1, rest = rest1 && Math.abs(f.z - z * 3.65) < 0.1 && Math.hypot(f.vx, f.vz) < 0.05; this.teams[i].visible = on; this.stools[i].visible = rest1 && (rest || s.phaseT < 400 || s.phaseT > BREAK.up); if (!rest1) continue; this.teams[i].position.set(0, 0, z * 3.65); this.teams[i].rotation.y = i ? Math.PI : 0; this.stools[i].position.copy(this.teams[i].position); this.stools[i].rotation.y = this.teams[i].rotation.y; const u = (this.teams[i].material as THREE.Material).userData as { uT: { value: number }; uP: { value: THREE.Vector3[] } }; u.uT.value = tick / 60; for (let k = 0; k < 3; k++) { crewAt(k, i, s.phaseT, this.w, 0); u.uP.value[k].fromArray(this.w); } }
  }
  dispose(): void { for (const d of this.junk) d.dispose(); }
}
