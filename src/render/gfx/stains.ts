/**
 * What the night leaves on the canvas, painted by the graphics card from the marks in `Night`, and the soft shade under
 * bodies.
 *
 * Each mark is one small square, drawn into a map of the whole floor. Marks are combined by taking the larger value in
 * every channel, so the order in which they were painted cannot matter: a player who came back and repaints the whole
 * night has the same canvas, pixel for pixel, as one who never left. Channels: R how much blood, G when it fell (later is
 * larger), B sweat, A how far the cloth is pulled up into creases.
 */
import * as THREE from 'three';
import { MAX_MARKS, Mark, type Night } from '../../sim/night';
import type { CapsuleSet } from '../anim/solver';

/** Metres across the map: the whole cage and a little more. */
export const FLOOR_SPAN = 10.2;
/** Ticks for one step of the "when" channel: 255 of them are 25 minutes. */
export const WHEN = 360;
/** The map is brought up to date this often, on the fight's clock and not on this machine's. */
const EVERY = 4;

const quad = (): THREE.InstancedBufferGeometry => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g; };
const attribute = (g: THREE.InstancedBufferGeometry, name: string, n: number, size: number): Float32Array => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a.array as Float32Array; };

const MARKS_FRAG = /* glsl */`
varying vec2 vQ; varying vec4 vK; varying float vWhen; varying vec2 vSize;
float h1(float n){ return fract(sin(n * 127.1 + 3.7) * 43758.5453); } float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h2(i), h2(i + vec2(1., 0.)), f.x), mix(h2(i + vec2(0., 1.)), h2(i + 1.), f.x), f.y); }
void main(){
  vec2 q = vQ; float s = vK.z * 97., k = vK.w, a = vK.y, blood = 0., sweat = 0., crease = 0.;
  if (k < 1.5) { // a drop: nearly round, with a rough edge where the weave drew it out
    float t = atan(q.y, q.x), r = length(q) * (1. + .16 * sin(t * 3. + s) + .10 * sin(t * 7. + s * 2.3)); blood = a * smoothstep(1., .72, r) * (.82 + .18 * smoothstep(.2, .8, r));
  } else if (k < 2.5) { // a fan of specks that opens along its way
    float along = q.y * .5 + .5; for (int L = 0; L < 2; L++) { vec2 n = L == 0 ? vec2(9., 15.) : vec2(17., 29.), p = (q * .5 + .5) * n, c = floor(p); for (int i = -1; i <= 1; i++) { vec2 e = c + vec2(0., float(i)); vec3 r = vec3(h2(e + s), h2(e * 1.7 + s + 9.), h2(e * 2.3 + s + 31.)); vec2 o = e + .25 + .5 * r.xy, d = (p - o) / n * vSize; float mid = (o.x / n.x * 2. - 1.) / mix(.35, 1., o.y / n.y); if (r.z > .62 * exp(-mid * mid * 2.2) * smoothstep(0., .15, along) * (L == 0 ? .8 : 1.)) continue; float R = (L == 0 ? .0085 : .0048) * (.5 + r.x); blood = max(blood, a * smoothstep(R, R * .55, length(d * vec2(1., .55)))); } }
  } else if (k < 3.5) { // a pool: lobes that ran together
    float n = vn(q * 2.1 + s) * .55 + vn(q * 5.3 + s * 1.3) * .22, r = length(q) * (.72 + n * .75); blood = a * smoothstep(1., .86, r); blood = max(blood, .75 * a * smoothstep(1.08, .9, r));
  } else if (k < 4.5) { // dragged: streaks that thin out along the way, soaked cloth left behind
    float t = q.y * .5 + .5, n = vn(vec2(q.x * vSize.x * 55. + s, q.y * vSize.y * 3. + s)), m = vn(vec2(q.x * vSize.x * 140. + s * 3., q.y * vSize.y * 7.)), e = smoothstep(1., .55, abs(q.x + (vn(vec2(q.y * 2.5, s)) - .5) * .5)) * smoothstep(1., .82, abs(q.y)); blood = a * e * (.16 + .84 * smoothstep(.32, .78, n * .65 + m * .35)) * mix(1., .45, t);
  } else if (k < 5.5) { // the sole of a bare foot: heel, outer edge, ball, five toes
    vec2 p = vec2(q.x * (h1(s) > .5 ? 1. : -1.), q.y); float d = min(length((p - vec2(-.05, -.68)) / vec2(.52, .30)), length((p - vec2(.02, .22)) / vec2(.80, .27))); d = min(d, length((p - vec2(-.38, -.22)) / vec2(.30, .55))); for (int i = 0; i < 5; i++) { float f = float(i); d = min(d, length((p - vec2(.62 - f * .33, .82 - f * f * .032)) / (i == 0 ? vec2(.24, .15) : vec2(.15, .10)))); }
    blood = a * smoothstep(1.05, .75, d) * (.45 + .55 * vn(p * vec2(5., 11.) + s));
  } else if (k < 6.5) { float n = vn(q * 2.3 + s) * .5 + vn(q * 6. + s) * .25; sweat = a * smoothstep(1., .35, length(q) * (.75 + n * .7)); }
  else { // folds that run out from where he landed
    float t = atan(q.y, q.x), r = length(q), n = vn(vec2(t * 1.2 + s, r * 2.)); crease = a * (.5 + .5 * sin(t * (5. + floor(h1(s) * 3.)) + n * 5. + r * 2.5)) * smoothstep(.12, .35, r) * smoothstep(1., .5, r); }
  if (blood + sweat + crease < .004) discard; gl_FragColor = vec4(blood, blood > .05 ? vWhen : 0., sweat, crease);
}`;

export class Stains {
  readonly target: THREE.WebGLRenderTarget; /** Channels as above. */ readonly map: THREE.Texture;
  private readonly scene = new THREE.Scene(); private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private readonly geo = quad(); private readonly mat: THREE.ShaderMaterial;
  private readonly place: Float32Array; private readonly misc: Float32Array; private readonly when: Float32Array; private readonly painted = new Uint8Array(MAX_MARKS); private generation = -1; private night: Night | null = null; private beat = -1; private shown = -1;
  constructor(size: number) {
    this.target = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 8 }); this.map = this.target.texture;
    this.place = attribute(this.geo, 'place', MAX_MARKS, 4); this.misc = attribute(this.geo, 'misc', MAX_MARKS, 4); this.when = attribute(this.geo, 'when', MAX_MARKS, 1);
    this.mat = new THREE.ShaderMaterial({
      name: 'floor-marks', side: THREE.DoubleSide, forceSinglePass: true, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `attribute vec4 place, misc; attribute float when; varying vec2 vQ; varying vec4 vK; varying float vWhen; varying vec2 vSize; void main(){ vQ = position.xy; vK = misc; vWhen = when; vSize = place.zw * 2.; float s = sin(misc.x), c = cos(misc.x); vec2 l = position.xy * place.zw, w = place.xy + vec2(l.x * c + l.y * s, -l.x * s + l.y * c); gl_Position = vec4(w.x / ${(FLOOR_SPAN / 2).toFixed(3)}, -w.y / ${(FLOOR_SPAN / 2).toFixed(3)}, 0., 1.); }`,
      fragmentShader: MARKS_FRAG,
    });
    const m = new THREE.Mesh(this.geo, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  private draw(gl: THREE.WebGLRenderer, wipe: boolean): void {
    const was = gl.getRenderTarget(), auto = gl.autoClear, col = new THREE.Color(), al = gl.getClearAlpha(); gl.getClearColor(col); gl.autoClear = false; gl.setRenderTarget(this.target); if (wipe) { gl.setClearColor(0, 0); gl.clear(true, false, false); }
    gl.render(this.scene, this.cam); gl.setRenderTarget(was); gl.autoClear = auto; gl.setClearColor(col, al);
  }
  /** Paints what has landed by `tick`. */
  update(gl: THREE.WebGLRenderer, night: Night, tick: number): void {
    const wipe = night !== this.night || night.generation !== this.generation || tick < this.shown - 30; /* the last: a replay, before the blood of the finish had fallen */ this.shown = tick; if (wipe) { this.night = night; this.generation = night.generation; this.painted.fill(0); this.beat = -1; }
    const b = Math.floor(tick / EVERY); if (b === this.beat && !wipe) return; this.beat = b; let n = 0; const P = this.place, K = this.misc;
    for (let i = 0; i < night.count; i++) {
      if (this.painted[i] === night.rev[i] || night.tick[i] > tick && this.painted[i] === 0) continue; this.painted[i] = night.rev[i]; const k = night.kind[i], half = k === Mark.Drip || k === Mark.Pool ? 1e-3 : 5e-4, o = n * 4;
      P[o] = night.x[i] * 1e-3; P[o + 1] = night.z[i] * 1e-3; P[o + 2] = night.width[i] * half; P[o + 3] = night.length[i] * half; K[o] = (night.angle[i] / 256) * Math.PI * 2; K[o + 1] = night.amount[i] / 255; K[o + 2] = (night.seed[i] + 0.5) / 256; K[o + 3] = k; this.when[n] = Math.min(1, (1 + night.tick[i] / WHEN) / 255); n++;
    }
    if (!n && !wipe) return; for (const a of ['place', 'misc', 'when']) (this.geo.attributes[a] as THREE.BufferAttribute).needsUpdate = true; this.geo.instanceCount = n; this.draw(gl, wipe);
  }
  /** One empty stroke, so that the shader exists before the first blood. */
  warm(gl: THREE.WebGLRenderer): void { this.geo.instanceCount = 1; this.draw(gl, true); this.generation = -1; }
  dispose(): void { this.target.dispose(); this.geo.dispose(); this.mat.dispose(); }
}

/** Metres across the square under the fighters that `Shade` covers. */
export const SHADE_SPAN = 6;
const LAMPS = [[0.62, 0.42], [-0.55, 0.5], [0.42, -0.66], [-0.5, -0.52]]; // where four more lamps of the ring throw a shadow, metres sideways per metre of height
const MOST = 72;
/** Shade that a single lamp's shadow map cannot give: dark where flesh meets canvas (R), and the faint, wide shadows of the other lamps in the ring (G). One draw call into a small map. */
export class Shade {
  readonly target: THREE.WebGLRenderTarget; readonly map: THREE.Texture; readonly centre = new THREE.Vector2(); private readonly scene = new THREE.Scene(); private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private readonly geo = quad(); private readonly mat: THREE.ShaderMaterial; private readonly seg: Float32Array; private readonly dim: Float32Array;
  /** Shadows of the other lamps too, or only contact. */ lamps = true;
  constructor() {
    this.target = new THREE.WebGLRenderTarget(320, 320, { depthBuffer: false }); this.map = this.target.texture; const N = MOST * (2 + LAMPS.length); this.seg = attribute(this.geo, 'seg', N, 4); this.dim = attribute(this.geo, 'dim', N, 4);
    this.mat = new THREE.ShaderMaterial({
      name: 'floor-shade', side: THREE.DoubleSide, forceSinglePass: true, depthTest: false, depthWrite: false, transparent: true, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcColorFactor, uniforms: { uC: { value: this.centre } },
      vertexShader: `attribute vec4 seg, dim; uniform vec2 uC; varying vec2 vP; varying vec4 vS, vD; void main(){ vec2 d = seg.zw - seg.xy; float l = length(d); d = l > 1e-4 ? d / l : vec2(1., 0.); vec2 n = vec2(-d.y, d.x), m = (seg.xy + seg.zw) * .5; vP = m + d * position.x * (l * .5 + dim.x) + n * position.y * dim.x; vS = seg; vD = dim; gl_Position = vec4((vP - uC) / ${(SHADE_SPAN / 2).toFixed(2)} * vec2(1., -1.), 0., 1.); }`,
      fragmentShader: 'varying vec2 vP; varying vec4 vS, vD; void main(){ vec2 d = vS.zw - vS.xy, p = vP - vS.xy; float t = clamp(dot(p, d) / max(dot(d, d), 1e-6), 0., 1.), r = length(p - d * t) / vD.x, k = 1. - smoothstep(vD.y, 1., r); gl_FragColor = vec4(k * k * vD.z, k * vD.w, 0., 0.); }',
    });
    const m = new THREE.Mesh(this.geo, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  update(gl: THREE.WebGLRenderer, sets: readonly CapsuleSet[], x: number, z: number): void {
    // Moves in whole texels, or the edges would crawl while the men walk.
    const T = SHADE_SPAN / 320; this.centre.set(Math.round(x / T) * T, Math.round(z / T) * T); let n = 0; const S = this.seg, D = this.dim, put = (ax: number, az: number, bx: number, bz: number, reach: number, core: number, touch: number, lamp: number): void => { const o = n++ * 4; S[o] = ax; S[o + 1] = az; S[o + 2] = bx; S[o + 3] = bz; D[o] = reach; D[o + 1] = core; D[o + 2] = touch; D[o + 3] = lamp; };
    let bodies = 0; for (const c of sets) for (const q of c.all) {
      if (bodies >= MOST) break; bodies++; const low = Math.max(0, Math.min(q.a[1], q.b[1]) - q.r), mid = (q.a[1] + q.b[1]) / 2; if (low < 0.5) put(q.a[0], q.a[2], q.b[0], q.b[2], q.r * 1.25 + 0.05 + low * 0.7, 0.1, 0.80 * Math.exp(-low * 8) + 0.14 * Math.exp(-low * 2), 0); if (low < 0.09) put(q.a[0], q.a[2], q.b[0], q.b[2], q.r + 0.022 + low * 0.5, 0.45, 0.85 * Math.exp(-low * 26), 0); /* the dark line where a sole meets the cloth */
      if (this.lamps && mid < 2) for (const [u, v] of LAMPS) put(q.a[0] + q.a[1] * u, q.a[2] + q.a[1] * v, q.b[0] + q.b[1] * u, q.b[2] + q.b[1] * v, q.r * 1.1 + 0.03 + mid * 0.16, 0.25, 0, 0.17 * (1 - mid * 0.25));
    }
    for (const a of ['seg', 'dim']) (this.geo.attributes[a] as THREE.BufferAttribute).needsUpdate = true; this.geo.instanceCount = n;
    const was = gl.getRenderTarget(), auto = gl.autoClear, col = new THREE.Color(), al = gl.getClearAlpha(); gl.getClearColor(col); gl.autoClear = false; gl.setRenderTarget(this.target); gl.setClearColor(0xffffff, 1); gl.clear(true, false, false); gl.render(this.scene, this.cam); gl.setRenderTarget(was); gl.autoClear = auto; gl.setClearColor(col, al);
  }
  dispose(): void { this.target.dispose(); this.geo.dispose(); this.mat.dispose(); }
}
