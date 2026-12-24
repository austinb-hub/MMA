/**
 * Everybody who is not in the fight (made by tools/assets/people.py). The crowd is drawn once, from the front and from
 * behind, into two small maps while the arena loads, and lives on as cards; people near the cage stay solid.
 */
import * as THREE from 'three';
import { fetchAsset } from './download';

/** What a part may be recoloured as. */
export enum Cloth { Own = 0, Skin, Hair, Top, Bottom }
export interface Figure { pos: Float32Array; nor: Float32Array; col: Float32Array; shade: Float32Array; part: Uint8Array; index: Uint16Array; /** The same person in other poses: how far each point goes, and which way it faces then. */ more?: { d: Float32Array; n: Float32Array }[] }
export type People = Record<string, Figure>;
const url = (p: string): string => `${import.meta.env.BASE_URL}assets/arena/${p}`;
let people: Promise<People> | undefined;
export function loadPeople(): Promise<People> {
  if (people) return people;
  const p = (people = (async () => {
    const [m, b] = await Promise.all([fetchAsset(url('people.json'), 'arena/people.json'), fetchAsset(url('people.bin'), 'arena/people.bin')]), meta = JSON.parse(new TextDecoder().decode(m)) as Record<string, { v: number; t: number; lo: number[]; hi: number[]; far?: number[] }>, out: People = {}, buf = b.slice().buffer; let o = 0;
    for (const [name, q] of Object.entries(meta)) {
      const n = q.v, P = new Uint16Array(buf.slice(o, (o += n * 6))), N = new Int8Array(buf.slice(o, (o += n * 3))), C = new Uint8Array(buf.slice(o, (o += n * 4))), part = new Uint8Array(buf.slice(o, (o += n))); o += o % 2; const index = new Uint16Array(buf.slice(o, (o += q.t * 6)));
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), shade = new Float32Array(n), c = new THREE.Color(); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = q.lo[k] + (P[i * 3 + k] / 65535) * (q.hi[k] - q.lo[k]); nor[i * 3 + k] = N[i * 3 + k] / 127; } c.setRGB(C[i * 4] / 255, C[i * 4 + 1] / 255, C[i * 4 + 2] / 255, THREE.SRGBColorSpace).toArray(col, i * 3); shade[i] = C[i * 4 + 3] / 255; }
      const more = q.far?.map((far) => { const D = new Int16Array(buf.slice(o, (o += n * 6))), M = new Int8Array(buf.slice(o, (o += n * 3))); o += o % 2; return { d: Float32Array.from(D, (x) => (x / 32767) * far), n: Float32Array.from(M, (x) => x / 127) }; });
      out[name] = { pos, nor, col, shade, part, index, more };
    } return out;
  })());
  p.catch(() => { if (people === p) people = undefined; }); return p;
}

/**
 * Where a sleeve, a shirt or a cap ends the colour changes from one triangle to the next, and from close by the hem is a saw. Each ring of such points is brought into one plane, across the limb.
 */
export function evenHems(f: Figure): Figure {
  const pos = new Float32Array(f.pos), at = new Map<string, number[]>(), n = f.part.length; for (let i = 0; i < n; i++) { const k = `${Math.round(pos[i * 3] * 2e3)},${Math.round(pos[i * 3 + 1] * 2e3)},${Math.round(pos[i * 3 + 2] * 2e3)}`; (at.get(k) ?? at.set(k, []).get(k)!).push(i); }
  const spot = new Int32Array(n), spots = [...at.values()]; spots.forEach((v, k) => { for (const i of v) spot[i] = k; });
  const hem = spots.map((v) => v.some((i) => f.part[i] === Cloth.Top) && v.some((i) => f.part[i] === Cloth.Skin || f.part[i] === Cloth.Bottom)), next = spots.map(() => new Set<number>()); for (let t = 0; t < f.index.length; t += 3) for (let e = 0; e < 3; e++) { const a = spot[f.index[t + e]], b = spot[f.index[t + ((e + 1) % 3)]]; if (a !== b && hem[a] && hem[b]) { next[a].add(b); next[b].add(a); } }
  const seen = new Uint8Array(spots.length), P = (k: number, c: number): number => pos[spots[k][0] * 3 + c]; for (let k = 0; k < spots.length; k++) {
    if (!hem[k] || seen[k]) continue; const ring = [k]; seen[k] = 1; for (let i = 0; i < ring.length; i++) for (const q of next[ring[i]]) if (!seen[q]) { seen[q] = 1; ring.push(q); } if (ring.length < 8) continue;
    const c = [0, 1, 2].map((a) => ring.reduce((s, q) => s + P(q, a), 0) / ring.length), M = [0, 1, 2].map((a) => [0, 1, 2].map((b) => ring.reduce((s, q) => s + (P(q, a) - c[a]) * (P(q, b) - c[b]), 0) / ring.length)), wide = M[0][0] + M[1][1] + M[2][2];
    let v = [0.31, 0.52, 0.8]; for (let i = 0; i < 60; i++) { const w = [0, 1, 2].map((a) => wide * v[a] - M[a][0] * v[0] - M[a][1] * v[1] - M[a][2] * v[2]), l = Math.hypot(...w) || 1; v = w.map((x) => x / l); } // the way the ring is thinnest
    const off = (q: number): number => (P(q, 0) - c[0]) * v[0] + (P(q, 1) - c[1]) * v[1] + (P(q, 2) - c[2]) * v[2]; if (Math.sqrt(ring.reduce((s, q) => s + off(q) ** 2, 0) / ring.length) > 0.022) continue; // a hem that is not cut straight
    for (const q of ring) { const d = off(q); if (Math.abs(d) < 0.05) for (const i of spots[q]) for (let a = 0; a < 3; a++) pos[i * 3 + a] -= v[a] * d; }
  } return { ...f, pos };
}

export interface Placed { who: string; x: number; y: number; z: number; yaw: number; scale?: number; /** Replaces the colour of tops and team caps. */ top?: THREE.Color; /** 0..1, when he moves and how. */ beat?: number }
/** One solid mesh out of many people. `extra` = beat + how high above his own feet the vertex is, for a little life in the shader. */
export function crowdOf(p: People, list: readonly Placed[]): THREE.BufferGeometry {
  let nv = 0, nt = 0; for (const q of list) { nv += p[q.who].shade.length; nt += p[q.who].index.length; } const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), life = new Float32Array(nv * 3), idx = nv > 65535 ? new Uint32Array(nt) : new Uint16Array(nt); let o = 0, t = 0;
  for (const q of list) {
    const f = p[q.who], c = Math.cos(q.yaw), s = Math.sin(q.yaw), k = q.scale ?? 1, n = f.shade.length;
    for (let i = 0; i < n; i++) { const a = i * 3, b = (o + i) * 3, x = f.pos[a] * k, z = f.pos[a + 2] * k; pos[b] = q.x + x * c + z * s; pos[b + 1] = q.y + f.pos[a + 1] * k; pos[b + 2] = q.z - x * s + z * c; nor[b] = f.nor[a] * c + f.nor[a + 2] * s; nor[b + 1] = f.nor[a + 1]; nor[b + 2] = -f.nor[a] * s + f.nor[a + 2] * c; const T = q.top && f.part[i] === Cloth.Top, g = T ? f.col[a] * 3.4 : 1; col[b] = T ? q.top!.r * g : f.col[a]; col[b + 1] = T ? q.top!.g * g : f.col[a + 1]; col[b + 2] = T ? q.top!.b * g : f.col[a + 2]; life[b] = f.shade[i]; life[b + 1] = q.beat ?? 0; life[b + 2] = f.pos[a + 1] * k; }
    for (let i = 0; i < f.index.length; i++) idx[t + i] = f.index[i] + o; o += n; t += f.index.length;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('life', new THREE.BufferAttribute(life, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); return g;
}

/** The cards: 12 people across 8 columns of 4 pictures each (quiet, quiet, taken, on their feet), front above, back below. */
export const ATLAS = { cols: 8, rows: 12, /** Size of what one cell shows, metres. */ w: 1.72, h: 2.36, foot: 0.03 };
export interface Cards { colour: THREE.WebGLRenderTarget; light: THREE.WebGLRenderTarget }
/** `colour`: what they wear, alpha = where somebody is. `light`: R lit from the cage, G lit from behind and above, B = part that may be dyed. */
export function drawCards(gl: THREE.WebGLRenderer, p: People): Cards {
  const list: Placed[] = [], cw = ATLAS.w, ch = ATLAS.h; for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) for (const back of [0, 1]) { const c = (i * 4 + j) % ATLAS.cols, r = Math.floor((i * 4 + j) / ATLAS.cols) + back * 6; list.push({ who: `crowd${i}_${j}`, x: (c + 0.5) * cw, y: (ATLAS.rows - 1 - r) * ch + ATLAS.foot, z: 0, yaw: back ? Math.PI : 0 }); }
  const g = crowdOf(p, list), dye = new Float32Array(g.attributes.position.count); let o = 0; for (const q of list) { const f = p[q.who]; for (let i = 0; i < f.part.length; i++) dye[o + i] = f.part[i] === Cloth.Top ? 1 : 0; o += f.part.length; } g.setAttribute('dye', new THREE.BufferAttribute(dye, 1));
  const cam = new THREE.OrthographicCamera(0, cw * ATLAS.cols, ch * ATLAS.rows, 0, -5, 5), scene = new THREE.Scene(), target = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(1024, 2048, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 }), out: Cards = { colour: target(), light: target() };
  const m = new THREE.ShaderMaterial({ toneMapped: false, uniforms: { uWhat: { value: 0 } }, vertexShader: 'attribute vec3 color, life; attribute float dye; varying vec3 vC, vN; varying vec2 vS; void main(){ vC = color; vN = normal; vS = vec2(life.x, dye); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float uWhat; varying vec3 vC, vN; varying vec2 vS; void main(){ vec3 n = normalize(vN); if (uWhat < .5) gl_FragColor = vec4(sqrt(vC), 1.); else { float f = max(0., dot(n, normalize(vec3(.1, .55, .8)))), b = pow(max(0., dot(n, normalize(vec3(-.25, .85, -.35)))), 1.5) + .55 * pow(1. - abs(n.z), 3.); gl_FragColor = vec4(f * vS.x, b * (.3 + .7 * vS.x), vS.y, 1.); } }' });
  scene.add(Object.assign(new THREE.Mesh(g, m), { name: 'crowd-cards' })); const was = gl.getRenderTarget(), col = new THREE.Color(), al = gl.getClearAlpha(); gl.getClearColor(col); gl.setClearColor(0, 0); for (const [k, t] of [[0, out.colour], [1, out.light]] as const) { m.uniforms.uWhat.value = k; gl.setRenderTarget(t); gl.clear(); gl.render(scene, cam); } gl.setRenderTarget(was); gl.setClearColor(col, al); g.dispose(); m.dispose(); return out;
}
