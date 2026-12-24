/**
 * The pictures of a fighter somebody made: skin in his colour with everything that is on it, what it reflects, the relief
 * of muscles and age, and the print of his kit. Mixed once by the graphics card from layers that tools/assets/creator.py
 * took apart, then used like the finished pictures of the others. His skin is laid out flat on the picture and every spot
 * knows where on the base body it lies, so freckles, scars and tattoos are placed on a man and not on an atlas: no seams,
 * and a drawing goes where the skin goes when he gets heavier.
 */
import * as THREE from 'three';
import type { CustomSpec } from '../../shared/custom';
import { rgbOf, skinOf } from '../../shared/customBuild';
import { ROUND } from '../../shared/customLooks';
import type { Grown, Kitbag } from './own';
import { drawCloth } from './ownCloth';
import type { Person } from '../../data/crew';

export interface Paint { /** The textures are there at once; what is on them, when this comes true. */ made: Promise<void>; albedo: THREE.Texture; masks: THREE.Texture; relief: THREE.Texture; kitMap: THREE.Texture; skin(s: CustomSpec, g: Grown): void; cloth(s: CustomSpec): void; dispose(): void }

/** Share of full cover the shade under each haircut gives, in the order of HAIRS; the same for beards. */
const SCALP = [0.2, 0.62, 0.86, 0.9, 0.9, 0.82, 0.84, 0.86, 0.95, 0.95, 0.66, 0.93, 0.93, 0.76, 0.76, 0.92], CHIN = [0.14, 0.55, 0.82, 0.86, 0.84, 0.88, 0.8, 0.82, 0.86, 0.8];
/** Where ink can go. `on`: chest and back, left arm, right arm, legs. Flat sites are seen from `n`; round ones go about a bone from `a` to `b`, `mid` of the way down, radius `R`. `half`: half a drawing at 100 per cent, metres. */
interface Site { half: number; on: readonly [number, number, number, number]; side?: 1 | -1; at?: readonly [string, number, number, number]; n?: readonly [number, number, number]; bone?: readonly [string, string, number]; R?: number; out?: number }
/** In the order of SITES in shared/customLooks.ts. */
const PLACES: readonly Site[] = [
  { half: 0.095, on: [0.35, 1, 0, 0], bone: ['uarmL', 'farmL', 0.36], R: 0.058, out: 1 }, { half: 0.095, on: [0.35, 0, 1, 0], bone: ['uarmR', 'farmR', 0.36], R: 0.058, out: -1 },
  { half: 0.085, on: [0, 1, 0, 0], bone: ['farmL', 'handL', 0.45], R: 0.042, out: 1 }, { half: 0.085, on: [0, 0, 1, 0], bone: ['farmR', 'handR', 0.45], R: 0.042, out: -1 },
  { half: 0.13, on: [1, 0, 0, 0], at: ['chest', 0, 0.115, 0], n: [0, 0, 1] }, { half: 0.075, on: [1, 0.3, 0, 0], at: ['chest', 0.088, 0.115, 0], n: [0.25, 0, 1] }, { half: 0.075, on: [1, 0, 0.3, 0], at: ['chest', -0.088, 0.115, 0], n: [-0.25, 0, 1] },
  { half: 0.15, on: [1, 0.2, 0.2, 0], at: ['upper', 0, 0.02, 0], n: [0, 0, -1] }, { half: 0.25, on: [1, 0.2, 0.2, 0], at: ['spine3', 0, 0.1, 0], n: [0, 0, -1] }, { half: 0.12, on: [1, 0, 0, 0], at: ['spine2', 0, 0.03, 0], n: [0, 0, 1] },
  { half: 0.12, on: [1, 0, 0, 0], side: 1, at: ['spine3', 0.1, 0.05, 0], n: [1, 0, 0.35] }, { half: 0.12, on: [1, 0, 0, 0], side: -1, at: ['spine3', -0.1, 0.05, 0], n: [-1, 0, 0.35] },
  { half: 0.12, on: [0, 0, 0, 1], side: 1, bone: ['thighL', 'shinL', 0.68], R: 0.078, out: 1 }, { half: 0.12, on: [0, 0, 0, 1], side: -1, bone: ['thighR', 'shinR', 0.68], R: 0.078, out: -1 },
  { half: 0.095, on: [0, 0, 0, 1], side: 1, bone: ['shinL', 'footL', 0.32], R: 0.056, out: 1 }, { half: 0.095, on: [0, 0, 0, 1], side: -1, bone: ['shinR', 'footR', 0.32], R: 0.056, out: -1 },
];

const VERT = /* glsl */`in vec3 aAt; in vec3 aN; in vec4 aOn; in vec4 aHead; out vec2 vUv; out vec3 P, N; out vec4 on, hd; void main(){ vUv = position.xy * .5 + .5; P = aAt; N = aN; on = aOn; hd = aHead; gl_Position = vec4(position.xy, 0., 1.); }`;
const PARS = /* glsl */`precision highp float; precision highp int; in vec2 vUv; in vec3 P, N; in vec4 on, hd; out vec4 outC;
uint hs(ivec3 q){ uvec3 u = uvec3(q + 4096) * uvec3(1597334673u, 3812015801u, 2798796415u); uint n = (u.x ^ u.y ^ u.z) * 1597334673u; return n ^ (n >> 15); } float h1(ivec3 q){ return float(hs(q)) / 4294967295.; }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); ivec3 c = ivec3(i); return mix(mix(mix(h1(c), h1(c + ivec3(1,0,0)), f.x), mix(h1(c + ivec3(0,1,0)), h1(c + ivec3(1,1,0)), f.x), f.y), mix(mix(h1(c + ivec3(0,0,1)), h1(c + ivec3(1,0,1)), f.x), mix(h1(c + ivec3(0,1,1)), h1(c + ivec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return (vn(p) + vn(p * 2. + 7.) * .5 + vn(p * 4. + 13.) * .25) / 1.75; } float sat(float x){ return clamp(x, 0., 1.); }
uniform vec4 scarA[8], scarB[8]; uniform float scarOn[8];
/** Closest scar: x how much of it is here, y height of its ridge. */ vec2 scars(){ vec2 o = vec2(0.); for (int i = 0; i < 8; i++) { if (scarOn[i] < .5) continue; vec3 a = scarA[i].xyz, d = scarB[i].xyz - a; float t = clamp(dot(P - a, d) / dot(d, d), 0., 1.), w = scarA[i].w * 1.12 * (.45 + .55 * sin(3.1416 * clamp(t * .9 + .05, 0., 1.))); vec3 q = P - a - d * t; q.z *= .3; q += d * .06 * (vn(P * 420.) - .5); float r = length(q) / w; o.x = max(o.x, smoothstep(1.25, .55, r)); o.y = max(o.y, exp(-r * r * 1.4)); } return o; }`;
const TATTOO = /* glsl */`uniform sampler2D inkT; uniform vec4 tO[5], tR[5], tD[5], tF[5], tOn[5], tHow[5]; uniform float inkK;
float tattoo(){ float a = 0.; for (int i = 0; i < 5; i++) { float kind = tHow[i].x; if (kind < .5) continue; vec3 q = P - tO[i].xyz, r = tR[i].xyz, d = tD[i].xyz, n = tF[i].xyz; float half_ = tO[i].w, R = tR[i].w, y = dot(q, d) / half_, x, w = clamp(dot(on, tOn[i]), 0., 1.), turn = tHow[i].y; if (tD[i].w != 0.) w *= step(0., P.x * tD[i].w); vec2 e; bool wrap = tHow[i].w > .5 && R > 0.;
  if (R > 0.) { float th = atan(dot(q, r), dot(q, n)); if (wrap) { x = fract(th / 6.28318 * tHow[i].z + .5 + turn / 6.28318); e = vec2(x, y * .5 + .5); w *= step(abs(y), .995); } else x = th * R / half_; w *= smoothstep(R * 2.6, R * 2., length(q - d * dot(q, d))); }
  else { x = dot(q, r) / half_; w *= smoothstep(.02, .30, dot(N, n)); if (tHow[i].w > .5) { wrap = true; w *= smoothstep(tHow[i].z, tHow[i].z - .03, abs(x)) * step(abs(y), .995); e = vec2(fract(x * .5 + .5), y * .5 + .5); } } // a band across the chest keeps its width and only gets narrower or wider from top to bottom
  if (!wrap) { float c = cos(turn), s = sin(turn); vec2 p = vec2(c * x + s * y, -s * x + c * y); if (max(abs(p.x), abs(p.y)) > .995) w = 0.; e = p * .5 + .5; }
  vec2 cell = vec2(mod(kind, 4.), floor(kind / 4.)); e = (clamp(e, .004, .996) + cell) * .25; a = max(a, textureLod(inkT, e, 0.).r * w); } return a * inkK; }`;
const ALBEDO = PARS + TATTOO + /* glsl */`
uniform sampler2D A, F, G, H, I, hairT, beardT, stubT, browT; uniform vec3 skin, hair, inkC; uniform float fatK, age, freck, moles, fur, veinK, scalpK, chinK, soft; uniform bool goatee; uniform float latex;
vec3 toLinear(vec3 c){ return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 toScreen(vec3 c){ return mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c)); }
void main(){
  vec3 a = texture(A, vUv).rgb, f = texture(F, vUv).rgb, g = texture(G, vUv).rgb, h = texture(H, vUv).rgb, i = texture(I, vUv).rgb; float f0 = f.r, mean = (skin.r + skin.g + skin.b) / 3.;
  vec3 base = skin * (1. - .15 * sat((mean - .45) / .3)); float lum = (base.r + base.g + base.b) / 3., dark = 1. - lum, pale = sat((lum - .45) / .3), fair = smoothstep(.2, .4, pale), ridge = i.b * 2. - 1.;
 
  // tone and blood as they were painted for MMAnager, mixed in light and not in screen values, on whatever complexion he has
  vec3 lin = toLinear(base); lin *= (1. + (a.r - .5) * 1.25) * (1. + ridge * .05); float blot = vn(P * 9.) - .5; lin *= vec3(1. + .10 * blot, 1. - .10 * blot, 1. - .12 * blot); lin = mix(lin, lin * vec3(1.10, .62, .58) + vec3(.012, 0., 0.), clamp(a.g * 1.15 * mix(.45, 1., smoothstep(.05, .35, dot(lin, vec3(.35, .5, .15)))), 0., 1.));
  vec3 col = toScreen(lin);
  vec3 palm = mix(base * vec3(1.04, .97, .95), vec3(.80, .58, .50), smoothstep(.45, .58, dark)); col = mix(col, palm * (.92 + .16 * fbm(P * 60.)), .62 * f.r);
  { float t = .80 - .16 * freck, s = smoothstep(t, t + .10, vn(P * 900.)) * .55 + smoothstep(t + .02, t + .12, vn(P * 520. + 3.)) * .7, where_ = hd.x * .75 + hd.y * .6 + hd.z * .22; col *= 1. - s * fbm(P * 30. + 8.) * where_ * freck * 1.35 * mix(vec3(.12, .16, .18), vec3(.22, .34, .42), pale); }
  // moles: at most one to a cell of three centimetres, more of the cells have one the further the slider goes. (Baked into the picture they were too small to survive its compression.)
  { vec3 g = P / .031, ci = floor(g), f = fract(g); ivec3 q = ivec3(ci); float has = step(h1(q), moles * .55), r = mix(.0009, .0024, pow(h1(q + 71), 2.)) / .031; vec3 at = .2 + .6 * vec3(h1(q + 11), h1(q + 23), h1(q + 37)); float d = length((f - at) * vec3(1., .85, 1.)); col = mix(col, base * vec3(.40, .30, .27), .85 * has * smoothstep(r * 1.25, r * .7, d) * (1. - f0)); }
  col *= 1. - i.g * veinK * vec3(.10, .055, .02) * mix(.6, 1., fair);
  col = mix(col, base * mix(vec3(.56, .48, .47), vec3(.80, .58, .52), fair), .7 * f.b);
  col = mix(col, base * mix(vec3(.80, .62, .62), vec3(.86, .60, .58), fair) * (.9 + .2 * vn(P * vec3(3., 1., 1.) * 260.)), .78 * f.g);
  col *= 1. - (.10 + .006 * (age - 25.)) * g.g * vec3(.7, 1., .85); col = mix(col, base * vec3(.72, .46, .43), .45 * g.b); col = mix(col, base * .5 + vec3(.45, .36, .33), .6 * g.r * step(.02, 1. - f.r));
  vec2 sc = scars(); vec3 hairC = min(hair * .75, base * .8); float brow = texture(browT, vUv).r * hd.x * (1. - .95 * sc.x) * clamp(.35 + .9 * vn(vec3(abs(P.x) * .8 - P.y * 1.1, P.y * .35, P.z * .3) * 1500.), 0., 1.); col = mix(col, hairC * .7 + base * .16, .66 * brow);
  float fol = sat(1.5 * smoothstep(.52, .8, vn(P * 1150.)) + .22), br = texture(beardT, vUv).r * (1. - .8 * sc.x); vec3 shadow = base * vec3(.62, .60, .62) * .55 + hair * .45, under = hair * .78 + base * .13; float grown = smoothstep(.6, .82, chinK) * smoothstep(.35, .85, br); /* under a full beard there is no pale skin to be seen between the hairs */ col = mix(col, mix(shadow, under, grown), mix(chinK * pow(br, 1.15) * (fol * .35 + .65), .95, grown)); if (goatee) col = mix(col, shadow, texture(stubT, vUv).r * .22 * fol);
  float den = texture(hairT, vUv).r, grain = sat(.5 + 1.3 * (vn(P * 1150.) - .5) + .5 * (fbm(P * 300.) - .5)), shade = sat(pow(den, 1.2) * 1.1 - .7 * grain * (1. - den)); col = mix(col, hair * .8 + base * vec3(.12, .11, .11), shade * scalpK * (.8 + .2 * fol));
  { float curl = smoothstep(.42, .78, vn(vec3(P.x * 620. + sin(P.y * 210.) * 1.6, P.y * 210., P.z * 620.))); col = mix(col, hairC, min(.80, fur * i.r * (.16 + 1.15 * curl))); }
  col = mix(col, base * vec3(1.08, .93, .92) * mix(1., 1.05, pale) + vec3(.055, .045, .045), .72 * sc.x); col *= 1. - .22 * sc.y * (1. - sc.x); // healed skin is paler and shiny, with a dark edge
  float ink = tattoo() * (.86 + .14 * fbm(P * 200.)); vec3 ic = inkC * (.6 + .5 * lum); col = mix(col, ic * .82 + col * .18, ink); col = mix(col, vec3(.075, .02, .02), h.b);
  col = mix(col, vec3(.085, .088, .10), latex * smoothstep(.45, .55, hd.w));
  outC = vec4(toLinear(clamp(col, .012, .98)), 1.); }`;
const MASKS = PARS + TATTOO + /* glsl */`uniform sampler2D H, hairT, beardT, browT; uniform float bald, chinM; void main(){ vec3 h = texture(H, vUv).rgb; float den = texture(hairT, vUv).r * (1. - bald), br = texture(beardT, vUv).r * chinM, brow = texture(browT, vUv).r; outC = vec4(h.r, clamp(h.g - .2 * tattoo(), 0., 1.), clamp(max(den, br) + brow * .8, 0., 1.), 1.); }`;
const RELIEF = PARS + /* glsl */`uniform sampler2D A, F; uniform float lean, veinK, years; void main(){ vec3 n = texture(A, vUv).rgb, o = texture(F, vUv).rgb; vec2 s = (n.rg - .5) * mix(lean, 1., hd.x) + (o.rg - .5) * mix(veinK, years, smoothstep(.3, .7, hd.x)) * 1.; float r = scars().y * .00045; vec2 px = vec2(length(dFdx(P)), length(dFdy(P))); s -= vec2(dFdx(r) / max(px.x, 1e-6), dFdy(r) / max(px.y, 1e-6)) * .8; outC = vec4(clamp(s, -.5, .5) + .5, n.b * lean, 1.); }`;
/** (textureLod: a plain texture read inside a loop makes Direct3D unroll all of it, and that costs a second of compiling.) Carries colour over the edges of the pieces, so that no seam shows when the picture is made smaller. */
const SPREAD = /* glsl */`precision highp float; in vec2 vUv; out vec4 outC; uniform sampler2D T; uniform float px; void main(){ vec4 c = texture(T, vUv); if (c.a < .5) { vec4 s = vec4(0.); for (int k = 1; k < 5 && s.a < .5; k++) { float r = px * float(k * k + 1) * .75; for (int i = 0; i < 8; i++) { float a = float(i) * .7854; vec4 q = textureLod(T, vUv + vec2(cos(a), sin(a)) * r, 0.); s += vec4(q.rgb, 1.) * step(.5, q.a); } } c = s.a > .5 ? vec4(s.rgb / s.a, 1.) : c; } outC = vec4(c.rgb, 1.); }`;
const FLAT = /* glsl */`out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
/** Colour and height of the cloth on one sheet, with the soft creases worn cloth has. */
const CLOTH = /* glsl */`precision highp float; precision highp int; in vec2 vUv; out vec4 outC; uniform sampler2D C, Z; uniform float soft, from; float h(vec2 p){ p = floor(p); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 p, float per){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); float x1 = mod(i.x + 1., per); i.x = mod(i.x, per); return mix(mix(h(i), h(vec2(x1, i.y)), f.x), mix(h(i + vec2(0., 1.)), h(vec2(x1, i.y + 1.)), f.x), f.y) - .5; }
vec3 toLinear(vec3 c){ return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); } void main(){ vec2 e = vec2(vUv.x * 1024., vUv.y * 512.); float z = texture(Z, vUv).r; if (e.x < 672.) { float u = mod(e.x, 640.) / 640., k = clamp((e.y - from) / 40., 0., 1.); z += k * soft * (n(vec2(u * 12., e.y / 11.), 12.) * .9 + n(vec2(u * 25., e.y / 36.), 25.) * 1.5 + n(vec2(u * 50., e.y / 60.), 50.) * .7); } outC = vec4(toLinear(texture(C, vUv).rgb), clamp(z, 0., 1.)); }`;

let flat_: THREE.BufferGeometry | null = null;
/** The skin laid out on the atlas, each corner with its place on the base body and what it is part of. Made once. */
function layout(b: Kitbag): THREE.BufferGeometry {
  if (flat_) return flat_; const S = b.S, V = S.raw.verts, K = b.shape, B = b.base, nb = K.normals(B), at = new Float32Array(V * 3), pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), on = new Float32Array(V * 4), hd = new Float32Array(V * 4), names = S.raw.bones.map((x) => x.name);
  const part = (r: RegExp): Float32Array => K.share(names.filter((n) => r.test(n))), T = part(/^(hips|spine|chest|upper|clav|delt|glute|neck)/), L = part(/^(uarm|uarmT|farm|farmT|delt)L$/), R = part(/^(uarm|uarmT|farm|farmT|delt)R$/), G = part(/^(thigh|shin|glute)/), h = part(/^(head|jaw|eye)/), s = part(/^(uarm|delt|clav|upper)/), f = part(/^(farm)/), w = part(/^(hand|f\d\d|farmT)/);
  for (let v = 0; v < V; v++) { const p = S.of[v]; pos[v * 3] = (S.uv[v * 2] / 65535) * 2 - 1; pos[v * 3 + 1] = (S.uv[v * 2 + 1] / 65535) * 2 - 1; for (let c = 0; c < 3; c++) { at[v * 3 + c] = B[p * 3 + c]; nor[v * 3 + c] = nb[p * 3 + c]; } on.set([T[p], L[p], R[p], G[p]], v * 4); hd.set([h[p], s[p], f[p], w[p]], v * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aAt', new THREE.BufferAttribute(at, 3)); g.setAttribute('aN', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aOn', new THREE.BufferAttribute(on, 4)); g.setAttribute('aHead', new THREE.BufferAttribute(hd, 4)); g.setIndex(new THREE.BufferAttribute(Uint16Array.from(S.index as ArrayLike<number>), 1)); return (flat_ = g);
}
const v4 = (n: number): THREE.Vector4[] => Array.from({ length: n }, () => new THREE.Vector4());

/** Where cuts have healed on the base head: from, to, width. In the order of SCARS in shared/customLooks.ts. */
export function healed(b: Kitbag): [number[], number[], number][] {
  const M = b.index.kit.marks, E = b.shape.head.p0[b.shape.id.eyeL], [, my, mz] = M.mouth, [, cy, cz] = M.chin, up = E[1];
  return [[[E[0] + 0.004, up + 0.025, E[2] + 0.012], [E[0] + 0.014, up + 0.010, E[2] + 0.012], 0.0017], [[-E[0] - 0.012, up + 0.027, E[2] + 0.012], [-E[0] + 0.002, up + 0.012, E[2] + 0.012], 0.0016], [[E[0] + 0.022, up - 0.022, E[2] - 0.002], [E[0] - 0.004, up - 0.040, E[2] + 0.010], 0.0018], [[-E[0] - 0.024, up - 0.026, E[2] - 0.004], [-E[0] - 0.006, up - 0.050, E[2] + 0.004], 0.0019], [[-0.006, up - 0.004, E[2] + 0.024], [0.007, up - 0.010, E[2] + 0.025], 0.0016], [[0.012, my + 0.020, mz + 0.004], [0.009, my + 0.003, mz + 0.008], 0.0015], [[-0.014, cy + 0.012, cz - 0.002], [0.006, cy + 0.004, cz - 0.004], 0.0019], [[-0.026, up + 0.052, E[2] + 0.012], [-0.006, up + 0.064, E[2] + 0.016], 0.0018]];
}

/** Shirt, trousers and shoes in their colours: the sheet says how light the cloth is, how high it lies, and where something pale is printed on it. */
function dressUp(sheet: ImageBitmap, who: Person, team: number): { colour: HTMLCanvasElement; height: HTMLCanvasElement } {
  const w = sheet.width, h = sheet.height, make = (): [HTMLCanvasElement, CanvasRenderingContext2D] => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })!]; }, [colour, a] = make(), [height, z] = make(); a.drawImage(sheet, 0, 0); const p = a.getImageData(0, 0, w, h), q = z.createImageData(w, h), rgb = (c: number): number[] => rgbOf(c).map((v) => v * 255), top = rgb(who.top ?? team), low = rgb(who.bottom), shoe = [26, 27, 30], sole = [206, 204, 198];
  for (let i = 0; i < w * h; i++) { const x = (i % w) / w, y = Math.floor(i / w) / h, k = p.data[i * 4] / 255, pr = p.data[i * 4 + 2] / 255, on = y >= 0.66 ? pr : who.letters ? pr : 0, c = y >= 0.66 ? shoe : x < 0.5 ? top : low, l = y >= 0.66 ? sole : [214, 214, 218]; q.data[i * 4] = q.data[i * 4 + 1] = q.data[i * 4 + 2] = p.data[i * 4 + 1]; q.data[i * 4 + 3] = 255; for (let n = 0; n < 3; n++) p.data[i * 4 + n] = (c[n] + (l[n] - c[n]) * on) * k; p.data[i * 4 + 3] = 255; }
  a.putImageData(p, 0, 0); z.putImageData(q, 0, 0); return { colour, height };
}
export function paintMan(gl: THREE.WebGLRenderer, b: Kitbag, first: CustomSpec, grown: Grown, sharp = 2048, who?: Person, team = 0x202227): Paint {
  const L = b.layers, M = b.index.kit.marks, J = (n: string): number[] => b.shape.head.p0[b.shape.id[n]], scene = new THREE.Scene(), cam = new THREE.Camera(), mesh = new THREE.Mesh(layout(b)), quad = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))); mesh.frustumCulled = quad.frustumCulled = false; scene.add(mesh, quad);
  const target = (w: number, h: number, srgb: boolean, mips: boolean): THREE.WebGLRenderTarget => { const t = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: mips ? 4 : 1 }); return t; };
  const out = { albedo: target(sharp, sharp, true, true), masks: target(1024, 1024, false, true), relief: target(sharp, sharp, false, true), kit: target(sharp, who ? sharp : sharp / 2, true, true) };
  const mat = (fragment: string, vertex: string, u: Record<string, THREE.IUniform>): THREE.ShaderMaterial => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vertex, fragmentShader: fragment, uniforms: u, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NoBlending, toneMapped: false });
  const t = (x: THREE.Texture | null = null): THREE.IUniform => ({ value: x }), n = (v = 0): THREE.IUniform => ({ value: v }), shared = { scarA: { value: v4(8) }, scarB: { value: v4(8) }, scarOn: { value: new Array(8).fill(0) }, inkT: t(L.ink), tO: { value: v4(5) }, tR: { value: v4(5) }, tD: { value: v4(5) }, tF: { value: v4(5) }, tOn: { value: v4(5) }, tHow: { value: v4(5) }, inkK: n(), hairT: t(), beardT: t(), stubT: t(), browT: t() };
  const mA = mat(ALBEDO, VERT, { ...shared, A: t(L.a), F: t(L.f), G: t(L.g), H: t(L.h), I: t(L.i), skin: { value: new THREE.Vector3() }, hair: { value: new THREE.Vector3() }, inkC: { value: new THREE.Vector3() }, fatK: n(), age: n(), freck: n(), moles: n(), fur: n(), veinK: n(), scalpK: n(), chinK: n(), soft: n(), goatee: { value: false }, latex: n(who?.latex ? 1 : 0) }), mM = mat(MASKS, VERT, { ...shared, H: t(L.h), bald: n(), chinM: n() }), mR = mat(RELIEF, VERT, { ...shared, A: t(L.n), F: t(L.o), lean: n(), veinK: n(), years: n() }), mS = mat(SPREAD, FLAT, { T: t(), px: n() }), mC = mat(CLOTH, FLAT, { C: t(), Z: t(), soft: n(), from: n() });
  const draw = (o: THREE.Mesh, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget): void => { mesh.visible = o === mesh; quad.visible = o === quad; o.material = m; const was = gl.getRenderTarget(), auto = gl.autoClear, col = gl.getClearColor(new THREE.Color()), al = gl.getClearAlpha(); gl.setRenderTarget(to); gl.setClearColor(0, 0); gl.autoClear = true; gl.render(scene, cam); gl.setRenderTarget(was); gl.setClearColor(col, al); gl.autoClear = auto; };
  /** Paint on a spare sheet first, then spread the edges onto the one that is kept. */
  const lay = (m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget, srgb: boolean): void => { const spare = target(to.width, to.height, srgb, false); spare.texture.minFilter = spare.texture.magFilter = THREE.NearestFilter; draw(mesh, m, spare); mS.uniforms.T.value = spare.texture; mS.uniforms.px.value = 1 / to.width; draw(quad, mS, to); spare.dispose(); };

  const S8 = healed(b);
  // laid onto the skin: the ends are pulled to the nearest of its points
  const onto = (p: number[]): THREE.Vector3 => { let best = 9, q = 0; const B = b.base; for (let i = 0; i < B.length; i += 3) { const d = (B[i] - p[0]) ** 2 + (B[i + 1] - p[1]) ** 2 + 0.25 * (B[i + 2] - p[2]) ** 2; if (d < best && B[i + 2] > 0.03) { best = d; q = i; } } return new THREE.Vector3(p[0], p[1], B[q + 2]); };
  S8.forEach(([a, c, w], i) => { const A = onto(a), C = onto(c); shared.scarA.value[i].set(A.x, A.y, A.z, w); shared.scarB.value[i].set(C.x, C.y, C.z, 0); });

  const place = (s: CustomSpec): void => { for (let i = 0; i < 5; i++) {
    const k = (['t1', 't2', 't3', 't4', 't5'] as const)[i], kind = s[k], site = PLACES[s[`${k}at`]], how = shared.tHow.value[i]; how.x = kind; if (!kind) continue; const half = (site.half * s[`${k}size`]) / 100, turn = (s[`${k}turn`] * 5 * Math.PI) / 180, V = (a: readonly number[]): THREE.Vector3 => new THREE.Vector3(a[0], a[1], a[2]); let o: THREE.Vector3, d: THREE.Vector3, r: THREE.Vector3, f: THREE.Vector3, R = 0, times = 1;
    if (site.bone) { const a = V(J(site.bone[0])), c = V(J(site.bone[1])); d = c.clone().sub(a).normalize(); o = a.lerp(c, site.bone[2]); f = V([site.out!, 0, 0.75]); f.addScaledVector(d, -f.dot(d)).normalize(); r = f.clone().cross(d).normalize(); R = site.R!; times = Math.max(1, Math.round((Math.PI * R) / half)); } else { o = V(J(site.at![0])).add(V(site.at!.slice(1) as number[])); f = V(site.n!).normalize(); d = V([0, -1, 0]); r = f.clone().cross(d).normalize(); }
    shared.tO.value[i].set(o.x, o.y, o.z, half); shared.tR.value[i].set(r.x, r.y, r.z, R); shared.tD.value[i].set(d.x, d.y, d.z, site.side ?? 0); shared.tF.value[i].set(f.x, f.y, f.z, 0); shared.tOn.value[i].set(...site.on); how.set(kind, turn, R ? times : site.half / half, ROUND.has(kind) ? 1 : 0);
  } };
  const skin = (s: CustomSpec, g: Grown): void => {
    place(s); for (let i = 0; i < 8; i++) shared.scarOn.value[i] = (s.scars >> i) & 1; shared.inkK.value = (s.ink / 100) * 0.96; shared.hairT.value = g.on.hair; shared.beardT.value = g.on.beard; shared.stubT.value = g.on.stubble; shared.browT.value = g.on.brow;
    const u = mA.uniforms, fat = Math.max(0, s.fat * 1.8 - 6) / 100, cut = s.cut / 100, vein = Math.max(0.05, Math.min(1, 1.15 - 2.6 * fat + 0.5 * (cut - 0.5))); (u.skin.value as THREE.Vector3).fromArray(skinOf(s)); (u.hair.value as THREE.Vector3).fromArray(rgbOf(s.hairc)); (u.inkC.value as THREE.Vector3).fromArray([[0.1, 0.125, 0.15], [0.1, 0.17, 0.15], [0.22, 0.13, 0.08], [0.42, 0.09, 0.08]][s.inkc]); u.fatK.value = fat; u.age.value = s.age; u.freck.value = s.freckles / 100; u.moles.value = Math.min(0.98, s.moles / 100); u.fur.value = s.hairy / 100; u.veinK.value = vein; u.scalpK.value = SCALP[s.hair]; u.chinK.value = CHIN[s.beard]; u.goatee.value = s.beard === 3 || s.beard === 8 || s.beard === 6; lay(mA, out.albedo, true);
    mM.uniforms.bald.value = s.hair < 2 ? 1 : 0; mM.uniforms.chinM.value = s.beard === 0 ? 0 : s.beard === 1 ? 0.4 : 0.85; lay(mM, out.masks, false);
    mR.uniforms.lean.value = Math.max(0.12, Math.min(1.35, (1.25 - 2.2 * fat) * (0.55 + 0.9 * cut))); mR.uniforms.veinK.value = vein; mR.uniforms.years.value = Math.max(0, Math.min(1.3, (s.age - 22) / 16)); lay(mR, out.relief, false);
  };
  const cloth = (s: CustomSpec): void => { const c = who ? dressUp(b.crewSheet!, who, team) : drawCloth(s, b.index.kit.parts[`shorts${s.shorts}`].hem!, sharp / 1024, b.garments.get(`shorts${s.shorts}`)!), tex = (x: HTMLCanvasElement): THREE.CanvasTexture => { const q = new THREE.CanvasTexture(x); q.flipY = false; q.generateMipmaps = false; q.minFilter = THREE.LinearFilter; q.colorSpace = THREE.NoColorSpace; return q; }, a = tex(c.colour), z = tex(c.height); mC.uniforms.C.value = a; mC.uniforms.Z.value = z; mC.uniforms.soft.value = who ? 0 : [0.16, 0.13, 0.045][s.shorts]; mC.uniforms.from.value = 30 + [26, 35.5, 19.5][s.shorts]; draw(quad, mC, out.kit); a.dispose(); z.dispose(); };
  /** All five shaders at once and beside the page where the browser can do that: one after another, on the first picture, they held it up for seconds. */
  let gone = false; const made = (async () => {
    const all = new THREE.Scene(), was = gl.getRenderTarget(); for (const [g, m] of [[mesh.geometry, mA], [mesh.geometry, mM], [mesh.geometry, mR], [quad.geometry, mS], [quad.geometry, mC]] as const) all.add(new THREE.Mesh(g, m));
    gl.setRenderTarget(out.albedo); const ready = gl.compileAsync(all, cam).catch(() => undefined); gl.setRenderTarget(was); await Promise.race([ready, new Promise((ok) => setTimeout(ok, 20000))]); if (gone) return; skin(first, grown); cloth(first);
  })();
  return { made, albedo: out.albedo.texture, masks: out.masks.texture, relief: out.relief.texture, kitMap: out.kit.texture, skin, cloth, dispose: () => { gone = true; for (const o of Object.values(out)) o.dispose(); for (const m of [mA, mM, mR, mS, mC]) m.dispose(); quad.geometry.dispose(); } };
}
