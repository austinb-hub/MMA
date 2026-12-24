/**
 * Our anatomy on his skin. The bodies of the package are sculpted in large forms and painted; the fine cut of a fighter (the strands of a chest, serratus, the edges of a back) is in the
 * relief we baked for our own skin (tools/assets/creator.py). It is laid onto the sheet of his body by drawing our mesh there: every point of ours knows its place on his skin (fit.ts).
 * Once for a graphics card, shared by all men. Should a later version of the package be cut differently, this follows it by itself.
 */
import * as THREE from 'three';
import type { Fitter, Layer } from './fit';
import type { Person } from '../../../vendor/mmanager-people/people.js';
import { FLAT, SPREAD } from './ink';

const VERT = /* glsl */`in vec2 aUv; in vec4 aTurn; out vec2 vU; out vec4 vT; void main(){ vU = aUv; vT = aTurn; gl_Position = vec4(position.xy, 0., 1.); }`;
const FRAG = /* glsl */`precision highp float; in vec2 vU; in vec4 vT; out vec4 outC; uniform sampler2D N; void main(){ vec3 n = texture(N, vU).rgb; vec2 s = n.rg - .5; outC = vec4(vec2(dot(vT.xy, s), dot(vT.zw, s)) + .5, n.b, 1.); }`;
const made = new WeakMap<THREE.WebGLRenderer, Map<string, THREE.Texture>>();
/** Direction of rising u along our skin at each corner of our mesh, and the side of rising v. */
function frames(pos: Float32Array, nor: Float32Array, uv: ArrayLike<number>, index: ArrayLike<number>, of: ArrayLike<number>): { T: Float32Array; side: Float32Array } {
  const V = of.length, tu = new Float32Array(V * 3), tv = new Float32Array(V * 3), side = new Float32Array(V);
  for (let t = 0; t < index.length; t += 3) { const [a, b, c] = [index[t], index[t + 1], index[t + 2]], u1 = uv[b * 2] - uv[a * 2], v1 = uv[b * 2 + 1] - uv[a * 2 + 1], u2 = uv[c * 2] - uv[a * 2], v2 = uv[c * 2 + 1] - uv[a * 2 + 1], s = Math.sign(u1 * v2 - u2 * v1); for (let k = 0; k < 3; k++) { const e1 = pos[of[b] * 3 + k] - pos[of[a] * 3 + k], e2 = pos[of[c] * 3 + k] - pos[of[a] * 3 + k], x = (e1 * v2 - e2 * v1) * s, y = (e2 * u1 - e1 * u2) * s; for (const q of [a, b, c]) { tu[q * 3 + k] += x; tv[q * 3 + k] += y; } } }
  for (let i = 0; i < V; i++) { const o = i * 3, p = of[i] * 3, [nx, ny, nz] = [nor[p], nor[p + 1], nor[p + 2]], d = tu[o] * nx + tu[o + 1] * ny + tu[o + 2] * nz, x = tu[o] - nx * d, y = tu[o + 1] - ny * d, z = tu[o + 2] - nz * d, l = Math.hypot(x, y, z) || 1; tu[o] = x / l; tu[o + 1] = y / l; tu[o + 2] = z / l; side[i] = (ny * z - nz * y) * tv[o] + (nz * x - nx * z) * tv[o + 1] + (nx * y - ny * x) * tv[o + 2] < 0 ? -1 : 1; } return { T: tu, side };
}
/** RG: how the relief leans, in the frame his skin is drawn in; B: how deep between two muscles. */
export function reliefOf(gl: THREE.WebGLRenderer, F: Fitter, p: Person, skins: readonly Layer[], ours: THREE.Texture, size: number): THREE.Texture {
  let L = made.get(gl); if (!L) made.set(gl, (L = new Map())); const key = p.person.model, old = L.get(key); if (old) return old;
  const B = F.base, S = B.S, of = S.of, V = of.length, nor = B.normals(B.rest), fr = frames(B.rest, nor, S.uv, S.index, of), on = F.sheet(p), pos = new Float32Array(V * 3), uv = new Float32Array(V * 2), turn = new Float32Array(V * 4), I: number[] = [], H = new THREE.Vector3(), N = new THREE.Vector3(), Bh = new THREE.Vector3(), To = new THREE.Vector3(), Bo = new THREE.Vector3(), has = new Uint8Array(V);
  for (let v = 0; v < V; v++) {
    const at = on(of[v]); if (!at) continue; has[v] = 1; const g = at.mesh.geometry, [a, b, c] = at.corners, [x, y, z] = at.share, U = g.attributes.uv; pos[v * 3] = (U.getX(a) * x + U.getX(b) * y + U.getX(c) * z) * 2 - 1; pos[v * 3 + 1] = (U.getY(a) * x + U.getY(b) * y + U.getY(c) * z) * 2 - 1; uv[v * 2] = S.uv[v * 2] / 65535; uv[v * 2 + 1] = S.uv[v * 2 + 1] / 65535;
    const q = x > y && x > z ? a : y > z ? b : c, t = g.attributes.a_tangent; H.set(t.getX(q), t.getY(q), t.getZ(q)).normalize(); N.fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, q); Bh.crossVectors(N, H).multiplyScalar(t.getW(q) < 0 ? -1 : 1); To.fromArray(fr.T, v * 3); N.fromArray(nor, of[v] * 3); Bo.crossVectors(N, To).multiplyScalar(fr.side[v]); turn.set([To.dot(H), Bo.dot(H), To.dot(Bh), Bo.dot(Bh)], v * 4);
  }
  // a face of ours that lies across a cut of his sheet belongs nowhere on it
  for (let t = 0; t < S.index.length; t += 3) { const c = [S.index[t], S.index[t + 1], S.index[t + 2]]; if (!c.every((v) => has[v])) continue; const far = (i: number, j: number): number => Math.hypot(pos[c[i] * 3] - pos[c[j] * 3], pos[c[i] * 3 + 1] - pos[c[j] * 3 + 1]); if (Math.max(far(0, 1), far(1, 2), far(0, 2)) < 0.09) I.push(...c); }
  // where ours is not whole, his is: the same the other way round, his corners asking ours. This is drawn first and lies beneath.
  const under: { pos: number[]; uv: number[]; turn: number[]; I: number[] } = { pos: [], uv: [], turn: [], I: [] }; for (const l of skins) {
    const g = l.mesh.geometry, U = g.attributes.uv, t = g.attributes.a_tangent, n = l.pos.length / 3, first = under.pos.length / 3, J = g.index!.array;
    for (let i = 0; i < n; i++) { const c = [0, 1, 2].map((q) => S.index[l.tri[i] + q]); let u = 0, w = 0; To.set(0, 0, 0); Bo.set(0, 0, 0); c.forEach((v, q) => { const k = l.part[i * 3 + q]; u += (S.uv[v * 2] / 65535) * k; w += (S.uv[v * 2 + 1] / 65535) * k; Bh.fromArray(fr.T, v * 3); To.addScaledVector(Bh, k); N.fromArray(nor, of[v] * 3).cross(Bh).multiplyScalar(fr.side[v]); Bo.addScaledVector(N, k); }); H.set(t.getX(i), t.getY(i), t.getZ(i)).normalize(); N.fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, i); Bh.crossVectors(N, H).multiplyScalar(t.getW(i) < 0 ? -1 : 1); under.pos.push(U.getX(i) * 2 - 1, U.getY(i) * 2 - 1, 0); under.uv.push(u, w); under.turn.push(To.dot(H), Bo.dot(H), To.dot(Bh), Bo.dot(Bh)); }
    for (let k = 0; k < J.length; k += 3) { const c = [J[k] + first, J[k + 1] + first, J[k + 2] + first], far = (i: number, j: number): number => Math.hypot(under.uv[c[i] * 2] - under.uv[c[j] * 2], under.uv[c[i] * 2 + 1] - under.uv[c[j] * 2 + 1]); if (Math.max(far(0, 1), far(1, 2), far(0, 2)) < 0.05) under.I.push(...c); }
  }
  const beneath = new THREE.BufferGeometry(); beneath.setAttribute('position', new THREE.Float32BufferAttribute(under.pos, 3)); beneath.setAttribute('aUv', new THREE.Float32BufferAttribute(under.uv, 2)); beneath.setAttribute('aTurn', new THREE.Float32BufferAttribute(under.turn, 4)); beneath.setIndex(under.I);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aUv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('aTurn', new THREE.BufferAttribute(turn, 4)); geo.setIndex(I);
  const target = (mips: boolean): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter, magFilter: mips ? THREE.LinearFilter : THREE.NearestFilter, colorSpace: THREE.NoColorSpace, anisotropy: mips ? 4 : 1 }), mat = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NoBlending, toneMapped: false });
  const spare = target(false), out = target(true), m1 = mat(VERT, FRAG, { N: { value: ours } }), m2 = mat(FLAT, SPREAD, { T: { value: spare.texture }, px: { value: 1 / size } }), quad = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), cam = new THREE.Camera(), was = gl.getRenderTarget(), auto = gl.autoClear, col = gl.getClearColor(new THREE.Color()), al = gl.getClearAlpha();
  for (const [list, m, to] of [[[beneath, geo], m1, spare], [[quad], m2, out]] as const) { const s = new THREE.Scene(); list.forEach((g, i) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = i; s.add(o); }); gl.setRenderTarget(to); gl.setClearColor(new THREE.Color().setRGB(0.5, 0.5, 0, THREE.LinearSRGBColorSpace), 0); gl.autoClear = true; gl.render(s, cam); } gl.setRenderTarget(was); gl.setClearColor(col, al); gl.autoClear = auto;
  spare.dispose(); geo.dispose(); beneath.dispose(); quad.dispose(); m1.dispose(); m2.dispose(); L.set(key, out.texture); return out.texture;
}
