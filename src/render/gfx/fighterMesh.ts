/** One person on screen: skin, eyes, kit and hair, all driven by one bone texture. Four or five draw calls. */
import { rgbOf, skinOf } from '../../shared/customBuild';
import * as THREE from 'three';
import { FOLD_TILE, foldTexture } from './folds';
import { LITE_SKIN, WOUNDS, isLite, surface } from './lite';
import { ActionKind, HitResult, Limb, Mode, Region, Spot, Stance } from '../../shared/ids';
import { STRIKES } from '../../sim/combat/strikes';
import type { FighterState } from '../../shared/state';
import type { Face } from '../anim/face';
import type { Pose } from '../anim/solver';
import type { FighterDef } from '../../shared/fighter';
import type { FighterAssets } from './assets';
import { BoneTexture, DentTexture, type Uniforms, patch } from './dqs';
import type { Night } from '../../sim/night';
import { FULL, Soil } from '../../sim/night/wear';
import type { SkinContact } from '../anim/grapple/contact';
import { GLOW, LIFT_PARS, SHAPE_PARS, WORN_PARS, beadTexture, skinFragment } from './skinMaterial';
import { SkinPaint } from './skinPaint';
import { softShadow } from './softShadow';
import { Swell } from './swell';

const IRIS: Record<string, [number, number, number]> = { achterberg: [0.33, 0.45, 0.55], quintanal: [0.24, 0.14, 0.07], varnhagen: [0.3, 0.42, 0.36], valadao: [0.2, 0.11, 0.05], obiora: [0.13, 0.07, 0.04], vaskelis: [0.42, 0.52, 0.6], rawhiti: [0.17, 0.1, 0.05], kobakhia: [0.3, 0.24, 0.12] };
/** How far each man's lids hang at rest: nobody walks in startled. */
const LIDS: Record<string, number> = { valadao: 0.24, obiora: 0.16, rawhiti: 0.14, achterberg: 0.12, varnhagen: 0.14, quintanal: 0.1, vaskelis: 0.08, kobakhia: 0.12 };
/** A lid closes late: puffy at half the swelling, a slit near the end, shut only at the worst. */
const shut = (v: number): number => { const s = Math.min(1, v); return s * (0.3 + 0.7 * s * s); };
const lin = (c: number[]): THREE.Color => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

/** Sweat beads, one tile for everybody. */
let beads: THREE.DataTexture | null = null;
/** What reddens skin, by how light it is: on pale skin a slap shows pink, on dark skin it is a deeper, warmer brown. */
const toneOf = (lum: number): THREE.Vector3 => new THREE.Vector3(1.0 - 0.12 * (1 - lum), 0.5 + 0.12 * (1 - lum), 0.46 + 0.1 * (1 - lum));
/** Loose cloth: hangs under a raised thigh, lies on top of it, and trails a moving leg. Needs the skinning functions, so it comes after them. */
const CLOTH = /* glsl */`
uniform vec3 uSway[2]; float clothPull = 0.;
vec3 clothShape(vec3 p, vec3 n, float loose){
  p = bodyShape(p, n); if (loose <= .01) return p; mat2x4 q = dqBlend(); vec3 wn = dqRot(q[0], n), axis = dqRot(q[0], vec3(0., -1., 0.)); float level = 1. - smoothstep(.25, .97, -axis.y);
  clothPull = clamp(level + length(mix(uSway[1], uSway[0], step(0., p.x))) * 22., 0., 1.); vec3 w = mix(uSway[1], uSway[0], step(0., p.x)) * loose * loose + vec3(0., -1., 0.) * loose * level * (.017 * smoothstep(.45, -.6, wn.y) + .003); return p + dqRot(vec4(-q[0].xyz, q[0].w), w);
}`;
/** Relief from the alpha of the kit texture, 4 mm full scale. */
const RELIEF = /* glsl */`{ vec2 sx = dFdx(vMapUv), sy = dFdy(vMapUv); if (abs(sx.x) + abs(sy.x) + abs(sx.y) + abs(sy.y) < .02) { float h0 = texture2D(map, vMapUv).a; vec2 dh = vec2(texture2D(map, vMapUv + sx).a - h0, texture2D(map, vMapUv + sy).a - h0) * .004 * step(vKit.z, .5); if (vKit.y < .1 && vKit.w > .5 && vKit.z < .5) { vec2 gr = (texture2D(uDetail, vMapUv * vec2(26., 13.) + .3).xy - .5) * .35; normal = normalize(normal + vec3(gr, 0.)); } // leather
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1) * faceDirection; normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2)); } }`;
/**
 * Folds (folds.ts) laid on from the front and from the side, whichever the cloth faces. On the referee, whose clothes carry no print, they
 * are all there is: long ones hang from the chest, short ones stack up over the shoes and in the bend of the arm. On shorts they come and
 * go with the leg inside (`vSlack`). `foldDip` is how deep a point lies between two of them.
 */
const FOLDS = /* glsl */`{
  float loose = REF > .5 ? step(.7, vKit.y) * step(vKit.z, .5) : vSlack; if (loose > .01) {
    vec3 bn = normalize(vBN); float side = smoothstep(.35, .75, abs(bn.x)); vec2 fa = vec2(vAt.x, vAt.y) / FOLD_M, fb = vec2(vAt.z + .17, vAt.y) / FOLD_M; float low = REF > .5 ? smoothstep(.52, .30, vAt.y) : 0.; if (low > 0.) { fa = mix(fa, fa.yx * vec2(1.7, 1.2) , step(.5, low)); fb = mix(fb, fb.yx * vec2(1.7, 1.2), step(.5, low)); }
    vec4 A = texture2D(uFolds, fa), B = texture2D(uFolds, fb), F = mix(A, B, side); vec2 g = (F.xy - .5) * 2.; if (low >= .5) g = g.yx; g *= loose * (REF > .5 ? 1.35 : 1.5);
    vec3 along = normalize((viewMatrix * vec4(1., 0., 0., 0.)).xyz + 1e-4), up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz, T = normalize(cross(up, normal) + 1e-4); normal = normalize(normal - faceDirection * (T * g.x * (side > .5 ? sign(bn.x) * -1. : sign(bn.z + 1e-4)) + up * g.y)); foldDip = loose * (1. - smoothstep(.05, .55, F.z)); } }`;
/** Blood lying on cloth, leather and tape. Shared by kit and referee. `uKitBlood`: left glove, right glove, shorts front, shorts back; `uKitWet` the same. */
const KIT_BLOOD = /* glsl */`
float kn3(vec3 p){ return texture2D(uDetail, p.xy * 2.1 + p.z).z * .5 + texture2D(uDetail, p.zy * 5.3 + p.x * 1.7).z * .3 + texture2D(uDetail, p.xz * 11. + p.y).z * .2; }
float stainOf(float a, float n){ n = (n - .5) * 2.4 + .5; return a <= .004 ? 0. : smoothstep(1.02 - .55 * a, 1.45 - .5 * a, n) * (.34 + .36 * a); } // in patches, and never the whole garment: after three rounds one can still see what colour it was`;
const Q = new THREE.Quaternion();
/** Nothing bulges, nothing is pressed. three.js starts a Vector4 with w = 1, and w is a height in metres here: whoever is never updated, like the referee, would be blown up. */
const still = (): THREE.Vector4 => new THREE.Vector4(0, 0, 0, 0);
export interface Look { sweat: number; flush: number; /** ticks since the last blow, with the part of a tick this picture is at */ since?: number }
export class FighterMesh {
  readonly group = new THREE.Group(); readonly bones: BoneTexture; readonly dents: DentTexture; readonly paint: SkinPaint | null; readonly swell: Swell;
  private readonly u: Uniforms; private readonly mats: THREE.Material[] = []; private readonly hairMesh: THREE.Mesh | null = null; private readonly hairGeo: THREE.InstancedBufferGeometry | null = null;
  /** The referee can be faded out. His own far side must not show through him, so his depth is laid down first, in meshes that exist only while he is half there. */ private readonly ghost: THREE.Mesh[] = []; private readonly solid: { m: THREE.Material; write: boolean }[] = []; private shown = -1;
  private tuft: THREE.InstancedBufferAttribute | null = null; private strandGeo: THREE.InstancedBufferGeometry | null = null; private strandMesh: THREE.Mesh | null = null; private share = 1;
  private clock = 0; private beard: THREE.BufferAttribute | null = null; private readonly at = new THREE.Vector3();
  /** `fades`: the camera may look through him (the referee) */ constructor(readonly a: FighterAssets, readonly def: FighterDef | null, corner: number, detail: THREE.Texture, strands: THREE.Texture, layers: number, private readonly fades = !def) {
    const rig = a.rig; this.bones = new BoneTexture(rig.n); this.dents = new DentTexture(a.points); const look = def?.look, own = a.spec ? skinOf(a.spec) : null, lum = look ? (look.skin[0] + look.skin[1] + look.skin[2]) / 3 : own ? (own[0] + own[1] + own[2]) / 3 : 0.58; this.paint = def && !isLite() ? new SkinPaint(a.body, rig, corner * 5 + def.id.length + def.id.charCodeAt(0), layers >= 16 ? 1 : layers >= 10 ? 0.75 : 0.5) : null; this.swell = new Swell(a.body, rig); beads ??= beadTexture();
    const P = (n: string): [number, number, number] => { const i = rig.id[n] * 3; return [rig.rest[i], rig.rest[i + 1], rig.rest[i + 2]]; }, up = P('upper'), be = P('spine3');
    this.u = {
      dqT: { value: this.bones.tex }, dentT: { value: this.dents.tex }, uDent: this.dents.on, uMask: { value: a.masks }, uRelief: { value: a.relief }, uDetail: { value: detail }, uFaceDmg: { value: this.paint?.face.texture ?? null }, uBodyDmg: { value: this.paint?.body.texture ?? null }, uBeads: { value: beads }, uWound: { value: Array.from({ length: WOUNDS }, still) }, uWoundIs: { value: Array.from({ length: WOUNDS }, () => new THREE.Vector3()) }, uTone: { value: toneOf(lum) }, uSweat: { value: 0 }, uFlush: { value: 0 }, uTime: { value: 0 }, uRun: { value: 0 },
      uScatter: { value: new THREE.Vector3(0.150, 0.088, 0.070).multiplyScalar(0.55 + 0.75 * lum) }, uFace: { value: still() }, uMood: { value: new THREE.Vector3() },
      uFlexAt: { value: this.muscles(P) }, uFlex: { value: still() }, uFlexLeg: { value: new THREE.Vector2() }, uLift: { value: new THREE.Vector2() }, uHit: { value: still() }, uWave: { value: still() }, uTense: { value: still() }, uCore: { value: new THREE.Vector4(0.2, P('uarmL')[0], P('hips')[1], P('neck')[1]) }, uPress: { value: Array.from({ length: 10 }, still) }, uPressN: { value: Array.from({ length: 10 }, still) },
      uKitBlood: { value: still() }, uKitWet: { value: new THREE.Vector4(1, 1, 1, 1) }, uGuard: { value: 0 }, uWaist: { value: a.shorts[0] || 9 }, uRed: { value: new THREE.Vector2() }, uSway: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uBreath: { value: [new THREE.Vector4(0, up[1] - 0.06, up[2] + 0.12, 0), new THREE.Vector4(0, be[1] - 0.02, be[2] + 0.12, 0)] },
      uCorner: { value: corner === 0 ? lin([0.09, 0.24, 0.62]) : corner === 1 ? lin([0.66, 0.07, 0.08]) : lin([0.1, 0.1, 0.1]) }, uIris: { value: lin([...(a.iris ?? IRIS[a.id] ?? [0.2, 0.12, 0.06])]) }, uHair: { value: lin(look?.hairColor ?? (a.spec ? rgbOf(a.spec.hairc) : [0.1, 0.09, 0.08])) }, uStrand: { value: strands }, uLid: { value: new THREE.Vector2() }, uLayers: { value: layers }, uFade: { value: 1 }, uFolds: { value: foldTexture() },
    };
    this.skin(); this.kit(); this.eyes(); if (fades) for (const o of this.group.children as THREE.Mesh[]) { const m = o.material as THREE.Material; m.transparent = true; o.renderOrder = 1; }
    if (a.hair) { this.beard = new THREE.BufferAttribute(new Int16Array(a.roots!.length * 4), 4, true); this.hairGeo = this.own(a.hair, this.beard) as THREE.InstancedBufferGeometry; this.hairMesh = this.hair(this.hairGeo); }
    this.tuft = new THREE.InstancedBufferAttribute(new Int16Array(a.strandRoots.length * 4), 4, true); this.strandGeo = this.own(a.strands, this.tuft) as THREE.InstancedBufferGeometry; this.strandMesh = this.strands(this.strandGeo); this.setLayers(layers);
  }
  private add(g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean, depth?: THREE.Material): THREE.Mesh { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.castShadow = shadow; o.receiveShadow = true; if (depth) { o.customDepthMaterial = depth; this.mats.push(depth); } this.mats.push(m); this.group.add(o); return o; }
  private depth(key: string, pars?: string, bind?: string, more?: string): THREE.MeshDepthMaterial { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); patch(d, this.u, { pars, bind, more }, undefined, 'dq-depth-' + key); return d; }

  /** Where the working muscles sit in the bind pose, left side: biceps, triceps, front of the thigh. w = how tight the bulge is. */
  private muscles(P: (n: string) => [number, number, number]): THREE.Vector4[] {
    const [sx, sy, sz] = P('uarmL'), [ex, ey, ez] = P('farmL'), [hx, hy, hz] = P('thighL'), [kx, ky, kz] = P('shinL'), at = (k: number, x: number, y: number, z: number, w: number): THREE.Vector4 => new THREE.Vector4(sx + (ex - sx) * k + x, sy + (ey - sy) * k + y, sz + (ez - sz) * k + z, w);
    return [at(0.6, 0, 0, 0.05, 330), at(0.5, 0, 0.01, -0.05, 260), new THREE.Vector4(hx + (kx - hx) * 0.5, hy + (ky - hy) * 0.5, hz + (kz - hz) * 0.5 + 0.08, 60)];
  }
  /** This man's own copy of a shared shape, so that his swelling is his. The big arrays stay shared. */
  private own(g: THREE.BufferGeometry, swell: THREE.BufferAttribute): THREE.BufferGeometry { const o = g instanceof THREE.InstancedBufferGeometry ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry(); for (const n in g.attributes) o.setAttribute(n, g.attributes[n]); o.setIndex(g.index); o.boundingSphere = g.boundingSphere; o.setAttribute('aSwell', swell); this.owned.push(o); return o; }
  private readonly owned: THREE.BufferGeometry[] = [];

  private skin(): void {
    const m = surface({ map: this.a.albedo, roughness: 1, metalness: 0 }), dmg = !!this.paint, g = this.own(this.a.body, this.swell.attr);
    patch(m, this.u, { pars: SHAPE_PARS + LIFT_PARS + '\nattribute vec4 aTan; varying vec4 vTan; varying vec3 vBind; varying float vTense; uniform vec4 uTense, uCore;', normal: 'bindN = hitNormal(position, liftNormal(skinNormal(bindN), position.x)); objectNormal = bindN;', bind: 'vBind = transformed; { float l = step(0., position.x), arm = smoothstep(uCore.y - .02, uCore.y + .06, abs(position.x)), leg = smoothstep(uCore.z + .02, uCore.z - .10, position.y) * (1. - arm); vTense = mix(mix(uCore.x * (1. - smoothstep(uCore.w, uCore.w + .05, position.y)), mix(uTense.y, uTense.x, l), arm), mix(uTense.w, uTense.z, l), leg); } transformed = liftShape(skinShape(transformed, bindN)); vTan = vec4(normalMatrix * dqRot(dqM[0], aTan.xyz), aTan.w);' }, isLite() ? LITE_SKIN : skinFragment(dmg), dmg ? 'dq-skin' : 'dq-skin-ref');
    const o = this.add(g, m, true, this.depth('skin', SHAPE_PARS + LIFT_PARS, 'transformed = liftShape(skinShape(transformed, bindN));')); if (this.paint) o.onBeforeRender = (gl): void => this.paint!.draw(gl);
  }
  private kit(): void {
    const m = surface({ map: this.a.kitMap, roughness: 1, metalness: 0, side: THREE.DoubleSide, forceSinglePass: true });
    patch(m, this.u, { pars: WORN_PARS, normal: 'bindN = hitNormal(position, bindN); objectNormal = bindN;', more: CLOTH + 'attribute vec4 mat2p; varying vec4 vKit; varying vec3 vAt; varying vec3 vBN; varying float vSlack;', bind: 'vAt = transformed; vBN = bindN; float part = floor(mat2p.w * 5.1 + .01); if (mat2p.z < .5) transformed = clothShape(transformed, bindN, (mat2p.w * 255. - part * 50.) / 40.); vKit = vec4(mat2p.xyz, part); vSlack = part == 3. && mat2p.z < .5 ? clamp((mat2p.w * 255. - part * 50.) / 30. + .12, 0., 1.) * (.55 + .6 * clothPull) : 0.;' }, (s) => softShadow(s).replace('#include <opaque_fragment>', 'diffuseColor.a = 1.; // (the picture of the cloth keeps its height there)\n#include <opaque_fragment>')
      .replace('#include <common>', '#include <common>\nvarying float vSlack; uniform sampler2D uFolds; float foldDip = 0.; varying vec4 vKit; varying vec3 vAt; varying vec3 vBN; uniform vec3 uCorner; uniform sampler2D uDetail; uniform float uSweat, uGuard, uWaist; uniform vec4 uKitBlood, uKitWet; float kStain = 0., kWet = 0.;' + (isLite() ? '' : GLOW) + KIT_BLOOD)
      .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        if (vMapUv.x > .656 && vMapUv.y > .052 && vMapUv.y < .18 && vKit.y < .01) diffuseColor.rgb = uCorner;
        { float w = vKit.w, a = 0.; if (w < .5) { a = 0.; } else if (w < 1.5) { a = uKitBlood.x; kWet = uKitWet.x; } else if (w < 2.5) { a = uKitBlood.y; kWet = uKitWet.y; } else if (w < 3.5) { float f = smoothstep(-.2, .2, vBN.z); a = mix(uKitBlood.w, uKitBlood.z, f); kWet = mix(uKitWet.w, uKitWet.z, f); }
          if (w > .5 && w < 2.5) a *= .55 + .45 * smoothstep(.2, .9, fract(vMapUv.y * 2.)); // most of it is on the knuckles
          kStain = stainOf(a, kn3(vAt * 3.)); vec3 soaked = mix(vec3(.085, .014, .010), vec3(.19, .010, .010), kWet); diffuseColor.rgb = mix(diffuseColor.rgb * exp(-kStain * vec3(.8, 3.2, 3.)), soaked, kStain * (vKit.y > .1 ? .72 : .8)); }
        if (vKit.z > .5) { float g = uGuard * smoothstep(.35, .75, kn3(vAt * 9.) + uGuard * .35); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .012, .012), g * .85); } // blood runs in between the teeth and the guard`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (isLite() ? '' : RELIEF + FOLDS.replaceAll('REF', this.def ? '0.' : '1.').replaceAll('FOLD_M', FOLD_TILE.toFixed(2))))
      .replace('#include <roughnessmap_fragment>', 'float weave = texture2D(uDetail, vMapUv * vec2(60., 30.)).z, grain = texture2D(uDetail, vMapUv * vec2(26., 13.) + .3).z; float roughnessFactor = clamp(vKit.x + .18 * (weave - .5) + .22 * (grain - .5) * step(vKit.y, .1) - .12 * uSweat * vKit.y, .1, 1.); diffuseColor.rgb *= mix(1., .82 + .3 * weave, vKit.y); { float soak = uSweat * vKit.y * step(2.5, vKit.w); if (soak > .01) { float at = texture2D(uDetail, vAt.xy * .55 + vAt.z * .3).z * .5 + texture2D(uDetail, vAt.zy * 1.3).z * .3 + .1 + .5 * smoothstep(-.10, .06, vAt.y - uWaist); diffuseColor.rgb *= 1. - .42 * smoothstep(1.05 - .9 * soak, 1.35 - .8 * soak, at); } } /* sweat runs down into the waistband and spreads from there */ roughnessFactor = mix(roughnessFactor, mix(.75, .22, kWet), kStain * (vKit.y > .1 ? .5 : .9));')
      .replace('#include <aomap_fragment>', isLite() ? '#include <aomap_fragment>' : 'reflectedLight.indirectDiffuse += canvasGlow( normal ) * BRDF_Lambert( material.diffuseColor ) * (1. - .9 * vKit.z); reflectedLight.indirectDiffuse *= 1. - .5 * foldDip; reflectedLight.directDiffuse *= 1. - .22 * foldDip;')
      .replace('#include <opaque_fragment>', `float fuzz = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.) * vKit.y; outgoingLight += diffuseColor.rgb * fuzz * ${this.def ? '.30' : '.10'} * reflectedLight.directDiffuse; outgoingLight *= 1. - .90 * vKit.z; /* teeth and guard sit in the shade of the lips */ 
#include <opaque_fragment>`), this.def ? 'dq-kit' : 'dq-kit-ref');
    this.add(this.a.kit, m, true, this.depth('kit', WORN_PARS, 'float part = floor(mat2p.w * 5.1 + .01); if (mat2p.z < .5) transformed = clothShape(transformed, bindN, (mat2p.w * 255. - part * 50.) / 40.);', CLOTH + 'attribute vec4 mat2p;'));
  }
  private eyes(): void {
    const m = surface({ color: 0xffffff, roughness: 0.07, metalness: 0 });
    patch(m, this.u, { pars: 'varying vec2 vEye; varying float vSide; varying vec3 vEyeT, vEyeB;', bind: 'vEye = uv; vSide = step(0., position.x); vEyeT = normalMatrix * dqRot(dqM[0], vec3(1., 0., 0.)); vEyeB = normalMatrix * dqRot(dqM[0], vec3(0., 1., 0.));' }, (s) => softShadow(s)
      .replace('#include <common>', `#include <common>
varying vec2 vEye; varying float vSide; varying vec3 vEyeT, vEyeB; uniform vec3 uIris; uniform vec4 uFace; uniform vec2 uRed; uniform sampler2D uDetail; float eyeWhite = 0.;
float hsh(float n){ return fract(sin(n) * 43758.5453); } float ray(float a, float k){ float x = a * k, i = floor(x), f = fract(x); return mix(hsh(i + k), hsh(i + 1. + k), f * f * (3. - 2. * f)); }`)
      .replace('#include <map_fragment>', /* glsl */`
        // The iris lies three millimetres behind the cornea, so it shifts against the pupil's edge as he turns.
        vec3 V = normalize(vViewPosition); vec2 lean = vec2(dot(V, normalize(vEyeT)), dot(V, normalize(vEyeB))); vec2 e = vEye; float r0 = length(e); e -= lean * .16 * (1. - smoothstep(.30, .52, r0)); float r = length(e), a = atan(e.y, e.x);
        float fib = .62 + .5 * ray(a, 17.) * smoothstep(.17, .34, r) + .35 * ray(a, 41.) , ring = smoothstep(.20, .27, r + .03 * ray(a, 9.)); vec3 iris = mix(uIris * vec3(1.55, 1.2, .72) * 1.15, uIris, ring) * fib * mix(1.45, .55, smoothstep(.26, .46, r)); iris *= 1. + .8 * max(0., dot(e, -lean)) ; // light gathers on the far side
        float red = mix(uRed.y, uRed.x, vSide), vein = texture2D(uDetail, vEye * vec2(.55, .9) + vSide * .3).z, branch = smoothstep(.030, .0, abs(vein - .52)) * smoothstep(.55, 1., r0);
        vec3 white = mix(vec3(.66, .635, .60), vec3(.60, .40, .36), smoothstep(.70, 1.2, r0)); white = mix(white, vec3(.62, .20, .17), branch * (.22 + .5 * red)); white = mix(white, vec3(.56, .10, .09), red * .55 * smoothstep(.45, .9, r0 + .3 * vein)); eyeWhite = smoothstep(.44, .52, r0);
        vec3 c = mix(iris, white, eyeWhite); c *= mix(.42, 1., smoothstep(.0, .055, abs(r0 - .475))) ; c = mix(c, vec3(.008), smoothstep(.195, .165, r));
        float up = mix(uFace.y, uFace.x, vSide), brow = smoothstep(.62 - .75 * up, -.05 - .7 * up, vEye.y); c *= mix(.34, 1., brow) * mix(1., .62, smoothstep(.55, 1.15, abs(vEye.x))); // in the shade of the lid and the corners
        diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.05, .16, eyeWhite);'), 'dq-eyes');
    this.add(this.a.eyes, m, false).name = 'eyes';
  }
  private hair(g: THREE.InstancedBufferGeometry): THREE.Mesh {
    // Shells are drawn inside out, so ordinary blending is already in the right order; the skull hides the far side.
    const m = surface({ roughness: 0.6, metalness: 0, transparent: true, depthWrite: false });
    patch(m, this.u, { pars: SHAPE_PARS + 'attribute vec4 hairLen; attribute float layer; varying vec3 vH; varying float vLayer; varying float vLen; varying vec2 vSkin; uniform float uLayers, uSweat;', normal: 'bindN = skinNormal(bindN); objectNormal = bindN;', bind: /* glsl */`transformed = skinShape(transformed, bindN); vSkin = hairLen.zw; vLayer = layer; vLen = hairLen.x; vH = vec3(uv, hairLen.y); float hk = hairLen.y;
        vec3 comb = hk < .5 ? vec3(0., -.25, .1) : hk < 1.5 ? vec3(.12, .10, .12) : hk < 2.5 ? vec3(0., -.12, 0.) : hk < 3.5 ? vec3(0.) : hk < 4.5 ? vec3(0., .25, -.9) : vec3(0., -.75, .05); vec3 dir = normalize(bindN + comb * layer * (hk > 4.5 ? .8 : 1.)); transformed += dir * hairLen.x * layer * (1. - .30 * uSweat) + bindN * .0005;` }, (s) => softShadow(s)
      .replace('#include <common>', '#include <common>\nvarying vec3 vH; varying float vLayer; varying float vLen; varying vec2 vSkin; uniform vec3 uHair; uniform float uLayers, uSweat; uniform sampler2D uStrand, uMask; float hHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); } float hNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hHash(i), hHash(i + vec2(1., 0.)), f.x), mix(hHash(i + vec2(0., 1.)), hHash(i + vec2(1., 1.)), f.x), f.y); }')
      .replace('#include <map_fragment>', /* glsl */`float hk = vH.z, u = vLayer, shade = 1., tall = 1., dens = texture2D(uMask, vSkin).b, root = smoothstep(.0002, .0022, vLen), h = u, cover, v, tone = 1.;
        if (hk > 2.5 && hk < 3.5) { // plaits: rounded rows with a twist running along them
          vec2 p = vH.xy; float r = abs(fract(p.x + .5) - .5) * 2., knot = .5 + .5 * sin(p.y * 620. + step(.5, fract(p.x * .5 + .25)) * 3.14 + (fract(p.x + .5) - .5) * 5.); tall = (1. - smoothstep(.45, .92, r)) * (.72 + .28 * knot); shade = .5 + .75 * knot * (1. - r * r); vec4 st = texture2D(uStrand, vec2(p.x * .7, p.y * 26.)); h = u / max(.05, tall); cover = smoothstep(-.10, .16, st.r - h * .86 - .12 - .55 * (1. - dens)) * step(h, 1.); v = .74 + .52 * st.g; dens = smoothstep(.1, .8, dens); }
        else { // MMAnager's hair: every cell of the scalp is one hair of its own height, thinner towards its tip; far away the cells melt into tufts
          bool curly = hk > 1.5 && hk < 2.5, beard = hk > 4.5, lay = (hk > .5 && hk < 1.5) || (hk > 3.5 && hk < 4.5); vec2 q = vH.xy * (beard ? 900. : 620.); float clump = 1.;
          if (lay) { if (hk < 1.5) { float rr = length(vH.xy); q = vec2(atan(vH.x, vH.y) * 52., rr * 620.); } else q = vec2(vH.x * 24., vH.y * 620.); q = vec2(q.x * 1.1 + 2. * hNoise(q * vec2(.05, .02)), q.y * .10 + 3. * hNoise(q * .03)); }
          if (curly) { vec2 k = q * .105 + 1.3 * vec2(hNoise(q * .09), hNoise(q * .09 + 17.)), id = floor(k), f = fract(k) - .5; clump = smoothstep(.62, .12, length(f) + .25 * hHash(id)); q += 5. * vec2(sin(u * 9. + hHash(id) * 6.28), cos(u * 9. + hHash(id) * 6.28)); }
          vec2 id = floor(q), f = fract(q) - .5, cq = q * (lay ? vec2(.5, .5) : vec2(.62)), fq = fwidth(q); float r = hHash(id), keep = step(hHash(id + 9.2), smoothstep(.03, .75, dens) * 1.05), tuft = .86 + .14 * hNoise(q * .11), blur = smoothstep(.55, 1.25, max(fq.x, fq.y)), edge = mix(beard ? .55 : .30, 1., smoothstep(.10, .85, dens)); tall = mix(.50, 1., r) * (.35 + .65 * clump) * tuft * edge;
          float w = .56 * mix(.55, 1., smoothstep(.1, .8, dens)) * (1. - .70 * u / max(tall, .01)), aa = max(fq.x, fq.y) * .7 + .05, near = smoothstep(w + aa, w - aa, length(f + (vec2(r, hHash(id + 3.1)) - .5) * .45)) * step(u, tall) * keep, far = smoothstep(.06, -.06, u - (.52 + .42 * hNoise(cq)) * tuft * edge * (.35 + .65 * clump) * smoothstep(.1, .9, dens + .35 * (hNoise(cq * 1.7 + 5.) - .5)));
          cover = mix(near, far, blur); v = mix(.45 + 1. * r, .62 + .62 * hNoise(cq + 3.), blur); h = u; tone = 1.; dens = smoothstep(.02, .10, dens); }
        diffuseColor.a = min(cover, .985) * root * dens; if (diffuseColor.a < .02) discard;
        float fair = smoothstep(.04, .22, dot(uHair, vec3(.33))); diffuseColor.rgb = (uHair * 1.15 + .006) * v * mix(.32 + .22 * fair, 1.18, h) * shade * (1. - uSweat * .30); // roots lie in the shadow of the tips; sweat darkens it`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= .55 + .45 * h; reflectedLight.directSpecular = min(reflectedLight.directSpecular * (.06 + .16 * h) * (.4 + .8 * v) * (hk > 4.5 ? 2.4 : hk > 3.5 ? 1.9 : 1.) * (1. + 2.2 * uSweat * step(.5, abs(hk - 3.))), diffuseColor.rgb * (.9 + .8 * uSweat * step(.5, abs(hk - 3.))) + (hk > 4.5 ? .03 * v : .012 + .05 * uSweat * v * step(.5, abs(hk - 3.)))); reflectedLight.indirectSpecular *= .3;'), 'dq-hair');
    const o = this.add(g, m, false); o.renderOrder = 2; o.name = 'hair-shells'; o.userData.spare = true; return o;
  }
  /** Single hairs: thin ribbons that turn to the lens. Seen from afar fewer are drawn, each a little wider, so the head keeps its tone and nothing shimmers. */
  private strands(g: THREE.InstancedBufferGeometry): THREE.Mesh {
    const m = surface({ roughness: 0.52, metalness: 0, side: THREE.DoubleSide, forceSinglePass: true }); if (this.fades) m.transparent = true; this.u.uThin = { value: 1 };
    patch(m, this.u, { pars: SHAPE_PARS + 'attribute vec4 iRoot, iDir, iHow; uniform float uThin, uSweat; varying vec3 vHair; ', normal: 'bindN = skinNormal(bindN); objectNormal = normalize(bindN + iDir.xyz * .35);', bind: /* glsl */`
      { float t = position.y, projScale = 4.33 / projectionMatrix[1][1], L = iRoot.w, kind = iHow.z; vec3 r = skinShape(iRoot.xyz, bindN), d = iDir.xyz; if (kind > 2.5 && kind < 3.5) d = normalize(d - vec3(0., 1.5, 0.) * mix(uFace.y, uFace.x, step(0., r.x))); // lashes go down with the lid
        if (kind < .5) d = normalize(d - bindN * .35 * uSweat); // wet hair lies down
        float a = iHow.w * 6.283; vec3 side1 = normalize(cross(d, vec3(.31, .87, .39))), side2 = cross(d, side1); float turn = iHow.y * t * 3.6; vec3 p = r + bindN * .0003 + d * L * t * (1. - .25 * iHow.y * t) + (side1 * cos(a + turn) + side2 * sin(a + turn) - side1 * cos(a) - side2 * sin(a)) * L * .22 * iHow.y + vec3(0., -1., 0.) * L * t * t * .12 * step(kind, 1.5);
        if (kind > 2.5 && kind < 4.5) p += vec3(0., kind < 3.5 ? 1. : -1., 0.) * L * t * t * .38; // lashes curve away from the eye
        vec3 wp = dqPt(dqM, p), wd = dqRot(dqM[0], d), sd = normalize(cross(wd, cameraPosition - wp)); float dist = length(cameraPosition - wp), w = (kind > 4.5 ? iHow.x : max(iHow.x * uThin, dist * (kind > 1.5 && kind < 2.5 ? .00016 : .00028))) * position.x * (1. - .25 * t) * (kind > 4.5 ? smoothstep(2.4, 1.1, dist * projScale) : 1.); /* body hair is only seen close up; from further off the skin's own tone says enough */ vec4 qi = vec4(-dqM[0].xyz, dqM[0].w); transformed = p + dqRot(qi, sd) * w; vHair = vec3(t, iDir.w, kind); }` }, (s) => softShadow(s)
      .replace('#include <common>', '#include <common>\nvarying vec3 vHair; uniform vec3 uHair; uniform float uSweat;')
      .replace('#include <map_fragment>', 'diffuseColor.rgb = (uHair * .95 + .004) * vHair.y * mix(.62, 1.12, vHair.x) * (vHair.z > .5 && vHair.z < 1.5 ? 1.5 : 1.) * (vHair.z > 2.5 && vHair.z < 4.5 ? .35 : 1.) * (1. - .3 * uSweat); if (vHair.z > 1.5 && vHair.z < 2.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .105, .07), .38); if (vHair.z > 4.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .20, .14), .55);')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal); // a ribbon has no back')
      .replace('#include <aomap_fragment>', 'reflectedLight.directSpecular = min(reflectedLight.directSpecular * (.22 + .35 * uSweat), uHair * .7 + vec3(.030 + .03 * uSweat)); reflectedLight.indirectSpecular *= .3;'), 'dq-strand');
    const o = this.add(g, m, false); o.renderOrder = 2.5; o.name = 'hair-strands'; o.userData.spare = true; o.onBeforeRender = (_r, _s, cam): void => { const h = this.pose?.P[this.a.rig.id.head]; if (h && cam instanceof THREE.PerspectiveCamera) this.lens(Math.hypot(cam.position.x - h[0], cam.position.y - h[1], cam.position.z - h[2]), cam.fov); }; return o;
  }
  /** 1 solid .. 0 gone. Shadows stay. Referee only. */
  set fade(v: number) {
    v = v < 0.02 ? 0 : v > 0.98 ? 1 : v; if (v === this.shown) return; this.shown = v; this.u.uFade.value = v; const part = v > 0 && v < 1;
    if (part && !this.ghost.length) for (const g of [this.owned[0], this.a.kit]) { const m = g !== this.a.kit ? this.depth('skin', SHAPE_PARS + LIFT_PARS, 'transformed = liftShape(skinShape(transformed, bindN));') : this.depth('kit', WORN_PARS, 'float part = floor(mat2p.w * 5.1 + .01); if (mat2p.z < .5) transformed = clothShape(transformed, bindN, (mat2p.w * 255. - part * 50.) / 40.);', CLOTH + 'attribute vec4 mat2p;'); m.colorWrite = false; m.transparent = true; m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 2; m.side = THREE.DoubleSide; m.forceSinglePass = true; this.ghost.push(this.add(g, m, false)); }
    if (!this.solid.length) for (const o of this.group.children as THREE.Mesh[]) if (!this.ghost.includes(o)) { const m = o.material as THREE.Material; this.solid.push({ m, write: m.depthWrite }); }
    for (const q of this.solid) { q.m.colorWrite = v > 0; q.m.depthWrite = v > 0 && q.write; }
    // in front of everything while he fades, because that is the only reason he does
    for (const o of this.group.children as THREE.Mesh[]) { const g = this.ghost.includes(o); if (g) o.visible = part; o.renderOrder = (part ? 3 : 1) + (g ? 0 : o === this.hairMesh ? 0.7 : 0.5); }
  }
  setLayers(level: number): void { this.share = level >= 16 ? 1 : level >= 10 ? 0.8 : isLite() ? 0.15 : 0.4; if (!this.hairGeo) return; const n = level && Math.max(4, Math.round(level * 0.65)); /* short undercoat under single hairs: fewer layers do */ const l = new Float32Array(n); for (let i = 0; i < n; i++) l[i] = (i + 0.5) / n; this.hairGeo.setAttribute('layer', new THREE.InstancedBufferAttribute(l, 1)); this.hairGeo.instanceCount = n; this.u.uLayers.value = n; if (this.hairMesh) this.hairMesh.visible = n > 0; }

  /** How far the lens is: decides how many hairs are worth drawing. */
  lens(distance: number, fov: number): void { if (!this.strandGeo) return; const near = 0.9 / Math.max(0.4, distance * Math.tan((fov * Math.PI) / 360) * 2), k = this.share * Math.min(1, Math.max(0.12, near)); this.strandGeo.instanceCount = Math.round(this.a.strandRoots.length * k); this.u.uThin.value = Math.min(2.2, 1 / Math.sqrt(k)); }
  /** Push a pose and the visible condition. */
  update(p: Pose, dt: number, f: FighterState | null, look: Look, face: Face): void {
    this.bones.update(p); this.clock += dt; this.pose = p; const u = this.u; u.uTime.value = this.clock; u.uSweat.value = Math.pow(Math.min(1, Math.max(0, (look.sweat - 0.14) / 0.8)), 1.25); /* he walks in dry */ u.uFlush.value = look.flush;
    let sl = 0, sr = 0; const br = Math.sin(((f?.breath ?? this.clock * 0.25) % 1) * 6.283), hard = f ? Math.min(1, 0.25 + f.body.wind + (1 - f.stamina) * 0.8) : 0.25, B = u.uBreath.value as THREE.Vector4[]; B[0].w = 0.0045 * hard * br + 0.002; B[1].w = 0.007 * hard * -br;
    if (f) { this.puff(f); if (!this.paint) this.wounds(f); sl = shut(f.swelling[Spot.LeftEye]); sr = shut(f.swelling[Spot.RightEye]); this.flex(p); this.strain(f, dt); this.shake(f, look.since ?? f.react.t); this.swing(p, dt); const tired = Math.min(0.5, (1 - f.stamina) * 0.4 + f.body.head * 0.3); (u.uRed.value as THREE.Vector2).set(Math.min(1, tired + f.bruises[Spot.LeftEye] * 0.8), Math.min(1, tired + f.bruises[Spot.RightEye] * 0.8)); }
    const rest = this.def ? this.a.lids ?? LIDS[this.a.id] ?? 0.12 : 0.34; (u.uFace.value as THREE.Vector4).set(Math.max(face.lidL, rest, sl * 0.95), Math.max(face.lidR, rest, sr * 0.95), face.brow, face.lips); (u.uMood.value as THREE.Vector3).set(face.pain, face.raise, face.blow);
  }
  /** The worst places on him, for the light picture. */
  private wounds(f: FighterState): void {
    const at = this.u.uWound.value as THREE.Vector4[], is = this.u.uWoundIs.value as THREE.Vector3[], spots = this.a.rig.body.spots, bad = (s: number): number => f.cuts[s] * 2 + f.bruises[s] + f.swelling[s] * 0.5;
    const worst = f.bruises.map((_, s) => s).filter((s) => bad(s) > 0.04).sort((a, b) => bad(b) - bad(a)); // few enough to sort every frame
    for (let i = 0; i < WOUNDS; i++) { const s = worst[i]; if (s === undefined) { is[i].set(0, 0, 0); continue; } const p = spots[s].p, R = s <= Spot.RightEar ? 0.03 : 0.075; at[i].set(p[0], p[1], p[2], 1 / (R * R)); is[i].set(Math.min(1, bad(s) * 1.6), Math.min(1, f.bruises[s] * 1.1), Math.min(0.9, f.cuts[s] * 1.3) * (R < 0.05 ? this.blood : 0)); }
  }
  private pose: Pose | null = null;
  private puff(f: FighterState): void { if (!this.swell.update(f)) return; if (!this.beard) { this.comb(); return; } const from = this.swell.attr.array, to = this.beard.array, R = this.a.roots!; for (let i = 0; i < R.length; i++) for (let c = 0; c < 4; c++) to[i * 4 + c] = from[R[i] * 4 + c]; this.beard.needsUpdate = true; this.comb(); }
  private comb(): void { if (!this.tuft) return; const from = this.swell.attr.array, to = this.tuft.array, R = this.a.strandRoots; for (let i = 0; i < R.length; i++) for (let c = 0; c < 4; c++) to[i * 4 + c] = from[R[i] * 4 + c]; this.tuft.needsUpdate = true; }
  /** How the legs of loose shorts lag behind the knees. Forgets where it came from within a quarter of a second, whatever the frame rate. */
  private readonly knee = [new THREE.Vector3(), new THREE.Vector3()]; private swung = false;
  private swing(p: Pose, dt: number): void {
    const S = this.u.uSway.value as THREE.Vector3[]; for (let i = 0; i < 2; i++) { const k = p.P[p.rig.leg[i].mid], h = this.knee[i], v = this.at; if (this.swung && dt > 1e-4) { v.set(k[0] - h.x, k[1] - h.y, k[2] - h.z).multiplyScalar(-0.011 / dt); if (v.lengthSq() > 0.002) v.setLength(0.0447); S[i].lerp(v, 1 - Math.exp(-dt / 0.06)); } h.set(k[0], k[1], k[2]); } this.swung = true;
  }
  /** What works stands out: arm and trunk in a blow, the legs that carry it, the trunk under a hit. */
  private strain(f: FighterState, dt: number): void {
    const T = this.u.uTense.value as THREE.Vector4, C = this.u.uCore.value as THREE.Vector4, a = f.action, S = a.kind === ActionKind.Strike ? STRIKES[a.strike] : undefined, up = (x: number, k: number): number => Math.max(x, k); let l = 0.18 + (f.guard ? 0.15 : 0), r = l, ll = 0.25, lr = 0.25, core = 0.2 + 0.35 * f.body.wind * Math.max(0, Math.sin(f.breath * 6.283));
    if (S) { const t = a.t - a.startup, e = Math.max(0, Math.min(1, t < 0 ? 1 + t / Math.max(1, a.startup * 0.75) : 1 - (t - a.active) / 14)) * (0.55 + 0.45 * Math.min(1, a.power)), lead = f.stance === Stance.Orthodox, left = S.limb === Limb.LeadHand || S.limb === Limb.LeadLeg ? lead : !lead, leg = S.limb >= Limb.LeadLeg; if (leg) { ll = up(ll, e * (left ? 1 : 0.8)); lr = up(lr, e * (left ? 0.8 : 1)); } else { if (left) l = up(l, e); else r = up(r, e); ll = up(ll, 0.55 * e); lr = up(lr, 0.55 * e); } core = up(core, 0.95 * e); }
    else if (a.kind === ActionKind.Shoot || a.kind === ActionKind.Sprawl || f.mode === Mode.Grappling) { l = r = 0.7; ll = lr = 0.7; core = 0.65; }
    const h = f.react.t < 24 && f.react.region === Region.Body ? 1 - f.react.t / 24 : 0; core = up(core, h); if (f.mode === Mode.Unconscious) l = r = ll = lr = core = 0; { const k = Math.exp(-dt * 20); T.set(l, r, ll, lr).lerp(this.tone, k); this.tone.copy(T); C.x = this.core += (core - this.core) * (1 - k); }
  }
  private readonly tone = new THREE.Vector4(); private core = 0.2;
  /** The wave a blow sends through him: small and quick in a face, large and slow in a belly or a thigh, and more of it where he is soft. */
  private shake(f: FighterState, since: number): void {
    const H = this.u.uHit.value as THREE.Vector4, W = this.u.uWave.value as THREE.Vector4, r = f.react, s = this.a.rig.body.spots[r.spot], head = r.region === Region.Head, arm = r.region >= Region.LeftArm; if (!s || since < 0 || since > 34 || r.mag <= 0) { H.w = 0; return; }
    const soft = r.result === HitResult.Clean ? 1 : r.result === HitResult.Partial ? 0.6 : 0.25, fat = this.def?.physique.fat ?? 0.2, top = (head ? 0.0042 : arm ? 0.0030 : 0.0062 + 0.012 * fat) * Math.min(1.25, r.mag) * soft; H.set(s.p[0], s.p[1], s.p[2], top * Math.min(1, since / 1.2) * Math.exp(-since / (head ? 5 : 8))); W.set(1 / (head ? 0.055 : 0.12) ** 2, 6.283 / (head ? 0.050 : 0.095), (since / 60) * 6.283 * (head ? 15 : 10) + 3.1416, 0);
  }
  /** Muscles shorten and stand out when the joint they work closes (biceps) or locks (triceps, thigh). */
  private flex(p: Pose): void {
    const R = p.rig, bend = (a: number, b: number, c: number): number => { const A = p.P[a], B = p.P[b], C = p.P[c], x1 = B[0] - A[0], y1 = B[1] - A[1], z1 = B[2] - A[2], x2 = C[0] - B[0], y2 = C[1] - B[1], z2 = C[2] - B[2]; return Math.acos(Math.min(1, Math.max(-1, (x1 * x2 + y1 * y2 + z1 * z2) / (Math.hypot(x1, y1, z1) * Math.hypot(x2, y2, z2) || 1)))); }, S = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const T = R.id.upper, q = p.W[T], up = [0, 1].map((i) => { // how high the arm is against the trunk; a punch straight ahead hardly counts
      const A = p.P[R.arm[i].root], B = p.P[R.arm[i].mid], v = this.at.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).normalize().applyQuaternion(Q.set(-q[0], -q[1], -q[2], q[3])); return S(-0.18, 0.36, v.y) * (1 - 0.6 * Math.max(0, v.z)); }); (this.u.uLift.value as THREE.Vector2).set(up[0], up[1]);
    const m = 0.5 + 0.6 * (this.def?.physique.muscle ?? 0.4), arm = [0, 1].map((i) => bend(R.arm[i].root, R.arm[i].mid, R.arm[i].end)), leg = [0, 1].map((i) => bend(R.leg[i].root, R.leg[i].mid, R.leg[i].end));
    (this.u.uFlex.value as THREE.Vector4).set(0.0085 * m * S(0.7, 2.1, arm[0]), 0.0085 * m * S(0.7, 2.1, arm[1]), 0.005 * m * S(0.7, 0.1, arm[0]), 0.005 * m * S(0.7, 0.1, arm[1])); (this.u.uFlexLeg.value as THREE.Vector2).set(0.005 * m * S(0.6, 0.1, leg[0]), 0.005 * m * S(0.6, 0.1, leg[1]));
  }
  /**
   * What the night has left on him, from confirmed state only. `i` 2 is the referee. Without a Night (menus, tools) the
   * marks are made up from the levels in the state.
   */
  remember(f: FighterState | null, tick: number, night: Night | null | undefined, i: number): void {
    this.u.uRun.value = (tick % 108000) / 60 * 0.004;
    const B = this.u.uKitBlood.value as THREE.Vector4, W = this.u.uKitWet.value as THREE.Vector4, q = this.blood; if (i === 2) { const r = night?.wear.ref; B.set((r?.[0] ?? 0) / FULL, (r?.[0] ?? 0) / FULL, (r?.[1] ?? 0) / FULL, 0).multiplyScalar(q); W.setScalar(0.3); return; }
    if (!f) return; const w = night?.wear.men[i] ?? null, soak = night?.soak[i] ?? null; if (this.paint) { this.paint.blood = q; this.paint.update(f, tick, w, soak); }
    if (w) { const age = (k: Soil): number => 1 - Math.min(1, Math.max(0, (tick - w.soilTick[k]) / 60 - 8) / 70); B.set(w.soil[Soil.GloveL], w.soil[Soil.GloveR], w.soil[Soil.Shorts], Math.max(w.soil[Soil.Shorts] >> 2, (soak?.[2] ?? 0) * FULL)).multiplyScalar(q / FULL); W.set(age(Soil.GloveL), age(Soil.GloveR), age(Soil.Shorts), age(Soil.Shorts)); } else B.setScalar(0);
    this.u.uGuard.value = Math.min(1, Math.max(f.cuts[Spot.Mouth] * 1.3, f.cuts[Spot.Nose] * 0.6, f.bruises[Spot.Mouth] * 0.55 - 0.1)) * Math.min(1, q * 1.5);
  }
  /** 0..1, each player's own choice. */ blood = 1;
  /** Where the other man, the canvas or the fence presses into him. */
  pressed(list: readonly SkinContact[], count: number, who: number, /** what he does to the other man is already in the skin */ alone = false): void {
    const P = this.u.uPress.value as THREE.Vector4[], N = this.u.uPressN.value as THREE.Vector4[], R = this.a.rig.rest; let n = 0;
    for (let k = 0; k < count && n < P.length; k++) { const c = list[k]; if (c.body !== who || c.press < 0.03 || alone && c.by !== 'canvas' && c.by !== 'fence') continue; const o = c.bone * 3; P[n].set(R[o] + c.p[0], R[o + 1] + c.p[1], R[o + 2] + c.p[2], Math.max(0.03, c.r)); N[n].set(c.n[0], c.n[1], c.n[2], Math.min(0.016, 0.004 + c.depth * 0.3) * c.press * (c.by === 'hand' ? 0.8 : 1)); n++; }
    for (; n < P.length; n++) N[n].w = 0;
  }
  /** World position of a damage spot on the body as posed, swelling included. False before the first pose. */
  woundAt(spot: Spot, out: THREE.Vector3): boolean {
    const p = this.pose, s = this.a.rig.body.spots[spot]; if (!p || !s) return false; const R = this.a.rig, id = R.id, bone = spot <= Spot.RightEar ? id.head : spot <= Spot.Solar ? id.chest : spot <= Spot.RightThigh ? id['thigh' + (spot === Spot.LeftThigh ? 'L' : 'R')] : spot <= Spot.RightCalf ? id['shin' + (spot === Spot.LeftCalf ? 'L' : 'R')] : id['farmT' + (spot === Spot.LeftForearm ? 'L' : 'R')];
    const o = bone * 3, q = p.W[bone], v = this.at.set(s.p[0] - R.rest[o], s.p[1] - R.rest[o + 1], s.p[2] - R.rest[o + 2]).applyQuaternion(Q.set(q[0], q[1], q[2], q[3])), w = p.P[bone]; out.set(v.x + w[0], v.y + w[1], v.z + w[2]); return true;
  }
  dispose(): void { for (const g of this.owned) g.dispose(); this.bones.dispose(); this.dents.dispose(); this.paint?.dispose(); for (const m of this.mats) m.dispose(); this.a.release?.(); }
}
/** Tiling field of hair tips: R = strand height at this texel, G = per-strand shade. */
export function strandTexture(): THREE.DataTexture {
  const S = 256, d = new Uint8Array(S * S * 4), n = 900; let q = 12345; const r = (): number => (q = (Math.imul(q, 1103515245) + 12345) >>> 0) / 4294967296;
  for (let i = 0; i < n; i++) { const x = r() * S, y = r() * S, R = 5 + r() * 4.5, h = 0.55 + 0.45 * r(), g = r(); for (let a = -10; a <= 10; a++) for (let b = -10; b <= 10; b++) { const k = Math.hypot(a, b) / R; if (k >= 1) continue; const px = ((Math.round(x + a) % S) + S) % S, py = ((Math.round(y + b) % S) + S) % S, o = (py * S + px) * 4, v = h * Math.sqrt(1 - k) * 255; if (v > d[o]) { d[o] = v; d[o + 1] = g * 255; } } }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
