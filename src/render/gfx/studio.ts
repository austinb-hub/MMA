/**
 * The creator's picture: one fighter in studio light who changes while you pull at a slider, can be turned, looked at from
 * close up and told to throw something. What he throws comes out of the real simulation, so hands, reach and stance look here
 * exactly as they will in a fight.
 */
import * as THREE from 'three';
import { DRAFT, putFighter } from '../../data/registry';
import type { CustomSpec } from '../../shared/custom';
import { SKILLS, buildDef } from '../../shared/customBuild';
import { ActionKind, StrikeId as S, WeightClass } from '../../shared/ids';
import { NEUTRAL_INPUT, Btn, type InputFrame } from '../../shared/input';
import type { Quality, StudioFocus, StudioMove, StudioView } from '../../shared/renderer';
import type { FighterState, MatchState } from '../../shared/state';
import { cloneState } from '../../shared/stateCodec';
import { createMatch, stepMatch } from '../../sim';
import { STRIKE_MAP } from '../../sim/combat/strikemap';
import { FighterAnim, newView } from '../anim/fighter';
import { Face } from '../anim/face';
import { fillView } from '../anim/match';
import { INTROS, WINS, clear, newAct, play } from '../anim/stage';
import { v3, vset } from '../core/q';
import type { FighterAssets } from './assets';
import { FighterMesh } from './fighterMesh';
import { PeopleLight } from '../people/light';
import { CASTS } from '../people/cast';
import { type Shared, loadShared } from './assets';
import { loadStudio, makeFighter } from '../people/load';
import { freshSpec } from '../../shared/custom';
import { LEVELS } from './renderer';

/** What only changes how he moves or is called, not how he looks. */
const UNSEEN = new Set<string>(['stance', 'arch', 'moves', 'manner', 'stage', 'width', 'crouch', 'bounce', 'guardh', 'lead', 'blade', 'rhythm', 'swagger', 'aggression', 'counter', 'clinchb', 'takedownb', 'kickb', 'subb', 'from', ...SKILLS]);
/** One tick of a move: [ticks, strike or stick]. */
const strike = (id: S, wait = 34): [number, InputFrame][] => { const e = STRIKE_MAP.find((x) => x.strike === id) ?? STRIKE_MAP.find((x) => x.close === id)!, b = e.button | e.mods; return [[2, { b: e.mods, mx: 0, mz: 0 }], [3, { b, mx: 0, mz: 0 }], [wait, NEUTRAL_INPUT]]; };
const MOVES: Record<StudioMove, [number, InputFrame][]> = {
  combo: [...strike(S.Jab, 16), ...strike(S.Cross, 18), ...strike(S.LeadHook, 50)], lowkick: strike(S.RearLowKick, 70), headkick: strike(S.RearHeadKick, 80), knee: strike(S.RearKnee, 70), uppercut: strike(S.RearUppercut, 60), teep: strike(S.LeadTeep, 60), guard: [[80, { b: Btn.Guard, mx: 0, mz: 0 }], [20, NEUTRAL_INPUT]], move: [[34, { b: 0, mx: 0, mz: 110 }], [34, { b: 0, mx: 0, mz: -110 }], [26, NEUTRAL_INPUT]], intro: [], win: [],
};
/** Eye height as a share of his own, metres of picture from top to bottom, and how far to the side, for each thing worth looking at. */
const LOOK: Record<StudioFocus, [at: number, tall: number, yaw: number]> = { body: [0.505, 2.28, 0.35], face: [0.925, 0.4, 0.3], profile: [0.925, 0.42, 1.45], torso: [0.72, 1.0, 0.3], back: [0.68, 1.15, Math.PI], arms: [0.68, 1.0, 0.9], shorts: [0.5, 0.86, 0.45], legs: [0.26, 1.02, 0.4], hands: [0.62, 0.74, 0.25] };

/** Nobody slouches while he is being measured. */ const UPRIGHT = Object.assign(clear(newAct()), { dip: -0.03, pitch: -0.07, nod: -0.02 });

/** Marks to read his height from: a line every ten centimetres, drawn in the plane he stands in, behind him. */
function heightMarks(): THREE.Mesh {
  const c = document.createElement('canvas'), W = 1024, H = 512, lo = 1.45, hi = 2.15, g = c.getContext('2d', { willReadFrequently: true })!; c.width = W; c.height = H; g.font = '640 40px Archivo, "Helvetica Neue", Arial, sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#182334';
  for (let cm = 150; cm <= 210; cm += 5) { const y = H * (1 - (cm / 100 - lo) / (hi - lo)), ten = cm % 10 === 0, i = Math.round(cm / 2.54); g.globalAlpha = ten ? 0.5 : 0.22; g.fillRect(ten ? 150 : 185, y - 1.5, W - (ten ? 300 : 370), 3); if (ten) { g.globalAlpha = 0.85; g.textAlign = 'right'; g.fillText(String(cm), 136, y); g.textAlign = 'left'; g.fillText(`${Math.floor(i / 12)} ft ${i % 12}`, W - 136, y); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, hi - lo).translate(0, (hi + lo) / 2, 0), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); m.renderOrder = -10; return m;
}

/** The wall behind him: what the page would have behind him, drawn here because the picture lies under the page. All in points of the picture. */
function wall(): { scene: THREE.Scene; u: { size: THREE.IUniform<THREE.Vector2>; foot: THREE.IUniform<THREE.Vector4> }; dispose(): void } {
  const u = { size: { value: new THREE.Vector2(1, 1) }, foot: { value: new THREE.Vector4(0, 0, 1, 1) } }, m = new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `uniform vec2 size; uniform vec4 foot;
    void main(){ float y = 1. - gl_FragCoord.y / size.y; vec3 c = y < .62 ? mix(vec3(207., 204., 198.), vec3(185., 180., 173.), y / .62) : mix(vec3(185., 180., 173.), vec3(163., 157., 149.), (y - .62) / .38);
      c = mix(c, vec3(23., 25., 30.), .24 * clamp(1. - length((gl_FragCoord.xy - foot.xy) / foot.zw) / .7, 0., 1.)); gl_FragColor = vec4(c / 255., 1.); }` }), g = new THREE.PlaneGeometry(2, 2), o = new THREE.Mesh(g, m), scene = new THREE.Scene(); o.frustumCulled = false; scene.add(o); return { scene, u, dispose: () => { m.dispose(); g.dispose(); } };
}

export class Studio implements StudioView {
  private readonly scene = new THREE.Scene(); private readonly cam = new THREE.PerspectiveCamera(22, 1, 0.05, 30); private readonly light = new PeopleLight(); private readonly floor: THREE.Mesh; private readonly marks: THREE.Mesh;
  private S: Shared | null = null; private want: CustomSpec | null = null; private has: CustomSpec | null = null; private busy = false; private dead = false;
  private a: FighterAssets | null = null; private mesh: FighterMesh | null = null; private readonly gone: FighterMesh[] = []; private anim: FighterAnim | null = null; private face = new Face(5);
  private s: MatchState | null = null; private prev: MatchState | null = null; private rest: FighterState | null = null; private readonly v = newView(); private owed = 0; private script: [number, InputFrame][] = []; /** how far away the man stands whom nobody sees */ private gap = 1.22; private act: { t: number; kind: 'intro' | 'win' } | null = null; private readonly pose = newAct(); private readonly look = v3();
  private ease = 1; private easeTo = 1; private readonly now = { yaw: 0.35, pitch: 0.04, at: 0.505, tall: 2.28 }; private readonly to = { yaw: 0.35, pitch: 0.04, at: 0.505, tall: 2.28 }; private idle = 0; ready = false; progress = 0;
  /** Told when he could not be made. */ fail: ((e: unknown) => void) | null = null; /** The last picture on the card is one of these. */ drawn = false;
  private readonly wall = wall();
  /** `gl`: the arena's. One card, one set of surfaces and pictures: nothing has to be prepared again for this. */
  constructor(private readonly gl: THREE.WebGLRenderer, private readonly quality: () => Quality) {
    const lite = quality() === 'lite';
    // he is lit by the package's own lamps (people/light.ts); this one only throws his shadow on the floor
    const k = new THREE.DirectionalLight(0xffffff, 1), c = k.shadow.camera; k.position.set(-2.4, 4.4, 3.2); k.castShadow = !lite; k.shadow.mapSize.set(1024, 1024); c.left = -1.4; c.right = 1.4; c.top = 1.4; c.bottom = -1.4; c.near = 1; c.far = 10; k.shadow.bias = -0.0004; k.shadow.radius = 4; c.layers.enable(CASTS); k.target.position.set(0, 1, 0); this.scene.add(k, k.target);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.3 })); this.floor.receiveShadow = true; this.scene.add(this.floor); this.marks = heightMarks(); this.scene.add(this.marks);
  }
  /** Somebody stands here before anybody asks, so that the first visit is no slower than the second. */
  async prepare(): Promise<void> { if (this.has || this.busy) return; this.want = freshSpec(); await this.work(); }
  show(s: CustomSpec): void { this.want = s; if (!this.busy) void this.work(); }
  private async work(): Promise<void> {
    this.busy = true;
    try { while (this.want && !this.dead) { const s = this.want; this.want = null; await this.take(s); await new Promise((ok) => setTimeout(ok, 0)); } } catch (e) { console.warn('creator', e); if (!this.dead) this.fail?.(e); } finally { this.busy = false; }
  }
  private async take(s: CustomSpec): Promise<void> {
    const old = this.has, diff = old ? (Object.keys(s) as (keyof CustomSpec)[]).filter((k) => s[k] !== old[k]) : null; if (diff && !diff.length) return;
    if (!this.S) { [this.S] = await Promise.all([loadShared(), loadStudio()]); if (this.dead) return; }
    const def = buildDef(s); putFighter(DRAFT, def); const first = !this.mesh;
    if (!diff || diff.some((k) => !UNSEEN.has(k))) {
      const a = await makeFighter(s, 'draft'); if (this.dead) { a.release?.(); a.person.dispose(); return; } const was = this.mesh, next = new FighterMesh(a, def, 0, LEVELS[this.quality()].layers, this.light);
      // the first tattoo is a surface the card has not seen: he stays as he is until it is ready, and goes after the first picture of the new one, who shares the rest with him
      if (was) { next.group.visible = false; await Promise.race([this.gl.compileAsync(next.group, this.cam, this.scene).catch(() => undefined), new Promise((ok) => setTimeout(ok, 15000))]); if (this.dead) { next.dispose(); return; } next.group.visible = true; was.group.visible = false; this.scene.remove(was.group); this.gone.push(was); }
      this.a = a; this.mesh = next; this.scene.add(next.group);
    } this.has = s; this.start(def.weightClass, !!diff && !diff.some((k) => ['stance', 'width', 'crouch', 'bounce', 'guardh', 'lead', 'blade', 'rhythm', 'manner'].includes(k)));
    if (first) { this.progress = 0.6; await Promise.race([this.gl.compileAsync(this.scene, this.cam).catch(() => undefined), new Promise((ok) => setTimeout(ok, 20000))]); if (this.dead) return; this.progress = 1; }
    this.ready = true;
  }
  private start(w: WeightClass, keep: boolean): void {
    if (!this.s || !keep) { const s = createMatch({ seed: 5, weightClass: w, fighters: [DRAFT, DRAFT], rounds: 1, roundSeconds: 300 }); s.fighters[0].x = s.fighters[0].z = 0; s.fighters[0].yaw = 0; s.fighters[1].x = 0; s.fighters[1].z = 1.6; s.fighters[1].yaw = Math.PI; for (let i = 0; i < 4; i++) stepMatch(s, [NEUTRAL_INPUT, NEUTRAL_INPUT]); this.s = s; this.prev = cloneState(s); this.rest = structuredClone(s.fighters[1]); }
    this.anim = new FighterAnim(this.a!.rig, DRAFT, this.S!.clips); for (let i = 0; i < 30; i++) this.animate(1 / 60, i === 0);
  }
  focus(f: StudioFocus): void { const [at, tall, yaw] = LOOK[f]; this.to.at = at; this.to.tall = tall; this.to.yaw = this.now.yaw + ((((yaw - this.now.yaw) % 6.2832) + 9.4248) % 6.2832) - 3.1416; this.to.pitch = 0.04; }
  turn(dx: number, dy: number): void { this.to.yaw -= dx; this.now.yaw -= dx; this.to.pitch = Math.max(-0.35, Math.min(0.9, this.to.pitch + dy)); this.idle = 0; }
  zoom(k: number, y = 0): void { const t = this.to, was = t.tall; t.tall = Math.max(0.26, Math.min(2.5, t.tall * k)); // towards what the pointer is on
    t.at = Math.max(0.06, Math.min(0.97, t.at + (y * (was - t.tall)) / this.tall)); if (t.tall > 2.1) t.at += (0.505 - t.at) * 0.5; }
  private get tall(): number { return this.a?.rig.height ?? 1.8; }
  relax(on: boolean): void { this.easeTo = on ? 1 : 0; }
  play(m: StudioMove): void { this.act = null; this.gap = m === 'knee' ? 0.88 : 1.22; if (m === 'intro' || m === 'win') { this.script = []; this.act = { t: 0, kind: m }; this.easeTo = 1; } else { this.script = MOVES[m].map(([n, i]) => [n, i]); this.easeTo = 0; } }
  get working(): boolean { return this.busy || this.want !== null; }
  get playing(): boolean { return this.script.length > 0 || this.act !== null; }
  private step(): void {
    const s = this.s!; this.prev = cloneState(s); let i: InputFrame = NEUTRAL_INPUT; const c = this.script[0]; if (c && this.ease < 0.05) { i = c[1]; if (--c[0] <= 0) this.script.shift(); }
    stepMatch(s, [i, NEUTRAL_INPUT]); const f = s.fighters[0]; Object.assign(s.fighters[1], structuredClone(this.rest!)); s.fighters[1].x = f.x + Math.sin(f.yaw) * this.gap; s.fighters[1].z = f.z + Math.cos(f.yaw) * this.gap; s.phaseT = 100; s.clock = 9000; f.stamina = f.staminaMax = 1; f.balance = 1; if (f.action.kind === ActionKind.None && !this.script.length) { f.x *= 0.94; f.z *= 0.94; }
  }
  private animate(dt: number, cut = false): void {
    const A = this.anim!, s = this.s!, k = A.rig.k; fillView(this.v, this.prev!, s, 0, 1); A.mood.ease = this.ease; if (this.act) { this.act.t += dt; const who = (this.has!.stage as number) % 8, list = this.act.kind === 'win' ? WINS[who] : INTROS[who]; A.mood.act = play(list, this.act.t, this.pose); if (this.act.t > 6) { this.act = null; A.mood.act = null; } } else A.mood.act = this.easeTo ? UPRIGHT : null;
    A.frame(this.v, dt, undefined, vset(this.look, Math.sin(this.now.yaw) * 0.5, 1.62 * k, 2.4), cut);
  }
  frame(dt: number): void {
    dt = Math.min(dt, 0.1); const N = this.now, T = this.to, q = 1 - Math.exp(-dt * 7); N.yaw += (T.yaw - N.yaw) * q; N.pitch += (T.pitch - N.pitch) * q; N.at += (T.at - N.at) * q; N.tall += (T.tall - N.tall) * q; this.ease += Math.sign(this.easeTo - this.ease) * Math.min(Math.abs(this.easeTo - this.ease), dt * 3.5);
    if (this.mesh && this.anim && this.s) {
      this.owed = Math.min(this.owed + dt, 0.1); while (this.owed >= 1 / 60 - 1e-6) { this.owed -= 1 / 60; this.step(); this.animate(1 / 60); }
      const f = this.s.fighters[0]; this.face.update(this.anim.pose, null, 0, dt, this.look, 9999); this.mesh.update(this.anim.pose, dt, f, { sweat: 0.12, flush: 0.1 }, this.face);
    }
    this.again();
  }
  /** The picture as it is. */
  again(): void {
    const g = this.gl, N = this.now, [x, y0, w, hh] = this.at, all = g.getSize(this.size), r = g.getPixelRatio(), rem = this.rem * r; this.drawn = true;
    if (this.ready) { this.light.detail = LEVELS[this.quality()].people; this.aim(); this.light.reach = 1.35; this.light.draw(g, this.cam); }
    this.wall.u.size.value.set(all.x * r, all.y * r); this.wall.u.foot.value.set((x + w / 2) * r, (all.y - y0 - hh) * r + 1.4 * rem, 15 * rem, 1.3 * rem); g.setScissorTest(false); g.setViewport(0, 0, all.x, all.y); g.render(this.wall.scene, this.cam);
    if (this.ready) { const auto = g.autoClear; g.autoClear = false; g.setViewport(x, all.y - y0 - hh, w, hh); g.render(this.scene, this.cam); g.autoClear = auto; g.setViewport(0, 0, all.x, all.y); } for (const m of this.gone.splice(0)) m.dispose();
  }
  private readonly size = new THREE.Vector2(); /** where he stands in the page: left, top, width, height */ private at: [number, number, number, number] = [0, 0, 1, 1]; private rem = 16;
  private aim(): void {
    const N = this.now;
    const H = this.tall, wide = this.cam.aspect, tan = Math.tan((this.cam.fov * Math.PI) / 360), far = Math.max(0, Math.min(1, (N.tall - 1.5) / 0.7)), d = Math.max(N.tall, (N.tall * 0.62) / wide) / (2 * tan), y = N.at * (H + (2.08 - H) * far), cp = Math.cos(N.pitch), P = this.anim?.pose, near = Math.max(0, Math.min(1, (1.5 - N.tall) / 1)), cx = P ? P.P[P.rig.id[N.at > 0.8 ? 'head' : 'hips']][0] * near : 0, cz = P ? P.P[P.rig.id[N.at > 0.8 ? 'head' : 'hips']][2] * near : 0, drop = P && N.at > 0.8 ? P.P[P.rig.id.head][1] - P.rig.rest[P.rig.id.head * 3 + 1] : 0;
    this.cam.position.set(cx + Math.sin(N.yaw) * d * cp, y + drop + Math.sin(N.pitch) * d, cz + Math.cos(N.yaw) * d * cp); this.cam.lookAt(cx, y + drop, cz); this.marks.rotation.y = N.yaw; (this.marks.material as THREE.MeshBasicMaterial).opacity = 0.75 * far * Math.max(0, 1 - Math.abs(N.pitch) * 2.5); this.marks.visible = far > 0.02;
  }
  place(x: number, y: number, w: number, h: number): void { this.at = [x, y, Math.max(1, w), Math.max(1, h)]; this.rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16; this.cam.aspect = w / Math.max(1, h); this.cam.updateProjectionMatrix(); }
  /** Somebody else draws now. */ leave(): void { this.drawn = false; this.fail = null; this.act = null; this.script = []; }
  dispose(): void { this.dead = true; this.mesh?.dispose(); this.light.dispose(); this.wall.dispose(); this.floor.geometry.dispose(); this.marks.geometry.dispose(); const mm = this.marks.material as THREE.MeshBasicMaterial; mm.map?.dispose(); mm.dispose(); (this.floor.material as THREE.Material).dispose(); }
}
