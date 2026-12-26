/**
 * What of somebody throws a shadow: one closed body of 3,200 triangles in one draw, in place of the five meshes of 66,000 he is drawn with. It is our own skin (body.ts) with most of its
 * points left out (contact/cast.bin, tools/cast.ts) and pushed out to the outermost of what he wears. Nobody sees it: a shadow is a silhouette with a soft edge, and nothing shades what
 * is less than a forearm behind it (light.ts). Bones move it as they move his skin; breath, dents and the shapes of his shoulders are left out.
 */
import * as THREE from 'three';
import { DQ_PARS, type Uniforms } from '../gfx/dqs';

/** Only shadow cameras see this layer. */ export const CASTS = 1;
let ids = new Uint16Array(0), index: THREE.BufferAttribute | null = null;
/** contact/cast.bin: points, triangles, which points of our skin, corners of the triangles. */
export function learnCast(file: ArrayBuffer): void { const a = new Uint16Array(file); ids = a.slice(2, 2 + a[0]); index = new THREE.BufferAttribute(a.slice(2 + a[0], 2 + a[0] + a[1] * 3), 1); }
export interface Worn { /** corners as he wears them */ pos: ArrayLike<number>; at: ArrayLike<number>; part: ArrayLike<number> }
/** What is the same for everybody of a model: which corners of his meshes lie over each of our points, and how those hang on his bones. */
interface Shared { from: Int32Array; mesh: Uint8Array; corner: Uint16Array; skI: THREE.BufferAttribute; skW: THREE.BufferAttribute }
const models = new Map<string, Shared>();
function share(key: string, worn: readonly Worn[], n: number, bi: ArrayLike<number>, bw: ArrayLike<number>): Shared {
  let s = models.get(key); if (s) return s; const slot = new Int32Array(n).fill(-1), over: number[][] = Array.from(ids, () => []); ids.forEach((v, i) => { slot[v] = i; });
  worn.forEach((w, m) => { for (let i = 0; i < w.at.length; i++) { const k = slot[w.at[i]]; if (k >= 0 && w.part[i] > 0.3) over[k].push(m * 65536 + Math.floor(i / 3)); } });
  const all = over.flat(), from = new Int32Array(ids.length + 1), I = new Uint8Array(ids.length * 4), W = new Uint8Array(ids.length * 4); over.forEach((l, i) => { from[i + 1] = from[i] + l.length; for (let c = 0; c < 4; c++) { I[i * 4 + c] = bi[ids[i] * 4 + c]; W[i * 4 + c] = bw[ids[i] * 4 + c]; } });
  models.set(key, (s = { from, mesh: Uint8Array.from(all, (v) => v >> 16), corner: Uint16Array.from(all, (v) => v & 65535), skI: new THREE.BufferAttribute(I, 4), skW: new THREE.BufferAttribute(W, 4, true) })); return s;
}
/** Nothing he wears stands further off him, metres. */ const MOST = 0.07;
/** `skin`: our points on him, which way they look, bones and weights. Attributes shared with others of his model are told to `common`. */
export function castOf(key: string, skin: { pos: Float32Array; nor: Float32Array; bi: ArrayLike<number>; bw: ArrayLike<number> }, worn: readonly Worn[], common: (a: THREE.BufferAttribute) => void): THREE.BufferGeometry | null {
  if (!index) return null; const { pos, nor } = skin, S = share(key, worn, pos.length / 3, skin.bi, skin.bw), o = new Float32Array(ids.length * 3);
  for (let i = 0; i < ids.length; i++) {
    const v = ids[i] * 3; let out = S.from[i + 1] > S.from[i] ? -MOST : 0;
    for (let k = S.from[i]; k < S.from[i + 1]; k++) { const w = worn[S.mesh[k]], c = S.corner[k] * 3; let d = 0; for (let x = 0; x < 3; x++) { const on = pos[w.at[c] * 3 + x] * w.part[c] + pos[w.at[c + 1] * 3 + x] * w.part[c + 1] + pos[w.at[c + 2] * 3 + x] * w.part[c + 2]; d += (w.pos[c + x] - on) * nor[v + x]; } if (d > out) out = d; }
    out = Math.max(-0.01, Math.min(MOST, out)); for (let x = 0; x < 3; x++) o[i * 3 + x] = pos[v + x] + nor[v + x] * out;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(o, 3)); g.setAttribute('skI', S.skI); g.setAttribute('skW', S.skW); g.setIndex(index); for (const a of [S.skI, S.skW, index]) common(a); return g;
}
const VERT = `${DQ_PARS.replace('attribute vec4 aPt;', '').replace(/vec3 dentOf[\s\S]*?(?=mat2x4 dqGet)/, '')} void main(){ gl_Position = projectionMatrix * viewMatrix * vec4(lbPt(position), 1.); }`;
/** `writes`: into the shadow map. Without it nothing at all is drawn: for the place it has among the things of a scene. */
export function castMaterial(u: Uniforms, writes: boolean): THREE.ShaderMaterial { return new THREE.ShaderMaterial({ name: 'people-depth', uniforms: { dqT: u.dqT }, vertexShader: VERT, fragmentShader: 'void main(){ gl_FragColor = vec4(1.); }', colorWrite: false, depthWrite: writes, toneMapped: false }); }
