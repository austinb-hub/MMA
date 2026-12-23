/**
 * The creator's picture: one fighter in studio light who changes while you pull at a slider, can be turned, looked at from
 * close up and told to throw something. What he throws comes out of the real simulation, so hands, reach and stance look here
 * exactly as they will in a fight.
 */
import * as THREE from 'three';
import { DRAFT, putFighter } from '../../data/registry';
import type { CustomSpec, Field } from '../../shared/custom';
import { buildDef } from '../../shared/customBuild';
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
import type { Rig } from '../body/rig';
import type { FighterAssets } from './assets';
import { watchDownloads } from './download';
import { environment } from './arena';
import { FighterMesh, strandTexture } from './fighterMesh';
import { type Kitbag, buildOwn, loadGrown, loadKitbag, pictures, wardrobe } from './own';
import { typeface } from './ownCloth';
import { type Paint, paintMan } from './ownPaint';
import { LEVELS, makeGL } from './renderer';

/** What each picture depends on. Everything else is shape. */
const ON_SKIN = new Set<Field>(['tone', 'warmth', 'freckles', 'moles', 'hairy', 'scars', 'hair', 'hairc', 'beard', 'brows', 'fat', 'cut', 'age', 't1', 't1at', 't1size', 't1turn', 't2', 't2at', 't2size', 't2turn', 't3', 't3at', 't3size', 't3turn', 't4', 't4at', 't4size', 't4turn', 't5', 't5at', 't5size', 't5turn', 'ink', 'inkc']), ON_CLOTH = new Set<string>(['shorts', 'pattern', 'main', 'trim', 'third', 'print', 'gloves', 'glovet', 'guard', 'hairc', 'first', 'last', 'nick']);
const NO_SHAPE = new Set<string>(['tone', 'warmth', 'freckles', 'moles', 'scars', 'hairc', 'pattern', 'main', 'trim', 'third', 'print', 'gloves', 'glovet', 'guard', 'first', 'last', 'nick', 'from', 'ink', 'inkc', 'eyes']);
const isShape = (k: string): boolean => !NO_SHAPE.has(k) && !/^t\d/.test(k);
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
  const c = document.createElement('canvas'), W = 1024, H = 512, lo = 1.45, hi = 2.15, g = c.getContext('2d')!; c.width = W; c.height = H; g.font = '640 40px Archivo, "Helvetica Neue", Arial, sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#182334';
  for (let cm = 150; cm <= 210; cm += 5) { const y = H * (1 - (cm / 100 - lo) / (hi - lo)), ten = cm % 10 === 0, i = Math.round(cm / 2.54); g.globalAlpha = ten ? 0.5 : 0.22; g.fillRect(ten ? 150 : 185, y - 1.5, W - (ten ? 300 : 370), 3); if (ten) { g.globalAlpha = 0.85; g.textAlign = 'right'; g.fillText(String(cm), 136, y); g.textAlign = 'left'; g.fillText(`${Math.floor(i / 12)} ft ${i % 12}`, W - 136, y); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, hi - lo).translate(0, (hi + lo) / 2, 0), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); m.renderOrder = -10; return m;
}

class Studio implements StudioView {
  private readonly gl: THREE.WebGLRenderer; private readonly scene = new THREE.Scene(); private readonly cam = new THREE.PerspectiveCamera(22, 1, 0.05, 30); private readonly env: THREE.Texture; private readonly strands = strandTexture(); private readonly floor: THREE.Mesh; private readonly marks: THREE.Mesh;
  private bag: Kitbag | null = null; private want: CustomSpec | null = null; private has: CustomSpec | null = null; private busy = false; private dead = false;
  private a: FighterAssets | null = null; private mesh: FighterMesh | null = null; private paint: Paint | null = null; private anim: FighterAnim | null = null; private face = new Face(5); private rebuild = 0;
  private s: MatchState | null = null; private prev: MatchState | null = null; private rest: FighterState | null = null; private readonly v = newView(); private owed = 0; private script: [number, InputFrame][] = []; /** how far away the man stands whom nobody sees */ private gap = 1.22; private act: { t: number; kind: 'intro' | 'win' } | null = null; private readonly pose = newAct(); private readonly look = v3();
  private ease = 1; private easeTo = 1; private readonly now = { yaw: 0.35, pitch: 0.04, at: 0.505, tall: 2.28 }; private readonly to = { yaw: 0.35, pitch: 0.04, at: 0.505, tall: 2.28 }; private idle = 0; ready = false; progress = 0; private fitted: [number, number, number] | null = null;
  constructor(canvas: HTMLCanvasElement, private readonly o: { quality: Quality }, private readonly fail: (e: unknown) => void) {
    const lite = o.quality === 'lite', r = (this.gl = makeGL(canvas, true, lite)); r.setClearColor(0, 0); this.env = lite ? new THREE.Texture() : environment(r, true); if (lite) this.scene.add(new THREE.HemisphereLight(0xf2f4f8, 0xb9b2a8, 2.2)); else { this.scene.environment = this.env; this.scene.environmentIntensity = 0.55; }
    // The lights stand still and the camera goes round, so every side of him is seen in the light it is in.
    const k = new THREE.DirectionalLight(0xfff2e2, 3.2), c = k.shadow.camera; k.position.set(-2.4, 4.4, 3.2); k.castShadow = !lite; k.shadow.mapSize.set(2048, 2048); c.left = -1.4; c.right = 1.4; c.top = 1.4; c.bottom = -1.4; c.near = 1; c.far = 10; k.shadow.bias = -0.0004; k.shadow.normalBias = 0.012; k.shadow.radius = 4; k.target.position.set(0, 1, 0);
    const rim = new THREE.DirectionalLight(0xdbe7ff, 2.1); rim.position.set(3, 3, -3.4); const rim2 = new THREE.DirectionalLight(0xfff0e0, 0.9); rim2.position.set(-3, 2.4, -3); this.scene.add(k, k.target, rim, rim2);
    this.floor = new THREE.Mesh(new THREE.CircleGeometry(1.5, 48).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.3 })); this.floor.receiveShadow = true; this.scene.add(this.floor); this.marks = heightMarks(); this.scene.add(this.marks);
    canvas.style.touchAction = 'none';
  }
  show(s: CustomSpec): void { this.want = s; if (!this.busy) void this.work(); }
  private async work(): Promise<void> {
    this.busy = true;
    try { while (this.want && !this.dead) { const s = this.want; this.want = null; await this.take(s); await new Promise((ok) => setTimeout(ok, 0)); } } catch (e) { if (!this.dead) this.fail(e); } finally { this.busy = false; }
  }
  private async take(s: CustomSpec): Promise<void> {
    if (!this.bag) { const off = watchDownloads((v) => { this.progress = Math.max(this.progress, 0.05 + v * 0.4); }); try { this.bag = await loadKitbag(); } finally { off(); } } const b = this.bag, [g] = await Promise.all([loadGrown(s, b.index), typeface(s)]); if (this.dead) return; if (!this.ready) this.progress = 0.5; const old = this.has, diff = old ? (Object.keys(s) as (keyof CustomSpec)[]).filter((k) => s[k] !== old[k]) : null; if (diff && !diff.length) return;
    const def = buildDef(s); putFighter(DRAFT, def); this.has = s;
    const first = !this.paint; if (!this.paint) this.paint = paintMan(this.gl, b, s, g, this.o.quality === 'lite' ? 1024 : 2048); else { if (diff!.some((k) => ON_SKIN.has(k as Field))) this.paint.skin(s, g); if (diff!.some((k) => ON_CLOTH.has(k))) this.paint.cloth(s); }
    if (!diff || diff.some(isShape) || diff.includes('eyes')) {
      const a = { ...buildOwn(b, s, g, 'draft'), ...pictures(this.paint) };
      if (!this.mesh || !old || wardrobe(old).join() !== wardrobe(s).join() || diff!.includes('eyes') || !this.follow(a)) this.stand(a); else this.rebuild = 0.35;
      this.start(def.weightClass, a.rig, !!diff && !diff.some((k) => ['stance', 'width', 'crouch', 'bounce', 'guardh', 'lead', 'blade', 'rhythm', 'manner'].includes(k)));
    } else if (diff.includes('hairc')) this.stand(this.a!);
    if (first) {
      // Everything the card has to be taught, side by side and while the page goes on; then one picture the size of a stamp for what only a picture brings about, shadows above all.
      this.progress = 0.6; await Promise.all([this.paint.made.then(() => { this.progress = Math.max(this.progress, 0.75); }), Promise.race([this.gl.compileAsync(this.scene, this.cam).catch(() => undefined), new Promise((ok) => setTimeout(ok, 20000))])]); if (this.dead) return; this.progress = 0.9; await new Promise((ok) => setTimeout(ok, 0)); if (this.dead) return;
      const c = this.gl.domElement, w = c.width, h = c.height; this.gl.setSize(16, 16, false); this.frame(1 / 60); this.gl.setPixelRatio(1); this.gl.setSize(w, h, false); if (this.fitted) this.resize(...this.fitted); this.progress = 1;
    }
    this.ready = true;
  }
  /** A new body in the same meshes: only numbers are sent, nothing is made. False when it has other parts than the old one. */
  private follow(a: FighterAssets): boolean {
    const o = this.a!; if (!!a.hair !== !!o.hair) return false; const pairs: [THREE.BufferGeometry, THREE.BufferGeometry][] = [[o.body, a.body], [o.kit, a.kit], [o.eyes, a.eyes], [o.strands, a.strands], ...(o.hair ? [[o.hair, a.hair!] as [THREE.BufferGeometry, THREE.BufferGeometry]] : [])];
    for (const [x, y] of pairs) { if ((x.index?.count ?? 0) !== (y.index?.count ?? 0)) return false; for (const n in y.attributes) if (x.attributes[n]?.array.length !== y.attributes[n].array.length) return false; }
    for (const [x, y] of pairs) for (const n of ['position', 'normal', 'aTan', 'mLift', 'mLiftN', 'iRoot', 'hairLen']) if (y.attributes[n]) { (x.attributes[n].array as Float32Array).set(y.attributes[n].array as Float32Array); x.attributes[n].needsUpdate = true; }
    Object.assign(o.rig, a.rig); return true;
  }
  private stand(a: FighterAssets): void {
    const b = this.bag!, was = this.mesh; this.a = a; const def = buildDef(this.has!); this.mesh = new FighterMesh(a, def, 0, b.S.detail, this.strands, LEVELS[this.o.quality].layers); this.scene.add(this.mesh.group); if (was) { this.scene.remove(was.group); was.dispose(); } this.rebuild = 0;
  }
  private start(w: WeightClass, rig: Rig, keep: boolean): void {
    if (!this.s || !keep) { const s = createMatch({ seed: 5, weightClass: w, fighters: [DRAFT, DRAFT], rounds: 1, roundSeconds: 300 }); s.fighters[0].x = s.fighters[0].z = 0; s.fighters[0].yaw = 0; s.fighters[1].x = 0; s.fighters[1].z = 1.6; s.fighters[1].yaw = Math.PI; for (let i = 0; i < 4; i++) stepMatch(s, [NEUTRAL_INPUT, NEUTRAL_INPUT]); this.s = s; this.prev = cloneState(s); this.rest = structuredClone(s.fighters[1]); }
    this.anim = new FighterAnim(this.a!.rig, DRAFT, this.bag!.S.clips); void rig; for (let i = 0; i < 30; i++) this.animate(1 / 60, i === 0);
  }
  focus(f: StudioFocus): void { const [at, tall, yaw] = LOOK[f]; this.to.at = at; this.to.tall = tall; this.to.yaw = this.now.yaw + ((((yaw - this.now.yaw) % 6.2832) + 9.4248) % 6.2832) - 3.1416; this.to.pitch = 0.04; }
  turn(dx: number, dy: number): void { this.to.yaw -= dx; this.now.yaw -= dx; this.to.pitch = Math.max(-0.35, Math.min(0.9, this.to.pitch + dy)); this.idle = 0; }
  zoom(k: number, y = 0): void { const t = this.to, was = t.tall; t.tall = Math.max(0.26, Math.min(2.5, t.tall * k)); // towards what the pointer is on
    t.at = Math.max(0.06, Math.min(0.97, t.at + (y * (was - t.tall)) / this.tall)); if (t.tall > 2.1) t.at += (0.505 - t.at) * 0.5; }
  private get tall(): number { return this.a?.rig.height ?? 1.8; }
  relax(on: boolean): void { this.easeTo = on ? 1 : 0; }
  play(m: StudioMove): void { this.act = null; this.gap = m === 'knee' ? 0.88 : 1.22; if (m === 'intro' || m === 'win') { this.script = []; this.act = { t: 0, kind: m }; this.easeTo = 1; } else { this.script = MOVES[m].map(([n, i]) => [n, i]); this.easeTo = 0; } }
  get working(): boolean { return this.busy || this.want !== null || this.rebuild > 0; }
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
      if (this.rebuild > 0 && (this.rebuild -= dt) <= 0 && !this.busy && this.has) { const b = this.bag!, h = this.has; void loadGrown(h, b.index).then((g) => { if (this.dead || this.has !== h) return; const a = { ...buildOwn(b, h, g, 'draft'), ...pictures(this.paint!) }; a.rig = Object.assign(this.a!.rig, a.rig); this.stand(a); }).catch(this.fail); }
      const f = this.s.fighters[0]; this.face.update(this.anim.pose, null, 0, dt, this.look, 9999); this.mesh.update(this.anim.pose, dt, f, { sweat: 0.12, flush: 0.1 }, this.face);
    }
    if (!this.ready && this.progress < 0.9) return; // drawing now would teach the card everything one after the other
    const H = this.tall, wide = this.cam.aspect, tan = Math.tan((this.cam.fov * Math.PI) / 360), far = Math.max(0, Math.min(1, (N.tall - 1.5) / 0.7)), d = Math.max(N.tall, (N.tall * 0.62) / wide) / (2 * tan), y = N.at * (H + (2.08 - H) * far), cp = Math.cos(N.pitch), P = this.anim?.pose, near = Math.max(0, Math.min(1, (1.5 - N.tall) / 1)), cx = P ? P.P[P.rig.id[N.at > 0.8 ? 'head' : 'hips']][0] * near : 0, cz = P ? P.P[P.rig.id[N.at > 0.8 ? 'head' : 'hips']][2] * near : 0, drop = P && N.at > 0.8 ? P.P[P.rig.id.head][1] - P.rig.rest[P.rig.id.head * 3 + 1] : 0;
    this.cam.position.set(cx + Math.sin(N.yaw) * d * cp, y + drop + Math.sin(N.pitch) * d, cz + Math.cos(N.yaw) * d * cp); this.cam.lookAt(cx, y + drop, cz); this.marks.rotation.y = N.yaw; (this.marks.material as THREE.MeshBasicMaterial).opacity = 0.75 * far * Math.max(0, 1 - Math.abs(N.pitch) * 2.5); this.marks.visible = far > 0.02; this.gl.render(this.scene, this.cam);
  }
  resize(w: number, h: number, dpr: number): void { this.fitted = [w, h, dpr]; this.gl.setPixelRatio(Math.min(dpr, LEVELS[this.o.quality].dpr)); this.gl.setSize(w, h, false); this.cam.aspect = w / Math.max(1, h); this.cam.updateProjectionMatrix(); }
  dispose(): void { this.dead = true; this.mesh?.dispose(); this.paint?.dispose(); this.env.dispose(); this.strands.dispose(); this.floor.geometry.dispose(); this.marks.geometry.dispose(); const mm = this.marks.material as THREE.MeshBasicMaterial; mm.map?.dispose(); mm.dispose(); (this.floor.material as THREE.Material).dispose(); this.gl.dispose(); this.gl.forceContextLoss(); }
}
export const createStudio = (canvas: HTMLCanvasElement, o: { quality: Quality; fail(e: unknown): void }): StudioView => new Studio(canvas, o, o.fail);
