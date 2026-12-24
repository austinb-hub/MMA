/**
 * Dual-quaternion skinning for any three.js material. Linear blending collapses deep elbows, knees and rolled
 * forearms, and those are most of what a fighter does. Two texels per bone instead of four, so it is also cheaper.
 */
import * as THREE from 'three';
import type { Pose } from '../anim/solver';

export class BoneTexture {
  readonly tex: THREE.DataTexture; private readonly d: Float32Array;
  constructor(n: number) { this.d = new Float32Array(n * 8); for (let i = 0; i < n; i++) this.d[i * 8 + 3] = 1; this.tex = new THREE.DataTexture(this.d, n * 2, 1, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; }
  update(p: Pose): void {
    const d = this.d, R = p.rig.rest, w = p.w, t = p.p;
    for (let i = 0, n = p.rig.n; i < n; i++) {
      const a = i * 4, b = i * 3, qx = w[a], qy = w[a + 1], qz = w[a + 2], qw = w[a + 3], x = R[b], y = R[b + 1], z = R[b + 2], ax = 2 * (qy * z - qz * y), ay = 2 * (qz * x - qx * z), az = 2 * (qx * y - qy * x);
      const tx = t[b] - (x + qw * ax + qy * az - qz * ay), ty = t[b + 1] - (y + qw * ay + qz * ax - qx * az), tz = t[b + 2] - (z + qw * az + qx * ay - qy * ax), o = i * 8;
      d[o] = qx; d[o + 1] = qy; d[o + 2] = qz; d[o + 3] = qw; d[o + 4] = 0.5 * (tx * qw + ty * qz - tz * qy); d[o + 5] = 0.5 * (-tx * qz + ty * qw + tz * qx); d[o + 6] = 0.5 * (tx * qy - ty * qx + tz * qw); d[o + 7] = -0.5 * (tx * qx + ty * qy + tz * qz);
    }
    this.tex.needsUpdate = true;
  }
  dispose(): void { this.tex.dispose(); }
}
/** How far every point of the skin is pressed by the other man (anim/dent.ts). */
export class DentTexture {
  readonly tex: THREE.DataTexture; readonly d: Float32Array; readonly on = { value: 0 };
  constructor(points: number) { const h = Math.ceil(points / 128); this.d = new Float32Array(128 * h * 4); this.tex = new THREE.DataTexture(this.d, 128, h, THREE.RGBAFormat, THREE.FloatType); this.tex.needsUpdate = true; }
  update(off: Float32Array | null): void { this.on.value = off ? 1 : 0; if (off) { this.d.set(off); this.tex.needsUpdate = true; } }
  dispose(): void { this.tex.dispose(); }
}
export const DQ_PARS = /* glsl */`
attribute vec4 skI; attribute vec4 skW; attribute vec4 aPt; uniform highp sampler2D dqT, dentT; uniform float uDent;
vec3 dentOf(float i){ int e = int(i + .5); return texelFetch(dentT, ivec2(e & 127, e >> 7), 0).xyz; }
/** Where the other man presses it, metres. aPt: the three points of our skin round this corner, and the share of the first two, packed. */
vec3 dent(){ if (uDent < .5) return vec3(0.); float a = floor(aPt.w) / 255., b = fract(aPt.w) * 256. / 255.; return dentOf(aPt.x) * a + dentOf(aPt.y) * b + dentOf(aPt.z) * max(0., 1. - a - b); }
mat2x4 dqGet(float i){ int b = int(i + .5) * 2; return mat2x4(texelFetch(dqT, ivec2(b, 0), 0), texelFetch(dqT, ivec2(b + 1, 0), 0)); }
mat2x4 dqBlend(){
  mat2x4 a = dqGet(skI.x), r = a * skW.x; vec4 q0 = a[0];
  if (skW.y > 0.) { a = dqGet(skI.y); r += a * (dot(a[0], q0) < 0. ? -skW.y : skW.y); }
  if (skW.z > 0.) { a = dqGet(skI.z); r += a * (dot(a[0], q0) < 0. ? -skW.z : skW.z); }
  if (skW.w > 0.) { a = dqGet(skI.w); r += a * (dot(a[0], q0) < 0. ? -skW.w : skW.w); }
  return r / length(r[0]);
}
vec3 dqRot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 dqPt(mat2x4 d, vec3 v){ return dqRot(d[0], v) + 2. * (d[0].w * d[1].xyz - d[1].w * d[0].xyz + cross(d[0].xyz, d[1].xyz)); }
/** Bones blended in straight lines: what the shapes of the people package were sculpted for. Their skin moves like this, our loose cloth by dual quaternions. */
vec3 lbPt(vec3 v){ vec3 p = dqPt(dqGet(skI.x), v) * skW.x; if (skW.y > 0.) p += dqPt(dqGet(skI.y), v) * skW.y; if (skW.z > 0.) p += dqPt(dqGet(skI.z), v) * skW.z; if (skW.w > 0.) p += dqPt(dqGet(skI.w), v) * skW.w; return p; }
`;
export interface SkinHooks { /** bones blended in straight lines */ linear?: boolean; pars?: string; /** declarations that use the skinning functions */ more?: string; /** edits `transformed` (and may read `objectNormal`) in bind space */ bind?: string; /** edits `bindN`, the normal in bind space, before it is turned; lit materials only */ normal?: string }
/** Patch a vertex shader so it skins. Works for lit, depth and basic materials. */
export function skinVertex(src: string, h: SkinHooks = {}): string {
  const lit = src.includes('#include <defaultnormal_vertex>') && !src.includes('#ifdef USE_DISPLACEMENTMAP\n\n\t\t#include <beginnormal_vertex>');
  src = src.replace('#include <common>', `#include <common>\n${h.pars ?? ''}\n${DQ_PARS}\n${h.more ?? ''}`);
  if (lit) src = src.replace('#include <skinnormal_vertex>', 'mat2x4 dqM = dqBlend(); vec3 bindN = objectNormal; ' + (h.normal ?? '') + ' objectNormal = dqRot(dqM[0], objectNormal);');
  else src = src.replace('#include <begin_vertex>', 'mat2x4 dqM = dqBlend(); vec3 bindN = normal;\n#include <begin_vertex>');
  return src.replace('#include <skinning_vertex>', `${h.bind ?? ''}\ntransformed = ${h.linear ? 'lbPt(transformed)' : 'dqPt(dqM, transformed)'} + dent();`);
}
export type Uniforms = Record<string, THREE.IUniform>;
/** Apply hooks to a material; uniforms are shared by reference so one write reaches lit and shadow passes. */
export function patch(m: THREE.Material, u: Uniforms, hooks: SkinHooks, frag: ((s: string) => string) | undefined, key: string): void {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = skinVertex(s.vertexShader, hooks); if (frag) s.fragmentShader = frag(s.fragmentShader);
    // Only a transparent material (the referee's) shows this. Shadows are left alone: they say someone is standing there.
    if (u.uFade) s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uFade;\nvoid main() {').replace('#include <dithering_fragment>', '#include <dithering_fragment>\n gl_FragColor.a *= uFade;');
  };
  m.customProgramCacheKey = () => key;
}
