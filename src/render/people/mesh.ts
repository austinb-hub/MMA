/**
 * One person on screen: the meshes of the package in our light, on our rig, with everything a fight does to them. The package's own `Person` stays behind the scenes: its bones are turned
 * like ours, and its `update` works out shoulders, hair that goes with neck and jaw, and how a ponytail swings. Everything that is drawn is drawn from here.
 */
import * as THREE from 'three';
import { hex, skinOf } from '../../shared/customBuild';
import type { CustomSpec } from '../../shared/custom';
import type { FighterDef } from '../../shared/fighter';
import { ActionKind, HitResult, Limb, Mode, Region, Spot, Stance } from '../../shared/ids';
import type { FighterState } from '../../shared/state';
import { STRIKES } from '../../sim/combat/strikes';
import type { Night } from '../../sim/night';
import { FULL, Soil } from '../../sim/night/wear';
import type { Person as Crew } from '../../data/crew';
import type { Person } from '../../../vendor/mmanager-people/people.js';
import type { Face } from '../anim/face';
import type { SkinContact } from '../anim/grapple/contact';
import type { Pose } from '../anim/solver';
import type { Rig } from '../body/rig';
import { BoneTexture, DentTexture, type Uniforms, patch } from '../gfx/dqs';
import { foldTexture } from '../gfx/folds';
import { isLite } from '../gfx/lite';
import { SkinPaint } from '../gfx/skinPaint';
import { Swell } from '../gfx/swell';
import { Lashes, rootsOf } from './lids';
import { BLOOD_ON, KIT_DEPTH, kitMaterial } from './cloth';
import { BONE, four, ourWeights, type Fitted, type Layer } from './fit';
import { BODY_PARS } from './flesh';
import { INK } from './ink';
import { TEAM_SHIRT, drape, teamPrint } from './crewWear';
import { adopt, type Extra } from './shade';
import { FACE_MARKS, SKIN_MARKS } from './skin';

/** Somebody ready to be drawn. Belongs to one FighterMesh, which gives everything back when it goes. */
export interface PersonAssets {
  id: string; rig: Rig; /** points of the skin */ points: number; person: Person; fit: Fitted; /** our cloth on him */ kit: THREE.BufferGeometry | null; /** how far each point of our skin lies under a sleeve or support */ under: Float32Array | null; /** bones and weights of our own skin, as our cloth has them */ ours: { bi: ArrayLike<number>; bw: ArrayLike<number> }; kitMap: THREE.Texture | null; /** waist, hem, fork, metres */ shorts: [number, number, number];
  spec?: CustomSpec; /** ink and healed skin, painted by ink.ts */ marks?: { head: THREE.Texture | null; body: THREE.Texture | null; /** our anatomy on his sheet (relief.ts), shared */ relief: THREE.Texture | null }; who?: Crew; team?: number; release?(): void;
}
export interface Look { sweat: number; flush: number; /** ticks since the last blow, with the part of a tick this picture is at */ since?: number }
/** A lid closes late: puffy at half the swelling, a slit near the end, shut only at the worst. */
const shut = (v: number): number => { const s = Math.min(1, v); return s * (0.3 + 0.7 * s * s); };
/** What reddens skin, by how light it is: on pale skin a slap shows pink, on dark skin it is a deeper, warmer brown. */
const toneOf = (lum: number): THREE.Vector3 => new THREE.Vector3(1.0 - 0.12 * (1 - lum), 0.5 + 0.12 * (1 - lum), 0.46 + 0.1 * (1 - lum));
/** Nothing bulges, nothing is pressed. three.js starts a Vector4 with w = 1, and w is a height in metres here: whoever is never updated, like the referee, would be blown up. */
const still = (): THREE.Vector4 => new THREE.Vector4(0, 0, 0, 0);
const lin = (r: number, g: number, b: number): THREE.Color => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), M = new THREE.Matrix4(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const GLOVE_BLOOD: Extra = { pars: `uniform sampler2D uDetail; uniform vec4 uKitBlood, uKitWet; ${BLOOD_ON}`, surface: /* glsl */`{ float a = vBind.x > 0. ? uKitBlood.x : uKitBlood.y, wt = vBind.x > 0. ? uKitWet.x : uKitWet.y, k = stainOf(a, kn3(vBind * 3.)); ALBEDO = mix(ALBEDO * exp(-k * vec3(.8, 3.2, 3.)), mix(vec3(.085, .014, .010), vec3(.19, .010, .010), wt), k * .8); rough = mix(rough, mix(.75, .22, wt), k * .9); }` };
const GUARD_BLOOD: Extra = { pars: `uniform sampler2D uDetail; uniform float uGuard; ${BLOOD_ON}`, surface: 'ALBEDO = mix(ALBEDO, vec3(.30, .012, .012) * apart, uGuard * smoothstep(.35, .75, kn3(vBind * 9.) + uGuard * .35) * .85);' };

/** Bones and weights of one of his meshes. Skin that lies under our shorts bends as they do, or it would come through where a hip folds. */
function weights(l: Layer, a: PersonAssets, under: (y: number, i: number) => number, W: { bi: ArrayLike<number>; bw: ArrayLike<number> }): [Uint8Array, Uint8Array] {
  const n = l.pos.length / 3, bi = new Uint8Array(n * 4), bw = new Uint8Array(n * 4), R = a.rig.rest, own = ourWeights(l.mesh, R, a.rig.id), sum = new Map<number, number>();
  for (let i = 0; i < n; i++) { own(i, l.pos[i * 3 + 1], sum); const k = l.name === 'skin' ? under(l.pos[i * 3 + 1], i) : 0; if (k > 0) { for (const [b, w] of sum) sum.set(b, w * (1 - k)); for (let q = 0; q < 3; q++) { const p = l.at[i * 3 + q] * 4, share = (l.part[i * 3 + q] * k) / 255; for (let c = 0; c < 4; c++) if (W.bw[p + c]) sum.set(W.bi[p + c], (sum.get(W.bi[p + c]) ?? 0) + W.bw[p + c] * share); } } four(sum, bi, bw, i); } return [bi, bw];
}
const packed = (at: ArrayLike<number>, part: ArrayLike<number>, n: number): Float32Array => { const o = new Float32Array(n * 4); for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) o[i * 4 + c] = at[i * 3 + c]; o[i * 4 + 3] = Math.round(part[i * 3] * 255) + Math.round(part[i * 3 + 1] * 255) / 256; } return o; };
const attr = (a: ArrayLike<number> & ArrayBufferView, n: number, norm = false): THREE.BufferAttribute => new THREE.BufferAttribute(a as unknown as Float32Array, n, norm);
const ease = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** No relief. */ const LEVEL = new THREE.DataTexture(new Uint8Array([128, 128, 0, 255]), 1, 1); LEVEL.needsUpdate = true;
/** Unmarked skin. */ const NOTHING = new THREE.DataTexture(new Uint8Array(4), 1, 1); NOTHING.needsUpdate = true;
export class FighterMesh {
  readonly group = new THREE.Group(); readonly bones: BoneTexture; readonly dents: DentTexture; readonly paint: SkinPaint | null = null; private readonly swells: Swell[] = [];
  private readonly u: Uniforms; private readonly mats: THREE.Material[] = []; private readonly owned: THREE.BufferGeometry[] = []; private readonly hairs: { geo: THREE.InstancedBufferGeometry; rows: number; wide: THREE.IUniform; full: number }[] = [];
  /** The referee can be faded out. His own far side must not show through him, so his depth is laid down first, in meshes that exist only while he is half there. */ private readonly ghost: THREE.Mesh[] = []; private readonly solid: { m: THREE.Material; write: boolean; o: THREE.Mesh; order: number }[] = []; private shown = 1; private readonly bodies: THREE.Mesh[] = [];
  private share = 1; private clock = 0; private readonly at = new THREE.Vector3(); private pose: Pose | null = null; private readonly turn: { bone: THREE.Bone; ours: number; r0: THREE.Quaternion; back: THREE.Quaternion; up: number; hips: boolean }[] = []; private readonly rootAt = new THREE.Vector3(); private readonly carryHead: THREE.Matrix4;
  /** `fades`: the camera may look through him (the referee) */ constructor(readonly a: PersonAssets, readonly def: FighterDef | null, corner: number, detail: THREE.Texture, layers: number, private readonly fades = !def) {
    const rig = a.rig, p = a.person, own = a.spec ? skinOf(a.spec) : null, look = def?.look, lum = own ? (own[0] + own[1] + own[2]) / 3 : look ? (look.skin[0] + look.skin[1] + look.skin[2]) / 3 : 0.55; this.bones = new BoneTexture(rig.n); this.dents = new DentTexture(a.points); this.carryHead = a.fit.carry.head;
    const P = (n: string): [number, number, number] => { const i = rig.id[n] * 3; return [rig.rest[i], rig.rest[i + 1], rig.rest[i + 2]]; }, up = P('upper'), be = P('spine3');
    this.u = {
      dqT: { value: this.bones.tex }, dentT: { value: this.dents.tex }, uDent: this.dents.on, uDetail: { value: detail }, uTone: { value: toneOf(lum) }, uSweat: { value: 0 }, uFlush: { value: 0 }, uInkC: { value: new THREE.Vector3(...INK[a.spec?.inkc ?? 0]) }, uTime: { value: 0 }, uScatter: { value: new THREE.Vector3(0.150, 0.088, 0.070).multiplyScalar(0.55 + 0.75 * lum) },
      uFlexAt: { value: this.muscles(P) }, uFlex: { value: still() }, uFlexLeg: { value: new THREE.Vector2() }, uHit: { value: still() }, uWave: { value: still() }, uPress: { value: Array.from({ length: 10 }, still) }, uPressN: { value: Array.from({ length: 10 }, still) }, uBreath: { value: [new THREE.Vector4(0, up[1] - 0.06, up[2] + 0.12, 0), new THREE.Vector4(0, be[1] - 0.02, be[2] + 0.12, 0)] },
      uKitBlood: { value: still() }, uKitWet: { value: new THREE.Vector4(1, 1, 1, 1) }, uGuard: { value: 0 }, uWaist: { value: a.shorts[0] || 9 }, uSway: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uCorner: { value: new THREE.Color(0.1, 0.1, 0.1) }, uFade: { value: 1 }, uFolds: { value: foldTexture() },
      uLids: { value: new THREE.Vector2() }, uSpots: { value: new THREE.Vector2(a.spec ? 0.10 + a.spec.freckles * 0.008 : 0.35, a.spec ? 0.08 + a.spec.moles * 0.006 : 0.34) }, uSkull: { value: new THREE.Vector3(0, P('eyeL')[1], P('head')[2]) }, uTense: { value: new THREE.Vector4(0.2, 0.2, 0.2, 0.2) }, uCore: { value: new THREE.Vector4(0.2, P('uarmL')[0], P('hips')[1], P('neck')[1]) }, uGrow: { value: p.scene.scale.x }, uHang: { value: new THREE.Matrix4() },
    };
    // leather in his colour, the tape round the wrist in that of his corner
    if (def && a.spec) p.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (m?.name !== 'gloves') return; m.uniforms.color.value = new THREE.Color(hex(a.spec!.gloves)); m.uniforms.trim.value = corner === 0 ? lin(0.09, 0.24, 0.62) : corner === 1 ? lin(0.66, 0.07, 0.08) : lin(0.1, 0.1, 0.1); });
    if (a.spec) for (const m of p.skins) if (m.uniforms.body_hair) m.uniforms.body_hair.value = 0.08 + a.spec.hairy * 0.011;
    this.build(corner, layers); this.puppet();
    for (const o of this.group.children as THREE.Mesh[]) { const m = o.material as THREE.Material; if (fades) m.transparent = true; this.solid.push({ m, write: m.depthWrite, o, order: o.renderOrder }); }
    this.setLayers(layers);
  }
  private add(g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean, depth?: THREE.Material): THREE.Mesh { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.castShadow = shadow; o.receiveShadow = true; if (depth) { o.customDepthMaterial = depth; this.mats.push(depth); } this.mats.push(m); this.group.add(o); return o; }
  private depth(cloth: boolean): THREE.MeshDepthMaterial { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); patch(d, this.u, cloth ? KIT_DEPTH : { linear: true, pars: BODY_PARS, bind: 'transformed = bodyShape(transformed, bindN);' }, undefined, cloth ? 'people-depth-kit' : 'people-depth'); return d; }
  /** Where the working muscles sit in the bind pose, left side: biceps, triceps, front of the thigh. w = how tight the bulge is. */
  private muscles(P: (n: string) => [number, number, number]): THREE.Vector4[] {
    const [sx, sy, sz] = P('uarmL'), [ex, ey, ez] = P('farmL'), [hx, hy, hz] = P('thighL'), [kx, ky, kz] = P('shinL'), at = (k: number, x: number, y: number, z: number, w: number): THREE.Vector4 => new THREE.Vector4(sx + (ex - sx) * k + x, sy + (ey - sy) * k + y, sz + (ez - sz) * k + z, w);
    return [at(0.6, 0, 0, 0.05, 330), at(0.5, 0, 0.01, -0.05, 260), new THREE.Vector4(hx + (kx - hx) * 0.5, hy + (ky - hy) * 0.5, hz + (kz - hz) * 0.5 + 0.08, 60)];
  }
  private lashes: Lashes | null = null; private lidSwell: Swell | null = null;
  private build(corner: number, layers: number): void {
    const { person: p, fit, rig } = this.a, [waist, hem] = this.a.shorts, arm = rig.rest[rig.id.uarmL * 3], geos = new Map<THREE.BufferGeometry, THREE.BufferGeometry>(), heads: THREE.BufferGeometry[] = [], rest: THREE.BufferGeometry[] = []; let faceGeo: THREE.BufferGeometry | null = null; const swollen: { g: THREE.BufferGeometry; name: string; head: boolean }[] = [], skins: { u: THREE.IUniform; face: boolean }[] = [], marks = this.a.marks;
    // what our shorts cover: hips and thighs between hem and waist, not the hands that hang beside them
    const wide = arm * 1.45, sleeve = this.a.under, by = (l: Layer, i: number): number => { if (!sleeve) return 0; let v = 0; for (let q = 0; q < 3; q++) v += sleeve[l.at[i * 3 + q]] * l.part[i * 3 + q]; return v; };
    const covered = (l: Layer) => (y: number, i: number): number => Math.max(by(l, i), waist && y < waist && y > hem && Math.abs(l.pos[i * 3]) < wide ? ease(hem - 0.004, hem + 0.03, y) * ease(waist + 0.005, waist - 0.02, y) : 0);
    /** Skin under them lies deeper than it is, right up to each edge, where the band presses into him. */
    const tucked = (l: Layer): Float32Array => { const o = l.pos.slice(); for (let i = 0; i < o.length / 3; i++) { const y = l.pos[i * 3 + 1], k = Math.max(0.010 * by(l, i), Math.abs(l.pos[i * 3]) < wide ? 0.014 * ease(hem - 0.004, hem + 0.006, y) * ease(waist + 0.007, waist - 0.004, y) : 0); if (k > 0) for (let c = 0; c < 3; c++) o[i * 3 + c] -= l.nor[i * 3 + c] * k; } return o; };
    fit.layers.forEach((l, li) => {
      if (this.a.kit && l.name === 'cloth') return; // he wears our shorts
      const his = l.mesh, old = his.geometry, name = l.name, skin = name === 'skin', hm = his.material as THREE.ShaderMaterial, face = his === p.head || name === 'mane', worn = !this.def && name === 'cloth' && hm.uniforms.kind.value !== 3 ? (hm.uniforms.sewn.value ? 2 : 1) : 0 /* 1 a shirt, 2 trousers */, team = worn === 1 && this.a.who?.model !== 'referee'; let g = geos.get(old); if (worn === 2 && this.a.who?.model === 'referee') hm.uniforms.color.value = new THREE.Color(0x2b2e34);
      if (!g) {
        g = new THREE.BufferGeometry(); const n = l.pos.length / 3; for (const k in old.attributes) if (k !== 'skinIndex' && k !== 'skinWeight' && k !== 'position') g.setAttribute(k, old.attributes[k]); g.setAttribute('position', attr(skin && his !== p.head && waist ? tucked(l) : worn ? drape(l, worn === 2, rig.height, arm) : l.pos, 3)); g.setIndex(old.index); g.morphAttributes = old.morphAttributes; g.morphTargetsRelative = old.morphTargetsRelative;
        const s = [...weights(l, this.a, covered(l), this.a.ours), packed(l.at, l.part, n)] as const; g.setAttribute('skI', attr(s[0], 4)); g.setAttribute('skW', attr(s[1], 4, true)); g.setAttribute('aPt', attr(s[2], 4));
        if (skin || face || name === 'lashes') swollen.push({ g, name, head: his === p.head }); geos.set(old, g); this.owned.push(g); if (skin) (his === p.head ? heads : rest).push(g); if (his === p.head) faceGeo = g;
      }
      const dmg = { value: null as THREE.Texture | null }, blink = (his.morphTargetDictionary ? old.morphAttributes.position?.findIndex((x) => x.name === 'blink') : -1) ?? -1, x: Extra = skin && this.def ? (face ? FACE_MARKS : SKIN_MARKS) : name === 'gloves' ? GLOVE_BLOOD : name === 'teeth' ? GUARD_BLOOD : team ? TEAM_SHIRT : {}; if (skin) skins.push({ u: dmg, face });
      const m = adopt(hm, { ...this.u, uBlink: { value: blink }, uDmg: dmg, ...(team && { uPrint: { value: teamPrint() }, uCutting: { value: new THREE.Vector4(arm, rig.rest[rig.id.uarmL * 3 + 1], rig.rest[rig.id.uarmL * 3 + 2], rig.k) } }), ...(skin && { uInk: { value: (face ? marks?.head : marks?.body) ?? NOTHING }, ...(!face && { uRelief: { value: marks?.relief ?? LEVEL } }), uCut: { value: this.cutOf() } }) }, x), o = this.add(g, m, his.castShadow, his.castShadow ? this.depth(false) : undefined); o.name = name; if (his.morphTargetInfluences) o.morphTargetInfluences = his.morphTargetInfluences; if (skin || name === 'cloth') this.bodies.push(o); if (name === 'lashes') o.renderOrder = 2; if (name === 'lashes' || name === 'teeth') this.small.push(o);
      if (name === 'eyes') o.onBeforeRender = (_r, _s, cam): void => { const q = this.pose?.P[rig.id.head]; if (q && cam instanceof THREE.PerspectiveCamera) this.lens(Math.hypot(cam.position.x - q[0], cam.position.y - q[1], cam.position.z - q[2]), cam.fov); };
    });
    { const lash = swollen.find((x) => x.name === 'lashes'), face = swollen.find((x) => x.head), lid = lash && face ? rootsOf(face.g, lash.g, p.scene.scale.x) : null;
      for (const x of swollen) if (x !== lash) { const w = new Swell(x.g, rig, x === face && lid ? lid : undefined); this.swells.push(w); x.g.setAttribute('aSwell', w.attr); if (x === face && lid) { this.lashes = new Lashes(lid.shut, lid.root, this.u.uSkull.value as THREE.Vector3); this.lidSwell = w; lash!.g.setAttribute('aSwell', this.lashes.attr); } } }
    // hair: ribbons that hang on his head
    p.group.traverse((o) => { const h = o as THREE.Mesh, g = h.geometry as THREE.InstancedBufferGeometry; if (!h.isMesh || (h as THREE.SkinnedMesh).isSkinnedMesh || !g.isInstancedBufferGeometry) return; const hm = h.material as THREE.ShaderMaterial, m = this.add(g, adopt(hm, this.u), false); m.name = 'strands'; m.renderOrder = 1; this.hairs.push({ geo: g, rows: g.instanceCount, wide: hm.uniforms.fuller, full: hm.uniforms.fuller.value as number }); });
    if (this.a.kit && this.a.kitMap) this.add(this.a.kit, kitMaterial(this.a.kitMap, this.u), true, this.depth(true)).name = 'kit';
    if (this.def && !isLite() && faceGeo) { const paint = new SkinPaint(faceGeo, rest, rig, corner * 5 + this.def.id.length + this.def.id.charCodeAt(0), layers >= 16 ? 1 : layers >= 10 ? 0.75 : 0.5); (this as { paint: SkinPaint | null }).paint = paint; for (const s of skins) s.u.value = (s.face ? paint.face : paint.body).texture; const first = this.group.children[0]; first.onBeforeRender = (gl): void => paint.draw(gl); }
  }
  /** How far his muscles stand out under the skin: lean and trained for it, or smooth. */
  private cutOf(): number { const s = this.a.spec; if (!s) return 0.25; const fat = Math.max(0, s.fat * 1.8 - 6) / 100; return Math.max(0.12, Math.min(1.35, (1.25 - 2.2 * fat) * (0.55 + (0.9 * s.cut) / 100))); }
  // ------------------------------------------------------------------ the package's own bones, turned like ours
  private puppet(): void {
    const p = this.a.person, id = this.a.rig.id; p.group.updateMatrixWorld(true); const list = Object.keys(p.bones), at = new Map(list.map((n, i) => [p.bones[n], i]));
    for (const n of list) { const bone = p.bones[n], r0 = new THREE.Quaternion(); bone.matrixWorld.decompose(V, r0, this.at); const ours = n === 'chest' ? 'upper' : BONE[n] ?? BONE[n.replace('2_', '_')]; /* the second half of thigh and shin goes with the first */ let back: THREE.Quaternion; bone.parent!.matrixWorld.decompose(V, (back = new THREE.Quaternion()), this.at); this.turn.push({ bone, ours: id[ours], r0, back: back.clone(), up: at.get(bone.parent as THREE.Bone) ?? -1, hips: n === 'hips' }); }
    p.scene.getWorldPosition(this.rootAt); p.nextBlink = 1e9; const rig = this.a.rig;
    p.mixer = { update: () => {
      const q = this.pose; if (!q) return; for (const t of this.turn) { const w = q.W[t.ours]; Q.set(w[0], w[1], w[2], w[3]).multiply(t.r0); if (t.up < 0) Q2.copy(t.back); else { const u = q.W[this.turn[t.up].ours]; Q2.set(u[0], u[1], u[2], u[3]).multiply(this.turn[t.up].r0); } t.bone.quaternion.copy(Q2.invert().multiply(Q)); if (t.hips) { const h = q.P[rig.id.hips]; t.bone.position.set(h[0], h[1], h[2]).sub(this.rootAt).divideScalar(p.scene.scale.x * p.lift); } }
    } };
  }
  /** 1 solid .. 0 gone. Shadows stay. Referee only. */
  set fade(v: number) {
    v = v < 0.02 ? 0 : v > 0.98 ? 1 : v; if (v === this.shown) return; this.shown = v; this.u.uFade.value = v; const part = v > 0 && v < 1;
    if (part && !this.ghost.length) for (const b of this.bodies) { const m = this.depth(false); m.colorWrite = false; m.transparent = true; m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 2; m.side = THREE.DoubleSide; m.forceSinglePass = true; const g = this.add(b.geometry, m, false); g.morphTargetInfluences = b.morphTargetInfluences; this.ghost.push(g); }
    for (const q of this.solid) { q.m.colorWrite = v > 0; q.m.depthWrite = v > 0 && q.write; q.o.renderOrder = q.order + (part ? 4 : 1); }
    for (const g of this.ghost) { g.visible = part; g.renderOrder = 3; } // in front of everything while he fades, because that is the only reason he does
  }
  /** He stands on a page and not in a hall: hair has to cover what is behind the canvas as well. */
  overPage(): this { for (const h of this.group.children as THREE.Mesh[]) { const m = h.material as THREE.Material; if (m.alphaToCoverage) { m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneFactor; } } return this; }
  setLayers(level: number): void { this.share = level >= 16 ? 1 : level >= 10 ? 0.55 : isLite() ? 0.12 : 0.3; }
  /** How far the lens is: decides how many ribbons are worth drawing. They are in no order, so any share of them is a thinner head of the same hair, each a little wider. */
  lens(distance: number, fov: number): void {
    const near = 0.75 / Math.max(0.3, distance * Math.tan((fov * Math.PI) / 360) * 2), k = this.share * Math.min(1, Math.max(0.10, near)); for (const h of this.hairs) { h.geo.instanceCount = Math.max(1, Math.round(h.rows * k)); h.wide.value = h.full * Math.min(2.6, Math.pow(k, -0.62)); }
    for (const o of this.small) o.visible = o.name === 'lashes' ? near > 0.24 : near > 0.13 && (this.a.person.teeth[0]?.uniforms.apart.value ?? 1) > 0.02; // a few hairs of the lens' width, and teeth behind shut lips
  }
  private readonly small: THREE.Mesh[] = [];

  /** Push a pose and the visible condition. */
  update(p: Pose, dt: number, f: FighterState | null, look: Look, face: Face): void {
    this.bones.update(p); this.clock += dt; this.pose = p; const u = this.u, me = this.a.person; u.uTime.value = this.clock; const sweat = Math.pow(Math.min(1, Math.max(0, (look.sweat - 0.14) / 0.8)), 1.25); /* he walks in dry */ u.uSweat.value = sweat; for (const m of me.skins) m.uniforms.sweat.value = sweat; u.uFlush.value = look.flush;
    let sl = 0, sr = 0; const br = Math.sin(((f?.breath ?? this.clock * 0.25) % 1) * 6.283), hard = f ? Math.min(1, 0.25 + f.body.wind + (1 - f.stamina) * 0.8) : 0.25, B = u.uBreath.value as THREE.Vector4[]; B[0].w = 0.0045 * hard * br + 0.002; B[1].w = 0.007 * hard * -br;
    if (f) { for (const s of this.swells) if (s.update(f) && s === this.lidSwell) this.lashes!.follow(s); sl = shut(f.swelling[Spot.LeftEye]); sr = shut(f.swelling[Spot.RightEye]); this.flex(p); this.strain(f, dt); this.shake(f, look.since ?? f.react.t); this.swing(p, dt); }
    me.update(Math.max(dt, 1e-4)); const l = Math.max(face.lidL - 0.16, 0, sl * 0.95), r = Math.max(face.lidR - 0.16, 0, sr * 0.95), open = Math.min(1, face.gape * 1.1 + face.blow * 0.25), grit = Math.min(1, face.lips * 1.1 + face.pain * 0.45), angry = Math.min(1, face.brow * 0.9 + face.pain * 0.5);
    (u.uLids.value as THREE.Vector2).set(l, r); for (const [k, v] of [['blink', 1], ['open', open], ['grit', grit * (1 - open * 0.6)], ['angry', angry * (1 - face.raise)], ['swell', 0]] as const) { me.shape(k, v); const i = me.kit.data.grown.indexOf(k); if (i >= 0) for (const m of me.strands) m.uniforms.face.value[i] = k === 'blink' ? 0 : v; }
    for (const m of me.teeth) m.uniforms.apart.value = Math.min(1, Math.max(0, (open + grit - 0.08) / 0.27)); me.face.uniforms.pull.value.set(Math.max(0, (angry - 0.3) / 0.7), Math.max(0, (grit - 0.3) / 0.7));
    { const h = p.W[p.rig.id.head], e = p.W[p.rig.id.eyeL]; Q.set(-h[0], -h[1], -h[2], h[3]).multiply(Q2.set(e[0], e[1], e[2], e[3])); V.set(0, 0, 1).applyQuaternion(Q); (me.eyes.uniforms.look.value as THREE.Vector3).set(V.x, V.y, V.z); }
    // what hangs on his head goes where his head is
    const id = p.rig.id.head, q = p.W[id], w = p.P[id], R = p.rig.rest; M.compose(V.set(w[0], w[1], w[2]), Q.set(q[0], q[1], q[2], q[3]), ONE); (u.uHang.value as THREE.Matrix4).copy(M).multiply(M.makeTranslation(-R[id * 3], -R[id * 3 + 1], -R[id * 3 + 2])).multiply(this.carryHead);
    if (me.tail) { const m = me.scene.matrixWorld; (me.tail.uniforms.tie.value as THREE.Vector3).applyMatrix4(m); }
  }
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
    const m = 0.5 + 0.6 * (this.def?.physique.muscle ?? 0.4), arm = [0, 1].map((i) => bend(R.arm[i].root, R.arm[i].mid, R.arm[i].end)), leg = [0, 1].map((i) => bend(R.leg[i].root, R.leg[i].mid, R.leg[i].end));
    (this.u.uFlex.value as THREE.Vector4).set(0.0085 * m * S(0.7, 2.1, arm[0]), 0.0085 * m * S(0.7, 2.1, arm[1]), 0.005 * m * S(0.7, 0.1, arm[0]), 0.005 * m * S(0.7, 0.1, arm[1])); (this.u.uFlexLeg.value as THREE.Vector2).set(0.005 * m * S(0.6, 0.1, leg[0]), 0.005 * m * S(0.6, 0.1, leg[1]));
  }
  /**
   * What the night has left on him, from confirmed state only. `i` 2 is the referee. Without a Night (menus, tools) the
   * marks are made up from the levels in the state.
   */
  remember(f: FighterState | null, tick: number, night: Night | null | undefined, i: number): void {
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
  dispose(): void { for (const g of this.owned) g.dispose(); for (const h of this.hairs) h.geo.dispose(); this.a.kit?.dispose(); this.bones.dispose(); this.dents.dispose(); this.paint?.dispose(); for (const m of this.mats) m.dispose(); this.a.person.dispose(); this.a.release?.(); }
}
