/**
 * The cage: canvas, padding, chain link, doors, platform and what stands on it between rounds. Geometry comes from
 * sim/cage, so walls are where the simulation says they are.
 */
import * as THREE from 'three';
import { isLite, surface } from './lite';
import { CAGE_APOTHEM, CAGE_SIDES } from '../../shared/constants';
import { CAGE_NORMALS_X, CAGE_NORMALS_Z } from '../../sim/cage';
import { FACE, Pile, canvas2d, canvasTexture, linear, seeded } from './kit3';
import { softShadow } from './softShadow';
import { FLOOR_SPAN, SHADE_SPAN, type Shade, type Stains, WHEN } from './stains';
import { FLOOR_DROP } from './hall';

export const FENCE_H = 1.78;
const HALF = CAGE_APOTHEM * Math.tan(Math.PI / CAGE_SIDES), CORNER = CAGE_APOTHEM / Math.cos(Math.PI / CAGE_SIDES), APRON = 1.0;
/** Diamonds of the mesh: distance between parallel wires along the panel, metres. */
const LINK = 0.082;
/** Panels with a gate in them: right of each corner. */
const GATES = [1, 5];

/** Dyed canvas: panels sewn together, paint, and years of feet, sweat and scrubbing. Alpha is height, for the seams. */
function matTexture(size: number): THREE.CanvasTexture {
  const c = canvas2d(size, size), r = seeded(4), k = size / FLOOR_SPAN; c.fillStyle = '#aaa8a3'; c.fillRect(0, 0, size, size); c.translate(size / 2, size / 2); c.scale(k, k);
  const oct = (a: number): void => { c.beginPath(); for (let i = 0; i < 8; i++) { const t = ((i + 0.5) * Math.PI) / 4, q = a / Math.cos(Math.PI / 8); c[i ? 'lineTo' : 'moveTo'](Math.sin(t) * q, Math.cos(t) * q); } c.closePath(); };
  c.fillStyle = '#25282e'; oct(CAGE_APOTHEM + 0.3); c.fill(); c.fillStyle = '#aeaca6'; oct(CAGE_APOTHEM - 0.42); c.fill();
  // widths of cloth never match exactly
  const wide = 1.52; for (let i = -4; i < 4; i++) { c.save(); oct(CAGE_APOTHEM - 0.42); c.clip(); c.fillStyle = `rgba(${r() > 0.5 ? '255,250,238' : '92,88,80'},${0.02 + r() * 0.035})`; c.fillRect(i * wide, -5, wide, 10); c.restore(); }
  c.strokeStyle = '#7d1b22'; c.lineWidth = 0.05; oct(CAGE_APOTHEM - 0.5); c.stroke(); c.strokeStyle = '#30343c'; c.lineWidth = 0.075; c.beginPath(); c.arc(0, 0, 1.28, 0, 6.3); c.stroke(); c.lineWidth = 0.018; c.beginPath(); c.arc(0, 0, 1.16, 0, 6.3); c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle'; const word = (t: string, x: number, y: number, h: number, a: number, col: string, most = 1e9): void => { c.save(); c.font = `800 100px ${FACE}`; h = Math.min(h, (most / c.measureText(t).width) * 100); c.translate(x, y); c.rotate(a); c.scale(h / 100, h / 100); c.font = `800 100px ${FACE}`; c.fillStyle = col; c.fillText(t, 0, 0); c.restore(); };
  word('HEADKICKED', 0, 0, 0.42, Math.PI / 2, '#24272d', 2.0); // reads left to right from the broadcast side
  for (let i = 0; i < 8; i++) { const t = (i * Math.PI) / 4; word(i % 2 ? 'HEADKICKED' : 'EIGHT SIDES', Math.sin(t) * (CAGE_APOTHEM - 0.2), Math.cos(t) * (CAGE_APOTHEM - 0.2), 0.2, -t, i % 2 ? '#c2beb4' : '#8f8b82'); }
  c.fillStyle = 'rgba(24,62,150,.88)'; c.fillRect(-0.95, -(CAGE_APOTHEM - 0.42), 1.9, 0.16); c.fillStyle = 'rgba(158,22,28,.88)'; c.fillRect(-0.95, CAGE_APOTHEM - 0.58, 1.9, 0.16);
  // the paint is walked off where the fights are
  c.globalCompositeOperation = 'source-over'; for (let i = 0; i < 2600; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 3.6, x = Math.sin(a) * d, y = Math.cos(a) * d, l = 0.012 + r() * 0.05; c.fillStyle = `rgba(178,174,165,${0.10 + r() * 0.22})`; c.beginPath(); c.ellipse(x, y, l, l * (0.2 + r() * 0.5), r() * 3.14, 0, 6.3); c.fill(); }
  // scuffs lie where men work: round the middle, and where they are held against the fence. Each place has its own direction; most marks are smudges, a few are lines
  const places: number[][] = []; for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = 1.7 * Math.pow(r(), 0.8); places.push([Math.sin(a) * d, Math.cos(a) * d, 0.35 + r() * 0.55, r() * 6.28, 1]); } for (let i = 0; i < 11; i++) { const a = r() * 6.28, d = 3.15 + r() * 0.75; places.push([Math.sin(a) * d, Math.cos(a) * d, 0.22 + r() * 0.35, a + 1.57, 0.8]); }
  const near = (): number[] => { const p = places[Math.floor(r() * places.length)], g = (): number => (r() + r() + r() - 1.5) * 1.15; return [p[0] + g() * p[2], p[1] + g() * p[2], p[3] + g() * 0.9, p[4]]; };
  /** One soft stroke: the same line a few times, wide and faint to narrow. */ const soft = (dark: boolean, al: number, w: number, path: () => void): void => { c.lineCap = 'round'; for (const [k, m] of [[1, 0.3], [0.6, 0.35], [0.28, 0.35]]) { c.strokeStyle = `rgba(${dark ? '56,53,49' : '214,211,203'},${al * m})`; c.lineWidth = w * k; c.beginPath(); path(); c.stroke(); } };
  for (const p of places) for (let k = 0; k < 5; k++) { const R = p[2] * (0.5 + r() * 0.8), x = p[0] + (r() - 0.5) * p[2], y = p[1] + (r() - 0.5) * p[2], g = c.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, `rgba(66,62,57,${0.035 + r() * 0.05})`); g.addColorStop(1, 'rgba(66,62,57,0)'); c.fillStyle = g; c.fillRect(x - R, y - R, R * 2, R * 2); }
  for (let i = 0; i < 1500; i++) { const [x, y, t] = near(), big = r() * r(), R = 0.03 + r() * 0.13, w = 0.3 + r() * 1.2; soft(r() > 0.38, 0.05 + r() * r() * 0.16, 0.012 + big * 0.075, () => c.arc(x, y, R, t, t + w)); }
  for (let i = 0; i < 110; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 4.0, R = 0.12 + r() * r() * 0.95, x = Math.sin(a) * d, y = Math.cos(a) * d, g = c.createRadialGradient(x, y, 0, x, y, R), old = r() > 0.8; g.addColorStop(0, old ? 'rgba(112,58,44,.12)' : 'rgba(66,62,56,.13)'); g.addColorStop(0.6, old ? 'rgba(112,58,44,.07)' : 'rgba(66,62,56,.085)'); g.addColorStop(1, 'rgba(74,68,58,0)'); c.fillStyle = g; c.fillRect(x - R, y - R, R * 2, R * 2); }
  // grey where feet pass all night and along the fence, where nobody scrubs; heels dragged through it; cloth pulled into folds at the posts
  { const g = c.createRadialGradient(0, 0, 0.2, 0, 0, CAGE_APOTHEM); g.addColorStop(0, 'rgba(60,57,53,.10)'); g.addColorStop(0.45, 'rgba(60,57,53,.05)'); g.addColorStop(0.75, 'rgba(60,57,53,.0)'); g.addColorStop(1, 'rgba(52,50,47,.26)'); c.save(); oct(CAGE_APOTHEM - 0.42); c.clip(); c.fillStyle = g; c.fillRect(-5, -5, 10, 10); c.restore(); }
  for (let i = 0; i < 46; i++) { const [x, y, t] = near(), l = 0.08 + r() * r() * 0.45, b = (r() - 0.5) * 0.3, dx = Math.cos(t), dy = Math.sin(t); soft(true, 0.06 + r() * 0.13, 0.02 + r() * 0.05, () => { c.moveTo(x, y); c.quadraticCurveTo(x + dx * l * 0.5 - dy * b * l, y + dy * l * 0.5 + dx * b * l, x + dx * l, y + dy * l); }); }
  for (let k = 0; k < 8; k++) for (let i = 0; i < 9; i++) { const p = ((k + 0.5) * Math.PI) / 4, R = CORNER - 0.52, x = Math.sin(p) * R, y = Math.cos(p) * R, t = p + Math.PI + (i / 8 - 0.5) * 1.9 + (r() - 0.5) * 0.12, l = 0.45 + r() * 0.95, dx = Math.sin(t), dy = Math.cos(t), f = 0.05 + 0.05 * r(); for (const [o, col] of [[-0.011, `rgba(40,38,36,${f})`], [0.011, `rgba(246,243,234,${f * 1.1})`]] as const) { const g = c.createLinearGradient(x, y, x + dx * l, y + dy * l); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); c.strokeStyle = g; c.lineWidth = 0.02; c.beginPath(); c.moveTo(x + dy * o, y - dx * o); c.lineTo(x + dx * l + dy * o, y + dy * l - dx * o); c.stroke(); } }
  for (let i = -3; i < 4; i++) { const x = i * wide; c.strokeStyle = 'rgba(60,57,52,.42)'; c.lineWidth = 0.009; c.beginPath(); c.moveTo(x, -4.1); c.lineTo(x, 4.1); c.stroke(); c.strokeStyle = 'rgba(226,222,212,.30)'; c.lineWidth = 0.006; c.beginPath(); c.moveTo(x + 0.012, -4.1); c.lineTo(x + 0.012, 4.1); c.stroke(); c.fillStyle = 'rgba(70,66,60,.5)'; for (let y = -4.1; y < 4.1; y += 0.026) c.fillRect(x - 0.018, y, 0.004, 0.012); }
  c.setTransform(1, 0, 0, 1, 0, 0); const im = c.getImageData(0, 0, size, size), d = im.data; for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * 9; d[i] += n; d[i + 1] += n; d[i + 2] += n; } c.putImageData(im, 0, 0); return canvasTexture(c);
}
/** Plain weave up close, as a normal (RG) and how deep between the threads (B). 24 threads a tile. */
function weaveTexture(): THREE.CanvasTexture {
  const S = 192, c = canvas2d(S, S), im = c.createImageData(S, S), r = seeded(77), T = 24, soft = Array.from({ length: T * T }, () => r()); const h = (x: number, y: number): number => { const u = (x / S) * T, v = (y / S) * T, i = Math.floor(u), j = Math.floor(v), over = (i + j) & 1, a = Math.sin((u - i) * Math.PI), b = Math.sin((v - j) * Math.PI), q = soft[((j + T) % T) * T + ((i + T) % T)]; return (over ? a * (0.55 + 0.45 * b) : b * (0.55 + 0.45 * a)) * (0.75 + 0.5 * q); };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = (y * S + x) * 4, dx = h((x + 1) % S, y) - h((x + S - 1) % S, y), dy = h(x, (y + 1) % S) - h(x, (y + S - 1) % S); im.data[o] = 128 - dx * 150; im.data[o + 1] = 128 + dy * 150; im.data[o + 2] = h(x, y) * 255; im.data[o + 3] = 255; } c.putImageData(im, 0, 0); return canvasTexture(c, false, true);
}

export class Cage {
  readonly group = new THREE.Group(); private readonly junk: { dispose(): void }[] = []; private readonly fades = { value: new Array(8).fill(1) as number[] };
  private readonly hits = { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -9, 0, 0)) }; private next = 0; private readonly vel = [0, 0, 0, 0]; /** Bodies that rest on the mesh: point and how far they push it out. */ private readonly leans = { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -9, 0, 0)) }; private readonly link: THREE.MeshStandardMaterial; private readonly pads: THREE.MeshStandardMaterial;
  readonly floorUniforms: { uStain: { value: THREE.Texture | null }; uShade: { value: THREE.Texture | null }; uCentre: { value: THREE.Vector2 }; uNow: { value: number }; uBlood: { value: number }; uWeave: { value: THREE.Texture } };

  constructor(stains: Stains, shade: Shade) {
    const G = this.group, keep = <T extends { dispose(): void }>(x: T): T => { this.junk.push(x); return x; };
    // ---- canvas
    this.floorUniforms = { uStain: { value: stains.map }, uShade: { value: shade.map }, uCentre: { value: shade.centre }, uNow: { value: 0 }, uBlood: { value: 1 }, uWeave: { value: keep(weaveTexture()) } };
    const fg = keep(new THREE.CircleGeometry(CORNER + 0.06, 8, Math.PI / 8)), p = fg.attributes.position, uv = fg.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / FLOOR_SPAN + 0.5, p.getY(i) / FLOOR_SPAN + 0.5);
    const fm = keep(surface({ map: keep(matTexture(isLite() ? 1024 : 2048)), roughness: 0.92, metalness: 0 })), U = this.floorUniforms;
    fm.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFloor;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = vec2(position.x, -position.y);');
      s.fragmentShader = softShadow(s.fragmentShader).replace('#include <common>', '#include <common>\nvarying vec2 vFloor; uniform sampler2D uStain, uShade, uWeave; uniform vec2 uCentre; uniform float uNow, uBlood; float wetB; vec3 weave; vec4 st; vec2 shadeB;')
        .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
          st = texture2D(uStain, vMapUv); weave = texture2D(uWeave, vFloor * 9.).xyz; vec2 sq = (vFloor - uCentre) / ${SHADE_SPAN.toFixed(1)}; shadeB = 1. - texture2D(uShade, vec2(.5 + sq.x, .5 - sq.y)).rg; shadeB *= step(max(abs(sq.x), abs(sq.y)), .495);
          float near = 1. - smoothstep(.0015, .012, fwidth(vFloor.x) + fwidth(vFloor.y)); diffuseColor.rgb *= .27 * mix(1., .80 + .34 * weave.z, near);
          diffuseColor.rgb *= 1. - .30 * st.b * mix(1., .8 + .4 * weave.z, near); // sweat darkens cloth
          float when = texture2D(uStain, vMapUv, -2.).g * 255. - 1., age = max(0., uNow - when) * ${(WHEN / 60).toFixed(1)}, amount = st.r * uBlood * mix(1., .82 + .36 * (1. - weave.z), near), dry = 1. - exp(-age / 95.);
          // fresh it is a deep, clear red; within minutes it goes brown and sinks into the cloth
          vec3 thin = mix(vec3(.42, .048, .038), vec3(.27, .075, .052), dry), thick = mix(vec3(.105, .0036, .0040), vec3(.050, .0095, .0075), dry); vec3 bc = mix(thin * (diffuseColor.rgb + .25), thick, smoothstep(.28, .85, amount)); diffuseColor.rgb = mix(diffuseColor.rgb, bc, smoothstep(.02, .42, amount) * .96); wetB = smoothstep(.72, 1., amount) * (1. - smoothstep(12., 70., age)); /* cloth drinks it: only a deep, fresh pool shines */`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness - .16 * st.b, .40, wetB);')
        .replace(isLite() ? 'nothing' : '#include <normal_fragment_maps>', /* glsl */`{ vec2 e = vec2(1. / 512., 0.); float cx = texture2D(uStain, vMapUv + e.xy).a - texture2D(uStain, vMapUv - e.xy).a, cy = texture2D(uStain, vMapUv + e.yx).a - texture2D(uStain, vMapUv - e.yx).a; vec2 g = vec2(cx, cy) * 1.5 + (weave.xy - .5) * -.55 * near * (1. - wetB); normal = normalize(normal - (viewMatrix * vec4(g.x, 0., -g.y, 0.)).xyz); }`)
        .replace('#include <aomap_fragment>', 'reflectedLight.directDiffuse *= (1. - .93 * shadeB.x) * (1. - .66 * shadeB.y) * mix(1., .58, smoothstep(1.2, 4.7, length(vFloor))); /* the lamps hang over the middle */ reflectedLight.indirectDiffuse *= (1. - .95 * shadeB.x) * (1. - .35 * shadeB.y); reflectedLight.directSpecular *= 1. - shadeB.x; reflectedLight.indirectSpecular *= 1. - shadeB.x;');
    };
    const floor = new THREE.Mesh(fg, fm); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; G.add(floor);
    // ---- platform: apron, its skirt, steps to the gates
    const P = new Pile(), dark = linear(0x26282e), skirt = linear(0x131419), oct = (R: number, y: number, k: number): number[] => { const a = ((k + 0.5) * Math.PI) / 4; return [Math.sin(a) * R, y, Math.cos(a) * R]; };
    for (let k = 0; k < 8; k++) { P.quad(oct(CORNER - 0.02, -0.012, k + 1), oct(CORNER - 0.02, -0.012, k), oct(CORNER + APRON, -0.012, k), oct(CORNER + APRON, -0.012, k + 1), dark); P.quad(oct(CORNER + APRON, -FLOOR_DROP, k), oct(CORNER + APRON, -FLOOR_DROP, k + 1), oct(CORNER + APRON, -0.012, k + 1), oct(CORNER + APRON, -0.012, k), skirt); P.quad(oct(CORNER + APRON + 0.01, -0.13, k), oct(CORNER + APRON + 0.01, -0.13, k + 1), oct(CORNER + APRON + 0.02, -0.02, k + 1), oct(CORNER + APRON + 0.02, -0.02, k), linear(k === 0 ? 0x7d1b22 : k === 4 ? 0x1c3f8c : 0x2b2d34)); }
    for (const k of GATES) for (let i = 0; i < 4; i++) { const a = (k * Math.PI) / 4, R = CAGE_APOTHEM + APRON + 0.22 + i * 0.27, h = FLOOR_DROP - (i + 1) * 0.25; P.box(Math.sin(a) * R, -FLOOR_DROP + h / 2, Math.cos(a) * R, 1.15, h, 0.28, linear(0x33363d), a); }
    const dm = keep(surface({ vertexColors: true, roughness: 0.75 })), plat = new THREE.Mesh(keep(P.build()), dm); plat.frustumCulled = false; G.add(plat);
    // ---- padding and posts, one draw for all eight sides; `extra` says which side, so the near ones can fade
    const Q = new Pile(), pad = linear(0x1b1c21), tube = (r: number, l: number): THREE.CylinderGeometry => new THREE.CylinderGeometry(r, r, l, 12, 1), M = new THREE.Matrix4(), T = new THREE.Matrix4(); const cornerPad = (k: number): THREE.Color => linear(k === 7 || k === 0 ? 0x4a1115 : k === 3 || k === 4 ? 0x0e1d40 : 0x1b1c21);
    for (let k = 0; k < 8; k++) {
      M.makeRotationY((k * Math.PI) / 4).setPosition(CAGE_NORMALS_X[k] * CAGE_APOTHEM, 0, CAGE_NORMALS_Z[k] * CAGE_APOTHEM); const put = (g: THREE.BufferGeometry, x: number, y: number, z: number, c = pad): void => { Q.add(g, T.makeTranslation(x, y, z).premultiply(M), c, k); };
      const top = tube(0.078, HALF * 2 - 0.02); top.rotateZ(Math.PI / 2); put(top, 0, FENCE_H, 0); put(new THREE.BoxGeometry(HALF * 2 - 0.05, 0.13, 0.11), 0, 0.065, 0.035); put(tube(0.118, FENCE_H + 0.09), HALF, (FENCE_H + 0.09) / 2, 0.02, cornerPad(k)); { const cap = new THREE.SphereGeometry(0.118, 12, 4, 0, 6.3, 0, 1.6); cap.scale(1, 0.35, 1); put(cap, HALF, FENCE_H + 0.09, 0.02, cornerPad(k)); }
      if (GATES.includes(k)) { for (const x of [-0.62, 0.62]) put(tube(0.032, FENCE_H - 0.1), x, FENCE_H / 2, 0.03, linear(0x0f1013)); put(new THREE.BoxGeometry(0.16, 0.05, 0.05), 0.62, 1.12, 0.07, linear(0x8a8d95)); put(new THREE.BoxGeometry(0.05, 0.10, 0.04), -0.62, 0.55, 0.06, linear(0x5c6068)); put(new THREE.BoxGeometry(0.05, 0.10, 0.04), -0.62, 1.4, 0.06, linear(0x5c6068)); }
    }
    this.pads = keep(surface({ vertexColors: true, roughness: 0.46, transparent: true })); const flex = 'uniform vec4 uHits[4]; uniform vec4 uLeans[4]; uniform float uFade[8]; varying float vFade;';
    this.pads.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uHits: this.hits, uLeans: this.leans, uFade: this.fades });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float extra; varying vec3 vW; ${flex}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = uFade[int(extra + .5)]; { float g = 0.; for (int i = 0; i < 4; i++) { vec3 d = position - uHits[i].xyz, e = position - uLeans[i].xyz; g += uHits[i].w * .22 * exp(-dot(d.xz, d.xz) * .8) + uLeans[i].w * .15 * exp(-dot(e.xz, e.xz) * .9); } transformed.xz += normalize(position.xz) * g * smoothstep(.2, 1.7, position.y); } vW = position;');
      s.fragmentShader = softShadow(s.fragmentShader).replace('#include <common>', '#include <common>\nvarying float vFade; varying vec3 vW; float pn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1., 0.), vec2(127.1, 311.7)), dot(i + vec2(0., 1.), vec2(127.1, 311.7)), dot(i + 1., vec2(127.1, 311.7)))) * 43758.5); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }')
        // vinyl: a stitched seam every 95 cm, dull where backs and hands have rubbed it, scratches
        .replace('#include <color_fragment>', '#include <color_fragment>\n float ang = atan(vW.x, vW.z), side = floor(ang / .7853982 + .5) * .7853982, along = dot(vW.xz, vec2(cos(side), -sin(side))), seam = abs(fract(along / .95 + .5) - .5) * .95; float rail = step(1.6, vW.y); float rub = pn(vec2(along * 3., vW.y * 5. + side * 7.)) * .6 + pn(vec2(along * 14., vW.y * 11. + side)) * .4, scr = smoothstep(.72, .78, pn(vec2(along * 5. + vW.y * 9., vW.y * 60. - along * 22. + side * 3.))); diffuseColor.rgb *= 1. - .6 * rail * smoothstep(.008, .003, seam); diffuseColor.rgb += .010 * smoothstep(.45, .8, rub) + .018 * scr;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness + .30 * smoothstep(.4, .75, rub) + .1 * scr;').replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a *= vFade * smoothstep(.5, 1.3, length(vViewPosition)); if (gl_FragColor.a < .02) discard;');
    };
    const pm = new THREE.Mesh(keep(Q.build()), this.pads); pm.castShadow = pm.receiveShadow = true; pm.frustumCulled = false; pm.renderOrder = 4; G.add(pm);
    // ---- chain link: eight sheets in one mesh. The wire is worked out in the shader, so it stays thin and clean at any distance
    this.link = keep(surface({ color: 0x15171b, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.62, metalness: 0.1, depthWrite: false })); const H = FENCE_H - 0.13, W = HALF * 2 - 0.14, nx = 22, ny = 12, pos: number[] = [], nor: number[] = [], lu: number[] = [], side: number[] = [], idx: number[] = [];
    for (let k = 0; k < 8; k++) { const X = CAGE_NORMALS_X[k], Z = CAGE_NORMALS_Z[k], o = pos.length / 3; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = (i / nx - 0.5) * W, y = 0.1 + (j / ny) * (H - 0.06), sag = 0.012 * Math.sin((i / nx) * Math.PI) * Math.sin((j / ny) * Math.PI) * (1 + 0.6 * Math.sin(k * 2.3 + i * 0.7)); pos.push(X * (CAGE_APOTHEM + sag) + x * Z, y, Z * (CAGE_APOTHEM + sag) - x * X); nor.push(-X, 0, -Z); lu.push(x + k * 0.03, y); side.push(k); } for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = o + j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); } }
    const lg = keep(new THREE.BufferGeometry()); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); lg.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); lg.setAttribute('wire', new THREE.BufferAttribute(new Float32Array(lu), 2)); lg.setAttribute('extra', new THREE.BufferAttribute(new Float32Array(side), 1)); lg.setIndex(idx);
    this.link.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uHits: this.hits, uLeans: this.leans, uFade: this.fades });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float extra; attribute vec2 wire; varying vec2 vWire; varying float vPush; ${flex}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvFade = uFade[int(extra + .5)]; vWire = wire; { float edge = smoothstep(.08, .32, position.y) * smoothstep(1.72, 1.45, position.y), g = 0.; for (int i = 0; i < 4; i++) { vec3 d = position - uHits[i].xyz, e = position - uLeans[i].xyz; g += uHits[i].w * exp(-dot(d, d) * 1.7) + uLeans[i].w * exp(-dot(e, e) * 3.2); } vPush = g * edge; transformed -= normal * g * edge; vWire.y -= vPush * .12; }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade; varying vec2 vWire; varying float vPush; vec3 wireN;')
        .replace('#include <map_fragment>', /* glsl */`{ // two families of zig-zag wire, each passing over and under the other
          vec2 q = vWire / ${LINK}; float a = q.x + q.y, b = q.x - q.y, da = abs(fract(a) - .5), db = abs(fract(b) - .5), fw = max(fwidth(a), fwidth(b)) * .7 + 1e-4, R = .043, ca = smoothstep(R + fw, R - fw, .5 - da), cb = smoothstep(R + fw, R - fw, .5 - db); float over = step(.5, fract((floor(a + .5) + floor(b + .5)) * .5 + .25)), cover = max(ca, cb), far = smoothstep(.10, .45, fw); cover = mix(cover, .17, far);
          bool onA = over > .5 ? ca > .5 : cb <= .5; float d = onA ? (fract(a + .5) - .5) : (fract(b + .5) - .5), t = clamp(d / R, -1., 1.); vec2 across = onA ? vec2(.7071, .7071) : vec2(.7071, -.7071); wireN = mix(vec3(across * t, sqrt(max(0., 1. - t * t))), vec3(0., 0., 1.), far); diffuseColor.a *= cover * vFade * smoothstep(.6, 1.9, length(vViewPosition)); /* nothing right in front of the lens */ if (diffuseColor.a < .008) discard; diffuseColor.rgb *= mix(1. - .45 * (over > .5 == onA ? 0. : 1.) * max(ca, cb), .85, far); }`)
        .replace('#include <normal_fragment_maps>', 'vec3 nU = vec3(0., 1., 0.); nU = normalize((viewMatrix * vec4(nU, 0.)).xyz); vec3 nT = normalize(cross(nU, normal)); normal = normalize(nT * wireN.x + nU * wireN.y + normal * wireN.z);');
    };
    const lm = new THREE.Mesh(lg, this.link); lm.frustumCulled = false; lm.renderOrder = 5; G.add(lm);
  }
  /** Somebody hit the fence at a world point. */
  hit(x: number, y: number, z: number, power: number): void { const i = this.next++ % 4, k = Math.round(Math.atan2(x, z) / (Math.PI / 4)) * (Math.PI / 4), push = CAGE_APOTHEM - (x * Math.sin(k) + z * Math.cos(k)); this.hits.value[i].set(x + Math.sin(k) * push, y, z + Math.cos(k) * push, this.hits.value[i].w); this.vel[i] = 1.4 + 3.4 * power; }
  /** A part of a body: pushes the mesh out by as much as it sticks through where the mesh would hang. `slot` 0..3. */
  lean(slot: number, x: number, y: number, z: number, radius: number, dt: number): void { let best = -9, k = 0; for (let i = 0; i < 8; i++) { const d = x * CAGE_NORMALS_X[i] + z * CAGE_NORMALS_Z[i]; if (d > best) { best = d; k = i; } } const v = this.leans.value[slot], want = Math.max(0, Math.min(0.2, best + radius + 0.015 - CAGE_APOTHEM)), e = 1 - Math.exp(-dt / 0.06), push = CAGE_APOTHEM - best; if (want > 0.001 || v.w < 0.002) { v.x = x + CAGE_NORMALS_X[k] * push; v.y = y; v.z = z + CAGE_NORMALS_Z[k] * push; } v.w += (want - v.w) * e; }
  /** Fades sides that stand between the lens and the fight and lets the mesh swing. */
  update(dt: number, cam: THREE.Vector3, whole: boolean): void {
    let left = Math.min(dt, 0.1); while (left > 0) { const h = Math.min(left, 0.016); left -= h; for (let i = 0; i < 4; i++) { const q = this.hits.value[i]; this.vel[i] += (-190 * q.w - 11 * this.vel[i]) * h; q.w += this.vel[i] * h; } }
    for (let k = 0; k < 8; k++) { const d = cam.x * CAGE_NORMALS_X[k] + cam.z * CAGE_NORMALS_Z[k], f = this.fades.value; f[k] += ((!whole && d > CAGE_APOTHEM - 0.2 ? 0 : 1) - f[k]) * Math.min(1, dt * 6); if (f[k] > 0.985) f[k] = 1; else if (f[k] < 0.015) f[k] = 0; }
  }
  dispose(): void { for (const d of this.junk) d.dispose(); }
}
