/** createRenderer: state in, picture out. */
import * as THREE from 'three';
import { ROSTER } from '../../data/roster';
import { ActionKind, HitResult, MatchPhase, Mode, Region } from '../../shared/ids';
import type { CameraMode, MatchRenderer, Quality } from '../../shared/renderer';
import type { MatchState, SimEvent } from '../../shared/state';
import { MatchAnim } from '../anim/match';
import { JAW, LID } from '../anim/goals';
import { Arena } from './arena';
import { REFEREE, loadFighter, loadShared, rosterId } from './assets';
import { RefAnim } from '../anim/referee';
import { Operator, type Subject } from './camera';
import { FighterMesh, strandTexture } from './fighterMesh';

interface Level { dpr: number; shadow: number; layers: number; crowd: boolean; beams: boolean }
export const LEVELS: Record<Quality, Level> = {
  low: { dpr: 1, shadow: 1024, layers: 6, crowd: false, beams: false },
  medium: { dpr: 1.25, shadow: 1536, layers: 10, crowd: true, beams: true },
  high: { dpr: 2, shadow: 2048, layers: 16, crowd: true, beams: true },
};
export function makeGL(canvas: HTMLCanvasElement, alpha: boolean): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha, powerPreference: 'high-performance' });
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.92; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; return r;
}
const subject = (): Subject => ({ x: 0, z: 0, top: 1.8, yaw: 0 });

class Renderer implements MatchRenderer {
  private readonly gl: THREE.WebGLRenderer; private readonly scene = new THREE.Scene(); private readonly op = new Operator();
  private arena: Arena | null = null; private anim: MatchAnim | null = null; private meshes: FighterMesh[] = []; private ref: RefAnim | null = null; private refMesh: FighterMesh | null = null; private strands: THREE.DataTexture | null = null;
  private w = 1; private h = 1; private dpr = 1; private q: Quality; private scale = 1; private slow = 0; private frames = 0; private excite = 0; private dead = false;
  private readonly sweat = [0, 0]; private readonly sub: [Subject, Subject] = [subject(), subject()]; private readonly V = new THREE.Vector3();
  /** Automatic step-down, and whether to draw at all. The offline tools switch both off, because they render slowly on purpose. */ auto = true; skipDraw = false;

  constructor(canvas: HTMLCanvasElement, o: { quality: Quality; reducedMotion?: boolean }) { this.gl = makeGL(canvas, false); this.q = o.quality; this.op.reduced = !!o.reducedMotion; this.scene.background = new THREE.Color(0x050608); this.scene.fog = new THREE.Fog(0x050608, 13, 30); }

  async load(f: [number, number], onProgress?: (p: number) => void): Promise<void> {
    let done = 0; const step = <T>(p: Promise<T>): Promise<T> => p.then((x) => { onProgress?.(++done / 5); return x; });
    const S = await step(loadShared()), [A, refA] = await Promise.all([Promise.all(f.map((i) => step(loadFighter(rosterId(i))))), step(loadFighter(REFEREE))]); if (this.dead) return;
    this.arena ??= new Arena(this.gl, this.scene); this.strands ??= strandTexture(); for (const m of this.meshes) { this.scene.remove(m.group); m.dispose(); }
    this.anim = new MatchAnim([A[0].rig, A[1].rig], f, S.clips); this.anim.warm(30); this.meshes = A.map((a, i) => { const m = new FighterMesh(a, ROSTER[f[i]], i, S.detail, this.strands!, LEVELS[this.q].layers); this.scene.add(m.group); return m; });
    if (!this.refMesh) { this.ref = new RefAnim(refA.rig); this.refMesh = new FighterMesh(refA, null, 2, S.detail, this.strands, LEVELS[this.q].layers); this.scene.add(this.refMesh.group); }
    this.sweat.fill(0); this.setQuality(this.q); this.op.cut(); onProgress?.(1);
  }
  frame(view: { prev: MatchState; curr: MatchState; alpha: number }, events: SimEvent[], dt: number, local: 0 | 1): void {
    const an = this.anim, A = this.arena; if (!an || !A) return; const { prev, curr, alpha } = view; an.update(prev, curr, alpha, dt); this.onEvents(events, curr);
    let ground = 0;
    for (let i = 0; i < 2; i++) {
      const f = curr.fighters[i], a = an.f[i], g = a.g.d, s = this.sub[i], p = a.pose, id = p.rig.id, v = an.v[i]; let top = p.P[id.head][1] + 0.2; for (const n of ['upper', 'shinL', 'shinR', 'handL', 'handR']) top = Math.max(top, p.P[id[n]][1]);
      s.x = (v.x + p.P[id.upper][0]) / 2; s.z = (v.z + p.P[id.upper][2]) / 2; s.top = top; s.yaw = v.yaw; ground = Math.max(ground, 1 - Math.min(1, Math.max(0, (p.P[id.hips][1] - 0.45) / 0.3)));
      this.sweat[i] = Math.max(this.sweat[i], Math.min(1, 0.12 + (1 - f.stamina) * 0.5 + (1 - f.staminaMax) * 0.9 + (curr.round - 1) * 0.25 + f.body.wind * 0.2));
      const effort = f.action.kind === ActionKind.Strike ? 1 : f.mode === Mode.Grappling ? 0.55 : 0, pain = f.react.t < 26 ? Math.min(1, f.react.mag) : f.body.stun * 0.5;
      this.meshes[i].update(p, dt, f, { sweat: this.sweat[i], flush: Math.min(1, 0.15 + (1 - f.stamina) * 0.6 + f.body.wind * 0.4) }, { jaw: g[JAW], lids: f.mode === Mode.Unconscious ? 1 : g[LID], effort, pain });
    }
    this.ref!.update(prev, curr, alpha, dt, an.head, an.liftBy >= 0 ? an.lifted : null); A.stools(curr); this.refMesh!.update(this.ref!.solver.pose, dt, null, { sweat: 0.1, flush: 0.1 }, { jaw: 0, lids: 0, effort: 0, pain: 0 });
    this.excite = Math.max(0, this.excite - dt * 0.35); this.op.update(dt, this.sub, local, curr, ground);
    A.update(dt, this.op.cam.position, (this.sub[0].x + this.sub[1].x) / 2, (this.sub[0].z + this.sub[1].z) / 2, this.excite + (curr.phase === MatchPhase.Stopped ? 0.8 : 0));
    if (!this.skipDraw) this.gl.render(this.scene, this.op.cam); this.governor(dt);
  }
  private onEvents(ev: SimEvent[], s: MatchState): void {
    const A = this.arena!;
    for (const e of ev) {
      if (e.type === 'contact' && e.result !== HitResult.Miss) {
        if (e.result !== HitResult.Clean) continue; this.excite = Math.min(1, this.excite + 0.25 * e.power); this.op.shake(0.18 * e.power); const b = s.fighters[e.victim].body.bleed;
        if (e.region === Region.Head && (e.cut || b > 0.15)) A.blood(e.x, e.z, Math.min(1, b + (e.cut ? 0.35 : 0)) * Math.min(1, e.power), e.dx, e.dz, e.tick);
      } else if (e.type === 'fence') { const f = s.fighters[e.who]; A.hitFence(f.x, 1.05, f.z, e.power); }
      else if (e.type === 'slam') { this.op.shake(0.5 * e.power); this.excite = 1; } else if (e.type === 'knockdown' || e.type === 'finish') { this.excite = 1; this.op.shake(0.35); }
    }
  }
  /** Step the quality down when the machine cannot hold 60. Never back up by itself: that oscillates. */
  private governor(dt: number): void {
    if (!this.auto || dt <= 0 || dt > 0.5 || ++this.frames < 90) return; this.slow = this.slow * 0.98 + (dt > 1 / 48 ? 0.02 : 0); if (this.slow < 0.55) return;
    this.slow = 0; this.frames = 0; if (this.q !== 'low') this.setQuality(this.q === 'high' ? 'medium' : 'low'); else if (this.scale > 0.62) { this.scale *= 0.85; this.apply(); }
  }
  setCamera(m: CameraMode): void { this.op.set(m); }
  setQuality(q: Quality): void { this.q = q; const l = LEVELS[q]; this.arena?.setQuality(l.shadow, l.crowd, l.beams); for (const m of this.meshes) m.setLayers(l.layers); this.apply(); }
  private apply(): void { this.gl.setPixelRatio(Math.min(this.dpr, LEVELS[this.q].dpr) * this.scale); this.gl.setSize(this.w, this.h, false); this.op.cam.aspect = this.w / Math.max(1, this.h); }
  resize(w: number, h: number, dpr: number): void { this.w = w; this.h = h; this.dpr = dpr; this.apply(); }
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean } { const v = this.V.set(x, y, z).project(this.op.cam); return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h, visible: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 }; }
  get cameraYaw(): number { return this.op.yaw; }
  /** For the offline tools. */
  get debug(): { gl: THREE.WebGLRenderer; op: Operator; anim: MatchAnim | null; scene: THREE.Scene } { return { gl: this.gl, op: this.op, anim: this.anim, scene: this.scene }; }
  dispose(): void { this.dead = true; for (const m of this.meshes) m.dispose(); this.refMesh?.dispose(); this.arena?.dispose(); this.strands?.dispose(); this.gl.dispose(); this.gl.forceContextLoss(); }
}
export const createRenderer = (canvas: HTMLCanvasElement, opts: { quality: Quality; reducedMotion?: boolean }): MatchRenderer => new Renderer(canvas, opts);
