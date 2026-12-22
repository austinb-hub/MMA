/** One person on screen: skin, eyes, kit and hair, all driven by one bone texture. Four or five draw calls. */
import * as THREE from 'three';
import { Spot } from '../../shared/ids';
import type { FighterState } from '../../shared/state';
import type { Face } from '../anim/face';
import type { Pose } from '../anim/solver';
import type { FighterDef } from '../../shared/fighter';
import type { FighterAssets } from './assets';
import { BoneTexture, type Uniforms, patch } from './dqs';
import type { Night } from '../../sim/night';
import { FULL, Soil } from '../../sim/night/wear';
import type { SkinContact } from '../anim/grapple/contact';
import { SHAPE_PARS, WORN_PARS, beadTexture, skinFragment } from './skinMaterial';
import { SkinPaint } from './skinPaint';
import { softShadow } from './softShadow';
import { Swell } from './swell';

const IRIS: Record<string, [number, number, number]> = { achterberg: [0.33, 0.45, 0.55], quintanal: [0.24, 0.14, 0.07], varnhagen: [0.3, 0.42, 0.36], valadao: [0.2, 0.11, 0.05], obiora: [0.13, 0.07, 0.04], vaskelis: [0.42, 0.52, 0.6], rawhiti: [0.17, 0.1, 0.05], kobakhia: [0.3, 0.24, 0.12] };
const lin = (c: number[]): THREE.Color => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

/** Sweat beads, one tile for everybody. */
let beads: THREE.DataTexture | null = null;
/** What reddens skin, by how light it is: on pale skin a slap shows pink, on dark skin it is a deeper, warmer brown. */
const toneOf = (lum: number): THREE.Vector3 => new THREE.Vector3(1.0 - 0.12 * (1 - lum), 0.5 + 0.12 * (1 - lum), 0.46 + 0.1 * (1 - lum));
/** Blood lying on cloth, leather and tape. Shared by kit and referee. `uKitBlood`: left glove, right glove, shorts front, shorts back; `uKitWet` the same. */
const KIT_BLOOD = /* glsl */`
float kn3(vec3 p){ return texture2D(uDetail, p.xy * 2.1 + p.z).z * .5 + texture2D(uDetail, p.zy * 5.3 + p.x * 1.7).z * .3 + texture2D(uDetail, p.xz * 11. + p.y).z * .2; }
float stainOf(float a, float n){ return a <= .004 ? 0. : smoothstep(1. - a * .95, 1.12 - a * .7, n + .18) * (.4 + .6 * a); }`;
const Q = new THREE.Quaternion();
export interface Look { sweat: number; flush: number }
export class FighterMesh {
  readonly group = new THREE.Group(); readonly bones: BoneTexture; readonly paint: SkinPaint | null; readonly swell: Swell;
  private readonly u: Uniforms; private readonly mats: THREE.Material[] = []; private readonly hairMesh: THREE.Mesh | null = null; private readonly hairGeo: THREE.InstancedBufferGeometry | null = null;
  /** The referee can be faded out. His own far side must not show through him, so his depth is laid down first, in meshes that exist only while he is half there. */ private readonly ghost: THREE.Mesh[] = []; private readonly solid: { m: THREE.Material; write: boolean }[] = []; private shown = -1;
  private clock = 0; private beard: THREE.BufferAttribute | null = null; private readonly at = new THREE.Vector3();
  constructor(readonly a: FighterAssets, readonly def: FighterDef | null, corner: number, detail: THREE.Texture, strands: THREE.Texture, layers: number) {
    const rig = a.rig; this.bones = new BoneTexture(rig.n); const look = def?.look, lum = look ? (look.skin[0] + look.skin[1] + look.skin[2]) / 3 : 0.58; this.paint = def ? new SkinPaint(a.body, rig, corner * 5 + def.id.length + def.id.charCodeAt(0), layers >= 16 ? 1 : layers >= 10 ? 0.75 : 0.5) : null; this.swell = new Swell(a.body, rig); beads ??= beadTexture();
    const P = (n: string): [number, number, number] => { const i = rig.id[n] * 3; return [rig.rest[i], rig.rest[i + 1], rig.rest[i + 2]]; }, up = P('upper'), be = P('spine3');
    this.u = {
      dqT: { value: this.bones.tex }, uMask: { value: a.masks }, uRelief: { value: a.relief }, uDetail: { value: detail }, uFaceDmg: { value: this.paint?.face.texture ?? null }, uBodyDmg: { value: this.paint?.body.texture ?? null }, uBeads: { value: beads }, uTone: { value: toneOf(lum) }, uSweat: { value: 0 }, uFlush: { value: 0 }, uTime: { value: 0 },
      uScatter: { value: new THREE.Vector3(0.125, 0.092, 0.08).multiplyScalar(0.55 + 0.75 * lum) }, uFace: { value: new THREE.Vector4() }, uMood: { value: new THREE.Vector3() },
      uFlexAt: { value: this.muscles(P) }, uFlex: { value: new THREE.Vector4() }, uFlexLeg: { value: new THREE.Vector2() }, uPress: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) }, uPressN: { value: Array.from({ length: 10 }, () => new THREE.Vector4()) },
      uKitBlood: { value: new THREE.Vector4() }, uKitWet: { value: new THREE.Vector4(1, 1, 1, 1) }, uGuard: { value: 0 }, uBreath: { value: [new THREE.Vector4(0, up[1] - 0.06, up[2] + 0.12, 0), new THREE.Vector4(0, be[1] - 0.02, be[2] + 0.12, 0)] },
      uCorner: { value: corner === 0 ? lin([0.09, 0.24, 0.62]) : corner === 1 ? lin([0.66, 0.07, 0.08]) : lin([0.1, 0.1, 0.1]) }, uIris: { value: lin(IRIS[a.id] ?? [0.2, 0.12, 0.06]) }, uHair: { value: lin(look?.hairColor ?? [0.1, 0.09, 0.08]) }, uStrand: { value: strands }, uLid: { value: new THREE.Vector2() }, uLayers: { value: layers }, uFade: { value: 1 },
    };
    this.skin(); this.kit(); this.eyes(); if (!def) for (const o of this.group.children as THREE.Mesh[]) { const m = o.material as THREE.Material; m.transparent = true; o.renderOrder = 1; }
    if (a.hair) { this.beard = new THREE.BufferAttribute(new Int16Array(a.roots!.length * 4), 4, true); this.hairGeo = this.own(a.hair, this.beard) as THREE.InstancedBufferGeometry; this.hairMesh = this.hair(this.hairGeo); this.setLayers(layers); }
  }
  private add(g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean, depth?: THREE.Material): THREE.Mesh { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.castShadow = shadow; o.receiveShadow = true; if (depth) { o.customDepthMaterial = depth; this.mats.push(depth); } this.mats.push(m); this.group.add(o); return o; }
  private depth(key: string, pars?: string, bind?: string): THREE.MeshDepthMaterial { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); patch(d, this.u, { pars, bind }, undefined, 'dq-depth-' + key); return d; }

  /** Where the working muscles sit in the bind pose, left side: biceps, triceps, front of the thigh. w = how tight the bulge is. */
  private muscles(P: (n: string) => [number, number, number]): THREE.Vector4[] {
    const [sx, sy, sz] = P('uarmL'), [ex, ey, ez] = P('farmL'), [hx, hy, hz] = P('thighL'), [kx, ky, kz] = P('shinL'), at = (k: number, x: number, y: number, z: number, w: number): THREE.Vector4 => new THREE.Vector4(sx + (ex - sx) * k + x, sy + (ey - sy) * k + y, sz + (ez - sz) * k + z, w);
    return [at(0.6, 0, 0, 0.05, 330), at(0.5, 0, 0.01, -0.05, 260), new THREE.Vector4(hx + (kx - hx) * 0.5, hy + (ky - hy) * 0.5, hz + (kz - hz) * 0.5 + 0.08, 60)];
  }
  /** This man's own copy of a shared shape, so that his swelling is his. The big arrays stay shared. */
  private own(g: THREE.BufferGeometry, swell: THREE.BufferAttribute): THREE.BufferGeometry { const o = g instanceof THREE.InstancedBufferGeometry ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(); for (const n in g.attributes) o.setAttribute(n, g.attributes[n]); o.setIndex(g.index); o.boundingSphere = g.boundingSphere; o.setAttribute('aSwell', swell); this.owned.push(o); return o; }
  private readonly owned: THREE.BufferGeometry[] = [];

  private skin(): void {
    const m = new THREE.MeshStandardMaterial({ map: this.a.albedo, roughness: 1, metalness: 0 }), dmg = !!this.paint, g = this.own(this.a.body, this.swell.attr);
    patch(m, this.u, { pars: SHAPE_PARS + '\nattribute vec4 aTan; varying vec4 vTan; varying vec3 vBind;', normal: 'bindN = skinNormal(bindN); objectNormal = bindN;', bind: 'vBind = transformed; transformed = skinShape(transformed, bindN); vTan = vec4(normalMatrix * dqRot(dqM[0], aTan.xyz), aTan.w);' }, skinFragment(dmg), dmg ? 'dq-skin' : 'dq-skin-ref');
    const o = this.add(g, m, true, this.depth('skin', SHAPE_PARS, 'transformed = skinShape(transformed, bindN);')); if (this.paint) o.onBeforeRender = (gl): void => this.paint!.draw(gl);
  }
  private kit(): void {
    const m = new THREE.MeshStandardMaterial({ map: this.a.kitMap, roughness: 1, metalness: 0, side: THREE.DoubleSide, forceSinglePass: true });
    patch(m, this.u, { pars: WORN_PARS + 'attribute vec4 mat2p; varying vec4 vKit; varying vec3 vAt; varying vec3 vBN;', bind: 'vKit = mat2p; vAt = transformed; vBN = bindN; if (mat2p.z < .5) transformed = bodyShape(transformed, bindN);' }, (s) => softShadow(s)
      .replace('#include <common>', '#include <common>\nvarying vec4 vKit; varying vec3 vAt; varying vec3 vBN; uniform vec3 uCorner; uniform sampler2D uDetail; uniform float uSweat, uGuard; uniform vec4 uKitBlood, uKitWet; float kStain = 0., kWet = 0.;' + KIT_BLOOD)
      .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        if (vMapUv.x > .656 && vMapUv.y > .052 && vMapUv.y < .18 && vKit.y < .01) diffuseColor.rgb = uCorner;
        { float w = vKit.w * 5.1, a = 0.; if (w < .5) { a = 0.; } else if (w < 1.5) { a = uKitBlood.x; kWet = uKitWet.x; } else if (w < 2.5) { a = uKitBlood.y; kWet = uKitWet.y; } else if (w < 3.5) { float f = smoothstep(-.2, .2, vBN.z); a = mix(uKitBlood.w, uKitBlood.z, f); kWet = mix(uKitWet.w, uKitWet.z, f); }
          if (w > .5 && w < 2.5) a *= .55 + .45 * smoothstep(.2, .9, fract(vMapUv.y * 2.)); // most of it is on the knuckles
          kStain = stainOf(a, kn3(vAt * 3.)); vec3 soaked = mix(vec3(.085, .014, .010), vec3(.19, .010, .010), kWet); diffuseColor.rgb = mix(diffuseColor.rgb * exp(-kStain * vec3(.8, 3.2, 3.)), soaked, kStain * (vKit.y > .1 ? .72 : .8)); }
        if (vKit.z > .5) { float g = uGuard * smoothstep(.35, .75, kn3(vAt * 9.) + uGuard * .35); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .012, .012), g * .85); } // blood runs in between the teeth and the guard`)
      .replace('#include <roughnessmap_fragment>', 'float weave = texture2D(uDetail, vMapUv * vec2(60., 30.)).z; float roughnessFactor = clamp(vKit.x + .18 * (weave - .5) - .12 * uSweat * vKit.y, .1, 1.); diffuseColor.rgb *= mix(1., .82 + .3 * weave, vKit.y); diffuseColor.rgb *= 1. - .18 * uSweat * vKit.y; roughnessFactor = mix(roughnessFactor, mix(.75, .22, kWet), kStain * (vKit.y > .1 ? .5 : .9));')
      .replace('#include <opaque_fragment>', 'float fuzz = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.) * vKit.y; outgoingLight += diffuseColor.rgb * fuzz * .35 * reflectedLight.directDiffuse; outgoingLight *= 1. - .90 * vKit.z; /* teeth and guard sit in the shade of the lips */ \n#include <opaque_fragment>'), 'dq-kit');
    this.add(this.a.kit, m, true, this.depth('kit', WORN_PARS + 'attribute vec4 mat2p;', 'if (mat2p.z < .5) transformed = bodyShape(transformed, bindN);'));
  }
  private eyes(): void {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0 });
    patch(m, this.u, { pars: 'varying vec2 vEye; varying float vSide;', bind: 'vEye = uv; vSide = step(0., position.x);' }, (s) => softShadow(s)
      .replace('#include <common>', '#include <common>\nvarying vec2 vEye; varying float vSide; uniform vec3 uIris; uniform vec2 uLid; float hsh(float n){ return fract(sin(n) * 43758.5453); }')
      .replace('#include <map_fragment>', /* glsl */`float r = length(vEye), a = atan(vEye.y, vEye.x); float fib = .75 + .5 * hsh(floor(a * 26.)) * smoothstep(.12, .4, r) ; vec3 iris = uIris * fib * mix(1.35, .32, smoothstep(.24, .47, r)); iris = mix(iris, uIris * vec3(1.5, 1.2, .8), .35 * smoothstep(.27, .17, r));
        vec3 white = mix(vec3(.80, .765, .73), vec3(.72, .50, .45), smoothstep(.62, 1.15, r)); white = mix(white, vec3(.70, .30, .27), .28 * step(.86, hsh(floor(a * 31.) + 3.)) * smoothstep(.55, .9, r));
        vec3 c = mix(iris, white, smoothstep(.455, .50, r)); c = mix(c, vec3(.012), smoothstep(.185, .165, r)); c *= mix(.45, 1., smoothstep(.40, .47, abs(r - .47) + .40));
        float lid = smoothstep(.55, .02, vEye.y); c *= mix(.22, 1., lid) * mix(1., .7, smoothstep(.5, 1.1, abs(vEye.x))); diffuseColor.rgb = c;`), 'dq-eyes');
    this.add(this.a.eyes, m, false);
  }
  private hair(g: THREE.InstancedBufferGeometry): THREE.Mesh {
    // Shells are drawn inside out, so ordinary blending is already in the right order; the skull hides the far side.
    const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, transparent: true, depthWrite: false });
    patch(m, this.u, { pars: SHAPE_PARS + 'attribute vec4 hairLen; attribute float layer; varying vec3 vH; varying float vLayer; varying float vLen; varying vec2 vSkin; uniform float uLayers;', normal: 'bindN = skinNormal(bindN); objectNormal = bindN;', bind: /* glsl */`transformed = skinShape(transformed, bindN); vSkin = hairLen.zw; vLayer = layer; vLen = hairLen.x; vH = vec3(uv, hairLen.y); float hk = hairLen.y;
        vec3 comb = hk < .5 ? vec3(0., -.25, .1) : hk < 1.5 ? vec3(.10, .0, .45) : hk < 2.5 ? vec3(0., -.12, 0.) : hk < 3.5 ? vec3(0.) : hk < 4.5 ? vec3(0., .25, -.9) : vec3(0., -.75, .05); vec3 dir = normalize(bindN + comb * layer * (hk > 4.5 ? .8 : 1.)); transformed += dir * hairLen.x * layer + bindN * .0005;` }, (s) => softShadow(s)
      .replace('#include <common>', '#include <common>\nvarying vec3 vH; varying float vLayer; varying float vLen; varying vec2 vSkin; uniform vec3 uHair; uniform float uLayers; uniform sampler2D uStrand, uMask;')
      .replace('#include <map_fragment>', /* glsl */`float hk = vH.z, u = vLayer, shade = 1., tall = 1.; vec2 p = vH.xy;
        if (hk < .5) p *= 38.; else if (hk < 1.5) p = p * 26. - normalize(p + 1e-5) * .30 * u; else if (hk < 2.5) { float w = u * 7. + p.x * 130.; tall = .5 + .5 * smoothstep(.15, .85, texture2D(uStrand, p * 2.3).r * .75 + .35 * texture2D(uStrand, p * 6.1 + .2).r); tall = mix(1., tall, smoothstep(.006, .016, vLen)); p = p * 14. + vec2(sin(w), cos(w + p.y * 90.)) * .05 * u; } // curls end at different heights, so the outline is broken up
        else if (hk < 3.5) { float r = abs(fract(p.x + .5) - .5) * 2., knot = .5 + .5 * sin(p.y * 620. + step(.5, fract(p.x * .5 + .25)) * 3.14 + (fract(p.x + .5) - .5) * 5.); tall = (1. - smoothstep(.45, .92, r)) * (.72 + .28 * knot); shade = .5 + .75 * knot * (1. - r * r); p = vec2(p.x * .7, p.y * 26.); } // plaits: rounded rows with a twist running along them
        else if (hk < 4.5) p *= vec2(36., 6.); else { float w = u * 4. + p.y * 160.; p = p * 24. + vec2(sin(w), cos(w)) * .05 * u; }
        vec4 st = texture2D(uStrand, p); if (hk > .5 && hk < 1.5) { vec2 flow = normalize(vH.xy + 1e-5) * .055; vec4 s1 = texture2D(uStrand, p + flow), s2 = texture2D(uStrand, p - flow), s3 = texture2D(uStrand, p + flow * 2.), s4 = texture2D(uStrand, p - flow * 2.); st.r = max(st.r, max(max(s1.r, s2.r), max(s3.r, s4.r)) * .93); st.g = (st.g + s1.g + s2.g + s3.g + s4.g) * .2; st.g = clamp((st.g - .45) * 2.1 + .5, 0., 1.); } /* locks lie away from the crown, so smear the strands that way */ vec2 fp = fwidth(p); float lod = smoothstep(.010, .045, max(fp.x, fp.y)), clump = texture2D(uStrand, p * .17 + .37).r; // a strand is a thirtieth of the tile: once it is a pixel wide, strands are a tone and no longer lines
        float dens = texture2D(uMask, vSkin).b, h = u / max(.05, tall), root = smoothstep(.0002, .0022, vLen);
        float strand = smoothstep(-.10, .16, st.r - h * .86 - .12 - .55 * (1. - dens)), mass = clamp(1.15 - h * (.95 - .35 * clump), 0., 1.) * dens, cover = mix(strand, mass, lod) * smoothstep(.0, .95, dens) * root * step(h, 1.);
        float slant = clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), .12, 1.); diffuseColor.a = 1. - pow(1. - min(cover, .985) * .96, 7. / (uLayers * slant)); // the same head of hair whatever the number of shells, and solid where the line of sight runs along them
        if (diffuseColor.a < .012) discard;
        diffuseColor.rgb = (mix(uHair, vec3(dot(uHair, vec3(.3, .6, .1))), .10) * .86 + .007) * mix(.42, 1.12, h) * mix(.74 + .52 * st.g, 1., lod * .7) * (.76 + .42 * clump) * shade; // roots lie in the shadow of the tips`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= .55 + .45 * h; reflectedLight.directSpecular = min(reflectedLight.directSpecular * (.06 + .16 * h) * (.4 + 1.2 * st.g), diffuseColor.rgb * .9 + .008); reflectedLight.indirectSpecular *= .3;'), 'dq-hair');
    const o = this.add(g, m, false); o.renderOrder = 2; return o;
  }
  /** 1 solid .. 0 gone. Shadows stay. Referee only. */
  set fade(v: number) {
    v = v < 0.02 ? 0 : v > 0.98 ? 1 : v; if (v === this.shown) return; this.shown = v; this.u.uFade.value = v; const part = v > 0 && v < 1;
    if (part && !this.ghost.length) for (const g of [this.owned[0], this.a.kit]) { const m = g !== this.a.kit ? this.depth('skin', SHAPE_PARS, 'transformed = skinShape(transformed, bindN);') : this.depth('kit', WORN_PARS + 'attribute vec4 mat2p;', 'if (mat2p.z < .5) transformed = bodyShape(transformed, bindN);'); m.colorWrite = false; m.transparent = true; m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 2; m.side = THREE.DoubleSide; m.forceSinglePass = true; this.ghost.push(this.add(g, m, false)); }
    if (!this.solid.length) for (const o of this.group.children as THREE.Mesh[]) if (!this.ghost.includes(o)) { const m = o.material as THREE.Material; this.solid.push({ m, write: m.depthWrite }); }
    for (const q of this.solid) { q.m.colorWrite = v > 0; q.m.depthWrite = v > 0 && q.write; }
    // in front of everything while he fades, because that is the only reason he does
    for (const o of this.group.children as THREE.Mesh[]) { const g = this.ghost.includes(o); if (g) o.visible = part; o.renderOrder = (part ? 3 : 1) + (g ? 0 : o === this.hairMesh ? 0.7 : 0.5); }
  }
  setLayers(n: number): void { if (!this.hairGeo) return; const l = new Float32Array(n); for (let i = 0; i < n; i++) l[i] = (i + 0.5) / n; this.hairGeo.setAttribute('layer', new THREE.InstancedBufferAttribute(l, 1)); this.hairGeo.instanceCount = n; this.u.uLayers.value = n; if (this.hairMesh) this.hairMesh.visible = n > 0; }

  /** Push a pose and the visible condition. */
  update(p: Pose, dt: number, f: FighterState | null, look: Look, face: Face): void {
    this.bones.update(p); this.clock += dt; this.pose = p; const u = this.u; u.uTime.value = this.clock; u.uSweat.value = look.sweat; u.uFlush.value = look.flush;
    let sl = 0, sr = 0; const br = Math.sin(((f?.breath ?? this.clock * 0.25) % 1) * 6.283), hard = f ? Math.min(1, 0.25 + f.body.wind + (1 - f.stamina) * 0.8) : 0.25, B = u.uBreath.value as THREE.Vector4[]; B[0].w = 0.0045 * hard * br + 0.002; B[1].w = 0.007 * hard * -br;
    if (f) { this.puff(f); sl = f.swelling[Spot.LeftEye]; sr = f.swelling[Spot.RightEye]; this.flex(p); }
    (u.uFace.value as THREE.Vector4).set(Math.max(face.lidL, sl * 0.95), Math.max(face.lidR, sr * 0.95), face.brow, face.lips); (u.uMood.value as THREE.Vector3).set(face.pain, face.raise, face.blow);
  }
  private pose: Pose | null = null;
  private puff(f: FighterState): void { if (!this.swell.update(f) || !this.beard) return; const from = this.swell.attr.array, to = this.beard.array, R = this.a.roots!; for (let i = 0; i < R.length; i++) for (let c = 0; c < 4; c++) to[i * 4 + c] = from[R[i] * 4 + c]; this.beard.needsUpdate = true; }
  /** Muscles shorten and stand out when the joint they work closes (biceps) or locks (triceps, thigh). */
  private flex(p: Pose): void {
    const R = p.rig, bend = (a: number, b: number, c: number): number => { const A = p.P[a], B = p.P[b], C = p.P[c], x1 = B[0] - A[0], y1 = B[1] - A[1], z1 = B[2] - A[2], x2 = C[0] - B[0], y2 = C[1] - B[1], z2 = C[2] - B[2]; return Math.acos(Math.min(1, Math.max(-1, (x1 * x2 + y1 * y2 + z1 * z2) / (Math.hypot(x1, y1, z1) * Math.hypot(x2, y2, z2) || 1)))); }, S = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const m = 0.5 + 0.6 * (this.def?.physique.muscle ?? 0.4), arm = [0, 1].map((i) => bend(R.arm[i].root, R.arm[i].mid, R.arm[i].end)), leg = [0, 1].map((i) => bend(R.leg[i].root, R.leg[i].mid, R.leg[i].end));
    (this.u.uFlex.value as THREE.Vector4).set(0.0085 * m * S(0.7, 2.1, arm[0]), 0.0085 * m * S(0.7, 2.1, arm[1]), 0.005 * m * S(0.7, 0.1, arm[0]), 0.005 * m * S(0.7, 0.1, arm[1])); (this.u.uFlexLeg.value as THREE.Vector2).set(0.005 * m * S(0.6, 0.1, leg[0]), 0.005 * m * S(0.6, 0.1, leg[1]));
  }
  /**
   * What the night has left on him, from confirmed state only. `i` 2 is the referee. Without a Night (menus, tools) the
   * marks are made up from the levels in the state.
   */
  remember(f: FighterState | null, tick: number, night: Night | null | undefined, i: number): void {
    const B = this.u.uKitBlood.value as THREE.Vector4, W = this.u.uKitWet.value as THREE.Vector4, q = this.blood; if (i === 2) { const r = night?.wear.ref; B.set((r?.[0] ?? 0) / FULL, (r?.[0] ?? 0) / FULL, (r?.[1] ?? 0) / FULL, 0).multiplyScalar(q); W.setScalar(0.3); return; }
    if (!f || !this.paint) return; const w = night?.wear.men[i] ?? null, soak = night?.soak[i] ?? null; this.paint.blood = q; this.paint.update(f, tick, w, soak);
    if (w) { const age = (k: Soil): number => 1 - Math.min(1, Math.max(0, (tick - w.soilTick[k]) / 60 - 8) / 70); B.set(w.soil[Soil.GloveL], w.soil[Soil.GloveR], w.soil[Soil.Shorts], Math.max(w.soil[Soil.Shorts] >> 2, (soak?.[2] ?? 0) * FULL)).multiplyScalar(q / FULL); W.set(age(Soil.GloveL), age(Soil.GloveR), age(Soil.Shorts), age(Soil.Shorts)); } else B.setScalar(0);
    this.u.uGuard.value = Math.min(1, Math.max(f.cuts[Spot.Mouth] * 1.3, f.cuts[Spot.Nose] * 0.6, f.bruises[Spot.Mouth] * 0.55 - 0.1)) * Math.min(1, q * 1.5);
  }
  /** 0..1, each player's own choice. */ blood = 1;
  /** Where the other man, the canvas or the fence presses into him. */
  pressed(list: readonly SkinContact[], count: number, who: number): void {
    const P = this.u.uPress.value as THREE.Vector4[], N = this.u.uPressN.value as THREE.Vector4[], R = this.a.rig.rest; let n = 0;
    for (let k = 0; k < count && n < P.length; k++) { const c = list[k]; if (c.body !== who || c.press < 0.03) continue; const o = c.bone * 3; P[n].set(R[o] + c.p[0], R[o + 1] + c.p[1], R[o + 2] + c.p[2], Math.max(0.03, c.r)); N[n].set(c.n[0], c.n[1], c.n[2], Math.min(0.016, 0.004 + c.depth * 0.3) * c.press * (c.by === 'hand' ? 0.8 : 1)); n++; }
    for (; n < P.length; n++) N[n].w = 0;
  }
  /** World position of a damage spot on the body as posed, swelling included. False before the first pose. */
  woundAt(spot: Spot, out: THREE.Vector3): boolean {
    const p = this.pose, s = this.a.rig.body.spots[spot]; if (!p || !s) return false; const R = this.a.rig, id = R.id, bone = spot <= Spot.RightEar ? id.head : spot <= Spot.Solar ? id.chest : spot <= Spot.RightThigh ? id['thigh' + (spot === Spot.LeftThigh ? 'L' : 'R')] : spot <= Spot.RightCalf ? id['shin' + (spot === Spot.LeftCalf ? 'L' : 'R')] : id['farmT' + (spot === Spot.LeftForearm ? 'L' : 'R')];
    const o = bone * 3, q = p.W[bone], v = this.at.set(s.p[0] - R.rest[o], s.p[1] - R.rest[o + 1], s.p[2] - R.rest[o + 2]).applyQuaternion(Q.set(q[0], q[1], q[2], q[3])), w = p.P[bone]; out.set(v.x + w[0], v.y + w[1], v.z + w[2]); return true;
  }
  dispose(): void { for (const g of this.owned) g.dispose(); this.bones.dispose(); this.paint?.dispose(); for (const m of this.mats) m.dispose(); }
}
/** Tiling field of hair tips: R = strand height at this texel, G = per-strand shade. */
export function strandTexture(): THREE.DataTexture {
  const S = 256, d = new Uint8Array(S * S * 4), n = 900; let q = 12345; const r = (): number => (q = (Math.imul(q, 1103515245) + 12345) >>> 0) / 4294967296;
  for (let i = 0; i < n; i++) { const x = r() * S, y = r() * S, R = 5 + r() * 4.5, h = 0.55 + 0.45 * r(), g = r(); for (let a = -10; a <= 10; a++) for (let b = -10; b <= 10; b++) { const k = Math.hypot(a, b) / R; if (k >= 1) continue; const px = ((Math.round(x + a) % S) + S) % S, py = ((Math.round(y + b) % S) + S) % S, o = (py * S + px) * 4, v = h * Math.sqrt(1 - k) * 255; if (v > d[o]) { d[o] = v; d[o + 1] = g * 255; } } }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
