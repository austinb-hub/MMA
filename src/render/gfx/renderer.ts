/** createRenderer: state in, picture out. */
import * as THREE from 'three';
import { ROSTER, WEIGHT_CLASSES } from '../../data/roster';
import { ActionKind, HitResult, MatchPhase, Mode, Region, Spot } from '../../shared/ids';
import type { CameraMode, FightView, MatchRenderer, MenuShot, PortraitKind, Quality, StudioView } from '../../shared/renderer';
import type { MatchState, SimEvent } from '../../shared/state';
import { Lag } from '../../shared/lag';
import { cloneState } from '../../shared/stateCodec';
import { matMatrix } from '../../shared/menuShots';
import { createMatch } from '../../sim';
import { Night, bleedWeight, flow } from '../../sim/night';
import type { ClipLibrary } from '../anim/clips';
import { MatchAnim } from '../anim/match';
import { Face } from '../anim/face';
import { type Vec, v3, vlerp } from '../core/q';
import { Arena, type ArenaLevel } from './arena';
import { grade } from './grade';
import { type Prints, loadPrints } from './mat';
import { loadPeople } from './people';
import { REFEREE_MAN, STAFF, teams } from '../../data/crew';
import { type FighterAssets, loadMan, loadPerson, loadShared } from './assets';
import { codeOf } from '../../data/presets';
import { Studio } from './studio';
import { RefAnim } from '../anim/referee';
import { solidify } from '../anim/solids';
import { fallTime } from '../../sim/combat/weight';
import { Operator, type Subject, outline, subject } from './camera';
import { type Joints, Photographer } from './portrait';
import { type Showing, TAKES, Tape } from './tape';
import { clocked, now, spent } from './clock';
import { watchDownloads } from './download';
import { Governor } from './governor';
import { setLite } from './lite';
import { MAN, Probe, type Fall } from './probe';
import { FighterMesh } from './fighterMesh';
import { PeopleLight } from '../people/light';
import { everySurface } from '../people/surfaces';
import { loadStudio } from '../people/load';

interface Level extends ArenaLevel { dpr: number; layers: number; /** points along the side of the shadows people throw on each other */ people: number }
export const LEVELS: Record<Quality, Level> = {
  lite: { dpr: 1, shadow: 0, layers: 5, people: 0, stains: 512, crowd: 0.3, hall: 270, taps: 8, lamps: false, beams: false },
  low: { dpr: 1, shadow: 1024, layers: 6, people: 1024, stains: 1024, crowd: 0.45, hall: 360, taps: 12, lamps: false, beams: false },
  medium: { dpr: 1.25, shadow: 1536, layers: 10, people: 1536, stains: 2048, crowd: 0.85, hall: 540, taps: 22, lamps: true, beams: true },
  high: { dpr: 2, shadow: 2048, layers: 16, people: 2048, stains: 2048, crowd: 1, hall: 720, taps: 32, lamps: true, beams: true },
};
export function makeGL(canvas: HTMLCanvasElement, alpha: boolean, lite: boolean): THREE.WebGLRenderer {
  setLite(lite); const r = new THREE.WebGLRenderer({ canvas, antialias: !lite, alpha, powerPreference: lite ? 'default' : 'high-performance' });
  grade(r); r.shadowMap.enabled = !lite; r.shadowMap.type = THREE.PCFShadowMap; return r;
}

export interface RendererOptions { quality: Quality; reducedMotion?: boolean; blood?: number; /** Time the card while loading and settle on the richest level it draws comfortably, at most this one. */ climb?: Quality | null; /** A card that has not proved itself: check it after every single thing drawn, while loading and for the first pictures. */ careful?: boolean; /** Names of things this driver cannot draw. */ skip?: readonly string[]; /** This one stopped the driver. */ fell?: (f: Fall) => void; /** Told what was measured. */ note?: (what: string, more?: Record<string, unknown>) => void }
/** Even the smallest picture of the ordinary kind takes this card too long. */
export class TooSlow extends Error { override name = 'TooSlow'; }
/** The driver stopped at one particular thing. See probe.ts. */
export class Fell extends Error { override name = 'Fell'; }
/** Lets the page breathe. A page in the background has its timers slowed to one a second, so for a moment only, none is used. */
const pause = (ms: number): Promise<void> => new Promise((ok) => { if (ms > 0) { setTimeout(ok, ms); return; } const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
/** Pictures of a fight that are still checked thing by thing. */
const CHECKED = 4;
/** A picture may take this long on the card, ms: comfortable, so that a heavy moment still fits into a sixtieth of a second. */
const EASY = 8, HOPELESS = 30;
/** Bodies that are kept: the whole roster and a good many of the player's own; on a small machine, those of a division and a few more. */
const ROOM = ((globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory ?? 8) >= 8 ? 36 : 10;

class Renderer implements MatchRenderer {
  private readonly probe: Probe; /** The first pictures of the first fight are looked at once more: what they add, the menu has not shown. */ private wary = false; private seen = 0; private readonly climb: Quality | null; private readonly note: NonNullable<RendererOptions['note']>; get quality(): Quality { return this.q; } get trail(): string { return `${this.probe.trail} (picture ${this.seen})`; }
  private readonly gl: THREE.WebGLRenderer; private readonly scene = new THREE.Scene(); private readonly op = new Operator();
  private arena: Arena | null = null; private anim: MatchAnim | null = null; private meshes: FighterMesh[] = []; private ref: RefAnim | null = null; private refMesh: FighterMesh | null = null; private pair: [number, number] | null = null; private clips: ClipLibrary | null = null;
  private w = 1; private h = 1; private dpr = 1; private q: Quality; private scale = 1; private dead = false;
  private readonly light = new PeopleLight(); private readonly sweat = [0, 0]; private readonly sub: [Subject, Subject] = [subject(), subject()]; private readonly V = new THREE.Vector3();
  /** Automatic step-down, and whether to draw at all. The offline tools switch both off, because they render slowly on purpose. */ auto = true; skipDraw = false;

  constructor(canvas: HTMLCanvasElement, o: RendererOptions) { this.climb = o.climb ?? null; this.note = o.note ?? (() => {}); this.gl = makeGL(canvas, false, o.quality === 'lite'); this.light.cage = true; this.probe = new Probe(this.gl, new Set(o.skip ?? []), o.fell ?? (() => {})); this.probe.on = this.wary = !!o.careful; this.photo = new Photographer(this.gl, this.scene, this.light); this.gore = o.blood ?? 1; this.q = o.quality; this.pace = new Governor(o.quality); this.op.reduced = !!o.reducedMotion; this.gl.info.autoReset = false; /* a picture is several passes: count them together */ }

  /** Everything a fight needs, or, with `later`, everything a picture of these two needs: the corner teams can then follow with `rest()`. */
  async load(f: [number, number], onProgress?: (p: number) => void, later = false, who: readonly number[] = []): Promise<void> {
    // the card begins with its own long work while bodies are still on their way
    const surfaces = this.q === 'lite' ? null : loadStudio().then(async ({ kit }) => { const e = everySurface(kit); this.scene.add(e.group); const p = clocked('surfaces', this.compiled(e.group)); this.scene.remove(e.group); await p; return e; }).catch(() => null);
    // What both men share comes first and is about a quarter of it; the last bit of the bar is building, not fetching.
    let from = 0, span = 0.25; const off = watchDownloads((v) => onProgress?.(from + v * span)); let S: Awaited<ReturnType<typeof loadShared>>, crowd: Awaited<ReturnType<typeof loadPeople>>, prints: Prints | null, men: readonly [FighterMesh, FighterMesh], refA: FighterAssets;
    // Boards and canvas are lettered once. Without the typeface they would stay in whatever the browser has instead, on one screen and not on the other.
    const face = Promise.race([document.fonts?.load('800 100px Archivo', `HEADKICKED${ROSTER[f[0]].last}${ROSTER[f[1]].last}`.toUpperCase()) ?? null, new Promise((ok) => setTimeout(ok, 4000))]).catch(() => null);
    try { await face; S = await clocked('shared', loadShared()); from = 0.25; span = 0.65; [crowd, prints, refA, men] = await Promise.all([clocked('crowd', loadPeople()), this.arena ? null : clocked('mat', loadPrints(this.q === 'lite' ? 1024 : ROOM > 10 ? Math.min(4096, this.gl.capabilities.maxTextureSize) : 2048)), this.refMesh ? this.refMesh.a : loadPerson('referee', REFEREE_MAN), this.body(f[0]).then(async (m) => [m, await this.body(f[1], m)] as const)]); } finally { off(); } if (this.dead) return; onProgress?.(0.88);
    this.shared = S; const ta = now(); this.arena ??= new Arena(this.gl, this.scene, crowd, prints!); spent('arena', ta); this.arena.setBlood(this.gore); this.pair = [f[0], f[1]]; this.bill(3); this.own = null; this.meshes = [];
    this.clips = S.clips; this.again = null; this.tape = new Tape(); this.meshes = men.map((m, i) => this.into(m, i as 0 | 1)); this.anim = new MatchAnim([men[0].a.rig, men[1].a.rig], this.pair, S.clips); this.crewFor = '';
    if (!this.refMesh) { this.ref = new RefAnim(refA.rig); this.refMesh = new FighterMesh(refA, null, 2, LEVELS[this.q].layers, this.light); this.refMesh.group.userData[MAN] = true; this.scene.add(this.refMesh.group); } this.anim.others = [this.ref!.solver.caps];
    this.sweat.fill(0); if (!later) await this.rest((p) => onProgress?.(0.88 + p * 0.06)); if (this.dead) return; this.setQuality(this.q); onProgress?.(0.96); const t0 = performance.now(), group = new THREE.Group(), bodies = who.length ? this.gather(who, group, (p) => onProgress?.(0.3 + 0.6 * p)) : null; bodies?.catch(() => undefined); const early = await surfaces; await this.prewarm(); if (this.dead) return; if (this.probe.on) { const ms = this.time(); this.probe.at('whole-picture'); this.note('whole picture checked', { ms }); } if (this.probe.fell) throw new Fell(this.probe.fell.label); this.note('shaders ready', { ms: performance.now() - t0, programs: this.gl.info.programs?.length ?? 0, checked: this.probe.draws }); if (this.climb) this.settle(this.climb); if (bodies) { await bodies; if (this.dead) return; onProgress?.(0.92); await this.finish(group); if (this.dead) return; } early?.dispose(); /* not before: what nobody wears would be forgotten again */ this.op.cut(); onProgress?.(1);
  }
  private shared: Awaited<ReturnType<typeof loadShared>> | null = null;
  // ------------------------------------------------------------------ everybody there is
  /** Bodies are made once and wait here until somebody asks for them: by what the man is made of. Two of the same only when he fights himself. */
  private readonly people = new Map<string, FighterMesh[]>(); private readonly making = new Map<string, Promise<FighterMesh>>(); /** the last asked for last */ private readonly order: string[] = [];
  /** The body of this man, made if it is not there yet. `besides`: this one of him is in the picture already. */
  private body(i: number, besides?: FighterMesh): Promise<FighterMesh> {
    const key = codeOf(i), had = this.people.get(key) ?? [], k = this.order.indexOf(key), free = had.find((m) => m !== besides); if (k >= 0) this.order.splice(k, 1); this.order.push(key); if (free) return Promise.resolve(free); const id = `${key} ${had.length}`; let p = this.making.get(id);
    if (!p) { p = (async () => { const def = ROSTER[i], a = await loadMan(i); if (this.dead) { a.person.dispose(); throw new Error('gone'); } const m = new FighterMesh(a, def, 0, LEVELS[this.q].layers, this.light); m.blood = this.gore; m.group.userData[MAN] = true; this.solid.push(loadStudio().then((s) => solidify(s.fitter.base.S.raw, a.rig))); this.people.set(key, [...(this.people.get(key) ?? []), m]); this.crowded(); return m; })().finally(() => this.making.delete(id)); this.making.set(id, p); } return p;
  }
  /** Somebody who was made in the creator and has been changed since would otherwise stay for good. */
  private crowded(): void { for (const key of [...this.order]) { if (this.people.size <= ROOM) return; const l = this.people.get(key); if (!l || l.some((m) => this.meshes.includes(m))) continue; for (const m of l) { this.scene.remove(m.group); m.dispose(); } this.people.delete(key); this.order.splice(this.order.indexOf(key), 1); } }
  private into(m: FighterMesh, slot: 0 | 1): FighterMesh { m.stand(slot); m.setLayers(LEVELS[this.q].layers); this.scene.add(m.group); return m; }
  private out(m: FighterMesh): void { if (!this.meshes.includes(m)) this.scene.remove(m.group); }
  /** Solid bodies on their way. */ private readonly solid: Promise<void>[] = [];
  /** Somebody for the corners. */
  private readonly hands = new Map<string, FighterMesh>();
  private async hand(who: string): Promise<FighterMesh> { let m = this.hands.get(who); if (!m) { const a = await loadPerson(who, STAFF[who], 0x173a80); m = this.hands.get(who) ?? new FighterMesh(a, null, 0, Math.min(5, LEVELS[this.q].layers), this.light, false); this.hands.set(who, m); } return m; }
  /**
   * Everybody who can be asked for, made before anybody asks: bodies, surfaces and pictures, on the card and drawn once. After this neither the menus nor the way into a fight wait for anything.
   * `own`: fighters of the player's. `gentle`: a picture is on the screen meanwhile, so a little at a time.
   */
  async stock(who: readonly number[], onProgress: (p: number) => void = () => {}, gentle = false): Promise<void> { const group = new THREE.Group(); await this.gather(who, group, (p) => onProgress(p * 0.8), gentle); if (!this.dead) await this.finish(group, gentle); onProgress(1); }
  private async gather(who: readonly number[], group: THREE.Group, onProgress: (p: number) => void, gentle = false): Promise<void> {
    const crew = Object.keys(STAFF), all = who.length + crew.length; let n = 0; const add = async (m: FighterMesh): Promise<void> => { if (!m.group.parent) group.add(m.group); onProgress(++n / all); await pause(gentle ? 60 : 0); };
    for (const i of who) { if (!ROSTER[i]) continue; await add(await this.body(i)); if (this.dead) return; } for (const w of crew) { await add(await this.hand(w)); if (this.dead) return; }
  }
  private async finish(group: THREE.Group, gentle = false): Promise<void> {
    const t0 = now(); await Promise.all([this.studio().prepare(), this.compiled(group)]); if (this.dead) return; spent('finish: surfaces', t0); const t1 = now();
    for (const t of this.pictures(group)) { this.gl.initTexture(t); this.sent.add(t); if (gentle) await pause(12); if (this.dead) return; }
    // shapes only go to the card with the first picture: one the size of a stamp for a few at a time
    const all = [...group.children], some = gentle ? 1 : 9; for (let i = 0; i < all.length; i += some) { this.stamp(all.slice(i, i + some)); await pause(gentle ? 20 : 0); if (this.dead) return; } for (const m of all) group.remove(m); spent('finish: pictures', t1); await clocked('finish: solid bodies', Promise.race([Promise.all(this.solid.splice(0)), new Promise((ok) => setTimeout(ok, 6000))]));
  }
  private readonly sent = new WeakSet<THREE.Texture>();
  /** Surfaces, prepared by the card while the page goes on. The driver only remembers one for the next that is like it once somebody has asked how it went. */
  private async compiled(o: THREE.Object3D): Promise<void> {
    await Promise.race([this.gl.compileAsync(o, this.op.cam, this.scene).catch(() => undefined), new Promise((ok) => setTimeout(ok, 25000))]); if (this.dead) return;
    o.traverse((x) => { const m = (x as THREE.Mesh).material; for (const q of Array.isArray(m) ? m : m ? [m] : []) (this.gl.properties.get(q) as { currentProgram?: { getUniforms(): unknown } }).currentProgram?.getUniforms(); });
  }
  private pictures(o: THREE.Object3D): Set<THREE.Texture> { const seen = new Set<THREE.Texture>(); o.traverse((x) => { const m = (x as THREE.Mesh).material; for (const q of Array.isArray(m) ? m : m ? [m] : []) for (const v of [...Object.values(q), ...Object.values((q as THREE.ShaderMaterial).uniforms ?? {}).map((u) => u?.value)]) if (v instanceof THREE.Texture && !v.isRenderTargetTexture && v.image && !this.sent.has(v)) seen.add(v); }); return seen; }
  /** One tiny picture of these and nothing else, which sends their shapes to the card. The next real one paints over it. */
  private stamp(l: readonly THREE.Object3D[]): void {
    const g = this.gl, only = new THREE.Scene(), was = l.map((o) => [o.parent, o.visible] as const), small = (): void => { g.setScissorTest(true); g.setScissor(0, 0, 4, 4); g.setViewport(0, 0, 4, 4); }; for (const o of l) { only.add(o); o.visible = true; }
    small(); this.light.draw(g, this.op.cam); small(); g.render(only, this.op.cam); g.setScissorTest(false); g.setViewport(0, 0, this.w, this.h); l.forEach((o, i) => { o.visible = was[i][1]; if (was[i][0]) was[i][0]!.add(o); else only.remove(o); });
  }
  private desk: Studio | null = null;
  /** The creator's picture: another scene on the same card, so it has every surface already. */
  studio(): StudioView & { prepare(): Promise<void> } { return (this.desk ??= new Studio(this.gl, () => this.q)); }
  /** Who stands in this place, by the number and by the man: a number of somebody's own can stand for another man by now. */
  private readonly asked = [0, 0]; private readonly empty = [false, false];
  /**
   * Another man in place of one of the two, or nobody. The rest of the picture goes on while he is being made; `before` is called in the task in which he appears,
   * after a last picture of how it was. False: somebody else was asked for meanwhile.
   */
  async put(slot: 0 | 1, i: number | null, before?: () => void): Promise<boolean> {
    const turn = ++this.asked[slot], stale = (): boolean => this.dead || turn !== this.asked[slot]; if (i === null) { if (!this.empty[slot]) { before?.(); this.empty[slot] = true; } return true; }
    if (this.pair![slot] !== i || this.meshes[slot].def?.id !== ROSTER[i].id) {
      const other = (1 - slot) as 0 | 1, mesh = await this.body(i, this.meshes[other]); if (stale()) return false; const old = this.meshes[slot]; if (mesh === this.meshes[other]) return this.put(slot, i, before); /* the other one took him meanwhile */
      if (!mesh.group.parent) { mesh.group.visible = false; this.scene.add(mesh.group); } await this.send(mesh.group); if (stale()) { this.out(mesh); return false; }
      before?.(); this.into(mesh, slot); mesh.group.visible = true; const pair: [number, number] = [...this.pair!]; pair[slot] = i; this.meshes[slot] = mesh; if (old !== mesh) this.out(old); const was = this.anim!;
      this.pair = pair; this.again = null; this.sweat[slot] = 0; this.anim = new MatchAnim([this.meshes[0].a.rig, this.meshes[1].a.rig], pair, this.clips!, { from: was, who: other }); this.anim.others = [this.ref!.solver.caps]; this.bill(this.billed || 3);
    } else if (this.empty[slot]) before?.();
    this.empty[slot] = false; this.anim!.greet[slot] = 0; return true;
  }
  /** Compiles and uploads what this one needs, a piece at a time, so that the picture on the screen goes on. */
  private async send(o: THREE.Object3D): Promise<void> {
    const g = this.gl, breath = (): Promise<void> => new Promise((ok) => setTimeout(ok, 12)); const was = o.visible; o.visible = true; const ready = g.compileAsync(o, this.op.cam, this.scene).catch(() => undefined); o.visible = was; await clocked('send: surfaces', Promise.race([ready, new Promise((ok) => setTimeout(ok, 20000))])); if (this.dead) return; const t0 = now();
    const seen = this.pictures(o); for (const t of seen) { if (this.dead) return; g.initTexture(t); this.sent.add(t); await breath(); } if (seen.size) spent(`send: ${seen.size} pictures`, t0);
  }
  private crewFor = '';
  /** What a fight needs beyond the picture of the two: the corner teams, two threes, dressed in the colours of their corners. The picture may go on meanwhile. */
  async rest(onProgress?: (p: number) => void): Promise<void> {
    const f = this.pair!, key = f.map((i) => ROSTER[i].id).join(); if (this.crewFor === key) return; const crew: { mesh: FighterMesh; corner: number }[] = [], t0 = now();
    for (const [corner, t] of teams(f).entries()) for (const who of t) { const mesh = await this.hand(who); if (this.dead) return; crew.push({ corner, mesh }); onProgress?.(crew.length / 6); }
    for (const { mesh, corner } of crew) mesh.stand(corner); this.arena!.corners.staff(crew); this.crewFor = key; for (const m of this.meshes) m.steady();
    for (let i = 0; i < 6; i++) { this.anim!.warm(5); await new Promise((ok) => setTimeout(ok, 0)); if (this.dead) return; } await this.send(this.arena!.corners.group); spent('corners', t0);
  }
  // ------------------------------------------------------------------ behind the menus
  private menu: { a: MatchState; b: MatchState; t: number; owed: number; up: number } | null = null;
  private shown: MenuShot | null = null;
  /** Which shot the menus want, null to leave them. */
  shot(m: MenuShot | null): void {
    this.op.show(m); this.shown = m; this.op.aside = 0; this.last = null; if (!m || this.menu || !this.pair) return; const f = this.pair, make = (): MatchState => createMatch({ seed: 1, weightClass: ROSTER[f[0]].weightClass, fighters: [f[0], f[1]], rounds: 3, roundSeconds: 300, intro: true });
    this.menu = { a: make(), b: make(), t: 0, owed: 0, up: 1 }; this.own = null; this.night = null; this.sweat.fill(0); this.again = null; this.take = -1; this.tape = new Tape(); this.anim!.menu = true; if (this.pic) this.anim = this.anew(); this.op.set('intro');
  }
  /** The two after a fight, as they were before it: nothing they did is left in them. */
  private anew(): MatchAnim { const a = new MatchAnim([this.meshes[0].a.rig, this.meshes[1].a.rig], this.pair!, this.clips!); a.others = [this.ref!.solver.caps]; a.menu = true; return a; }
  /** A fight has been in the picture since the menus. */ private pic = false;
  /** One picture for the menus: the two men in the cage before anything has happened. The introduction goes on from exactly this. */
  idle(dt: number): void {
    const m = this.menu; if (!m || !this.anim) return; m.owed = Math.min(10, m.owed + dt * 60); this.pic = false;
    while (m.owed >= 1) { m.owed--; m.a.tick = m.b.tick; m.b.tick += m.up; if (m.b.tick >= 600 || m.b.tick <= 0) m.up = -m.up; m.t++; for (const i of [0, 1]) { m.a.fighters[i].breath = m.b.fighters[i].breath; m.b.fighters[i].breath = ((m.t + i * 97) * 0.0045) % 1; } }
    for (const i of [0, 1] as const) m.a.fighters[i].def = m.b.fighters[i].def = ROSTER[this.pair![i]] ? this.pair![i] : i; /* somebody who was deleted while he stood here goes on standing here until another is asked for */ this.anim.menu = true; this.frame({ prev: m.a, curr: m.b, alpha: m.owed }, [], dt, 0);
  }
  /** Leaves the menus for a fight that has just begun. */
  private enter(s: MatchState): void { this.pic = true; if (s !== this.last?.b) { this.last = null; this.op.aside = 0; } if (this.menu) { this.menu = null; this.op.show(null); this.anim!.begin(s.tick); this.tape = new Tape(); this.own = null; } else if (s.tick < this.lastTick - 120) { this.anim = this.anew(); this.anim.menu = false; this.tape = new Tape(); this.sweat.fill(0); this.own = null; } this.lastTick = s.tick; }
  private lastTick = 0;
  /** See matMatrix in shared/menuShots.ts. */
  floor(out: number[]): number[] { return matMatrix(this.V4.multiplyMatrices(this.op.cam.projectionMatrix, this.op.cam.matrixWorldInverse).elements, this.w, this.h, out); }
  get waiting(): boolean { return this.menu !== null; }
  /** The picture as it is, once more, for whoever wants to fade out of it. */
  still(into: HTMLCanvasElement): void { if (!this.arena || this.gl.getContext().isContextLost()) return; if (this.desk?.drawn) this.desk.again(); else this.gl.render(this.scene, this.op.cam); const c = this.gl.domElement; into.width = c.width; into.height = c.height; into.getContext('2d')?.drawImage(c, 0, 0); }
  private last: { a: MatchState; b: MatchState; of: MatchState; owed: number; t: number } | null = null;
  /** After the end: the two of them where it left them, breathing, beside what there is to read. */
  linger(s: MatchState, dt: number, local: 0 | 1): void {
    const l = (this.last = this.last?.of === s ? this.last : { a: cloneState(s), b: cloneState(s), of: s, owed: 0, t: 0 }); this.op.aside = 1; if (s.winner >= 0) this.op.set('winner'); l.owed = Math.min(10, l.owed + dt * 60);
    while (l.owed >= 1) { l.owed--; l.t++; l.a.tick = l.b.tick; l.b.tick++; for (const i of [0, 1]) { l.a.fighters[i].breath = l.b.fighters[i].breath; if (l.b.fighters[i].mode !== Mode.Unconscious) l.b.fighters[i].breath = (l.b.fighters[i].breath + 0.006) % 1; } } this.frame({ prev: l.a, curr: l.b, alpha: l.owed }, [], dt, local);
  }
  private readonly V4 = new THREE.Matrix4();
  /** Compile every shader and send every texture before the first picture, the ones that only appear later included: a referee fading, a stool, a fence giving way. */
  private async prewarm(): Promise<void> {
    const g = this.gl, A = this.arena!, r = this.refMesh!; A.warm(true); this.op.cam.position.set(0, 1.5, -5); this.op.cam.lookAt(0, 1, 0); this.op.cam.updateMatrixWorld();
    await clocked('prewarm: surfaces', this.compiled(this.scene)); if (this.dead) return; r.fade = 0.5; await Promise.all(r.ghosts.map((o) => this.compiled(o))); if (this.dead) return; const tp = now();
    // compiling does not cover shadow passes or uploads: one picture the size of a stamp does
    g.setScissorTest(true); g.setScissor(0, 0, 4, 4); g.setViewport(0, 0, 4, 4); A.before(this.op.cam, [], 0, 0, false); this.light.draw(g, this.op.cam); g.setScissorTest(true); g.setScissor(0, 0, 4, 4); g.setViewport(0, 0, 4, 4); g.render(this.scene, this.op.cam); g.setScissorTest(false); g.setViewport(0, 0, this.w, this.h); r.fade = 1; A.warm(false); for (const t of this.pictures(this.scene)) this.sent.add(t); spent('prewarm: picture', tp);
  }
  /** Milliseconds the card needs for one whole picture. Reading a pixel back makes it finish. */
  private time(): number {
    const g = this.gl, A = this.arena!, px = new Uint8Array(4), ctx = g.getContext(); let best = 1e9; this.op.cam.position.set(0, 1.5, -5); this.op.cam.lookAt(0, 1, 0); this.op.cam.updateMatrixWorld();
    const began = performance.now(); for (let i = 0; i < 4 || i < 60 && best > EASY * 0.6 && performance.now() - began < 450 /* a fast card asleep needs a moment to wake up: the first few pictures of a big one took 23 ms */; i++) { const t = performance.now(); A.before(this.op.cam, [], 0, 0, false); this.light.draw(g, this.op.cam); g.render(this.scene, this.op.cam); ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, px); if (i) best = Math.min(best, performance.now() - t); } // the first one still sends things
    return best;
  }
  private settle(most: Quality): void {
    if (this.q === 'lite') return; let ms = this.time(); this.note('timed', { level: this.q, ms }); if (ms > HOPELESS) throw new TooSlow(`${ms.toFixed(0)} ms a picture`);
    for (const next of ['medium', 'high'] as const) { if (this.q === most || ms > EASY || next === this.q) continue; const was = this.q; if (next === 'medium' && was === 'high') continue; this.setQuality(next); ms = this.time(); this.note('timed', { level: next, ms }); if (ms > EASY * 1.3) { this.setQuality(was); break; } }
    while (ms > EASY * 1.8 && this.q !== 'low') { this.setQuality(this.q === 'high' ? 'medium' : 'low'); ms = this.time(); }
  }
  frame(view: FightView, events: SimEvent[], dt: number, local: 0 | 1): void {
    const A = this.arena; if (!this.anim || !A) return; const menu = this.menu !== null && view.prev === this.menu.a; if (!menu) this.enter(view.curr); A.cage.hush = !menu ? null : this.shown === 'face' ? 'most' : this.shown === 'top' ? 'near' : null; /* asked at every picture: a fight begins without the menus saying goodbye */ if (!menu && this.wary) { this.wary = false; this.seen = 0; this.probe.on = true; } if (this.probe.on && this.seen++ >= CHECKED) { this.probe.on = false; this.note('first pictures checked', { things: this.probe.draws }); } this.gl.info.reset(); if (!this.skipDraw && !this.probe.left('portraits')) { this.photo.take(this.meshes, (view.conf ?? view.curr).fighters, this.op.cam, A.key, () => { this.probe.at('portraits'); return !this.probe.fell; }); } const night = this.night ?? this.keepNight(view.curr, events); const late = view.late ?? this.lag.take(view); this.onEvents(events, late.curr); if (!view.reel && !menu) this.tape.record(view.curr); const again = this.replayView(view), an = again ? this.again! : this.anim, now = again ?? view, alpha = now.alpha;
    if (again) this.anim.update(view.prev, view.curr, view.alpha, dt); an.update(now.prev, now.curr, alpha, again ? dt * TAKES[again.take].speed : dt);
    /* from here on: what the picture has got to */ const { prev, curr } = again ? this.lagAgain.take(again) : late; an.look(prev, curr, alpha);
    let ground = 0; const D = this.skipDraw || this.q === 'lite' ? null : an.dent(dt);
    for (let i = 0; i < 2; i++) {
      const f = curr.fighters[i], a = an.f[i], s = this.sub[i], p = a.pose, id = p.rig.id, v = an.v[i]; let top = p.P[id.head][1] + 0.2; for (const n of ['upper', 'shinL', 'shinR', 'handL', 'handR']) top = Math.max(top, p.P[id[n]][1]);
      s.x = (v.x + p.P[id.upper][0]) / 2; s.z = (v.z + p.P[id.upper][2]) / 2; s.top = top; s.yaw = v.yaw; s.sx = p.P[id.head][0] - p.P[id.hips][0]; s.sz = p.P[id.head][2] - p.P[id.hips][2]; outline(s, p, v.x, v.z); ground = Math.max(ground, 1 - Math.min(1, Math.max(0, (p.P[id.hips][1] - 0.45) / 0.3)));
      this.sweat[i] = Math.max(this.sweat[i], Math.min(1, 0.17 + (1 - f.stamina) * 0.5 + (1 - f.staminaMax) * 0.9 + (curr.round - 1) * 0.2 + Math.min(1, curr.tick / 10800) * 0.33 + f.body.wind * 0.2));
      { const r = an.f[i].mood.act?.roar ?? 0; if (r > 0) { const F = an.face[i]; F.gape = Math.max(F.gape, 0.8 * r); F.lips = Math.max(F.lips, 0.5 * r); } } this.meshes[i].update(p, dt, f, { sweat: this.sweat[i], flush: Math.min(1, 0.15 + (1 - f.stamina) * 0.6 + f.body.wind * 0.4), since: an.v[i].reactT }, an.face[i]); { const c = view.conf ?? view.curr; this.meshes[i].remember(c.fighters[i], c.tick, this.night, i); this.meshes[i].pressed(an.contacts, an.contactCount, i, !!D); this.meshes[i].dents.update(D?.on ? D.skin[i].drawn : null); }
    }
    this.ref!.draw(now.prev, now.curr, alpha, again ? dt * TAKES[again.take].speed : dt, an.head, an.wrists, an.grips); this.refFace.update(this.ref!.pose, null, 0, dt, this.eyesOn(an), 0); this.refFace.gape = this.ref!.says; this.refMesh!.update(this.ref!.pose, dt, null, { sweat: 0.1, flush: 0.1 }, this.refFace);
    const op = this.op, mx = (this.sub[0].x + this.sub[1].x) / 2, mz = (this.sub[0].z + this.sub[1].z) / 2, tick = curr.tick - 1 + alpha; op.take = again?.take ?? -1; op.update(dt, this.sub, local, again ? late.curr : curr, ground, view.alpha);
    for (let i = 0; i < 2; i++) { const p = an.f[i].pose, id = p.rig.id; for (const [k, b, r] of [[0, 'upper', 0.15], [1, 'hips', 0.16]] as const) A.cage.lean(i * 2 + k, p.P[id[b]][0], p.P[id[b]][1], p.P[id[b]][2], r * p.rig.k, op.cutNow ? 1 : dt); }
    A.drops.update(night, tick, (x, z) => this.wound(an, curr, x, z));
    A.hall.focus = op.soft; A.hall.bright = op.bright; if (curr.rounds !== this.billed) this.bill(curr.rounds); A.update(op.cutNow ? 1 : dt, curr, tick, op.cam, mx, mz, night, op.open, op.dim, an.head, [an.f[0].pose, an.f[1].pose]);
    this.refMesh!.remember(null, 0, this.night, 2); this.refMesh!.fade = this.refFade = menu ? 0 : this.clearOfLens(dt, local, curr.phase); for (const i of [0, 1]) this.meshes[i].group.visible = !(menu && this.empty[i]);
    this.governor(dt); /* before drawing: a change of resolution wipes the canvas, and wiping it afterwards showed an empty picture */ if (this.skipDraw) return; A.before(op.cam, menu ? [0, 1].filter((i) => !this.empty[i]).map((i) => an.caps(i)) : [an.caps(0), an.caps(1), this.ref!.solver.caps], mx, mz, op.open); this.lit(op.cam, op.cutNow ? 1 : dt); this.gl.render(this.scene, op.cam);
  }
  private billed = 0;
  /** The people's own lamps hang round whoever is in the picture, and reach as far as those people stand apart. */
  private lit(cam: THREE.PerspectiveCamera, dt: number): void {
    cam.updateMatrixWorld(); const L = this.light, v = this.V, at: THREE.Vector3[] = [], far: number[] = []; let x = 0, y = 0, z = 0, w = 0;
    for (const m of [...this.meshes, this.refMesh!, ...this.arena!.corners.people()]) { const h = m.throws && m.where(v); if (!h) continue; const c = v.clone(); v.project(cam); if (v.z > 1 || Math.abs(v.x) > 1.4 || Math.abs(v.y) > 2.6) continue; const d = c.distanceTo(cam.position), k = 1 / (d * d); at.push(c); far.push(d); x += c.x * k; y += c.y * k; z += c.z * k; w += k; }
    if (!w) { L.draw(this.gl, cam); return; } x /= w; y = Math.max(0.5, y / w - 0.35); z /= w; let reach = 1.5; const near = Math.min(...far); at.forEach((c, i) => { if (far[i] < near * 1.9 + 1.5) reach = Math.max(reach, Math.hypot(c.x - x, c.z - z) + 1.15); }); reach = Math.min(5.5, reach); const k = 1 - Math.exp(-dt * 5); if (dt >= 1) { L.middle.set(x, y, z); L.reach = reach; } else { L.middle.lerp(v.set(x, y, z), k); L.reach += (reach - L.reach) * (reach > L.reach ? Math.min(1, k * 3) : k); } L.draw(this.gl, cam);
  }
  private bill(rounds: number): void { const [a, b] = this.pair!.map((i, k) => ROSTER[i] ?? this.meshes[k]?.def ?? ROSTER[k]); this.billed = rounds; this.arena!.bill({ names: [a.last, b.last], records: [a.record, b.record], weight: WEIGHT_CLASSES[a.weightClass].name, rounds }); }
  /** Where the man whose blood lands at x, z is bleeding from: the worst wound of whoever has his head above it. */
  private wound(an: MatchAnim, s: MatchState, x: number, z: number): THREE.Vector3 | null {
    const far = (i: number): number => { const h = an.head[i]; return Math.hypot(h[0] - x, h[2] - z); }, i = far(0) < far(1) ? 0 : 1; if (far(i) > 0.9) return null;
    let most = 0, at = Spot.Nose as Spot; for (let k = 0; k <= Spot.RightEar; k++) { const w = bleedWeight(s.fighters[i], k); if (w > most) { most = w; at = k; } } return this.meshes[i].woundAt(at, this.V) ? this.V : this.V.set(an.head[i][0], an.head[i][1], an.head[i][2]);
  }
  /** For callers that bring no log of the night: one made from what is shown. Good enough for tools and lessons, not for two screens. */
  private own: Night | null = null; private ownTick = -1;
  private keepNight(s: MatchState, ev: readonly SimEvent[]): Night { const n = (this.own ??= new Night(1)); if (s.tick !== this.ownTick) { this.ownTick = s.tick; n.step(s, ev); } return n; }
  private readonly refFace = new Face(3); private readonly mid = v3();
  private eyesOn(an: MatchAnim): Vec { return vlerp(this.mid, an.head[0], an.head[1], 0.5); }
  private refFade = 1;
  /**
   * How solid the referee is drawn. He has to stand somewhere, and each player's camera is on a different side, so
   * sooner or later he walks between a lens and the fight: there he is faded rather than allowed to cover it.
   */
  private clearOfLens(dt: number, local: 0 | 1, curr: number): number {
    const c = this.op.cam.position, r = this.ref!.pose.P[this.refMesh!.a.rig.id.hips], a = this.sub[0], b = this.sub[1]; let want = 1;
    if (this.op.mode === 'overhead' || this.op.open || this.op.onRef) want = 1;
    else if (this.op.mode !== 'broadcast') { const q = this.sub[this.op.who >= 0 ? this.op.who : local], far = Math.hypot(q.x - c.x, q.z - c.z), ux = (q.x - c.x) / far, uz = (q.z - c.z) / far, deep = (r[0] - c.x) * ux + (r[2] - c.z) * uz, off = Math.abs((r[0] - c.x) * uz - (r[2] - c.z) * ux); want = deep < far * 0.92 && (deep < 1 || off < 0.75) ? 0 : 1; if (curr === MatchPhase.Decision) want = 1; } // close shots are framed for one man
    else {
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, dx = mx - c.x, dz = mz - c.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, t = ((r[0] - c.x) * ux + (r[2] - c.z) * uz) / d;
      if (t < 0.93) {
        // where his body falls on the fighters' plane, as the lens sees it
        const lat = Math.abs((r[0] - c.x) * uz - (r[2] - c.z) * ux) / Math.max(0.15, t), half = Math.abs((a.x - mx) * uz - (a.z - mz) * ux) + 0.55, k = (lat - half - 0.35 / Math.max(0.15, t)) / 0.5;
        want = Math.max(0, Math.min(1, k)); if (t < 0.3) want = 0;
      }
    }
    const f = this.refFade + (want - this.refFade) * Math.min(1, dt * (want < this.refFade ? 9 : 4)); return dt > 0.2 || this.op.cutNow ? want : f;
  }
  // ------------------------------------------------------------------ replays
  private tape = new Tape(); private again: MatchAnim | null = null; private take = -1;
  /** Which frame of which take follows from the fight's clock (tape.ts), so there is nothing here to start or keep in step. */
  private replayView(view: FightView): Showing | null {
    const v = this.op.mode === 'replay' && this.pair ? this.tape.view(view.curr, view.alpha, view.reel) : null; if (!v) { if (this.again) this.op.cut(); this.again = null; this.take = -1; return null; }
    if (v.take !== this.take) { this.take = v.take; this.lagAgain = new Lag(); const L = this.anim!; this.again = new MatchAnim([L.f[0].rig, L.f[1].rig], this.pair!, this.clips!); this.again.others = [this.ref!.solver.caps]; /* the same run-up on every screen, so both men are in the same stride when the picture cuts to them */ const c = view.curr, reel = view.reel; if (reel) for (let t = c.tick - c.phaseT + TAKES[v.take].from - 20; t <= v.prev.tick; t++) { const p = reel.at(t - 1), q = reel.at(t); if (p && q) this.again.update(p, q, 1, 1 / 60); } this.op.cut(); } return v;
  }
  /** Tick at which a man who has just been knocked down meets the canvas. */ private lands = 0;
  private onEvents(ev: SimEvent[], s: MatchState): void {
    const A = this.arena!; if (this.lands && s.tick >= this.lands) { if (s.tick < this.lands + 6) { this.op.bump(0, -0.75, 0); this.op.shake(0.12); } this.lands = 0; }
    for (const e of ev) {
      if (e.type === 'contact') {
        if (e.result === HitResult.Blocked) { const p = Math.min(1.2, e.power), k = 0.02 + 0.13 * p * p; this.op.bump(e.dx * k, e.dy * k * 0.5, e.dz * k); } /* a shin on a pair of forearms is still a shin: he is moved by it, and so is whoever watches, by half as much */ if (e.result !== HitResult.Clean && e.result !== HitResult.Partial) continue; { const p = Math.min(1.6, e.power) * (e.result === HitResult.Clean ? 1 : 0.6), k = 0.05 + 0.24 * p * p; this.op.bump(e.dx * k, e.dy * k * 0.5, e.dz * k); if (p > 1) this.op.shake(0.12 * (p - 0.8)); } const v = s.fighters[e.victim];
        if (e.region === Region.Head) A.drops.burst(e.x, e.y, e.z, e.dx, e.dy, e.dz, e.power, Math.min(1, (flow(v) * 1.1 + (e.cut ? 0.4 : 0)) * (0.3 + 0.7 * Math.min(1, e.power))), e.power > 0.4 && e.result === HitResult.Clean ? this.sweat[e.victim] : 0, e.tick, e.victim);
      } else if (e.type === 'fence') { const f = s.fighters[e.who]; A.cage.hit(f.x, 1.05, f.z, e.power); }
      else if (e.type === 'slam') { this.op.bump(0, -0.35 - 0.55 * e.power, 0); this.op.shake(0.22 * e.power); } else if (e.type === 'knockdown') this.lands = s.tick + Math.round(fallTime(s.fighters[e.who]) * 60);
    }
  }
  private readonly lag = new Lag(); private lagAgain = new Lag(); private readonly pace: Governor;
  private governor(dt: number): void { const n = this.auto ? this.pace.frame(dt) : null; if (n) { this.scale = n.scale; this.level(n.quality); } }
  night: Night | null = null;
  private readonly photo: Photographer; portrait(who: 0 | 1, kind: PortraitKind, into: HTMLCanvasElement, done?: (j: Joints) => void): void { this.photo.ask(who, kind, into, done); }
  private gore = 1; setBlood(v: number): void { this.gore = v; this.arena?.setBlood(v); for (const l of this.people.values()) for (const m of l) m.blood = v; if (this.refMesh) this.refMesh.blood = v; }
  setCamera(m: CameraMode): void { this.op.set(m); }
  setQuality(q: Quality): void { this.pace.reset(q); this.scale = 1; this.level(q); }
  /** The light picture is built from other materials: a renderer cannot turn into it or out of it. */
  private level(q: Quality): void { if ((q === 'lite') !== (this.q === 'lite')) return; this.q = q; const l = LEVELS[q]; this.arena?.setQuality(l); this.light.detail = l.people; for (const m of this.meshes) m.setLayers(l.layers); this.apply(); }
  private apply(): void { this.gl.setPixelRatio(Math.min(this.dpr, LEVELS[this.q].dpr) * this.scale); this.gl.setSize(this.w, this.h, false); this.arena?.hall.fit(this.gl.domElement.height); this.op.cam.aspect = this.w / Math.max(1, this.h); }
  resize(w: number, h: number, dpr: number): void { this.w = w; this.h = h; this.dpr = dpr; this.apply(); }
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean } { const v = this.V.set(x, y, z).project(this.op.cam); return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h, visible: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 }; }
  get cameraYaw(): number { return this.op.yaw; }
  get replaying(): boolean { return this.again !== null; }
  /** For the offline tools. */
  get debug(): { gl: THREE.WebGLRenderer; op: Operator; anim: MatchAnim | null; scene: THREE.Scene } { return { gl: this.gl, op: this.op, anim: this.anim, scene: this.scene }; }
  /** How far each man and the referee stick out of their skeletons as drawn, metres. See Photographer.overhang. */
  overhang(): number[] { const an = this.again ?? this.anim, m = this.refMesh; return !an || !m || !this.ref ? [] : [...this.meshes.map((x, i) => this.photo.overhang(x, an.f[i].pose)), this.refFade > 0.5 ? this.photo.overhang(m, this.ref.pose) : 0]; }
  dispose(): void { this.dead = true; this.probe.dispose(); this.desk?.dispose(); for (const l of this.people.values()) for (const m of l) m.dispose(); this.arena?.dispose(); for (const m of this.hands.values()) m.dispose(); this.refMesh?.dispose(); this.gl.dispose(); this.gl.forceContextLoss(); }
}
export const createRenderer = (canvas: HTMLCanvasElement, opts: RendererOptions): MatchRenderer => new Renderer(canvas, opts);
