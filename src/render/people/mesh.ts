/**
 * One person on screen: the meshes of the package in the package's own light (light.ts), on our rig, with everything a fight does to them. The package's own `Person` stays behind the scenes: its bones are turned
 * like ours, and its `update` works out shoulders, hair that goes with neck and jaw, and how a ponytail swings. Everything that is drawn is drawn from here.
 */
import * as THREE from 'three';
import { hex } from '../../shared/customBuild';
import type { CustomSpec } from '../../shared/custom';
import type { FighterDef } from '../../shared/fighter';
import { HitResult, Region, Spot } from '../../shared/ids';
import type { FighterState } from '../../shared/state';
import type { Night } from '../../sim/night';
import type { Person as Crew } from '../../data/crew';
import type { Person } from '../../../vendor/mmanager-people/people.js';
import type { Face } from '../anim/face';
import type { SkinContact } from '../anim/grapple/contact';
import type { Pose } from '../anim/solver';
import type { Rig } from '../body/rig';
import { BoneTexture, DentTexture, type Uniforms, patch } from '../gfx/dqs';
import { isLite } from '../gfx/lite';
import { Swell } from '../gfx/swell';
import { Lashes, rootsOf } from './lids';
import { BONE, four, ourWeights, type Fitted, type Layer } from './fit';
import { Marks, Places } from './wounds';
import { BODY_PARS } from './flesh';
import { TEAM_SHIRT, drape, teamPrint } from './crewWear';
import type { PeopleLight } from './light';
import { CASTS, castMaterial, castOf, type Worn } from './cast';
import { now, spent } from '../gfx/clock';
import { adopt, shapesOf, single, type Extra } from './shade';

/** Somebody ready to be drawn. Belongs to one FighterMesh, which gives everything back when it goes. */
export interface PersonAssets {
  id: string; rig: Rig; /** points of the skin */ points: number; person: Person; fit: Fitted; /** waist, hem, fork, metres */ shorts: [number, number, number];
  spec?: CustomSpec; who?: Crew; team?: number; release?(): void;
}
export interface Look { sweat: number; flush: number; /** ticks since the last blow, with the part of a tick this picture is at */ since?: number }
/** A lid closes late: puffy at half the swelling, a slit near the end, shut only at the worst. */
const shut = (v: number): number => { const s = Math.min(1, v); return s * (0.3 + 0.7 * s * s); };
/** Nothing bulges, nothing is pressed. three.js starts a Vector4 with w = 1, and w is a height in metres here: whoever is never updated, like the referee, would be blown up. */
const still = (): THREE.Vector4 => new THREE.Vector4(0, 0, 0, 0);
const lin = (r: number, g: number, b: number): THREE.Color => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
const Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), M = new THREE.Matrix4(), V = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
/** What is the same on everybody made from one model: worked out once, and sent to the card once. */
const shared = new Map<string, { skI: THREE.BufferAttribute; skW: THREE.BufferAttribute; aPt: THREE.BufferAttribute }>();
const ours = new WeakSet<object>(), theirs = new WeakMap<object, THREE.BufferAttribute>();
/** Numbers the package hands to everybody of a model go to the card once. What it has worked out for one man alone comes in an array of its own, and stays his. */
function common(a: THREE.BufferAttribute): THREE.BufferAttribute { const had = theirs.get(a.array); if (had) { ours.add(had); return had; } theirs.set(a.array, a); ours.add(a); return a; }
/** Bones and weights of one of his meshes: his own, in our bones. */
function weights(l: Layer, a: PersonAssets): [Uint8Array, Uint8Array] { const n = l.pos.length / 3, bi = new Uint8Array(n * 4), bw = new Uint8Array(n * 4), own = ourWeights(l.mesh, a.rig.rest, a.rig.id), sum = new Map<number, number>(); for (let i = 0; i < n; i++) { own(i, l.pos[i * 3], l.pos[i * 3 + 1], l.pos[i * 3 + 2], sum); four(sum, bi, bw, i); } return [bi, bw]; }
const packed = (at: ArrayLike<number>, part: ArrayLike<number>, n: number): Float32Array => { const o = new Float32Array(n * 4); for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) o[i * 4 + c] = at[i * 3 + c]; o[i * 4 + 3] = Math.round(part[i * 3] * 255) + Math.round(part[i * 3 + 1] * 255) / 256; } return o; };
const attr = (a: ArrayLike<number> & ArrayBufferView, n: number, norm = false): THREE.BufferAttribute => new THREE.BufferAttribute(a as unknown as Float32Array, n, norm);
const ease = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class FighterMesh {
  readonly group = new THREE.Group(); readonly bones: BoneTexture; readonly dents: DentTexture; private readonly marks: Marks | null = null; private readonly swells: Swell[] = [];
  private readonly u: Uniforms; private readonly mats: THREE.Material[] = []; private readonly owned: THREE.BufferGeometry[] = []; private readonly hairs: { geo: THREE.InstancedBufferGeometry; rows: number; wide: THREE.IUniform; full: number }[] = [];
  /** The referee can be faded out. His own far side must not show through him, so his depth is laid down first, in meshes that exist only while he is half there. */ private readonly ghost: THREE.Mesh[] = []; private readonly solid: { m: THREE.Material; write: boolean; clear: boolean; o: THREE.Mesh; order: number }[] = []; private shown = 1; private readonly bodies: THREE.Mesh[] = [];
  private share = 1; private clock = 0; private readonly at = new THREE.Vector3(); private pose: Pose | null = null; private readonly turn: { bone: THREE.Bone; ours: number; r0: THREE.Quaternion; back: THREE.Quaternion; up: number; hips: boolean }[] = []; private readonly rootAt = new THREE.Vector3(); private readonly carryHead: THREE.Matrix4;
  /** `fades`: the camera may look through him (the referee) */ constructor(readonly a: PersonAssets, readonly def: FighterDef | null, corner: number, layers: number, private readonly light: PeopleLight, private readonly fades = !def) {
    const t0 = now(), rig = a.rig, p = a.person; this.bones = new BoneTexture(rig.n); this.dents = new DentTexture(a.points); this.carryHead = a.fit.carry.head;
    const P = (n: string): [number, number, number] => { const i = rig.id[n] * 3; return [rig.rest[i], rig.rest[i + 1], rig.rest[i + 2]]; }, up = P('upper'), be = P('spine3');
    this.u = {
      dqT: { value: this.bones.tex }, dentT: { value: this.dents.tex }, uDent: this.dents.on,
      uFlexAt: { value: this.muscles(P) }, uFlex: { value: still() }, uFlexLeg: { value: new THREE.Vector2() }, uHip: { value: new THREE.Vector4(...P('thighL'), 0.436 / Math.hypot(...P('thighL').map((v, c) => v - P('shinL')[c]))) }, uGroin: { value: new THREE.Vector4() }, uPress: { value: Array.from({ length: 10 }, still) }, uPressN: { value: Array.from({ length: 10 }, still) }, uBreath: { value: [new THREE.Vector4(0, up[1] - 0.06, up[2] + 0.12, 0), new THREE.Vector4(0, be[1] - 0.02, be[2] + 0.12, 0)] },
      uFade: { value: 1 }, uLids: { value: new THREE.Vector2() }, uSkull: { value: new THREE.Vector3(0, P('eyeL')[1], P('head')[2]) }, uGrow: { value: p.scene.scale.x }, uHang: { value: new THREE.Matrix4() }, ...light.u,
    };
    if (def && a.spec) p.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (m?.name === 'gloves') m.uniforms.color.value = new THREE.Color(hex(a.spec!.gloves)); });
    if (a.spec) for (const m of p.skins) if (m.uniforms.body_hair) m.uniforms.body_hair.value = 0.08 + a.spec.hairy * 0.011;
    this.build(); this.puppet(); if (def) { this.marks = new Marks(new Places(a.fit), rig, 0); } this.stand(corner);
    for (const o of this.group.children as THREE.Mesh[]) { const m = o.material as THREE.Material; this.solid.push({ m, write: m.depthWrite, clear: m.transparent, o, order: o.renderOrder }); }
    this.setLayers(layers); light.add(this); spent('mesh', t0);
  }
  /** Which corner he is in: 0 blue, 1 red. The tape round a fighter's wrists and a second's shirt are in its colour, and his marks are told from the other man's. One body serves in either. */
  stand(corner: number): void {
    const p = this.a.person, tape = corner === 0 ? lin(0.09, 0.24, 0.62) : corner === 1 ? lin(0.66, 0.07, 0.08) : lin(0.1, 0.1, 0.1); if (this.def) { p.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (m?.name === 'gloves') m.uniforms.trim.value = tape; }); this.marks!.id = corner * 5 + this.def.id.length + this.def.id.charCodeAt(0); }
    else if (this.a.who && this.a.who.model !== 'referee' && this.a.who.look.shirt === undefined) p.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined; if (m?.name === 'cloth' && m.uniforms.kind.value !== 3 && !m.uniforms.sewn.value) m.uniforms.color.value = new THREE.Color(corner ? 0x7a171d : 0x173a80); });
  }
  /** The depth of him while he fades, for whoever prepares surfaces beforehand. */ get ghosts(): readonly THREE.Mesh[] { return this.ghost; }
  /** What a fight needs of him beyond a picture: the first blow would otherwise wait for it. */ private set = false; steady(): void { if (this.set || !this.marks) return; this.set = true; this.a.person.place([0, 1.65, 0.15]); }
  /** What of him throws a shadow (cast.ts), for the lamps of the people. Null in the light picture, which has none. */ cast: THREE.Mesh | null = null; castFor: THREE.Material | null = null;
  private shadow(worn: readonly Worn[]): void {
    if (isLite()) return; const { fit, rig, person } = this.a, skin = rig.skin!(), g = castOf(`${person.person.model} ${worn.map((w) => w.at.length).join()}`, { pos: fit.pos, nor: fit.nor, bi: skin.bi, bw: skin.bw }, worn, (a) => ours.add(a)); if (!g) return;
    const o = (this.cast = this.add(g, castMaterial(this.u, false), true, castMaterial(this.u, true))); o.name = 'cast'; o.receiveShadow = false; this.mats.push((this.castFor = castMaterial(this.u, true))); o.layers.set(CASTS); this.owned.push(g);
  }
  /** Whether he is there to throw one on somebody else: solid, and in the picture somebody draws. Everybody who has been made waits outside of it. */
  get throws(): boolean { if (this.shown <= 0.5) return false; for (let o: THREE.Object3D | null = this.group; o; o = o.parent) { if (!o.visible) return false; if ((o as THREE.Scene).isScene) return true; } return false; }
  private add(g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean, depth?: THREE.Material): THREE.Mesh { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.castShadow = shadow; o.receiveShadow = true; if (depth) { o.customDepthMaterial = depth; this.mats.push(depth); } this.mats.push(m); this.group.add(o); return o; }
  private depth(shapes: boolean): THREE.MeshDepthMaterial { const d = new THREE.MeshDepthMaterial({ name: 'people-depth', depthPacking: THREE.RGBADepthPacking }); patch(d, this.u, { linear: true, pars: BODY_PARS, bind: 'transformed = bodyShape(transformed, bindN);' }, undefined, 'people-depth'); return single(d, 'people-depth', shapes); }
  /** Where the working muscles sit in the bind pose, left side: biceps, triceps, front of the thigh. w = how tight the bulge is. */
  private muscles(P: (n: string) => [number, number, number]): THREE.Vector4[] {
    const [sx, sy, sz] = P('uarmL'), [ex, ey, ez] = P('farmL'), [hx, hy, hz] = P('thighL'), [kx, ky, kz] = P('shinL'), at = (k: number, x: number, y: number, z: number, w: number): THREE.Vector4 => new THREE.Vector4(sx + (ex - sx) * k + x, sy + (ey - sy) * k + y, sz + (ez - sz) * k + z, w);
    return [at(0.6, 0, 0, 0.05, 330), at(0.5, 0, 0.01, -0.05, 260), new THREE.Vector4(hx + (kx - hx) * 0.5, hy + (ky - hy) * 0.5, hz + (kz - hz) * 0.5 + 0.08, 60)];
  }
  private lashes: Lashes | null = null; private lidSwell: Swell | null = null;
  private build(): void {
    const { person: p, fit, rig } = this.a, [waist, hem] = this.a.shorts, arm = rig.rest[rig.id.uarmL * 3], geos = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
    const wide = arm * 1.45, swollen: { g: THREE.BufferGeometry; name: string; head: boolean }[] = [];
    /** Skin under his shorts lies deeper than it is, right up to each edge, or it would come through where a hip folds. Not the hands that hang beside them. */
    const tucked = (l: Layer): Float32Array => { const o = l.pos.slice(); for (let i = 0; i < o.length / 3; i++) { const y = l.pos[i * 3 + 1], k = Math.abs(l.pos[i * 3]) < wide ? 0.010 * ease(hem + 0.004, hem + 0.03, y) * ease(waist + 0.002, waist - 0.012, y) : 0; if (k > 0) for (let c = 0; c < 3; c++) o[i * 3 + c] -= l.nor[i * 3 + c] * k; } return o; };
    const worns: Worn[] = [];
    fit.layers.forEach((l) => {
      const his = l.mesh, old = his.geometry, name = l.name, skin = name === 'skin', hm = his.material as THREE.ShaderMaterial, head = his === p.head, face = head || name === 'mane', worn = !this.def && name === 'cloth' && hm.uniforms.kind.value !== 3 ? (hm.uniforms.sewn.value ? 2 : 1) : 0 /* 1 a shirt, 2 trousers */, team = worn === 1 && this.a.who?.model !== 'referee'; let g = geos.get(old); if (worn === 2 && this.a.who?.model === 'referee') hm.uniforms.color.value = new THREE.Color(0x2b2e34);
      if (!g) {
        g = new THREE.BufferGeometry(); const n = l.pos.length / 3; for (const k in old.attributes) if (k !== 'skinIndex' && k !== 'skinWeight' && k !== 'position') g.setAttribute(k, k === 'normal' ? old.attributes[k] : common(old.attributes[k] as THREE.BufferAttribute)); g.setAttribute('position', attr(skin && !head && waist ? tucked(l) : worn ? drape(l, worn === 2, rig.height, arm) : l.pos, 3)); g.setIndex(old.index && common(old.index)); g.morphAttributes = old.morphAttributes; g.morphTargetsRelative = old.morphTargetsRelative;
        const key = `${p.person.model} ${name} ${n} ${fit.layers.indexOf(l)} ${fit.layers.length}`; let s = shared.get(key); if (!s) { const [bi, bw] = weights(l, this.a); shared.set(key, (s = { skI: attr(bi, 4), skW: attr(bw, 4, true), aPt: attr(packed(l.at, l.part, n), 4) })); for (const k of [s.skI, s.skW, s.aPt]) ours.add(k); } g.setAttribute('skI', s.skI); g.setAttribute('skW', s.skW); g.setAttribute('aPt', s.aPt);
        if (skin || face || name === 'lashes') swollen.push({ g, name, head }); geos.set(old, g); this.owned.push(g);
      }
      const blink = (his.morphTargetDictionary ? old.morphAttributes.position?.findIndex((x) => x.name === 'blink') : -1) ?? -1, x: Extra = team ? TEAM_SHIRT : {};
      const m = adopt(hm, { ...this.u, ...(hm.uniforms.dents && this.sunk), uBlink: { value: blink }, ...(team && { uPrint: { value: teamPrint() }, uCutting: { value: new THREE.Vector4(arm, rig.rest[rig.id.uarmL * 3 + 1], rig.rest[rig.id.uarmL * 3 + 2], rig.k) } }) }, face, x, shapesOf(his), p.kit.shaders[hm.name].fragment), o = this.add(g, m, false); o.name = name; if (his.castShadow) worns.push({ pos: g.attributes.position.array, at: l.at, part: l.part }); if (his.morphTargetInfluences) o.morphTargetInfluences = his.morphTargetInfluences; if (skin || name === 'cloth') this.bodies.push(o); if (name === 'lashes') o.renderOrder = 2; if (name === 'lashes' || name === 'teeth') this.small.push(o);
      if (head) o.onBeforeRender = (gl): void => { gl.capabilities.maxTextures = Math.max(gl.capabilities.maxTextures, 32); }; // three.js counts the pictures of both halves of a shader against the 16 of one, see people.js
      if (name === 'eyes') o.onBeforeRender = (_r, _s, cam): void => { const q = this.pose?.P[rig.id.head]; if (q && cam instanceof THREE.PerspectiveCamera) this.lens(Math.hypot(cam.position.x - q[0], cam.position.y - q[1], cam.position.z - q[2]), cam.fov); };
    });
    { const lash = swollen.find((x) => x.name === 'lashes'), face = swollen.find((x) => x.head), lid = lash && face ? rootsOf(face.g, lash.g, p.scene.scale.x) : null;
      for (const x of swollen) if (x !== lash) { const w = new Swell(x.g, rig, x === face && lid ? lid : undefined); this.swells.push(w); x.g.setAttribute('aSwell', w.attr); if (x === face && lid) { this.lashes = new Lashes(lid.shut, lid.root, this.u.uSkull.value as THREE.Vector3); this.lidSwell = w; lash!.g.setAttribute('aSwell', this.lashes.attr); } } }
    this.shadow(worns);
    // hair: ribbons that hang on his head
    p.group.traverse((o) => { const h = o as THREE.Mesh, g = h.geometry as THREE.InstancedBufferGeometry; if (!h.isMesh || (h as THREE.SkinnedMesh).isSkinnedMesh || !g.isInstancedBufferGeometry) return; const hm = h.material as THREE.ShaderMaterial, m = this.add(g, adopt(hm, this.u, false, {}, false), false); m.name = 'strands'; m.userData.spare = true; m.renderOrder = 1; this.hairs.push({ geo: g, rows: g.instanceCount, wide: hm.uniforms.fuller, full: hm.uniforms.fuller.value as number }); });
  }
  /** Dents of blows (the package's dents.js), moved from the frame of his model into the world, where our skin is worked out. */
  private readonly sunk: Uniforms = { dent_count: { value: 0 }, dents: { value: Array.from({ length: 20 }, still) } };
  private sink(): void {
    const me = this.a.person, from = me._pressed[0], n = from.dent_count.value as number, to = this.sunk.dents.value as THREE.Vector4[], M4 = me.scene.matrixWorld, k = me.scene.scale.x; this.sunk.dent_count.value = n;
    for (let i = 0; i < n * 4; i += 4) { const [at, way, place, wave] = from.dents.value.slice(i, i + 4) as THREE.Vector4[]; V.set(at.x, at.y, at.z).applyMatrix4(M4); to[i].set(V.x, V.y, V.z, at.w * k); V.set(way.x, way.y, way.z).transformDirection(M4); to[i + 1].set(V.x, V.y, V.z, way.w * k); to[i + 2].copy(place); to[i + 3].set(wave.x * k, wave.y * k, wave.z * k, wave.w); }
  }
  // ------------------------------------------------------------------ the package's own bones, turned like ours
  private puppet(): void {
    const p = this.a.person, id = this.a.rig.id; p.group.updateMatrixWorld(true); const list = Object.keys(p.bones), at = new Map(list.map((n, i) => [p.bones[n], i]));
    for (const n of list) { const bone = p.bones[n], r0 = new THREE.Quaternion(); bone.matrixWorld.decompose(V, r0, this.at); const ours = n === 'chest' ? 'upper' : BONE[n] ?? BONE[n.replace('2_', '_')]; /* the second half of thigh and shin goes with the first */ let back: THREE.Quaternion; bone.parent!.matrixWorld.decompose(V, (back = new THREE.Quaternion()), this.at); this.turn.push({ bone, ours: id[ours], r0, back: back.clone(), up: at.get(bone.parent as THREE.Bone) ?? -1, hips: n === 'hips' }); }
    p.scene.getWorldPosition(this.rootAt); p.nextBlink = 1e9; const rig = this.a.rig;
    p.mixer = { update: () => {
      const q = this.pose; if (!q) return; for (const t of this.turn) { const w = q.W[t.ours]; Q.set(w[0], w[1], w[2], w[3]).multiply(t.r0); if (t.up < 0) Q2.copy(t.back); else { const u = q.W[this.turn[t.up].ours]; Q2.set(u[0], u[1], u[2], u[3]).multiply(this.turn[t.up].r0); } t.bone.quaternion.copy(Q2.invert().multiply(Q)); if (t.hips) { const h = q.P[rig.id.hips]; t.bone.position.set(h[0], h[1], h[2]).sub(this.rootAt).divideScalar(p.scene.scale.x * p.lift); } }
    } };
  }
  /** Where he is: the middle of him. False before his first pose. */
  where(out: THREE.Vector3): boolean { const p = this.pose; if (!p) return false; const h = p.P[this.a.rig.id.chest]; out.set(h[0], h[1], h[2]); return true; }
  /** 1 solid .. 0 gone. Shadows stay. Referee only. */
  set fade(v: number) {
    v = v < 0.02 ? 0 : v > 0.98 ? 1 : v; if (v === this.shown) return; this.shown = v; this.u.uFade.value = v; const part = v > 0 && v < 1;
    if (part && !this.ghost.length) for (const b of this.bodies) { const m = this.depth(shapesOf(b)); m.colorWrite = false; m.transparent = true; m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 2; m.side = THREE.DoubleSide; m.forceSinglePass = true; const g = this.add(b.geometry, m, false); g.morphTargetInfluences = b.morphTargetInfluences; this.ghost.push(g); }
    for (const q of this.solid) { q.m.colorWrite = v > 0; q.m.depthWrite = v > 0 && q.write; q.m.transparent = q.clear || part; /* no new surface for that: he looks like everybody else until he fades */ q.o.renderOrder = q.order + (part ? 4 : 1); }
    for (const g of this.ghost) { g.visible = part; g.renderOrder = 3; } // in front of everything while he fades, because that is the only reason he does
  }
  setLayers(level: number): void { this.share = level >= 16 ? 1 : level >= 10 ? 0.55 : isLite() ? 0.12 : 0.3; }
  /** How far the lens is: decides how many ribbons are worth drawing. They are in no order, so any share of them is a thinner head of the same hair, each a little wider. */
  lens(distance: number, fov: number): void {
    const near = 0.75 / Math.max(0.3, distance * Math.tan((fov * Math.PI) / 360) * 2), k = this.share * Math.min(1, Math.max(0.10, near)); for (const h of this.hairs) { h.geo.instanceCount = Math.max(1, Math.round(h.rows * k)); h.wide.value = h.full * Math.min(2.6, Math.pow(k, -0.62)); }
    for (const o of this.small) o.visible = o.name === 'lashes' ? near > 0.24 : near > 0.13 && (this.a.person.teeth[0]?.uniforms.apart.value ?? 1) > 0.02; // a few hairs of the lens' width, and teeth behind shut lips
  }
  private readonly small: THREE.Mesh[] = [];

  /** Push a pose and the visible condition. */
  update(p: Pose, dt: number, f: FighterState | null, look: Look, face: Face): void {
    this.bones.update(p); this.clock += dt; this.pose = p; const u = this.u, me = this.a.person; const sweat = Math.pow(Math.min(1, Math.max(0, (look.sweat - 0.14) / 0.8)), 1.25); /* he walks in dry */ for (const m of me.skins) m.uniforms.sweat.value = sweat;
    let sl = 0, sr = 0; const br = Math.sin(((f?.breath ?? this.clock * 0.25) % 1) * 6.283), hard = f ? Math.min(1, 0.25 + f.body.wind + (1 - f.stamina) * 0.8) : 0.25, B = u.uBreath.value as THREE.Vector4[]; B[0].w = 0.0045 * hard * br + 0.002; B[1].w = 0.007 * hard * -br;
    if (f) { for (const s of this.swells) if (s.update(f) && s === this.lidSwell) this.lashes!.follow(s); sl = shut(f.swelling[Spot.LeftEye]); sr = shut(f.swelling[Spot.RightEye]); this.flex(p); } this.fold(p);
    me.update(Math.max(dt, 1e-4)); if (f) this.shake(f, look.since ?? f.react.t); this.sink(); const l = Math.max(face.lidL - 0.16, 0, sl * 0.95), r = Math.max(face.lidR - 0.16, 0, sr * 0.95), open = Math.min(1, face.gape * 1.1 + face.blow * 0.25), grit = Math.min(1, face.lips * 1.1 + face.pain * 0.45), angry = Math.min(1, face.brow * 0.9 + face.pain * 0.5);
    (u.uLids.value as THREE.Vector2).set(l, r); for (const [k, v] of [['blink', 1], ['open', open], ['grit', grit * (1 - open * 0.6)], ['angry', angry * (1 - face.raise)], ['swell', 0]] as const) { me.shape(k, v); const i = me.kit.data.grown.indexOf(k); if (i >= 0) for (const m of me.strands) m.uniforms.face.value[i] = k === 'blink' ? 0 : v; }
    for (const m of me.teeth) m.uniforms.apart.value = Math.min(1, Math.max(0, (open + grit - 0.08) / 0.27)); me.face.uniforms.pull.value.set(Math.max(0, (angry - 0.3) / 0.7), Math.max(0, (grit - 0.3) / 0.7));
    { const h = p.W[p.rig.id.head], e = p.W[p.rig.id.eyeL]; Q.set(-h[0], -h[1], -h[2], h[3]).multiply(Q2.set(e[0], e[1], e[2], e[3])); V.set(0, 0, 1).applyQuaternion(Q); (me.eyes.uniforms.look.value as THREE.Vector3).set(V.x, V.y, V.z); }
    // what hangs on his head goes where his head is
    const id = p.rig.id.head, q = p.W[id], w = p.P[id], R = p.rig.rest; M.compose(V.set(w[0], w[1], w[2]), Q.set(q[0], q[1], q[2], q[3]), ONE); (u.uHang.value as THREE.Matrix4).copy(M).multiply(M.makeTranslation(-R[id * 3], -R[id * 3 + 1], -R[id * 3 + 2])).multiply(this.carryHead);
    if (me.tail) { const m = me.scene.matrixWorld; (me.tail.uniforms.tie.value as THREE.Vector3).applyMatrix4(m); }
  }
  private since = 999;
  /** A blow has just landed: the flesh gives way there and swings back (the package's dents.js), more where he is soft. */
  private shake(f: FighterState, since: number): void {
    const was = this.since, r = f.react; this.since = since; if (!(since >= 0 && since < 12) || (since >= was && was < 900 && was >= 0) || r.mag <= 0 || !this.marks) return; const s = this.a.rig.body.spots[r.spot]; if (!s) return;
    const force = (r.result === HitResult.Clean ? 1 : r.result === HitResult.Partial ? 0.6 : 0.2) * Math.min(1, 0.25 + 0.5 * r.mag) * (r.region === Region.Head ? 0.8 : 0.55); this.a.person.dent({ place: this.marks.at(r.spot), way: [-s.n[0], -s.n[1], -s.n[2]], force, wide: r.region >= Region.LeftArm || r.region === Region.Head ? 0.04 : 0.05, ago: since / 60 });
  }
  /** How far each thigh is raised in front of the pelvis: its flesh settles round the bone, and from 30 degrees on the groin folds under it. */
  private fold(p: Pose): void {
    const R = p.rig, h = p.W[R.id.hips], a = [0, 1].map((i) => { const A = p.P[R.leg[i].root], B = p.P[R.leg[i].mid]; V.set(B[0] - A[0], B[1] - A[1], B[2] - A[2]).applyQuaternion(Q.set(-h[0], -h[1], -h[2], h[3])); const up = Math.atan2(V.z, -V.y), k = ease(0.25, 0.65, Math.hypot(V.y, V.z) / (V.length() || 1)); return [0.5 * k * ease(0.55, 1.5, up < -2 ? 3 : up), k * (ease(0.05, 0.5, up < -2 ? 3 : up) + 0.6 * ease(0.45, 0.95, up < -2 ? 3 : up)) /* more in a deep stance */]; }); (this.u.uGroin.value as THREE.Vector4).set(a[0][0], a[1][0], a[0][1], a[1][1]);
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
    if (i === 2 || !f || !this.marks) return; const me = this.a.person, l = this.marks.next(f, tick, night?.wear.men[i] ?? null, this.blood); if (l) me.wounds = l;
    const b = f.bruises, red = (v: number): number => Math.min(0.85, v * 0.9); for (const m of me.skins) { m.uniforms.body_red.value = red(Math.max(b[Spot.LeftRibs], b[Spot.RightRibs], b[Spot.Liver], b[Spot.Solar])); m.uniforms.leg_red.value = red(Math.max(b[Spot.LeftThigh], b[Spot.RightThigh])); }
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
  dispose(): void { this.light.remove(this); for (const g of this.owned) { for (const k in g.attributes) if (ours.has(g.attributes[k])) g.deleteAttribute(k); if (g.index && ours.has(g.index)) g.setIndex(null); /* everybody of his model stands on these */ g.dispose(); } for (const h of this.hairs) h.geo.dispose(); this.bones.dispose(); this.dents.dispose(); for (const m of this.mats) m.dispose(); this.a.person.dispose(); this.a.release?.(); }
}
