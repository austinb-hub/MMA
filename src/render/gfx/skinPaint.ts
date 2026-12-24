/**
 * What the fight has done to one man's skin, drawn by the graphics card into two small textures: his head and the rest
 * of him, each laid out the way his own skin is. Nothing is uploaded, so a new bruise costs a few small draws and no stall.
 *
 * Channels, not colours, because the same blow looks different on every skin:
 *   R redness of a fresh blow, rubbed or squeezed skin   G depth of a bruise, 0..0.7; above 0.8 the skin is open
 *   B thickness of blood                                 A how wet that blood is
 * The skin shader turns them into colour.
 *
 * The picture is a function of confirmed state and the night's record alone, whatever was painted before: ages are
 * counted in steps of ten seconds of fight time, so two screens that repaint at different moments show the same face.
 */
import * as THREE from 'three';
import { Spot, Weapon } from '../../shared/ids';
import type { FighterState } from '../../shared/state';
import { STRIKES } from '../../sim/combat/strikes';
import { BLOWS, type Body, FULL, Fall, RUNS, RUN_MM, Rub, Soil, blowCut, blowShape, blowSpot, blowStrike, runFall, runShape, runSpot } from '../../sim/night/wear';
import type { Rig } from '../body/rig';

const WHOLE = [0, 0, 1, 1] as const;
const STEP = 600; // ticks an age is rounded to
const TICKS = 60;
const HEAD = 9; // Spots below this are on the head
const ease = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const QUAD_VERT = /* glsl */`uniform vec4 uRect; varying vec3 vP; varying vec3 vN; void main(){ vP = position; vN = normal; vec2 q = (uv - uRect.xy) / uRect.zw; gl_Position = vec4(q * 2. - 1., 0., 1.); }`;
const NOISE = /* glsl */`
float h3(vec3 p){ p = fract(p * .3183099 + vec3(.71, .113, .419)); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fb(vec3 x){ return vn(x) * .55 + vn(x * 2.13 + 5.2) * .3 + vn(x * 4.31 + 1.7) * .15; }`;
/** Up to eight blows on one spot. Distances are measured on the body, so a texture seam does not cut a bruise in half. */
const BLOW_FRAG = /* glsl */`precision highp float; varying vec3 vP; varying vec3 vN; uniform vec4 uAt[8]; uniform vec4 uAxis[8]; uniform vec4 uHow[8]; uniform vec3 uOut; uniform float uSeed; ${NOISE}
void main(){
  float red = 0., deep = 0.; float mott = fb(vP * 95. + uSeed), fine = vn(vP * 420. + uSeed), front = smoothstep(-.15, .3, dot(vN, uOut));
  for (int i = 0; i < 8; i++) {
    float R = uAt[i].w; if (R <= 0.) continue; vec3 d = vP - uAt[i].xyz; vec3 ax = uAxis[i].xyz; float L = uAxis[i].w, t = dot(d, ax); d -= ax * clamp(t, -L, L);
    float e = length(d) / R + (mott - .5) * .75; float body = 1. - smoothstep(.25, 1., e);
    float rim = L > .015 ? mix(1., smoothstep(.10, .62, e) * 1.25, uHow[i].z) : 1.; // a shin leaves two red lines with paler skin between, until the bruise fills in
    float speck = smoothstep(.62, .85, fine) * (1. - smoothstep(.2, .8, e)) * uHow[i].w; // pinpoint bleeding under the skin where it was hardest
    red = 1. - (1. - red) * (1. - clamp(uHow[i].x * body * rim * (.7 + .5 * mott) + speck * .35, 0., 1.)); deep = 1. - (1. - deep) * (1. - clamp(uHow[i].y * (1. - smoothstep(.1, .85, e)) * (.55 + .8 * mott), 0., 1.));
  }
  gl_FragColor = vec4(red * front, min(deep, 1.) * .7 * front, 0., 0.);
}`;
/** Everything that lies over a whole region: smeared blood, blood from the other man, canvas burn, a squeezed neck. */
const WASH_FRAG = /* glsl */`precision highp float; varying vec3 vP; varying vec3 vN; uniform float uSoil[8]; uniform float uWet[8]; uniform float uRub[5]; uniform float uSoak[4]; uniform vec4 uMarks; uniform vec4 uFace; uniform vec4 uKnee; uniform vec4 uElbow; uniform float uSeed; uniform float uBlood; ${NOISE}
float cover(float a, float n){ n = (n - .5) * 2.3 + .5; return a <= .004 ? 0. : smoothstep(1.02 - .52 * a, 1.42 - .42 * a, n) * (.30 + .30 * a); } // rubbed on it is a thin, broken film: even a soaked man is more skin than blood
void main(){
  float y = vP.y, x = abs(vP.x), head = smoothstep(uMarks.x - .01, uMarks.x + .01, y), hip = uMarks.y, sh = uMarks.z, z0 = uMarks.w;
  vec3 q = vP + uSeed; float drag = fb(q * vec3(26., 7., 26.)), blot = fb(q * 21.), streak = fb(q * vec3(110., 9., 60.)), n = mix(blot, drag, .5) * .72 + streak * .28;
  float torso = (1. - head) * smoothstep(sh + .05, sh - .01, x), front = smoothstep(-.1, .35, vN.z) * step(z0 - .02, vP.z), back = smoothstep(.1, -.3, vN.z);
  float face = head * smoothstep(.0, .4, vN.z) * exp(-pow(length((vP - uFace.xyz) * vec3(1., .8, .6)) / .062, 2.));
  float chest = torso * front * smoothstep(hip - .05, hip + .12, y), spine = torso * back * smoothstep(hip - .05, hip + .1, y), arms = (1. - head) * smoothstep(sh - .02, sh + .05, x) * step(hip - .35, y), legs = step(y, hip) * (1. - arms);
  float t = 0., w = 0.; float a;
  a = cover(uSoil[2], n) * face; t = max(t, a); w = max(w, a * uWet[2]);
  a = cover(uSoil[3] * (.45 + .55 * smoothstep(hip, uMarks.x, y)), n) * chest; t = max(t, a); w = max(w, a * uWet[3]);
  a = cover(max(uSoil[4], uSoak[1]), n) * spine; t = max(t, a); w = max(w, a * uWet[4]);
  a = cover(uSoil[5] * .85, n) * arms; t = max(t, a); w = max(w, a * uWet[5]);
  a = cover(uSoil[7] * .8, n) * legs; t = max(t, a); w = max(w, a * uWet[7]);
  vec3 kn = vec3(x, y, vP.z) - uKnee.xyz, el = vec3(x, y, vP.z) - uElbow.xyz; float knee = exp(-dot(kn, kn) / .0022) * smoothstep(-.1, .4, vN.z), elbow = exp(-dot(el, el) / .0016);
  a = cover(max(uSoak[2], uSoak[3]), n) * knee; t = max(t, a);
  float graze = smoothstep(.45, .75, fb(q * vec3(60., 160., 60.))); // canvas takes skin off in short parallel lines
  float red = uRub[0] * knee * (.45 + .7 * graze) + uRub[1] * elbow * (.45 + .7 * graze) + uRub[2] * spine * .55 * smoothstep(.35, .65, blot) * (.5 + .7 * graze) + uRub[3] * head * smoothstep(uFace.y + .06, uFace.y + .09, y) * front * .5 * graze;
  red += uRub[4] * smoothstep(.055, .02, abs(y - uMarks.x + .02)) * (1. - smoothstep(sh * .55, sh * .75, x)) * (.5 + .5 * blot);
  gl_FragColor = vec4(clamp(red, 0., .85), 0., clamp(t, 0., 1.) * uBlood, w * step(.001, t));
}`;
const LINE_VERT = /* glsl */`attribute vec4 aLine; attribute vec3 aHow; uniform vec4 uRect; varying vec4 vL; varying vec3 vH; void main(){ vL = aLine; vH = aHow; vec2 q = (position.xy - uRect.xy) / uRect.zw; gl_Position = vec4(q * 2. - 1., 0., 1.); }`;
/** aLine: across -1..1, millimetres along, whole length, 1 = a cut. aHow: thickness, wetness, shape. */
const LINE_FRAG = /* glsl */`precision highp float; varying vec4 vL; varying vec3 vH; uniform float uBlood; ${NOISE}
void main(){
  float a = abs(vL.x), s = vL.y, L = vL.z;
  if (vL.w > .5) { float u = s / L * 2. - 1., wide = pow(1. - u * u, .7) * (.6 + .8 * vn(vec3(s * .9, vH.z * 91., 3.))), k = (vL.x + .30 * (vn(vec3(s * .45, vH.z * 37., 9.)) - .5) * 2.) / max(.02, wide), q = abs(k), open = 1. - smoothstep(.20, .34, q), lip = 1. - smoothstep(.3, 1., q); gl_FragColor = vec4(lip * lip * .8, open * vH.x + lip * .22 * (1. - open), max(open * .8, lip * lip * .35) * uBlood, vH.y * max(open, lip)); return; } // a torn line with raw edges, not a drawn shape
  float n = vn(vec3(s * .33, vH.z * 57., 1.)), m = vn(vec3(s * 1.4, vH.z * 23., 7.)), bulb = exp(-pow((s - L + 1.6) / 1.7, 2.)), wide = (.38 + .42 * n + .16 * m + .32 * bulb * vH.y) * smoothstep(L + .4, L - 1.2, s) * (1. - .28 * s / 120.), k = a / max(.02, wide);
  float t = (1. - smoothstep(.62, 1., k)) * mix(.62 + .3 * smoothstep(.35, .85, k), .8, vH.y) * vH.x; // drying blood is darkest at its edges
  gl_FragColor = vec4(0., 0., t * uBlood, vH.y * step(.001, t));
}`;

/** The skin as triangles that know their neighbours, for finding the way down over a face. */
export class SkinMap {
  readonly pos: Float32Array; readonly nor: Float32Array; readonly uv: Float32Array; /** how much of the sheet a millimetre of the face takes */ readonly per: number; private readonly headV: Int32Array; private readonly tris: number[][] = [];
  constructor(geo: THREE.BufferGeometry, rig: Rig) {
    this.pos = geo.attributes.position.array as Float32Array; this.nor = geo.attributes.normal.array as Float32Array; const u = geo.attributes.uv, n = u.count; this.uv = new Float32Array(n * 2); for (let i = 0; i < n; i++) { this.uv[i * 2] = u.getX(i); this.uv[i * 2 + 1] = u.getY(i); }
    const neck = rig.rest[rig.id.neck * 3 + 1] - 0.05, h: number[] = [];
    for (let i = 0; i < n; i++) { if (this.pos[i * 3 + 1] > neck) h.push(i); } this.headV = Int32Array.from(h);
    const ix = geo.index!.array, inHead = new Uint8Array(n); for (const i of h) inHead[i] = 1; for (const i of h) this.tris[i] = [];
    for (let t = 0; t < ix.length; t += 3) if (inHead[ix[t]] && inHead[ix[t + 1]] && inHead[ix[t + 2]]) for (let c = 0; c < 3; c++) this.tris[ix[t + c]].push(ix[t], ix[t + 1], ix[t + 2]);
    const eye = rig.body.eye.L.c, P = this.pos, U = this.uv, len: number[] = []; for (let t = 0; t < ix.length; t += 3) { const a = ix[t], b = ix[t + 1]; if (P[a * 3 + 2] < eye[2] - 0.03 || Math.abs(P[a * 3 + 1] - eye[1] + 0.03) > 0.08) continue; const m = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]); if (m > 5e-4) len.push(Math.hypot(U[a * 2] - U[b * 2], U[a * 2 + 1] - U[b * 2 + 1]) / m / 1000); } len.sort((a, b) => a - b); this.per = len[len.length >> 1] ?? 1 / 950;
  }
  private readonly hit = { x: 0, y: 0, z: 0, u: 0, v: 0, nx: 0, ny: 0, nz: 0 };
  /** Nearest place on the outer skin of the head. `out` is the way his face looks: the inside of the mouth and lids is never chosen. */
  private snap(x: number, y: number, z: number): typeof this.hit {
    const P = this.pos, N = this.nor, H = this.hit; let best = 1e9, at = -1; for (const i of this.headV) { const a = P[i * 3] - x, b = P[i * 3 + 1] - y, c = P[i * 3 + 2] - z, d = a * a + b * b + c * c + (N[i * 3 + 2] < -0.2 && z > 0.08 ? 1e-3 : 0); if (d < best) { best = d; at = i; } }
    let near = 1e9; const T = this.tris[at]; H.x = P[at * 3]; H.y = P[at * 3 + 1]; H.z = P[at * 3 + 2]; H.u = this.uv[at * 2]; H.v = this.uv[at * 2 + 1]; H.nx = N[at * 3]; H.ny = N[at * 3 + 1]; H.nz = N[at * 3 + 2];
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, e1x = P[b] - P[a], e1y = P[b + 1] - P[a + 1], e1z = P[b + 2] - P[a + 2], e2x = P[c] - P[a], e2y = P[c + 1] - P[a + 1], e2z = P[c + 2] - P[a + 2], px = x - P[a], py = y - P[a + 1], pz = z - P[a + 2];
      const d11 = e1x * e1x + e1y * e1y + e1z * e1z, d12 = e1x * e2x + e1y * e2y + e1z * e2z, d22 = e2x * e2x + e2y * e2y + e2z * e2z, dp1 = px * e1x + py * e1y + pz * e1z, dp2 = px * e2x + py * e2y + pz * e2z, D = d11 * d22 - d12 * d12; if (D < 1e-18) continue;
      let v = (d22 * dp1 - d12 * dp2) / D, w = (d11 * dp2 - d12 * dp1) / D; v = Math.max(0, v); w = Math.max(0, w); const q = v + w; if (q > 1) { v /= q; w /= q; } const u = 1 - v - w, X = P[a] * u + P[b] * v + P[c] * w, Y = P[a + 1] * u + P[b + 1] * v + P[c + 1] * w, Z = P[a + 2] * u + P[b + 2] * v + P[c + 2] * w, d = (X - x) ** 2 + (Y - y) ** 2 + (Z - z) ** 2;
      if (d < near) { near = d; const i = T[t], j = T[t + 1], k = T[t + 2]; H.x = X; H.y = Y; H.z = Z; H.u = this.uv[i * 2] * u + this.uv[j * 2] * v + this.uv[k * 2] * w; H.v = this.uv[i * 2 + 1] * u + this.uv[j * 2 + 1] * v + this.uv[k * 2 + 1] * w; H.nx = N[a] * u + N[b] * v + N[c] * w; H.ny = N[a + 1] * u + N[b + 1] * v + N[c + 1] * w; H.nz = N[a + 2] * u + N[b + 2] * v + N[c + 2] * w; }
    } return H;
  }
  /** Follows the skin from a point: u, v, millimetres along, per step of `step` metres. `wander` 0..1023 makes each trail its own. */
  walk(p: readonly number[], g: readonly number[], length: number, step: number, wander: number): Float32Array {
    const n = Math.max(2, Math.ceil(length / step)), out = new Float32Array(n * 3); let h = this.snap(p[0] + ((wander & 31) / 31 - 0.5) * 0.009, p[1], p[2]), s = 0, vx = 0, vy = 0, vz = 0; const ph = wander * 0.37;
    for (let i = 0; i < n; i++) {
      out[i * 3] = h.u; out[i * 3 + 1] = h.v; out[i * 3 + 2] = s * 1000; const l = Math.hypot(h.nx, h.ny, h.nz) || 1, nx = h.nx / l, ny = h.ny / l, nz = h.nz / l;
      // down the slope of the skin, with a little sideways drift and some memory of where it was going
      const w = 0.22 * Math.sin(i * 0.55 + ph) + 0.12 * Math.sin(i * 1.37 + ph * 2.3); let dx = g[0] + w * (Math.abs(g[1]) > 0.5 ? 1 : 0), dy = g[1] + w * (Math.abs(g[1]) > 0.5 ? 0 : 1), dz = g[2]; const d = dx * nx + dy * ny + dz * nz; dx -= nx * d; dy -= ny * d; dz -= nz * d; const q = Math.hypot(dx, dy, dz);
      if (q < 0.12) { dx = g[0]; dy = g[1]; dz = g[2]; } else { dx /= q; dy /= q; dz /= q; } vx = vx * 0.35 + dx * 0.65; vy = vy * 0.35 + dy * 0.65; vz = vz * 0.35 + dz * 0.65; const x0 = h.x, y0 = h.y, z0 = h.z; h = this.snap(x0 + vx * step, y0 + vy * step, z0 + vz * step);
      const moved = Math.hypot(h.x - x0, h.y - y0, h.z - z0); if (moved < step * 0.15) h = this.snap(x0 + g[0] * step * 3 + nx * 0.004, y0 + g[1] * step * 3 + ny * 0.004, z0 + g[2] * step * 3 + nz * 0.004); // over a lid or the edge of a lip it drops to what is below
      s += step;
    } return out;
  }
}

const WAY: Record<Fall, readonly number[]> = { [Fall.Down]: [0, -1, 0.05], [Fall.Back]: [0, 0.12, -1], [Fall.Front]: [0, -0.35, 1], [Fall.Left]: [0.9, -0.1, -0.45], [Fall.Right]: [-0.9, -0.1, -0.45] };
const TRAIL_STEP = 0.0025;
const v4s = (n: number): THREE.Vector4[] => Array.from({ length: n }, () => new THREE.Vector4());
/** Metres: how big a mark this weapon leaves, across and along. */
const PRINT: Record<number, readonly [number, number]> = { [Weapon.Fist]: [0.03, 0], [Weapon.Elbow]: [0.021, 0.006], [Weapon.Forearm]: [0.026, 0.02], [Weapon.Shin]: [0.034, 0.062], [Weapon.Foot]: [0.046, 0.03], [Weapon.Heel]: [0.034, 0], [Weapon.Knee]: [0.042, 0.01] };

/** Shared by every paint in one page; the programs are compiled once. */
let kit: { blow: THREE.ShaderMaterial; wash: THREE.ShaderMaterial; line: THREE.ShaderMaterial; cam: THREE.Camera } | null = null;
function tools(): NonNullable<typeof kit> {
  if (kit) return kit; const rect = { value: new THREE.Vector4() }, blood = { value: 1 }, flat = { depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false } as const;
  // Over each other the way marks on skin add up: never past full.
  const blow = new THREE.ShaderMaterial({ ...flat, uniforms: { uRect: rect, uAt: { value: v4s(8) }, uAxis: { value: v4s(8) }, uHow: { value: v4s(8) }, uOut: { value: new THREE.Vector3() }, uSeed: { value: 0 } }, vertexShader: QUAD_VERT, fragmentShader: BLOW_FRAG, blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor });
  const wash = new THREE.ShaderMaterial({ ...flat, uniforms: { uRect: rect, uBlood: blood, uSoil: { value: new Array(8).fill(0) }, uWet: { value: new Array(8).fill(0) }, uRub: { value: new Array(5).fill(0) }, uSoak: { value: new Array(4).fill(0) }, uMarks: { value: new THREE.Vector4() }, uFace: { value: new THREE.Vector4() }, uKnee: { value: new THREE.Vector4() }, uElbow: { value: new THREE.Vector4() }, uSeed: { value: 0 } }, vertexShader: QUAD_VERT, fragmentShader: WASH_FRAG, blending: THREE.NoBlending });
  const line = new THREE.ShaderMaterial({ ...flat, uniforms: { uRect: rect, uBlood: blood }, vertexShader: LINE_VERT, fragmentShader: LINE_FRAG, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  return (kit = { blow, wash, line, cam: new THREE.Camera() });
}

export class SkinPaint {
  readonly face: THREE.WebGLRenderTarget; readonly body: THREE.WebGLRenderTarget; private readonly map: SkinMap;
  /** what is drawn on his head, and on the rest */ private readonly scenes = [new THREE.Scene(), new THREE.Scene()]; private readonly spots: (THREE.Mesh | null)[] = []; private readonly wash: THREE.Mesh[]; private readonly lines: THREE.Mesh; private readonly L = { p: new Float32Array(0), a: new Float32Array(0), h: new Float32Array(0) };
  private readonly level = { bruise: new Float64Array(Spot.COUNT), cut: new Float64Array(Spot.COUNT), soak: [0, 0, 0, 0, 0], bleed: 0 }; private readonly stains = { soil: new Int32Array(Soil.COUNT), soilTick: new Int32Array(Soil.COUNT), rub: new Int32Array(Rub.COUNT), runMm: new Int32Array(RUNS), runFed: new Int32Array(RUNS) };
  private readonly trails = new Map<number, Float32Array>(); private key = ''; private dirty = true; /** 0..1, the player's own choice. */ blood = 1;
  constructor(head: THREE.BufferGeometry, /** first the big one */ rest: readonly THREE.BufferGeometry[], private readonly rig: Rig, private readonly id: number, scale: number) {
    this.map = new SkinMap(head, rig); const t = (w: number): THREE.WebGLRenderTarget => { const r = new THREE.WebGLRenderTarget(w, w, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 }); r.texture.colorSpace = THREE.NoColorSpace; return r; };
    this.face = t(Math.round(1536 * scale)); this.body = t(Math.round(1024 * scale)); const T = tools();
    const add = (on: 0 | 1, g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; this.scenes[on].add(o); return o; };
    this.wash = [add(0, this.flat(head, head.index!), T.wash), ...rest.map((g) => add(1, this.flat(g, g.index!), T.wash))]; for (const w of this.wash) w.renderOrder = 0;
    for (let s = 0; s < Spot.COUNT; s++) { const face = s < HEAD, g = face ? head : rest[0], o = add(face ? 0 : 1, this.flat(g, this.around(g, rig.body.spots[s].p, face ? 0.075 : 0.17)), T.blow); o.renderOrder = 1; o.visible = false; this.spots.push(o); }
    const none = new THREE.BufferGeometry(); none.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); none.setAttribute('aLine', new THREE.BufferAttribute(new Float32Array(12), 4)); none.setAttribute('aHow', new THREE.BufferAttribute(new Float32Array(9), 3)); this.lines = add(0, none, T.line); this.lines.renderOrder = 2;
  }
  private flat(geo: THREE.BufferGeometry, index: THREE.BufferAttribute): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', geo.attributes.position); g.setAttribute('normal', geo.attributes.normal); g.setAttribute('uv', geo.attributes.uv); g.setIndex(index); return g; }
  private around(geo: THREE.BufferGeometry, p: readonly number[], r: number): THREE.BufferAttribute { const ix = geo.index!.array, P = geo.attributes.position.array, o: number[] = [], near = (i: number): boolean => (P[i * 3] - p[0]) ** 2 + (P[i * 3 + 1] - p[1]) ** 2 + (P[i * 3 + 2] - p[2]) ** 2 < r * r; for (let t = 0; t < ix.length; t += 3) if (near(ix[t]) || near(ix[t + 1]) || near(ix[t + 2])) o.push(ix[t], ix[t + 1], ix[t + 2]); return new THREE.BufferAttribute(new Uint16Array(o), 1); }
  dispose(): void { this.face.dispose(); this.body.dispose(); for (const o of [...this.wash, this.lines, ...this.spots]) o?.geometry.dispose(); }
  /** After the graphics context was replaced, or a rematch: paint again whatever the key says. */
  reset(): void { this.key = ''; }

  /** Notes what has to be shown. Cheap when nothing changed. `soak`: blood picked up from the canvas (Night). */
  update(f: FighterState, tick: number, w: Body | null, soak: readonly number[] | null): void {
    const T = Math.floor(tick / STEP), L = this.level, S = this.stains; let k = `${T}.${this.blood}.${Math.round(f.body.bleed * 8)}`;
    // Everything is rounded first, and painted from the rounded values: what is on the skin then depends on the moment alone, not on when it was last painted.
    for (let i = 0; i < Spot.COUNT; i++) { L.bruise[i] = Math.round(f.bruises[i] * 24) / 24; L.cut[i] = Math.round(f.cuts[i] * 24) / 24; k += `,${L.bruise[i] * 24}.${L.cut[i] * 24}`; } L.bleed = Math.round(f.body.bleed * 8) / 8; for (let i = 0; i < L.soak.length; i++) { L.soak[i] = Math.round((soak?.[i] ?? 0) * 12) / 12; k += `;${L.soak[i]}`; }
    if (w) { for (let i = 0; i < Soil.COUNT; i++) { S.soil[i] = (w.soil[i] >> 4) << 4; S.soilTick[i] = Math.floor(w.soilTick[i] / STEP) * STEP; k += `/${S.soil[i]}.${S.soilTick[i]}`; } for (let i = 0; i < Rub.COUNT; i++) { S.rub[i] = (w.rub[i] >> 5) << 5; k += `/${S.rub[i]}`; } for (let i = 0; i < RUNS; i++) { S.runMm[i] = w.runMm[i] ? Math.max(2, (w.runMm[i] >> 2) << 2) : 0; S.runFed[i] = Math.floor(w.runFed[i] / STEP) * STEP; k += `/${S.runMm[i] && w.run[i]}.${S.runMm[i]}.${S.runFed[i]}`; } for (let i = 0; i < BLOWS; i++) k += `/${w.blow[i]}.${w.blowForce[i]}`; }
    if (k === this.key) return; this.key = k; this.dirty = true; this.compose(L, (T + 1) * STEP, w, L.soak);
  }
  private fresh = true;
  /** Called while the main picture is being drawn (Mesh.onBeforeRender); three.js allows that and puts its own state back. */
  draw(gl: THREE.WebGLRenderer): void {
    if (!this.dirty) return; this.dirty = false; const T = tools(), was = gl.getRenderTarget(), auto = gl.autoClear, shadows = gl.shadowMap.autoUpdate, xr = gl.xr.enabled, clear = gl.getClearAlpha(); gl.setClearAlpha(0); gl.shadowMap.autoUpdate = false; gl.xr.enabled = false; gl.autoClear = true;
    T.blow.uniforms.uSeed.value = T.wash.uniforms.uSeed.value = this.id * 3.7 + 1; T.line.uniforms.uBlood.value = this.blood;
    const spot = this.spots[0]!, shown = [spot.visible, this.lines.visible]; if (this.fresh) spot.visible = this.lines.visible = true; // the first picture draws one of each, so that no shader is made when the first punch lands
    (T.wash.uniforms.uRect.value as THREE.Vector4).set(...WHOLE); for (const [target, scene] of [[this.body, this.scenes[1]], [this.face, this.scenes[0]]] as const) { gl.setRenderTarget(target); gl.render(scene, T.cam); }
    if (this.fresh) { this.fresh = false; [spot.visible, this.lines.visible] = shown; } gl.setRenderTarget(was); gl.setClearAlpha(clear); gl.autoClear = auto; gl.shadowMap.autoUpdate = shadows; gl.xr.enabled = xr;
  }

  private compose(f: SkinPaint['level'], now: number, w: Body | null, soak: readonly number[]): void {
    const rig = this.rig, S = rig.body.spots, P = (n: string): number[] => { const i = rig.id[n] * 3; return [rig.rest[i], rig.rest[i + 1], rig.rest[i + 2]]; };
    // ---- bruises: how bad a spot is comes from the state, which blows made it and when from the record
    for (let s = 0; s < Spot.COUNT; s++) {
      const o = this.spots[s]!, B = f.bruise[s]; o.visible = B > 0.02; if (!o.visible) continue; const at = v4s(8), ax = v4s(8), how = v4s(8), n = S[s].n, dn = new THREE.Vector3(0, -1, 0), nn = new THREE.Vector3(n[0], n[1], n[2]); dn.addScaledVector(nn, -dn.dot(nn)).normalize(); const sd = new THREE.Vector3().crossVectors(dn, nn);
      const mine: number[] = []; if (w) for (let k = 0; k < BLOWS; k++) if (w.blow[k] && blowSpot(w.blow[k]) === s) mine.push(k); mine.sort((a, b) => w!.blowForce[b] - w!.blowForce[a] || a - b); let sum = 0; for (const k of mine.slice(0, 8)) sum += w!.blowForce[k];
      const put = (j: number, share: number, strike: number, shape: number, age: number, force: number): void => {
        const wp = STRIKES[strike]?.weapon ?? Weapon.Fist, [r0, l0] = PRINT[wp], limb = s >= Spot.LeftThigh, head = s < HEAD, r = r0 * (0.85 + 0.4 * Math.min(1.3, force)) * (head ? 1.0 : 1.35), a = ((shape & 31) / 31 - 0.5) * (head ? 0.02 : 0.055), b = (((shape >> 5) & 31) / 31 - 0.5) * (head ? 0.016 : limb ? 0.09 : 0.06), an = (((shape * 7) & 63) / 63 - 0.5) * 0.7;
        at[j].set(S[s].p[0] + sd.x * a + dn.x * b, S[s].p[1] + sd.y * a + dn.y * b, S[s].p[2] + sd.z * a + dn.z * b, r); ax[j].set(sd.x * Math.cos(an) + dn.x * Math.sin(an), sd.y * Math.cos(an) + dn.y * Math.sin(an), sd.z * Math.cos(an) + dn.z * Math.sin(an), l0 * (head ? 0.4 : 1));
        const v = 1 - Math.pow(1 - Math.min(0.985, Math.pow(B, 0.55) * 1.22), share * 1.9), sec = age / TICKS, fresh = 1 - 0.6 * ease(20, 330, sec), old = ease(25, 260, sec); // red at once; the colour sinks in over the following minutes
        how[j].set(v * fresh, v * (0.22 + 0.78 * old) * (0.5 + 0.5 * B), 1 - ease(40, 240, sec), Math.min(1, force) * v);
      };
      if (mine.length) mine.slice(0, 8).forEach((k, j) => put(j, w!.blowForce[k] / sum, blowStrike(w!.blow[k]), blowShape(w!.blow[k]), Math.max(0, now - w!.blowTick[k]), w!.blowForce[k] / 100)); else put(0, 1, 1, (s * 211 + this.id * 97) & 1023, 90 * TICKS, B);
      o.onBeforeRender = (): void => { const u = tools().blow.uniforms; u.uAt.value = at; u.uAxis.value = ax; u.uHow.value = how; (u.uOut.value as THREE.Vector3).copy(nn); tools().blow.uniformsNeedUpdate = true; };
    }
    // ---- washes
    const soil = new Array(8).fill(0), wet = new Array(8).fill(0), rub = new Array(5).fill(0); if (w) { for (let k = 0; k < Soil.COUNT; k++) { soil[k] = this.stains.soil[k] / FULL; wet[k] = 1 - ease(15, 110, (now - this.stains.soilTick[k]) / TICKS); } for (let k = 0; k < Rub.COUNT; k++) rub[k] = this.stains.rub[k] / FULL; }
    const neck = P('neck'), hips = P('hips'), arm = P('uarmL'), chest = P('chest'), nose = S[Spot.Nose].p, kn = P('shinL'), el = P('farmL'), so = [soak[0], soak[1], soak[3], soak[4]], blood = this.blood;
    for (const o of this.wash) o.onBeforeRender = (): void => { const m = tools().wash, u = m.uniforms; u.uSoil.value = soil; u.uWet.value = wet; u.uRub.value = rub; u.uSoak.value = so; u.uBlood.value = blood; (u.uMarks.value as THREE.Vector4).set(neck[1] + 0.055, hips[1] + 0.06, arm[0], chest[2]); (u.uFace.value as THREE.Vector4).set(nose[0], nose[1] - 0.012, nose[2] - 0.02, 0); (u.uKnee.value as THREE.Vector4).set(Math.abs(kn[0]), kn[1] - 0.01, kn[2] + 0.05, 0); (u.uElbow.value as THREE.Vector4).set(Math.abs(el[0]), el[1], el[2] - 0.03, 0); m.uniformsNeedUpdate = true; };
    this.threads(f, now, w);
  }

  /** Cuts and trails of blood as ribbons laid on the unwrapped skin. */
  private threads(f: SkinPaint['level'], now: number, w: Body | null): void {
    const p: number[] = [], a: number[] = [], h: number[] = [], S = this.rig.body.spots, per = this.map.per;
    const ribbon = (path: Float32Array, mm: number, half: number, cut: number, thick: number, wet: number, shape: number): void => {
      const n = path.length / 3, W = half * per; for (let i = 0; i + 1 < n; i++) {
        const s0 = path[i * 3 + 2], s1 = path[i * 3 + 5]; if (s0 > mm + 1) break; const x0 = path[i * 3], y0 = path[i * 3 + 1], x1 = path[i * 3 + 3], y1 = path[i * 3 + 4], dx = x1 - x0, dy = y1 - y0; if (dx * dx + dy * dy > 0.0025) continue; // the trail crossed onto another piece of the atlas
        const at = (j: number): [number, number] => { const u = Math.max(0, j - 1), v = Math.min(n - 1, j + 1), tx = path[v * 3] - path[u * 3], ty = path[v * 3 + 1] - path[u * 3 + 1], l = Math.hypot(tx, ty) || 1; return l > 0.08 ? [0, 0] : [-ty / l, tx / l]; }, [nx0, ny0] = at(i), [nx1, ny1] = at(i + 1);
        const v = (x: number, y: number, side: number, s: number): void => { p.push(x, y, 0); a.push(side, s, mm, cut); h.push(thick, wet, shape); }, A = (): void => v(x0 + nx0 * W, y0 + ny0 * W, 1, s0), B = (): void => v(x0 - nx0 * W, y0 - ny0 * W, -1, s0), C = (): void => v(x1 + nx1 * W, y1 + ny1 * W, 1, s1), D = (): void => v(x1 - nx1 * W, y1 - ny1 * W, -1, s1); A(); B(); C(); C(); B(); D();
      }
    };
    if (w) { const live = new Set<number>(); for (let k = 0; k < RUNS; k++) { const mm = this.stains.runMm[k]; if (!mm) continue; const r = w.run[k], id = r * 1; live.add(id); let path = this.trails.get(id); if (!path) { const q = S[runSpot(r)].p, sh = runShape(r); path = this.map.walk(runSpot(r) === Spot.Nose ? this.nostril(sh) : q, WAY[runFall(r)], RUN_MM / 1000, TRAIL_STEP, sh); this.trails.set(id, path); } ribbon(path, mm, 1.5 + 1.3 * ((runShape(r) >> 4) & 7) / 7, 0, 0.95, 1 - ease(12, 80, (now - this.stains.runFed[k]) / TICKS), runShape(r) / 1023); } for (const id of this.trails.keys()) if (!live.has(id)) this.trails.delete(id); }
    for (let s = 0; s < HEAD; s++) {
      const c = f.cut[s]; if (c < 0.03 || s === Spot.Nose) continue; let shape = (s * 367 + this.id * 59) & 1023; if (w) for (let k = 0; k < BLOWS; k++) if (w.blow[k] && blowCut(w.blow[k]) && blowSpot(w.blow[k]) === s) { shape = blowShape(w.blow[k]); break; }
      // skin splits over the bone beneath it: along the brow, along the cheekbone, down through a lip
      const L = (5 + 19 * c) / 1000, sg = Math.sign(S[s].p[0]) || 1, tilt = ((shape & 63) / 63 - 0.5) * 0.7, g = s === Spot.Mouth ? [0.15, -1, 0] : [1, (s === Spot.LeftCheek || s === Spot.RightCheek ? 0.45 : -0.2) * sg + tilt, 0], o = S[s].p, up = s === Spot.LeftEye || s === Spot.RightEye ? 0.006 : 0; ribbon(this.map.walk([o[0] - g[0] * L * 0.5, o[1] - g[1] * L * 0.5 + up, o[2]], g, L, 0.0012, 512), L * 1000, 1.5 + 2.2 * c, 1, 0.82 + 0.18 * Math.min(1, c * 1.4), 0.35 + 0.65 * Math.min(1, f.bleed * 2), shape / 1023);
    }
    const g = this.lines.geometry, n = p.length / 3; this.lines.visible = n > 0; if (!n) return;
    if (this.L.p.length < p.length) { const cap = Math.ceil(n * 1.5); this.L.p = new Float32Array(cap * 3); this.L.a = new Float32Array(cap * 4); this.L.h = new Float32Array(cap * 3); g.dispose(); const G = (this.lines.geometry = new THREE.BufferGeometry()); G.setAttribute('position', new THREE.BufferAttribute(this.L.p, 3)); G.setAttribute('aLine', new THREE.BufferAttribute(this.L.a, 4)); G.setAttribute('aHow', new THREE.BufferAttribute(this.L.h, 3)); }
    this.L.p.set(p); this.L.a.set(a); this.L.h.set(h); const G = this.lines.geometry; for (const q of ['position', 'aLine', 'aHow']) G.attributes[q].needsUpdate = true; G.setDrawRange(0, n);
  }
  private nostril(shape: number): number[] { const n = this.rig.body.spots[Spot.Nose].p; return [n[0] + (shape & 1 ? 0.0075 : -0.0075), n[1] - 0.019, n[2] - 0.006]; }
}
