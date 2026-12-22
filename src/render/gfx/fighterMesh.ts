/** One person on screen: skin, eyes, kit and hair, all driven by one bone texture. Four or five draw calls. */
import * as THREE from 'three';
import { Spot } from '../../shared/ids';
import type { FighterState } from '../../shared/state';
import type { Face } from '../anim/face';
import type { Pose } from '../anim/solver';
import type { FighterDef } from '../../shared/fighter';
import { DamagePaint } from './damage';
import type { FighterAssets } from './assets';
import { BoneTexture, type Uniforms, patch } from './dqs';

const FACE_SPOTS = [Spot.LeftEye, Spot.RightEye, Spot.Nose, Spot.Mouth, Spot.LeftCheek, Spot.RightCheek, Spot.Forehead, Spot.LeftEar];
const IRIS: Record<string, [number, number, number]> = { achterberg: [0.33, 0.45, 0.55], quintanal: [0.24, 0.14, 0.07], varnhagen: [0.3, 0.42, 0.36], valadao: [0.2, 0.11, 0.05], obiora: [0.13, 0.07, 0.04], vaskelis: [0.42, 0.52, 0.6], rawhiti: [0.17, 0.1, 0.05], kobakhia: [0.3, 0.24, 0.12] };
const lin = (c: number[]): THREE.Color => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

const SKIN_VERT_PARS = /* glsl */`
attribute vec4 mLid, mBrow, mLip, mPain, mRaise, mBlow; uniform vec4 uFace; uniform vec3 uMood; uniform vec4 uSwell[8]; uniform vec4 uBreath[2];
vec3 skinShape(vec3 p, vec3 n){
  float side = step(0., p.x); p += (mLid.xyz * mix(uFace.y, uFace.x, side) + mBrow.xyz * uFace.z + mLip.xyz * uFace.w + mPain.xyz * uMood.x + mRaise.xyz * uMood.y + mBlow.xyz * uMood.z) * .025;
  for (int i = 0; i < 8; i++) { vec3 d = p - uSwell[i].xyz; p += n * uSwell[i].w * exp(-dot(d, d) * 2600.); }
  for (int i = 0; i < 2; i++) { vec3 d = (p - uBreath[i].xyz) * vec3(.75, 1., 1.); p += n * uBreath[i].w * exp(-dot(d, d) * 55.); }
  return p;
}`;
const WRAP = /* glsl */`
  float rawNL = dot( geometryNormal, directLight.direction );
  float dotNL = saturate( rawNL );
  vec3 scatter = uScatter; // red light travels furthest under skin, so the terminator goes warm instead of grey
  vec3 skinNL = clamp( ( rawNL + scatter ) / ( ( 1. + scatter ) * ( 1. + scatter ) ), 0., 1. );`;

/** Direct light: diffuse uses the softened terminator, highlights keep the hard one. Fails loudly if three.js reshuffles its source. */
const SKIN_LIGHT = ((): string => {
  const src = THREE.ShaderChunk.lights_physical_pars_fragment, nl = /float dotNL = saturate\( dot\( geometryNormal, directLight\.direction \) \);/, out = /reflectedLight\.directDiffuse \+= irradiance \* diffuseBRDF/;
  if (!nl.test(src) || !out.test(src)) throw new Error('skin shader: lights_physical_pars_fragment changed'); return src.replace(nl, WRAP).replace(out, 'reflectedLight.directDiffuse += skinNL * directLight.color * diffuseBRDF');
})();
export interface Look { sweat: number; flush: number }
export class FighterMesh {
  readonly group = new THREE.Group(); readonly bones: BoneTexture; readonly paint: DamagePaint | null;
  private readonly u: Uniforms; private readonly mats: THREE.Material[] = []; private readonly hairMesh: THREE.Mesh | null = null; private readonly hairGeo: THREE.InstancedBufferGeometry | null = null;
  /** The referee can be faded out. His own far side must not show through him, so his depth is laid down first, in meshes that exist only while he is half there. */ private readonly ghost: THREE.Mesh[] = []; private readonly solid: { m: THREE.Material; write: boolean }[] = []; private shown = -1;
  private clock = 0;
  constructor(readonly a: FighterAssets, readonly def: FighterDef | null, corner: number, detail: THREE.Texture, strands: THREE.Texture, layers: number) {
    const rig = a.rig; this.bones = new BoneTexture(rig.n); const look = def?.look, lum = look ? (look.skin[0] + look.skin[1] + look.skin[2]) / 3 : 0.58; this.paint = def ? new DamagePaint(rig.body, lum) : null;
    const P = (n: string): [number, number, number] => { const i = rig.id[n] * 3; return [rig.rest[i], rig.rest[i + 1], rig.rest[i + 2]]; }, up = P('upper'), be = P('spine3');
    this.u = {
      dqT: { value: this.bones.tex }, uMask: { value: a.masks }, uRelief: { value: a.relief }, uDetail: { value: detail }, uDamage: { value: this.paint?.tex ?? null }, uSweat: { value: 0 }, uFlush: { value: 0 }, uTime: { value: 0 },
      uScatter: { value: new THREE.Vector3(0.125, 0.092, 0.08).multiplyScalar(0.55 + 0.75 * lum) }, uFace: { value: new THREE.Vector4() }, uMood: { value: new THREE.Vector3() },
      uSwell: { value: FACE_SPOTS.map((s) => new THREE.Vector4(...(rig.body.spots[s].p as [number, number, number]), 0)) }, uBreath: { value: [new THREE.Vector4(0, up[1] - 0.06, up[2] + 0.12, 0), new THREE.Vector4(0, be[1] - 0.02, be[2] + 0.12, 0)] },
      uCorner: { value: corner === 0 ? lin([0.09, 0.24, 0.62]) : corner === 1 ? lin([0.66, 0.07, 0.08]) : lin([0.1, 0.1, 0.1]) }, uIris: { value: lin(IRIS[a.id] ?? [0.2, 0.12, 0.06]) }, uHair: { value: lin(look?.hairColor ?? [0.1, 0.09, 0.08]) }, uStrand: { value: strands }, uLid: { value: new THREE.Vector2() }, uLayers: { value: layers }, uFade: { value: 1 },
    };
    this.skin(); this.kit(); this.eyes(); if (!def) for (const o of this.group.children as THREE.Mesh[]) { const m = o.material as THREE.Material; m.transparent = true; o.renderOrder = 1; }
    if (a.hair) { this.hairGeo = new THREE.InstancedBufferGeometry().copy(a.hair as THREE.InstancedBufferGeometry); this.hairGeo.boundingSphere = a.hair.boundingSphere; this.hairMesh = this.hair(this.hairGeo); this.setLayers(layers); }
  }
  private add(g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean, depth?: THREE.Material): THREE.Mesh { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.castShadow = shadow; o.receiveShadow = true; if (depth) { o.customDepthMaterial = depth; this.mats.push(depth); } this.mats.push(m); this.group.add(o); return o; }
  private depth(key: string, pars?: string, bind?: string): THREE.MeshDepthMaterial { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); patch(d, this.u, { pars, bind }, undefined, 'dq-depth-' + key); return d; }

  private skin(): void {
    const m = new THREE.MeshStandardMaterial({ map: this.a.albedo, roughness: 1, metalness: 0 }), dmg = !!this.paint;
    patch(m, this.u, { pars: SKIN_VERT_PARS + '\nattribute vec4 aTan; varying vec4 vTan;', bind: 'transformed = skinShape(transformed, bindN); vTan = vec4(normalMatrix * dqRot(dqM[0], aTan.xyz), aTan.w);' }, (s) => s
      .replace('#include <common>', `#include <common>\nuniform sampler2D uMask, uDetail, uDamage, uRelief; uniform float uSweat, uFlush; uniform vec3 uScatter; varying vec4 vTan; vec4 skinMask; float skinBlood; float skinPore; vec3 skinRel;`)

      .replace('#include <map_fragment>', /* glsl */`#include <map_fragment>
        skinMask = texture2D(uMask, vMapUv); skinRel = texture2D(uRelief, vMapUv).xyz; skinBlood = 0.; diffuseColor.rgb *= 1. - vec3(.15, .19, .20) * skinRel.b;
        diffuseColor.rgb *= mix(vec3(1.), vec3(1.03, .86, .84), uFlush * (.55 + .45 * skinMask.g) * (1. - skinMask.b)); // blood comes to the surface with work
        ${dmg ? 'vec4 dm = texture2D(uDamage, vMapUv); vec3 dc = dm.a > .002 ? dm.rgb / dm.a : vec3(0.); skinBlood = smoothstep(.45, .8, dm.a) * smoothstep(.03, .0, dc.g); diffuseColor.rgb = mix(diffuseColor.rgb, dc, dm.a);' : ''}
        diffuseColor.rgb *= 1. - .16 * uSweat * (1. - skinBlood);`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        vec3 dt = texture2D(uDetail, vMapUv * 19.).xyz, dt2 = texture2D(uDetail, vMapUv * 47.).xyz; skinPore = dt.z;
        float beads = smoothstep(.62 - .3 * uSweat, .95, dt2.z * .6 + texture2D(uDetail, vMapUv * 5.).z * .5) * uSweat;
        float roughnessFactor = mix(.62, .43, skinMask.g) + .12 * (.5 - dt.z) + .12 * skinMask.b; roughnessFactor = mix(roughnessFactor, .37, uSweat * (.35 + .65 * skinMask.g) * (1. - .5 * skinMask.b)); roughnessFactor = mix(roughnessFactor, .24, beads); roughnessFactor = mix(roughnessFactor, .24, skinBlood);`)
      .replace('#include <normal_fragment_maps>', /* glsl */`{
        vec2 fw = fwidth(vMapUv); float near = 1. - smoothstep(.004, .016, max(fw.x, fw.y) * 19.), near2 = 1. - smoothstep(.004, .016, max(fw.x, fw.y) * 47.); vec2 dn = (dt.xy - .5) * 1.1 * near + (dt2.xy - .5) * 2. * (.22 + .8 * beads) * near2 + (skinRel.xy - .502) * 1.65; vec3 T = normalize(vTan.xyz - normal * dot(normal, vTan.xyz)), B = cross(normal, T) * sign(vTan.w); normal = normalize(normal + T * dn.x + B * dn.y); }`)
      .replace('#include <aomap_fragment>', 'float ambientOcclusion = skinMask.r * skinMask.r; reflectedLight.indirectDiffuse *= mix(vec3(ambientOcclusion), vec3(1.), vec3(.22, .10, .08)); reflectedLight.indirectSpecular *= ambientOcclusion; float crease = skinMask.r * (1. - .45 * skinRel.b); reflectedLight.directDiffuse *= .45 + .55 * crease; reflectedLight.indirectDiffuse *= 1. - .4 * skinRel.b; reflectedLight.directSpecular *= (.2 + .8 * crease * crease) * (1. - .92 * smoothstep(.05, .6, skinMask.b)) * smoothstep(.0, .25, skinMask.r); /* no shine on the scalp between hairs, nor inside the mouth */ reflectedLight.directDiffuse *= .25 + .75 * smoothstep(.0, .25, skinMask.r);')
      .replace('#include <lights_physical_pars_fragment>', SKIN_LIGHT)
      , dmg ? 'dq-skin' : 'dq-skin-ref');
    this.add(this.a.body, m, true, this.depth('skin'));
  }
  private kit(): void {
    const m = new THREE.MeshStandardMaterial({ map: this.a.kitMap, roughness: 1, metalness: 0, side: THREE.DoubleSide, forceSinglePass: true });
    patch(m, this.u, { pars: 'attribute vec4 mat2p; varying vec3 vKit;', bind: 'vKit = mat2p.xyz;' }, (s) => s
      .replace('#include <common>', '#include <common>\nvarying vec3 vKit; uniform vec3 uCorner; uniform sampler2D uDetail; uniform float uSweat;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n if (vMapUv.x > .656 && vMapUv.y > .052 && vMapUv.y < .18 && vKit.y < .01) diffuseColor.rgb = uCorner;')
      .replace('#include <roughnessmap_fragment>', 'float weave = texture2D(uDetail, vMapUv * vec2(60., 30.)).z; float roughnessFactor = clamp(vKit.x + .18 * (weave - .5) - .12 * uSweat * vKit.y, .1, 1.); diffuseColor.rgb *= mix(1., .82 + .3 * weave, vKit.y); diffuseColor.rgb *= 1. - .18 * uSweat * vKit.y;'
        )
      .replace('#include <opaque_fragment>', 'float fuzz = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.) * vKit.y; outgoingLight += diffuseColor.rgb * fuzz * .35 * reflectedLight.directDiffuse; outgoingLight *= 1. - .84 * vKit.z; /* teeth and guard sit in the shade of the lips */ \n#include <opaque_fragment>'), 'dq-kit');
    this.add(this.a.kit, m, true, this.depth('kit'));
  }
  private eyes(): void {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0 });
    patch(m, this.u, { pars: 'varying vec2 vEye; varying float vSide;', bind: 'vEye = uv; vSide = step(0., position.x);' }, (s) => s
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
    patch(m, this.u, { pars: 'attribute vec4 hairLen; attribute float layer; varying vec3 vH; varying float vLayer; varying float vLen; varying vec2 vSkin; uniform float uLayers;', bind: /* glsl */`vSkin = hairLen.zw; vLayer = layer; vLen = hairLen.x; vH = vec3(uv, hairLen.y); float hk = hairLen.y;
        vec3 comb = hk < .5 ? vec3(0., -.25, .1) : hk < 1.5 ? vec3(.10, .0, .45) : hk < 2.5 ? vec3(0., -.12, 0.) : hk < 3.5 ? vec3(0.) : hk < 4.5 ? vec3(0., .25, -.9) : vec3(0., -.75, .05); vec3 dir = normalize(bindN + comb * layer * (hk > 4.5 ? .8 : 1.)); transformed += dir * hairLen.x * layer + bindN * .0005;` }, (s) => s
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
    if (part && !this.ghost.length) for (const g of [this.a.body, this.a.kit]) { const m = g === this.a.body ? this.depth('skin') : this.depth('kit'); m.colorWrite = false; m.transparent = true; m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 2; m.side = THREE.DoubleSide; m.forceSinglePass = true; this.ghost.push(this.add(g, m, false)); }
    if (!this.solid.length) for (const o of this.group.children as THREE.Mesh[]) if (!this.ghost.includes(o)) { const m = o.material as THREE.Material; this.solid.push({ m, write: m.depthWrite }); }
    for (const q of this.solid) { q.m.colorWrite = v > 0; q.m.depthWrite = v > 0 && q.write; }
    // in front of everything while he fades, because that is the only reason he does
    for (const o of this.group.children as THREE.Mesh[]) { const g = this.ghost.includes(o); if (g) o.visible = part; o.renderOrder = (part ? 3 : 1) + (g ? 0 : o === this.hairMesh ? 0.7 : 0.5); }
  }
  setLayers(n: number): void { if (!this.hairGeo) return; const l = new Float32Array(n); for (let i = 0; i < n; i++) l[i] = (i + 0.5) / n; this.hairGeo.setAttribute('layer', new THREE.InstancedBufferAttribute(l, 1)); this.hairGeo.instanceCount = n; this.u.uLayers.value = n; if (this.hairMesh) this.hairMesh.visible = n > 0; }

  /** Push a pose and the visible condition. */
  update(p: Pose, dt: number, f: FighterState | null, look: Look, face: Face): void {
    this.bones.update(p); this.clock += dt; const u = this.u; u.uTime.value = this.clock; u.uSweat.value = look.sweat; u.uFlush.value = look.flush;
    let sl = 0, sr = 0; const br = Math.sin(((f?.breath ?? this.clock * 0.25) % 1) * 6.283), hard = f ? Math.min(1, 0.25 + f.body.wind + (1 - f.stamina) * 0.8) : 0.25, B = u.uBreath.value as THREE.Vector4[]; B[0].w = 0.0045 * hard * br + 0.002; B[1].w = 0.007 * hard * -br;
    if (f) { const S = u.uSwell.value as THREE.Vector4[]; FACE_SPOTS.forEach((s, i) => { S[i].w = Math.min(1, f.swelling[s]) * (i < 2 ? 0.011 : i === 2 ? 0.006 : i === 3 ? 0.006 : 0.009); }); sl = f.swelling[Spot.LeftEye]; sr = f.swelling[Spot.RightEye]; this.paint?.update(f, dt); }
    (u.uFace.value as THREE.Vector4).set(Math.max(face.lidL, sl * 0.95), Math.max(face.lidR, sr * 0.95), face.brow, face.lips); (u.uMood.value as THREE.Vector3).set(face.pain, face.raise, face.blow);
  }
  dispose(): void { this.bones.dispose(); this.paint?.dispose(); for (const m of this.mats) m.dispose(); this.hairGeo?.dispose(); }
}
/** Tiling field of hair tips: R = strand height at this texel, G = per-strand shade. */
export function strandTexture(): THREE.DataTexture {
  const S = 256, d = new Uint8Array(S * S * 4), n = 900; let q = 12345; const r = (): number => (q = (Math.imul(q, 1103515245) + 12345) >>> 0) / 4294967296;
  for (let i = 0; i < n; i++) { const x = r() * S, y = r() * S, R = 5 + r() * 4.5, h = 0.55 + 0.45 * r(), g = r(); for (let a = -10; a <= 10; a++) for (let b = -10; b <= 10; b++) { const k = Math.hypot(a, b) / R; if (k >= 1) continue; const px = ((Math.round(x + a) % S) + S) % S, py = ((Math.round(y + b) % S) + S) % S, o = (py * S + px) * 4, v = h * Math.sqrt(1 - k) * 255; if (v > d[o]) { d[o] = v; d[o + 1] = g * 255; } } }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
}
