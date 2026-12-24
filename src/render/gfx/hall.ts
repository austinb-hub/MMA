/**
 * The building round the cage: floor seats, two tiers, ribbon and screens, the walk-out ramp, the people who work at the
 * cage, and a crowd that has just seen what you have seen.
 *
 * It is drawn first and by itself into a smaller picture, softened by a round aperture, and laid behind the cage. That is
 * what a long broadcast lens does to it, it keeps the eye on the fighters, and it makes a hall full of people cost six
 * draw calls and a fraction of the pixels.
 */
import * as THREE from 'three';
import { CAGE_APOTHEM } from '../../shared/constants';
import { MatchPhase } from '../../shared/ids';
import type { MatchState } from '../../shared/state';
import { Cheer, type Night } from '../../sim/night';
import { BOARD_FRAG, BOARD_VERT, type Bill, BoardGeometry, boardSheet } from './boards';
import { Pile, linear, seeded } from './kit3';
import { ATLAS, type Cards, type People, type Placed, crowdOf, drawCards } from './people';

/** The hall's floor below the canvas. */
export const FLOOR_DROP = 1.25;
const TAU = Math.PI * 2, F = -FLOOR_DROP, SEATS = { from: 10.3, rows: 6, pitch: 0.95 }, LOWER = { from: 17, rows: 10, pitch: 0.86, y: -0.25, rise: 0.355 }, UPPER = { from: 26.9, rows: 12, pitch: 0.86, y: 5.35, rise: 0.56 }, RIBBON = { r: 26, y0: 4.35, y1: 5.15 };
/** Direction of the walk-out ramp (yaw convention) and its half width. */
export const RAMP = { yaw: 2.2, half: 1.6, from: 7.2, to: 19.5 };
const LIGHT = /* glsl */`
uniform float uHouse, uShow; uniform vec3 uGlow; uniform vec3 uEye;
// spill from the rig over the cage, what the house leaves on, light from behind the stands, and the ribbon's glow
vec3 hallLight(vec3 p, vec3 n, float ao){ vec3 d = vec3(0., 5.5, 0.) - p; float r = length(p.xz), l = length(d); d /= l; float spill = 26. / (l * l) * smoothstep(34., 7., r) * (max(0., dot(n, d)) * .8 + .2);
  vec3 o = normalize(vec3(p.x, 0., p.z) + 1e-4); float back = pow(max(0., dot(n, normalize(o * .8 + vec3(0., .75, 0.)))), 1.6);
  return ao * (vec3(1., .93, .84) * spill + uHouse * vec3(.045, .06, .10) * (.55 + .45 * n.y)) + uHouse * vec3(.16, .22, .42) * back * .5 + uGlow * .05 * smoothstep(9., 2., abs(p.y - 4.6)) * smoothstep(10., 24., r); }
vec3 haze(vec3 c, vec3 p){ float d = distance(p, uEye), k = 1. - exp(-d * .021); return mix(c, vec3(.0085, .0115, .020) * (.6 + uHouse) + uGlow * .004, k); }`;

export class Hall {
  /** Drawn behind everything in the main picture. */ readonly backdrop: THREE.Mesh;
  private readonly scene = new THREE.Scene(); private readonly cam = new THREE.PerspectiveCamera(); private readonly sharp: THREE.WebGLRenderTarget; private readonly soft: THREE.WebGLRenderTarget; private readonly post = new THREE.Scene(); private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private readonly blur: THREE.ShaderMaterial;
  private readonly u = { uT: { value: 0 }, uEx: { value: 0.1 }, uBeat: { value: 0 }, uHouse: { value: 1 }, uShow: { value: 0 }, uGlow: { value: new THREE.Color() }, uEye: { value: new THREE.Vector3() }, uFlash: { value: 0 }, uClock: { value: new THREE.Vector4() }, uCall: { value: 0 }, uFor: { value: 0 }, uGain: { value: 1.25 } };
  private readonly crowd: THREE.InstancedMesh; private readonly cards: Cards; private sheet: THREE.Texture | null = null; private readonly boards: THREE.ShaderMaterial; private readonly beams: THREE.Mesh; private readonly junk: { dispose(): void }[] = []; private readonly all: number; private readonly dir = new THREE.Vector3();
  /** How far out of focus the hall is, share of the picture height. */ focus = 0.0085; /** Exposure for the house in this shot. */ bright = 1; private house = 1;

  constructor(gl: THREE.WebGLRenderer, people: People) {
    const keep = <T extends { dispose(): void }>(x: T): T => { this.junk.push(x); return x; }, half = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.sharp = keep(new THREE.WebGLRenderTarget(960, 540, half)); this.soft = keep(new THREE.WebGLRenderTarget(960, 540, { ...half, depthBuffer: false }));
    this.scene.add(new THREE.Mesh(keep(this.building()), keep(new THREE.ShaderMaterial({ vertexColors: true, uniforms: this.u, vertexShader: 'attribute float extra; varying vec3 vC, vN, vP; varying float vE; void main(){ vC = color; vN = normal; vP = position; vE = extra; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `${LIGHT} varying vec3 vC, vN, vP; varying float vE; void main(){ vec3 c = vC * (hallLight(vP, normalize(vN + vec3(1e-4, 2e-4, 0.)), 1.) + vE); gl_FragColor = vec4(haze(c, vP), 1.); }` }))));
    // ---- the people at work round the cage, solid
    this.scene.add(new THREE.Mesh(keep(crowdOf(people, workers())), keep(new THREE.ShaderMaterial({ vertexColors: true, uniforms: this.u, vertexShader: 'attribute vec3 life; uniform float uT, uEx; varying vec3 vC, vN, vP; varying float vS; void main(){ vC = color; vN = normal; vS = life.x; vec3 p = position; float k = life.z * life.z; p.x += .006 * sin(uT * 1.3 + life.y * 40.) * k; p.z += .006 * cos(uT * 1.1 + life.y * 61.) * k; vP = p; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }', fragmentShader: `${LIGHT} varying vec3 vC, vN, vP; varying float vS; void main(){ vec3 n = normalize(vN + vec3(1e-4, 2e-4, 0.)); gl_FragColor = vec4(haze(vC * hallLight(vP, n, vS * vS), vP), 1.); }` }))));
    // ---- the crowd
    this.cards = drawCards(gl, people); this.junk.push(this.cards.colour, this.cards.light); const seats = this.seats(), card = keep(new THREE.PlaneGeometry(ATLAS.w, ATLAS.h)); card.translate(0, ATLAS.h / 2 - ATLAS.foot, 0); card.setAttribute('who', new THREE.InstancedBufferAttribute(seats.who, 4));
    const cm = keep(new THREE.ShaderMaterial({
      transparent: true, depthWrite: true, uniforms: { ...this.u, uC: { value: this.cards.colour.texture }, uL: { value: this.cards.light.texture } },
      vertexShader: /* glsl */`attribute vec4 who; uniform float uT, uEx, uBeat, uFlash; uniform vec3 uEye; varying vec2 vU, vQ; varying vec4 vW; varying vec3 vP; varying float vF, vB; float h(float n){ return fract(sin(n * 91.7) * 43758.5453); }
        void main(){ vec3 b = (instanceMatrix * vec4(0., 0., 0., 1.)).xyz, e = uEye - b; vec2 r = normalize(vec2(e.z, -e.x)), in_ = -normalize(b.xz); vB = step(dot(e.xz, in_), 0.); float up = clamp(uEx, 0., 1.), pose = step(.5, who.z); if (up > .16 + .55 * who.y) pose = 2.; if (up > .40 + .58 * who.y) pose = 3.;
          float person = floor(who.x * 12.), cell = person * 4. + pose, t = uT * (5.5 + 2.5 * who.z) + who.w * 6.28, live = step(1.5, pose); vec3 p = position; float s = .94 + .13 * h(who.w + 3.); p *= s; p.y += live * .05 * abs(sin(t)) * up + uBeat * .07 * who.y; p.x += .012 * sin(uT * .7 + who.w * 6.28) * p.y; // chants move the whole stand at once
          float flip = step(.5, h(who.w + 7.)) * 2. - 1.; vQ = uv; vU = (vec2(mod(cell, ${ATLAS.cols}.), ${ATLAS.rows - 1}. - floor(cell / ${ATLAS.cols}.) - vB * 6.) + clamp(vec2((uv.x - .5) * flip + .5, uv.y), .01, .99)) / vec2(${ATLAS.cols}., ${ATLAS.rows}.); vW = who; vec3 w = b + vec3(r.x * p.x, p.y, r.y * p.x); vP = w; float n = uT * 7. + who.w * 3.; vF = step(1. - uFlash, h(who.x * 13. + who.y * 7. + floor(n) * .137)) * exp(-5. * fract(n)); // a tube fires and is gone
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: `${LIGHT} uniform sampler2D uC, uL; uniform float uT, uEx; varying vec2 vU, vQ; varying vec4 vW; varying vec3 vP; varying float vF, vB; void main(){ vec4 c = texture2D(uC, vU); vec2 fq = vQ - vec2(.5 + (vW.y - .5) * .2, .53); float fr = dot(fq * vec2(1.72, 2.36), fq * vec2(1.72, 2.36)), flash = vF * (exp(-fr * 900.) + .10 * exp(-fr * 60.)); if (c.a < .35 && flash < .01) discard; vec4 l = texture2D(uL, vU); vec3 a = c.rgb / max(c.a, .4); a *= a;
        vec3 dye = .5 + .5 * cos(6.283 * (vW.w + vec3(0., .33, .62))); a = mix(a, mix(vec3(.16, .17, .20), dye, .16 + .18 * step(.85, vW.y)) * (.07 + .42 * vW.z * vW.z), l.b * step(.3, fract(vW.x * 12.))) * mix(1., .55 + .9 * vW.w, .5);
        vec3 inw = -normalize(vec3(vP.x, 0., vP.z)); float r = length(vP.xz), spill = 26. / (dot(vP, vP) + 20.) * smoothstep(36., 7., r) * mix(1., .15, vB); vec3 o = a * (vec3(1., .93, .84) * spill * (l.r + .1) + uHouse * vec3(.05, .066, .11) * (.4 + l.r)) + (a * .7 + .06) * uHouse * vec3(.22, .30, .55) * l.g * .62 + a * uGlow * .10 * l.r * smoothstep(8., 1., abs(vP.y - 4.4));
        float on = step(.93, fract(vW.w * 17. + floor(uT * .11 + vW.x * 9.) * .37)) * (1. - vB); vec2 q = abs(vQ - vec2(.5 + (vW.y - .5) * .12, .50)); o += on * vec3(.22, .30, .42) * step(q.x, .022) * step(q.y, .026); // phones in dark rows
        o += flash * vec3(17., 18.5, 21.); gl_FragColor = vec4(haze(o, vP), 1.); }`,
    }));
    this.all = seats.n; this.crowd = new THREE.InstancedMesh(card, cm, seats.n); this.crowd.instanceMatrix = new THREE.InstancedBufferAttribute(seats.m, 16); this.crowd.frustumCulled = false; this.scene.add(this.crowd);
    // ---- boards, screens and lamps
    this.boards = keep(new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...this.u, uSheet: { value: null as THREE.Texture | null } }, vertexShader: BOARD_VERT, fragmentShader: BOARD_FRAG.replace('void main(){', `${LIGHT.replace('uniform float uHouse, uShow; ', 'uniform float uHouse; ')} void main(){`).replace(/gl_FragColor = vec4\((.*), 1\.\);\n}$/, 'gl_FragColor = vec4(haze($1, vP), 1.);\n}') })); this.scene.add(Object.assign(new THREE.Mesh(keep(signs()), this.boards), { name: 'hall-boards' }));
    // ---- coloured beams that sweep the house before the fight and after it
    const P = new Pile(); for (let k = 0; k < 14; k++) { const a = (k / 14) * TAU, g = new THREE.CylinderGeometry(0.12, 1.5, 17, 10, 1, true); g.translate(0, -8.5, 0); g.rotateX(-0.75 - 0.12 * (k % 3)); g.rotateY(a); P.add(g, new THREE.Matrix4().setPosition(Math.sin(a) * 10, 14, Math.cos(a) * 10), k % 2 ? linear(0x3a66ff) : linear(0xff4a3a), 0); }
    this.beams = new THREE.Mesh(keep(P.build()), keep(new THREE.ShaderMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, uniforms: this.u, vertexShader: 'varying vec3 vC, vN, vV; varying float vY; uniform float uT; void main(){ float a = .16 * sin(uT * .5 + floor(atan(position.x, position.z) * 2.2)); vec3 p = position; p.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xz; vec4 m = modelViewMatrix * vec4(p, 1.); vC = color; vN = normalMatrix * normal; vV = -m.xyz; vY = position.y; gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec3 vC, vN, vV; varying float vY; uniform float uShow; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vC * pow(f, 2.5) * smoothstep(-1., 14., vY) * .09 * uShow, 1.); }' }))); this.scene.add(this.beams); this.crowd.name = 'crowd'; this.beams.name = 'hall-beams'; this.beams.renderOrder = 3; for (const o of this.scene.children) o.frustumCulled = false;
    // ---- the lens
    this.blur = keep(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uTaps: { value: 26 }, uS: { value: this.sharp.texture }, uR: { value: new THREE.Vector2() } }, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy * 2., 0., 1.); }', fragmentShader: 'uniform sampler2D uS; uniform vec2 uR; uniform int uTaps; varying vec2 vU; void main(){ vec3 c = vec3(0.); for (int i = 0; i < 40; i++) { if (i >= uTaps) break; float f = float(i) + .5, r = sqrt(f / float(uTaps)), a = f * 2.39996323; c += texture2D(uS, vU + uR * r * vec2(cos(a), sin(a))).rgb; } gl_FragColor = vec4(c / float(uTaps), 1.); }' }));
    const sq = keep(new THREE.PlaneGeometry(1, 1)), bm = new THREE.Mesh(sq, this.blur); bm.frustumCulled = false; this.post.add(bm);
    this.backdrop = new THREE.Mesh(sq, keep(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uS: { value: this.soft.texture } }, vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy * 2., 1., 1.); }', fragmentShader: 'uniform sampler2D uS; varying vec2 vU; void main(){ gl_FragColor = vec4(texture2D(uS, vU).rgb, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }))); this.backdrop.frustumCulled = false; this.backdrop.renderOrder = -1000; this.backdrop.name = 'hall-behind-the-cage'; bm.name = 'hall-lens'; ['hall-building', 'hall-workers'].forEach((n, i) => { this.scene.children[i].name = n; });
  }
  /** Who fights tonight, for the screens. */
  bill(b: Bill): void { this.sheet?.dispose(); this.sheet = boardSheet(b); this.boards.uniforms.uSheet.value = this.sheet; }

  /** Rows, steps, walls and rails. Rows are only seen as bands of dark between people, so they are plain. */
  private building(): THREE.BufferGeometry {
    const P = new Pile(), N = 64, at = (r: number, a: number, y: number): number[] => [Math.sin(a) * r, y, Math.cos(a) * r], dark = linear(0x24262c), step = linear(0x34373f), wall = linear(0x17181d);
    const ring = (r0: number, y0: number, r1: number, y1: number, c: THREE.Color, e = 0, gap?: (a: number) => boolean): void => { for (let i = 0; i < N; i++) { const a = (i / N) * TAU, b = ((i + 1) / N) * TAU; if (gap?.((a + b) / 2)) continue; P.quad(at(r0, b, y0), at(r0, a, y0), at(r1, a, y1), at(r1, b, y1), c, [e, e, e, e]); } };
    ring(3, F, 9, F, linear(0x1b1c20)); ring(9, F, LOWER.from, F, linear(0x202228));
    ring(9.45, F, 9.45, F + 0.95, linear(0x0d0e11), 0, (a) => Math.abs(turn(a, RAMP.yaw)) < 0.24); // crowd barrier
    ring(LOWER.from, F, LOWER.from, LOWER.y, wall); for (let i = 0; i < LOWER.rows; i++) { const r = LOWER.from + i * LOWER.pitch, y = LOWER.y + i * LOWER.rise; ring(r, y, r + LOWER.pitch, y, step); ring(r + LOWER.pitch, y, r + LOWER.pitch, y + LOWER.rise, dark); }
    const top = LOWER.y + LOWER.rows * LOWER.rise, back = LOWER.from + LOWER.rows * LOWER.pitch; ring(back, top - 0.4, back, RIBBON.y0 - 0.2, linear(0x0c0d10)); ring(RIBBON.r - 0.5, RIBBON.y0 - 0.2, RIBBON.r + 1, RIBBON.y0 - 0.2, linear(0x0c0d10)); ring(RIBBON.r + 0.05, RIBBON.y0 - 0.2, RIBBON.r + 0.05, UPPER.y + 0.55, linear(0x101116));
    for (let i = 0; i < UPPER.rows; i++) { const r = UPPER.from + i * UPPER.pitch, y = UPPER.y + i * UPPER.rise; ring(r, y, r + UPPER.pitch, y, step); ring(r + UPPER.pitch, y, r + UPPER.pitch, y + UPPER.rise, dark); }
    const R = UPPER.from + UPPER.rows * UPPER.pitch, Y = UPPER.y + UPPER.rows * UPPER.rise; ring(R, Y - 0.6, R, Y + 6, linear(0x121319)); ring(R, Y + 6, 0.1, 21, linear(0x08090b));
    // doors into the stands with light behind them, step lights down the aisles
    for (let k = 0; k < 8; k++) { const a = ((k + 0.5) * TAU) / 8, c = Math.cos(a), s = Math.sin(a); for (let i = 0; i < LOWER.rows; i++) for (const e of [-0.55, 0.55]) { const r = LOWER.from + i * LOWER.pitch + 0.02, y = LOWER.y + i * LOWER.rise; P.box(s * r + c * e, y - 0.04, c * r - s * e, 0.10, 0.03, 0.05, linear(0xffc890), a, 2.2); }  }
    for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU; P.box(Math.sin(a) * (R - 0.1), Y + 2.6, Math.cos(a) * (R - 0.1), 0.5, 0.06, 0.06, linear(0x9fb4e8), a, 0.7); }
    // hanging steel
    for (const [r, y] of [[10, 14.2], [16, 15.5]]) for (let k = 0; k < 16; k++) { const a = ((k + 0.5) / 16) * TAU, w = 2 * r * Math.tan(Math.PI / 16) + 0.1; P.box(Math.sin(a) * r, y, Math.cos(a) * r, w, 0.35, 0.35, linear(0x2b2d33), a); P.box(Math.sin(a) * r, y - 0.32, Math.cos(a) * r, 0.34, 0.3, 0.34, linear(0x101114), a); }
    // ---- the ramp, its stage and the steel round the entrance
    const sx = Math.sin(RAMP.yaw), cz = Math.cos(RAMP.yaw), mid = (RAMP.from + RAMP.to) / 2; P.box(sx * mid, F + 0.2, cz * mid, RAMP.half * 2, 0.4, RAMP.to - RAMP.from, linear(0x1a1b20), RAMP.yaw); for (const e of [-1, 1]) { P.box(sx * mid + cz * e * RAMP.half, F + 0.42, cz * mid - sx * e * RAMP.half, 0.07, 0.05, RAMP.to - RAMP.from, linear(0x5a86ff), RAMP.yaw, 1.6); P.box(sx * (RAMP.to + 0.9) + cz * e * 5.6, F + 3.4, cz * (RAMP.to + 0.9) - sx * e * 5.6, 0.45, 6.8, 0.45, linear(0x2b2d33), RAMP.yaw); } P.box(sx * (RAMP.to + 0.9), F + 6.9, cz * (RAMP.to + 0.9), 11.6, 0.45, 0.45, linear(0x2b2d33), RAMP.yaw);
    // ---- tables: officials on three sides, the commentators opposite the main camera
    for (const t of TABLES) { P.box(Math.sin(t.yaw) * t.r + Math.cos(t.yaw) * (t.off ?? 0), F + 0.38, Math.cos(t.yaw) * t.r - Math.sin(t.yaw) * (t.off ?? 0), t.w, 0.76, 0.62, linear(0x0f1013), t.yaw); P.box(Math.sin(t.yaw) * t.r + Math.cos(t.yaw) * (t.off ?? 0), F + 0.77, Math.cos(t.yaw) * t.r - Math.sin(t.yaw) * (t.off ?? 0), t.w + 0.04, 0.03, 0.68, linear(0x2a2c33), t.yaw); }
    for (const p of PLATFORMS) { const x = Math.sin(p.yaw) * p.r, z = Math.cos(p.yaw) * p.r; P.box(x, F + p.h / 2, z, 1.3, p.h, 1.2, linear(0x141519), p.yaw); for (const e of [-0.62, 0.62]) P.box(x + Math.cos(p.yaw) * e, F + p.h + 0.5, z - Math.sin(p.yaw) * e, 0.04, 1, 1.1, linear(0x3a3d45), p.yaw); }
    return P.build();
  }
  /** Where everybody sits. In an order that can be cut short anywhere without leaving a hole. */
  private seats(): { m: Float32Array; who: Float32Array; n: number } {
    const r = seeded(9), list: number[][] = [], put = (R: number, y: number, floor: boolean): void => { const n = Math.floor((TAU * R) / 0.56); for (let i = 0; i < n; i++) { const a = ((i + 0.5 * (Math.round(R * 7) % 2)) / n) * TAU + (r() - 0.5) * 0.008; if (r() < 0.035) continue; if (Math.abs(turn(a, RAMP.yaw)) * R < RAMP.half + 0.7 + (R > 18 ? 4.6 : 0) && R < 26) continue; const aisle = Math.abs(((a / (TAU / 8)) % 1) - 0.5) * (TAU / 8) * R; if (aisle < (floor ? 0.7 : 0.75)) continue; list.push([Math.sin(a) * R, y, Math.cos(a) * R, r()]); } };
    for (let i = 0; i < SEATS.rows; i++) put(SEATS.from + i * SEATS.pitch, F, true); for (let i = 0; i < LOWER.rows; i++) put(LOWER.from + 0.35 + i * LOWER.pitch, LOWER.y + i * LOWER.rise, false); for (let i = 0; i < UPPER.rows; i++) put(UPPER.from + 0.35 + i * UPPER.pitch, UPPER.y + i * UPPER.rise, false);
    list.sort((a, b) => a[3] - b[3]); const m = new Float32Array(list.length * 16), who = new Float32Array(list.length * 4), M = new THREE.Matrix4(); list.forEach((q, i) => { M.makeTranslation(q[0], q[1] + (r() - 0.5) * 0.05, q[2]).toArray(m, i * 16); who.set([r(), r(), r(), r()], i * 4); }); return { m, who, n: list.length };
  }

  /** Everything here follows from the fight's clock and the shared log, so both players see the same house. */
  update(dt: number, s: MatchState, tick: number, night: Night): void {
    const u = this.u, t = tick / 60, age = (tick - night.cheerTick) / 60, p = night.cheerPower, roar = night.cheer === Cheer.Roar ? p * Math.max(0, 1 - age / 5) : night.cheer === Cheer.Ooh ? 0.45 * p * Math.max(0, 1 - age / 1.6) : 0, want = Math.min(1, night.heat * 0.75 + roar * 0.65), k = 1 - Math.exp(-dt / 0.22);
    u.uT.value = t; u.uEx.value += (want - u.uEx.value) * k; const chant = night.cheer === Cheer.Chant && age >= 0 && age < 12 ? Math.min(1, age, 12 - age) : 0; u.uBeat.value = chant * Math.max(0, Math.sin(age * TAU * 1.05)); const intro = s.phase === MatchPhase.Intro, after = s.phase === MatchPhase.Stopped || s.phase === MatchPhase.Decision || s.phase === MatchPhase.Over;
    const show = intro ? 1 : after ? 0.8 : s.phase === MatchPhase.RoundBreak ? 0.35 : 0, ease = 1 - Math.exp(-dt / 0.5); u.uShow.value += (show - u.uShow.value) * ease; this.beams.visible = u.uShow.value > 0.02; this.house += ((intro ? 0.75 : after ? 1.4 : s.phase === MatchPhase.RoundBreak ? 1.3 : 0.85) - this.house) * ease; u.uHouse.value = this.house * this.bright;
    u.uFlash.value = 0.00012 + 0.0022 * Math.max(0, u.uEx.value - 0.25) + (intro ? 0.0006 : 0); const call = night.cheer === Cheer.Roar && p > 0.7 ? Math.max(0, 1 - age / 4) : 0; u.uCall.value = call > 0.05 && age > 0.15 ? 1 : 0; u.uFor.value = s.winner >= 0 ? s.winner : s.fighters[0].stats.knockdowns >= s.fighters[1].stats.knockdowns ? 0 : 1;
    u.uGlow.value.setRGB(0.35, 0.45, 0.8).lerp(u.uFor.value ? RED : BLUE, u.uCall.value); const c = Math.ceil(s.clock / 60), m = Math.floor(c / 60); u.uClock.value.set(m, Math.floor((c % 60) / 10), c % 10, s.round);
  }
  /** Draws the hall for this camera. `open`: nothing is left out in front of the cage, for cameras that stand in the seats. */
  render(gl: THREE.WebGLRenderer, view: THREE.PerspectiveCamera, open: boolean): void {
    const c = this.cam, was = gl.getRenderTarget(); c.position.copy(view.position); c.quaternion.copy(view.quaternion); c.fov = view.fov; c.aspect = view.aspect; c.near = open ? 0.4 : this.beyond(view); c.far = 90; c.updateProjectionMatrix(); c.updateMatrixWorld(); this.u.uEye.value.copy(c.position);
    gl.setRenderTarget(this.sharp); gl.clear(); gl.render(this.scene, c); (this.blur.uniforms.uR.value as THREE.Vector2).set(this.focus / view.aspect, this.focus); gl.setRenderTarget(this.soft); gl.render(this.post, this.flat); gl.setRenderTarget(was);
  }
  /** Distance to the nearest point of the far side of the cage in this picture. Whatever is nearer stands between the lens and the fight, and a broadcast would have moved it. */
  private beyond(v: THREE.PerspectiveCamera): number {
    const d = this.dir, th = Math.tan((v.fov * Math.PI) / 360), R = CAGE_APOTHEM + 0.9; let near = 1e9; for (const x of [-1, 0, 1]) { d.set(x * th * v.aspect, 0, -1).applyQuaternion(v.quaternion); const a = d.x * d.x + d.z * d.z, b = v.position.x * d.x + v.position.z * d.z, c = v.position.x ** 2 + v.position.z ** 2 - R * R, q = b * b - a * c; near = Math.min(near, q > 0 ? (-b + Math.sqrt(q)) / a : a > 0 ? -b / a : 6); } return Math.max(0.4, Math.min(40, near));
  }
  /** Crowd as a share of the full house, most lines of the picture, samples of the aperture. A number, not a define, for the last: nothing is compiled when the quality steps down in a fight. */
  setQuality(crowd: number, lines: number, taps: number): void { this.crowd.count = Math.floor(this.all * crowd); this.most = lines; this.blur.uniforms.uTaps.value = taps; this.fit(this.shown); }
  private most = 540; private shown = 1080;
  /** The main picture is so many lines high. Out of focus as it is, the hall never needs more than three quarters of that, and when the resolution is lowered to help a slow machine the hall has to give way too. */
  fit(lines: number): void { this.shown = lines; const h = Math.max(90, Math.min(this.most, Math.ceil((lines * 0.75) / 45) * 45)), w = Math.round((h * 16) / 9); if (this.sharp.height !== h) { this.sharp.setSize(w, h); this.soft.setSize(w, h); } }
  get size(): number { return this.all; }
  dispose(): void { for (const d of this.junk) d.dispose(); this.crowd.dispose(); this.sheet?.dispose(); }
}
const BLUE = new THREE.Color(0.2, 0.5, 2.2), RED = new THREE.Color(2.2, 0.25, 0.3);
const turn = (a: number, b: number): number => a - b - TAU * Math.round((a - b) / TAU);

// ------------------------------------------------------------------------------------------------ who works where
const EIGHTH = TAU / 8, TABLES: { yaw: number; r: number; w: number; off?: number }[] = [{ yaw: EIGHTH * 2, r: 7.25, w: 3.6 }, { yaw: EIGHTH * 6, r: 7.25, w: 3.4 }, { yaw: EIGHTH * 4.5, r: 7.4, w: 1.6 }, { yaw: EIGHTH * 0.5, r: 7.4, w: 1.6 }];
const PLATFORMS = [{ yaw: EIGHTH * 1.45, r: 7.3, h: 1.05 }, { yaw: EIGHTH * 5.4, r: 7.3, h: 1.05 }, { yaw: EIGHTH * 7.35, r: 7.5, h: 0.6 }];
function workers(): Placed[] {
  const out: Placed[] = [], r = seeded(31), add = (who: string, yaw: number, R: number, off = 0, y = 0, face = Math.PI): void => { out.push({ who, x: Math.sin(yaw) * R + Math.cos(yaw) * off, y: F + y, z: Math.cos(yaw) * R - Math.sin(yaw) * off, yaw: yaw + face + (r() - 0.5) * 0.25, beat: r() }); };
  // officials and the clock on one side, commentary on the other, a judge alone at each of two corners
  add('timer', EIGHTH * 2, 7.75, -0.55); add('judge', EIGHTH * 2, 7.75, 0.75); add('crowd3_0', EIGHTH * 2, 7.8, -1.45); add('caller1', EIGHTH * 6, 7.75, -0.5); add('caller2', EIGHTH * 6, 7.75, 0.45); add('crowd10_0', EIGHTH * 6, 7.8, 1.4); add('judge2', EIGHTH * 4.5, 7.9); add('judge', EIGHTH * 0.5, 7.9);
  for (const p of PLATFORMS) add('camera', p.yaw, p.r + 0.1, 0, p.h); // shot over the top rail
  for (const [w, k] of [['photo1', 0.85], ['photo2', 1.12], ['photo2', 3.2], ['photo1', 4.9], ['photo1', 6.75], ['photo2', 7.8]] as const) add(w, EIGHTH * k, 6.35, (r() - 0.5) * 0.4);
  for (const k of [0.98, 2.98, 3.9, 6.1, 7.1]) add('guard', EIGHTH * k, 9.05, 0, 0, k > 5 ? Math.PI : 0); for (const e of [-1, 1]) add('guard', RAMP.yaw, 9.3, e * 2.1, 0, Math.PI);
  return out;
}
function signs(): THREE.BufferGeometry {
  const B = new BoardGeometry(), N = 64, turns = 16; for (let i = 0; i < N; i++) { const a = (i / N) * TAU, b = ((i + 1) / N) * TAU, r = RIBBON.r - 0.02, u = (i / N) * turns; B.quad([Math.sin(b) * r, RIBBON.y0, Math.cos(b) * r], [Math.sin(a) * r, RIBBON.y0, Math.cos(a) * r], [Math.sin(a) * r, RIBBON.y1, Math.cos(a) * r], [Math.sin(b) * r, RIBBON.y1, Math.cos(b) * r], [-(u + turns / N), 0, -u, 1], 1); }
  for (let k = 0; k < 4; k++) { const a = EIGHTH * (2 * k + 0.98); B.board(Math.sin(a) * 19, 9.6, Math.cos(a) * 19, 8.4, 4.7, a + Math.PI, 2, undefined, 0.16); } // hanging screens
  const sx = Math.sin(RAMP.yaw), cz = Math.cos(RAMP.yaw); B.board(sx * (RAMP.to + 0.95), F + 3.7, cz * (RAMP.to + 0.95), 9.4, 5.3, RAMP.yaw + Math.PI, 2);
  B.board(Math.sin(EIGHTH * 2) * 7.0 + Math.cos(EIGHTH * 2) * -1.0, F + 0.98, Math.cos(EIGHTH * 2) * 7.0 - Math.sin(EIGHTH * 2) * -1.0, 0.62, 0.2, EIGHTH * 2 + Math.PI, 3); // the timekeeper's clock
  for (const [yaw, off] of [[EIGHTH * 6, -0.55], [EIGHTH * 6, 0.4], [EIGHTH * 2, 0.0]] as const) B.board(Math.sin(yaw) * 7.2 + Math.cos(yaw) * off, F + 0.95, Math.cos(yaw) * 7.2 - Math.sin(yaw) * off, 0.42, 0.26, yaw, 2); // monitors
  for (const q of workers()) if (q.who.startsWith('photo')) B.board(q.x + Math.sin(q.yaw) * 0.32, F + 1.74, q.z + Math.cos(q.yaw) * 0.32, 0.13, 0.09, q.yaw, 5, [q.beat ?? 0, 1, 1]); // their flashes
  for (const [r, y] of [[10, 14.2], [16, 15.5]]) for (let k = 0; k < 16; k++) { const a = ((k + 0.5) / 16) * TAU, w = k % 3 ? [7, 8, 10] : [10, 8.6, 6]; B.quad([Math.sin(a) * r - 0.13, y - 0.48, Math.cos(a) * r - 0.13], [Math.sin(a) * r + 0.13, y - 0.48, Math.cos(a) * r - 0.13], [Math.sin(a) * r + 0.13, y - 0.48, Math.cos(a) * r + 0.13], [Math.sin(a) * r - 0.13, y - 0.48, Math.cos(a) * r + 0.13], [0, 0, 1, 1], 4, w); }
  return B.build();
}
