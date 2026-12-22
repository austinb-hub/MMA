/**
 * The building: raised eight-sided cage (geometry from sim/cage so walls are where the sim says), canvas that
 * keeps the night's blood, padded frame, chain-link that gives when somebody hits it, a dark crowd and an overhead rig.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAGE_APOTHEM, CAGE_SIDES } from '../../shared/constants';
import { MatchPhase } from '../../shared/ids';
import type { MatchState } from '../../shared/state';
import { BREAK } from '../../sim/match/timing';
import { uploadSlot } from './damage';
import { CAGE_NORMALS_X, CAGE_NORMALS_Z } from '../../sim/cage';

export const FENCE_H = 1.78, FLOOR_DROP = 1.25;
const HALF = CAGE_APOTHEM * Math.tan(Math.PI / CAGE_SIDES), CORNER = CAGE_APOTHEM / Math.cos(Math.PI / CAGE_SIDES), SPAN = CORNER * 2 + 0.3, LINK = 0.075;
const rng = (s: number) => (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const canvas = (w: number, h: number): CanvasRenderingContext2D => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d')!; };
const tex = (c: CanvasRenderingContext2D, srgb = true): THREE.CanvasTexture => { const t = new THREE.CanvasTexture(c.canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

function matTexture(size: number): THREE.CanvasTexture {
  const c = canvas(size, size), r = rng(4), k = size / SPAN; c.fillStyle = '#b9b6ae'; c.fillRect(0, 0, size, size); c.translate(size / 2, size / 2); c.scale(k, k);
  const oct = (a: number): void => { c.beginPath(); for (let i = 0; i < 8; i++) { const t = ((i + 0.5) * Math.PI) / 4, q = a / Math.cos(Math.PI / 8); c[i ? 'lineTo' : 'moveTo'](Math.sin(t) * q, Math.cos(t) * q); } c.closePath(); };
  c.fillStyle = '#23262c'; oct(CAGE_APOTHEM + 0.2); c.fill(); c.fillStyle = '#7e7b74'; oct(CAGE_APOTHEM - 0.42); c.fill(); c.strokeStyle = '#7d1b22'; c.lineWidth = 0.05; oct(CAGE_APOTHEM - 0.5); c.stroke();
  c.strokeStyle = '#30343c'; c.lineWidth = 0.075; c.beginPath(); c.arc(0, 0, 1.28, 0, 6.3); c.stroke(); c.lineWidth = 0.018; c.beginPath(); c.arc(0, 0, 1.16, 0, 6.3); c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const word = (t: string, x: number, y: number, h: number, a: number, col: string): void => { c.save(); c.translate(x, y); c.rotate(a); c.scale(h / 100, h / 100); c.font = '800 100px Archivo, "Arial Narrow", Arial, sans-serif'; c.fillStyle = col; c.fillText(t, 0, 0); c.restore(); };
  word('CAGEWORK', 0, 0, 0.42, Math.PI / 2, '#23262c'); // reads left to right from the broadcast side
  for (let i = 0; i < 8; i++) { const t = (i * Math.PI) / 4; word(i % 2 ? 'CAGEWORK' : 'EIGHT SIDES', Math.sin(t) * (CAGE_APOTHEM - 0.2), Math.cos(t) * (CAGE_APOTHEM - 0.2), 0.2, -t, i % 2 ? '#c9c5ba' : '#8f8b82'); }
  c.fillStyle = 'rgba(24,62,150,.88)'; c.fillRect(-0.95, -(CAGE_APOTHEM - 0.42), 1.9, 0.16); c.fillStyle = 'rgba(158,22,28,.88)'; c.fillRect(-0.95, CAGE_APOTHEM - 0.58, 1.9, 0.16);
  // years of feet, sweat and scrubbing
  for (let i = 0; i < 900; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 4.4, x = Math.sin(a) * d, y = Math.cos(a) * d, l = 0.03 + r() * 0.22, q = r() * 6.28; c.strokeStyle = `rgba(${r() > 0.5 ? '40,38,36' : '225,222,214'},${0.02 + r() * 0.05})`; c.lineWidth = 0.004 + r() * 0.018; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(q) * l * 0.6 + 0.02, y + Math.sin(q) * l * 0.5, x + Math.cos(q) * l, y + Math.sin(q) * l); c.stroke(); }
  for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 3.6, R = 0.12 + r() * 0.5, x = Math.sin(a) * d, y = Math.cos(a) * d, g = c.createRadialGradient(x, y, 0, x, y, R), old = r() > 0.72; g.addColorStop(0, old ? 'rgba(120,52,40,.10)' : 'rgba(70,64,56,.07)'); g.addColorStop(1, 'rgba(70,64,56,0)'); c.fillStyle = g; c.fillRect(x - R, y - R, R * 2, R * 2); }
  c.setTransform(1, 0, 0, 1, 0, 0); const im = c.getImageData(0, 0, size, size), d = im.data; for (let i = 0; i < d.length; i += 4) { const x = (i / 4) % size, y = (i / 4 / size) | 0, n = ((x ^ y) & 1) * 5 + (r() - 0.5) * 9; d[i] += n; d[i + 1] += n; d[i + 2] += n; } c.putImageData(im, 0, 0); return tex(c);
}
/** One diamond of vinyl-coated wire. */
function linkTexture(): THREE.CanvasTexture {
  const S = 128, c = canvas(S, S), wire = (w: number, col: string, o: number): void => { c.strokeStyle = col; c.lineWidth = w; for (const [a, b, e, f] of [[0, S / 2, S / 2, 0], [S / 2, 0, S, S / 2], [S, S / 2, S / 2, S], [S / 2, S, 0, S / 2]]) { c.beginPath(); c.moveTo(a + o, b + o); c.lineTo(e + o, f + o); c.stroke(); } };
  wire(13, 'rgb(20,20,22)', 0); wire(5, 'rgb(74,76,82)', -2); const t = tex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/** Eight blurred spectators: four sitting still, four with their arms up. R = skin, G = light, A = shape. */
function crowdTexture(): THREE.CanvasTexture {
  const W = 128, H = 160, c = canvas(W * 8, H), r = rng(21); c.filter = 'blur(2.6px)';
  for (let i = 0; i < 8; i++) {
    const x = i * W + W / 2, up = i >= 4, lean = (r() - 0.5) * 8, sh = 27 + r() * 7, hy = 48 + r() * 6; c.save(); c.beginPath(); c.rect(i * W + 2, 0, W - 4, H); c.clip();
    const g = c.createLinearGradient(0, hy, 0, H); g.addColorStop(0, 'rgb(0,235,0)'); g.addColorStop(0.5, 'rgb(0,130,0)'); g.addColorStop(1, 'rgb(0,30,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(x - sh - 4, H); c.quadraticCurveTo(x - sh - 5, hy + 26, x - 11, hy + 17); c.lineTo(x + 11, hy + 17); c.quadraticCurveTo(x + sh + 5, hy + 26, x + sh + 4, H); c.fill();
    if (up) { c.lineCap = 'round'; for (const e of [-1, 1]) { c.strokeStyle = 'rgb(0,170,0)'; c.lineWidth = 11; c.beginPath(); c.moveTo(x + e * (sh - 3), hy + 32); c.lineTo(x + e * (sh + 11 + r() * 5), hy + 4); c.stroke(); c.strokeStyle = 'rgb(255,200,0)'; c.lineWidth = 8; c.beginPath(); c.moveTo(x + e * (sh + 12), hy + 2); c.lineTo(x + e * (sh + 4 + r() * 8), 14 + r() * 10); c.stroke(); } }
    c.fillStyle = 'rgb(255,175,0)'; c.beginPath(); c.ellipse(x + lean * 0.4, hy, 10.5, 14, 0, 0, 6.3); c.fill(); c.fillStyle = 'rgb(255,255,0)'; c.beginPath(); c.ellipse(x + lean * 0.4, hy - 3, 6, 7, 0, 0, 6.3); c.fill(); if (r() < 0.75) { c.fillStyle = 'rgb(40,40,0)'; c.beginPath(); c.ellipse(x + lean * 0.4, hy - 8, 11, 8.5, 0, 3.14, 6.29); c.fill(); } c.restore();
  }
  return tex(c, false);
}

export class Arena {
  readonly group = new THREE.Group(); readonly key: THREE.SpotLight; readonly env: THREE.Texture;
  private readonly fences: { mat: THREE.MeshStandardMaterial; pads: THREE.MeshStandardMaterial }[] = []; private readonly fades: number[] = new Array(8).fill(1);
  private readonly hits = { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -9, 0, 0)) }; private next = 0; private readonly vel = [0, 0, 0, 0];
  private readonly fill = new THREE.DirectionalLight(0xf2f0f4, 0.8); private readonly time = { value: 0 }; private readonly excite = { value: 0 };
  private readonly stain: CanvasRenderingContext2D; private readonly stainTex: THREE.CanvasTexture; private stainDirty = false; private stainWait = 0;
  private readonly crowd: THREE.InstancedMesh; private readonly beams: THREE.Mesh; private readonly stool: THREE.Mesh[]; private readonly junk: { dispose(): void }[] = [];

  constructor(r: THREE.WebGLRenderer, scene: THREE.Scene) {
    const G = this.group, keep = <T extends { dispose(): void }>(x: T): T => { this.junk.push(x); return x; };
    // ---- canvas
    const big = keep(matTexture(2048)); this.stain = canvas(1024, 1024); this.stainTex = keep(tex(this.stain));
    const fg = keep(new THREE.CircleGeometry(CORNER + 0.06, 8, Math.PI / 8)), p = fg.attributes.position, uv = fg.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / SPAN + 0.5, p.getY(i) / SPAN + 0.5);
    const fm = keep(new THREE.MeshStandardMaterial({ map: big, roughness: 0.86 }));
    fm.onBeforeCompile = (s) => {
      s.uniforms.uStain = { value: this.stainTex };
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uStain; float wetB;')
        .replace('#include <map_fragment>', '#include <map_fragment>\nvec4 st = texture2D(uStain, vMapUv); wetB = st.a; diffuseColor.rgb = mix(diffuseColor.rgb, st.a > .002 ? st.rgb : vec3(0.), st.a);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .3, smoothstep(.4, .9, wetB));');
    };
    const floor = new THREE.Mesh(fg, fm); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; G.add(floor);
    // ---- platform
    const dark = keep(new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.8 }));
    const pm = new THREE.Mesh(keep(new THREE.CylinderGeometry(CORNER + 0.95, CORNER + 1.05, FLOOR_DROP, 8, 1, false, Math.PI / 8)), dark); pm.position.y = -FLOOR_DROP / 2 - 0.02; pm.receiveShadow = true; G.add(pm);
    // ---- fence: one draw per panel so the near ones can fade
    const link = keep(linkTexture()), tube = (rad: number, len: number): THREE.CylinderGeometry => new THREE.CylinderGeometry(rad, rad, len, 12, 1), pw = HALF * 2 - 0.12, ph = FENCE_H - 0.16, rows = (ph / LINK).toFixed(2);
    for (let k = 0; k < CAGE_SIDES; k++) {
      const nx = CAGE_NORMALS_X[k], nz = CAGE_NORMALS_Z[k], ry = Math.atan2(nx, nz), pg = keep(new THREE.PlaneGeometry(pw, ph, 22, 14)), u = pg.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) * pw) / LINK, (u.getY(i) * ph) / LINK);
      // Single pass: three.js draws see-through two-sided things twice and looks their shader up again each time, every
      // frame. A flat panel has no back in front of its front, so the second pass bought nothing.
      const m = keep(new THREE.MeshStandardMaterial({ map: link, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.45, metalness: 0.15, depthWrite: false }));
      m.onBeforeCompile = (s) => {
        s.uniforms.uHits = this.hits;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uHits[4];').replace('#include <project_vertex>', `{ vec4 w = modelMatrix * vec4(transformed, 1.); float edge = smoothstep(0., .18, uv.y / ${rows}) * smoothstep(1., .82, uv.y / ${rows}); for (int i = 0; i < 4; i++) { vec3 d = w.xyz - uHits[i].xyz; transformed.z += uHits[i].w * edge * exp(-dot(d, d) * 1.7); } }\n#include <project_vertex>`);
      };
      m.customProgramCacheKey = () => 'fence'; const f = new THREE.Mesh(pg, m); f.position.set(nx * CAGE_APOTHEM, FENCE_H / 2, nz * CAGE_APOTHEM); f.rotation.y = ry; f.renderOrder = 5; G.add(f);
      const pads = keep(new THREE.MeshStandardMaterial({ color: 0x16171b, roughness: 0.42, transparent: true })) /* always: switching it on for a fade would compile a second shader in the middle of a fight */, top = tube(0.075, HALF * 2), bot = new THREE.BoxGeometry(HALF * 2, 0.11, 0.13), post = tube(0.115, FENCE_H + 0.06); top.rotateZ(Math.PI / 2); top.translate(0, FENCE_H, 0); bot.translate(0, 0.055, 0.03); post.translate(HALF, (FENCE_H + 0.06) / 2, 0.02);
      const P = new THREE.Mesh(keep(mergeGeometries([top, bot, post])), pads); P.position.set(nx * CAGE_APOTHEM, 0, nz * CAGE_APOTHEM); P.rotation.y = ry; P.castShadow = true; P.receiveShadow = true; G.add(P); this.fences.push({ mat: m, pads });
    }
    // ---- hall and crowd
    const hall = new THREE.Mesh(keep(new THREE.CircleGeometry(40, 40)), keep(new THREE.MeshStandardMaterial({ color: 0x030304, roughness: 1 }))); hall.rotation.x = -Math.PI / 2; hall.position.y = -FLOOR_DROP; G.add(hall);
    // Out of focus on purpose: soft painted people on cards, back rows drawn first. One draw call.
    const at = keep(crowdTexture()), card = keep(new THREE.PlaneGeometry(0.95, 1.18)); card.translate(0, 0.59, 0);
    const cm = keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uMap: { value: at }, uT: this.time, uEx: this.excite },
      vertexShader: `attribute vec4 who; uniform float uT, uEx; varying vec2 vU; varying vec4 vW; varying float vD; void main(){ float ph = who.y * 6.283; vec3 p = position; p.x += .02 * sin(uT * .8 + ph) * p.y; p.y += uEx * (.04 + .12 * who.y) * abs(sin(uT * (4.5 + 2.5 * who.z) + ph)); vU = vec2((uv.x + mod(floor(who.x + step(1.4, uEx + who.y) * 4.), 8.)) / 8., uv.y); vW = who; vec4 m = modelViewMatrix * instanceMatrix * vec4(p, 1.); vD = -m.z; gl_Position = projectionMatrix * m; }`,
      fragmentShader: `uniform sampler2D uMap; uniform float uT; varying vec2 vU; varying vec4 vW; varying float vD; void main(){ vec4 t = texture2D(uMap, vU); if (t.a < .02) discard; vec3 cloth = .5 + .5 * cos(6.283 * (vW.z + vec3(0., .33, .62))); cloth = mix(vec3(.35), cloth, .35) * (.25 + .75 * vW.w); vec3 skin = mix(vec3(.36, .23, .17), vec3(.78, .56, .45), vW.y); vec3 c = mix(cloth, skin, t.r) * t.g; float far = smoothstep(27., 8., vD); vec3 o = c * (.03 + .11 * far * far);
        float edge = t.a * (1. - texture2D(uMap, vU + vec2(-.006, .035)).a); o += edge * mix(vec3(.10, .16, .30), vec3(.30, .20, .12), step(.7, vW.z)) * (.12 + .3 * far) * (.5 + vW.y); // light spilling from the rig behind them
        vec2 q = vec2(fract(vU.x * 8.), vU.y) - vec2(.36 + .28 * vW.y, .40 + .12 * vW.z); float on = step(.90, vW.w) * step(.25, fract(vW.y * 7. + uT * .03)); o += on * vec3(.55, .68, .9) * smoothstep(.030, .012, abs(q.x)) * smoothstep(.024, .010, abs(q.y)); // phones
        gl_FragColor = vec4(o, t.a); }`,
    }));
    const N = 1500, rr = rng(9), M = new THREE.Matrix4(), q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), who = new Float32Array(N * 4); this.crowd = new THREE.InstancedMesh(card, cm, N); let n = 0;
    for (let row = 12; row >= 0; row--) {
      const R = 8.4 + row * 0.95 + (row > 3 ? 0.9 : 0), y = -FLOOR_DROP - 0.12 + Math.max(0, row - 1) * 0.36, cnt = Math.floor((6.283 * R) / 0.56);
      for (let i = 0; i < cnt && n < N; i++) {
        if (rr() < 0.08) continue; const a = ((i + (row % 2) * 0.5) / cnt) * 6.283 + (rr() - 0.5) * 0.02; if (Math.abs(((a / (Math.PI / 2)) % 1) - 0.5) < 0.03 && row > 0) continue; // aisles
        V.set(Math.sin(a) * R, y + (rr() - 0.5) * 0.12, Math.cos(a) * R); q.setFromAxisAngle(Y, a + Math.PI); const k = 0.95 + rr() * 0.2; S.set(k, k, k); this.crowd.setMatrixAt(n, M.compose(V, q, S)); who.set([Math.floor(rr() * 4), rr(), rr(), rr()], n * 4); n++;
      }
    }
    card.setAttribute('who', new THREE.InstancedBufferAttribute(who, 4)); this.crowd.count = n; this.crowd.frustumCulled = false; this.crowd.renderOrder = -1; G.add(this.crowd);
    // ---- corner stools
    { const seat = new THREE.CylinderGeometry(0.19, 0.17, 0.07, 20), leg = new THREE.CylinderGeometry(0.05, 0.16, 0.36, 12); seat.translate(0, 0.385, 0); leg.translate(0, 0.18, 0); const g = keep(mergeGeometries([seat, leg])); this.stool = [0x16305e, 0x6b1218].map((c) => { const q = new THREE.Mesh(g, keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 }))); q.castShadow = q.receiveShadow = true; q.visible = false; G.add(q); return q; }); }
    // ---- rig overhead
    const truss: THREE.BufferGeometry[] = []; for (let k = 0; k < 8; k++) { const a = ((k + 0.5) * Math.PI) / 4, b = new THREE.BoxGeometry(3.9, 0.12, 0.12); b.translate(0, 0, 4.55); b.rotateY((k * Math.PI) / 4); b.translate(0, 6.6, 0); const h = new THREE.BoxGeometry(0.1, 6, 0.1); h.translate(Math.sin(a) * 4.9, 9.5, Math.cos(a) * 4.9); truss.push(b, h); } G.add(new THREE.Mesh(keep(mergeGeometries(truss)), dark));
    const lg: THREE.BufferGeometry[] = []; for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.283, b = new THREE.CylinderGeometry(0.15, 0.19, 0.16, 10); b.translate(Math.sin(a) * 4.5, 6.45, Math.cos(a) * 4.5); lg.push(b); } G.add(new THREE.Mesh(keep(mergeGeometries(lg)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.9, 4.6) }))));
    const bg: THREE.BufferGeometry[] = []; for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283 + 0.2, b = new THREE.CylinderGeometry(0.16, 1.5, 6.4, 14, 1, true); b.translate(0, -3.2, 0); b.rotateX(-0.42); b.rotateY(a); b.translate(Math.sin(a) * 4.5, 6.4, Math.cos(a) * 4.5); bg.push(b); }
    const bm = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, vertexShader: 'varying vec3 vN, vV; varying float vY; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -m.xyz; vY = position.y; gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec3 vN, vV; varying float vY; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(1., .97, .9) * pow(f, 3.) * smoothstep(.4, 6.4, vY) * .022, 1.); }' })); this.beams = new THREE.Mesh(keep(mergeGeometries(bg)), bm); this.beams.renderOrder = 8; G.add(this.beams);
    // ---- light
    const key = (this.key = new THREE.SpotLight(0xfff2e0, 470, 0, 0.72, 0.5, 2)); key.position.set(-1.7, 8.6, -1.1); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 4; key.shadow.camera.far = 11; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.018; key.shadow.radius = 2.6; G.add(key, key.target);
    const rim = new THREE.DirectionalLight(0xc4d8ff, 1.5); rim.position.set(5, 5.5, 2.5); const rim2 = new THREE.DirectionalLight(0xffe0c0, 0.75); rim2.position.set(-4, 4, -5); G.add(this.fill, this.fill.target, rim, rim2, new THREE.HemisphereLight(0xdfe4ee, 0x6f6a62, 0.2));
    this.env = keep(environment(r)); scene.environment = this.env; scene.environmentIntensity = 0.3; scene.add(G);
  }
  /** Everything that is sometimes hidden, shown for the pre-warm; `false` puts it away again. */
  warm(on: boolean): void { for (const q of this.stool) q.visible = on; }
  /** Corner stools come out while a man is resting. */
  stools(s: MatchState): void { const on = s.phase === MatchPhase.RoundBreak && s.phaseT > 150 && s.phaseT < BREAK.walkOut - 40; for (let i = 0; i < 2; i++) { const q = this.stool[i], f = s.fighters[i]; q.visible = on && Math.hypot(f.vx, f.vz) < 0.05; if (q.visible) q.position.set(f.x, 0, f.z); } }
  /** Somebody hit the fence at a world point. */
  hitFence(x: number, y: number, z: number, power: number): void { const i = this.next++ % 4, h = this.hits.value[i], k = Math.round(Math.atan2(x, z) / (Math.PI / 4)) * (Math.PI / 4), push = CAGE_APOTHEM - (x * Math.sin(k) + z * Math.cos(k)); h.set(x + Math.sin(k) * push, y, z + Math.cos(k) * push, h.w); this.vel[i] = 1.4 + 3.4 * power; }
  /** Drops land on the canvas and stay all night. */
  blood(x: number, z: number, amount: number, dx: number, dz: number, seed: number): void {
    const c = this.stain, S = 1024 / SPAN, r = rng(seed * 7919 + 13), n = 2 + Math.floor(amount * 9);
    for (let i = 0; i < n; i++) { const d = r() * (0.12 + amount * 0.8), s = (r() - 0.5) * 0.5, X = (x + dx * d + dz * s * d) * S + 512, Y = (z + dz * d - dx * s * d) * S + 512, q = (0.004 + 0.013 * r() * amount) * S; c.fillStyle = `rgba(${92 + r() * 30},10,10,${0.45 + 0.45 * r()})`; c.beginPath(); c.ellipse(X, Y, q * (1 + r()), q, Math.atan2(dz, dx), 0, 6.3); c.fill(); }
    this.stainDirty = true;
  }
  /** Fades panels that stand between the lens and the fight. */
  update(dt: number, cam: THREE.Vector3, fx: number, fz: number, excitement: number): void {
    this.time.value += dt; this.excite.value += (excitement - this.excite.value) * Math.min(1, dt * 3); this.stainWait -= dt; if (this.stainDirty && this.stainWait < 0 && uploadSlot()) { this.stainTex.needsUpdate = true; this.stainDirty = false; this.stainWait = 0.4; }
    const h = Math.min(dt, 0.03); for (let i = 0; i < 4; i++) { const q = this.hits.value[i]; this.vel[i] += (-190 * q.w - 11 * this.vel[i]) * h; q.w += this.vel[i] * h; }
    this.key.target.position.set(fx * 0.7, 0, fz * 0.7); this.fill.position.set(cam.x, 1.2, cam.z); this.fill.target.position.set(fx, 1.2, fz); // faces are lit from the camera side so eyes read under an overhead key
    for (let k = 0; k < 8; k++) { const d = cam.x * CAGE_NORMALS_X[k] + cam.z * CAGE_NORMALS_Z[k], f = (this.fades[k] += ((d > CAGE_APOTHEM - 0.1 ? 0 : 1) - this.fades[k]) * Math.min(1, dt * 6)), F = this.fences[k]; F.mat.opacity = f; F.mat.visible = f > 0.02; F.pads.opacity = f; F.pads.visible = f > 0.02; F.pads.depthWrite = f > 0.6; }
  }
  setQuality(shadow: number, crowd: boolean, beams: boolean): void { const s = this.key.shadow; if (s.mapSize.x !== shadow) { s.mapSize.set(shadow, shadow); s.map?.dispose(); s.map = null; } this.crowd.count = Math.min(this.crowd.instanceMatrix.count, crowd ? 1500 : 700); this.beams.visible = beams; }
  dispose(): void { for (const d of this.junk) d.dispose(); this.crowd.dispose(); this.key.dispose(); }
}
/** Image-based light: black hall, ring of overhead softboxes, warm bounce off the canvas. `studio` = the select screen. */
export function environment(r: THREE.WebGLRenderer, studio = false): THREE.Texture {
  const s = new THREE.Scene(), box = (w: number, h: number, x: number, y: number, z: number, c: number, i: number): void => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.background = new THREE.Color(studio ? 0x9a9b9e : 0x0b0c10); if (studio) { box(6, 4, 0, 7, 3, 0xffffff, 6); box(3, 6, -7, 2, 2, 0xfff3e2, 3.5); box(2, 6, 7, 2, -3, 0xdde8ff, 4); } else for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; box(2.2, 1.4, Math.sin(a) * 5, 6.4, Math.cos(a) * 5, 0xfff4e6, 9); }
  box(14, 14, 0, -2.4, 0, studio ? 0xd0cec8 : 0x9c968b, studio ? 0.9 : 0.5);
  const g = new THREE.PMREMGenerator(r), t = g.fromScene(s, 0.03).texture; g.dispose(); s.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); return t;
}
