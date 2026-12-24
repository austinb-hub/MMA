/** What flies for half a second: blood and sweat knocked loose by a blow, and single drops on their way from a wound to the mark they leave. */
import * as THREE from 'three';
import { Mark, type Night } from '../../sim/night';

const MOST = 180, G = 9.81;
/** `born`: tick it came loose; `drag`: how fast the air takes its speed, 1/s. Where it is follows from its age alone, so it is never left hanging and both screens show the same. */
interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; born: number; life: number; drag: number; blood: number }
export class Drops {
  readonly mesh: THREE.InstancedMesh; private readonly live: Drop[] = []; private seen = 0; private generation = -1; private readonly shape: Float32Array; private readonly mat: THREE.ShaderMaterial; private readonly M = new THREE.Matrix4();
  /** 0..1, the player's choice. */ amount = 1;
  constructor() {
    const g = new THREE.PlaneGeometry(1, 1); this.shape = new Float32Array(MOST * 4); g.setAttribute('vel', new THREE.InstancedBufferAttribute(this.shape, 4).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute vec4 vel; varying vec2 vQ; varying float vB, vA; void main(){ vec4 c = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.), v = modelViewMatrix * vec4(vel.xyz, 0.); float r = instanceMatrix[0][0], l = vel.w > 1.5 ? 0. : length(v.xy), least = -c.z / projectionMatrix[1][1] * .0011; vA = instanceMatrix[1][1] / max(r, 1e-4) * (vel.w > 1.5 ? 1. : min(1., r / least * 1.25)); r = max(r, least); /* never thinner than a pixel of a thousand lines: it fades instead */ vec2 d = l > .05 ? v.xy / l : vec2(0., 1.), n = vec2(d.y, -d.x); float s = min(l * (vel.w > .5 ? .011 : .006), .05); vQ = position.xy * 2.; vB = vel.w; c.xy += n * position.x * r * 2. + d * position.y * (r * 2. + s); gl_Position = projectionMatrix * c; }', fragmentShader: 'varying vec2 vQ; varying float vB, vA; void main(){ float q = length(vQ), a = 1. - smoothstep(.55, 1., q); if (vB > 1.5) { float m = max(0., 1. - q); gl_FragColor = vec4(vec3(.62, .70, .80), m * m * .30 * vA); } else { vec3 c = vB > .5 ? vec3(.17, .008, .008) + vec3(.25, .08, .07) * smoothstep(.5, .0, length(vQ - vec2(-.3, .3))) : vec3(.92, .98, 1.06); gl_FragColor = vec4(c, a * vA * (vB > .5 ? .95 : .66)); }\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
    this.mesh = new THREE.InstancedMesh(g, this.mat, MOST); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false;
  }
  private add(d: Drop): void { if (this.live.length < MOST) this.live.push(d); }
  /** A blow at a point, along a direction. `k` 0..1 how much blood, `sweat` 0..1. The same blow gives the same spray on both screens. */
  burst(x: number, y: number, z: number, dx: number, dy: number, dz: number, power: number, k: number, sweat: number, tick: number, who: number): void {
    let q = ((tick * 2 + who) * 7919 + 13) | 0; const r = (): number => { q = (Math.imul(q ^ (q >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0; return ((q ^ (q >>> 13)) >>> 0) / 4294967296; }, n = Math.round(22 * k * this.amount), wet = Math.max(0, sweat - 0.18) * Math.min(1.35, power), m = wet > 0.04 ? Math.round(10 + 42 * wet) : 0, h = wet > 0.08 ? 3 : 0;
    for (let i = 0; i < h; i++) { const s = 0.9 + 1.0 * r(); this.add({ x, y, z, vx: (dx + (r() - 0.5) * 0.7) * s, vy: 0.4 + (dy * 0.4 + 0.3 * r()) * s, vz: (dz + (r() - 0.5) * 0.7) * s, r: 0.045 + 0.03 * r(), born: tick, life: 0.24 + 0.10 * r(), drag: 8, blood: 2 + Math.min(0.99, wet) }); } // the finest of it hangs in the light for a moment
    for (let i = 0; i < n + m; i++) { const b = i < n, s = (b ? 1.4 : 0.8) + (b ? r() * 3.2 : r() * r() * 3.0) * Math.min(1.4, power), a = (): number => (r() - 0.5) * (b ? 0.9 : 0.95); this.add({ x: x + a() * 0.05, y: y + a() * 0.05, z: z + a() * 0.05, vx: (dx + a()) * s, vy: (dy * 0.5 + 0.25 + a() * 0.6) * s, vz: (dz + a()) * s, r: b ? 0.0022 + 0.005 * r() * r() : 0.0011 + 0.0018 * r() * r(), born: tick, life: b ? 0.6 : 0.30 + 0.22 * r(), drag: b ? 1.5 : 5, blood: b ? 1 : 0 }); }
  }
  /** `wound(i)`: where man i bleeds from right now. A mark that is still to land gets a drop that lands on it on time. */
  update(night: Night, tick: number, wound: (x: number, z: number) => THREE.Vector3 | null): void {
    if (night.generation !== this.generation || this.seen > night.count) { this.generation = night.generation; this.seen = night.count; }
    for (; this.seen < night.count; this.seen++) { const i = this.seen, t = (night.tick[i] - tick) / 60; if (night.kind[i] !== Mark.Drip || t < 0.1 || t > 0.7 || this.amount <= 0) continue; const X = night.x[i] / 1000, Z = night.z[i] / 1000, w = wound(X, Z); if (!w || w.y < 0.3) continue; this.add({ x: w.x, y: w.y, z: w.z, vx: (X - w.x) / t, vy: -w.y / t + (G * t) / 2, vz: (Z - w.z) / t, r: 0.0035 + 0.002 * (night.amount[i] / 255), born: tick, life: t, drag: 0, blood: 1 }); }
    let n = 0; const S = this.shape; for (const d of this.live) {
      const t = (tick - d.born) / 60; if (t > d.life || t < -0.1) continue; const a = Math.max(0, t), k = d.drag, e = k ? Math.exp(-k * a) : 1, far = k ? (1 - e) / k : a, mist = d.blood >= 2, g = mist ? 0.6 : G, fall = k ? (a - far) / k : (a * a) / 2, y = d.y + d.vy * far - g * fall; if (y < 0.002) continue;
      const v = a / d.life, R = mist ? d.r * (1 + 1.9 * Math.sqrt(v)) : d.r, thin = mist ? R * (d.blood - 2) * Math.min(1, v * 8) * (1 - v) : R * (d.blood ? 1 : 1 - v * v); this.mesh.setMatrixAt(n, this.M.makeScale(R, thin, R).setPosition(d.x + d.vx * far, y, d.z + d.vz * far)); const o = n * 4; S[o] = d.vx * e; S[o + 1] = d.vy * e - g * (k ? far : a); S[o + 2] = d.vz * e; S[o + 3] = d.blood; this.live[n++] = d; }
    this.live.length = n; this.mesh.visible = n > 0; this.mesh.count = n; if (n) { this.mesh.instanceMatrix.needsUpdate = true; this.mesh.geometry.attributes.vel.needsUpdate = true; }
  }
  warm(on: boolean): void { this.mesh.visible = on; this.mesh.count = on ? 1 : 0; }
  clear(): void { this.live.length = 0; }
  dispose(): void { this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.dispose(); }
}
