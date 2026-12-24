/** For the offline tools: one or two fighters breathing in studio light on a transparent background. The game itself shows everybody in the cage. */
import * as THREE from 'three';
import { ROSTER } from '../../data/roster';
import type { Quality } from '../../shared/renderer';
import type { FighterState } from '../../shared/state';
import { createFighterState } from '../../sim/combat';
import { FighterAnim, newView } from '../anim/fighter';
import { Face } from '../anim/face';
import { v3, vset } from '../core/q';
import { environment } from './arena';
import { loadMan, loadShared } from './assets';
import { dressed } from './dress';
import { FighterMesh, strandTexture } from './fighterMesh';
import { LEVELS, makeGL } from './renderer';

/** Metres: each stands `stand` either side of the middle, and the picture is `headroom` times the taller one high. */
const PREVIEW_STAGE = { stand: 0.62, headroom: 1.12, shortest: 1.8 } as const;
interface Slot { mesh: FighterMesh; anim: FighterAnim; face: Face; state: FighterState; roster: number; id: string; t: number }
class Preview {
  private readonly gl: THREE.WebGLRenderer; private readonly scene = new THREE.Scene(); private readonly cam = new THREE.PerspectiveCamera(24, 1, 0.1, 30); private readonly env: THREE.Texture; private readonly strands = strandTexture();
  private readonly slots: (Slot | null)[] = [null, null]; private readonly want: (number | null)[] = [null, null]; private readonly v = newView(); private readonly look = v3(); private dead = false;
  constructor(canvas: HTMLCanvasElement, private readonly o: { quality: Quality }) {
    const lite = o.quality === 'lite', r = (this.gl = makeGL(canvas, true, lite)); r.setClearColor(0, 0); this.env = lite ? new THREE.Texture() : environment(r, true); if (lite) this.scene.add(new THREE.HemisphereLight(0xf2f4f8, 0xb9b2a8, 2.2)); else { this.scene.environment = this.env; this.scene.environmentIntensity = 0.5; }
    const k = new THREE.DirectionalLight(0xfff2e2, 3.4), c = k.shadow.camera; k.position.set(-3, 4.6, 2.2); k.castShadow = !lite; k.shadow.mapSize.set(2048, 2048); c.left = -1.6; c.right = 1.6; c.top = 1.6; c.bottom = -1.6; c.near = 1; c.far = 10; k.shadow.bias = -0.0004; k.shadow.normalBias = 0.012; k.shadow.radius = 4; k.target.position.set(0, 1, 0);
    const rim = new THREE.DirectionalLight(0xdbe7ff, 2.2); rim.position.set(3, 3, -3.4); this.scene.add(k, k.target, rim);
  }
  async show(slot: 0 | 1, i: number | null): Promise<void> {
    this.want[slot] = i; const drop = (): void => { const s = this.slots[slot]; if (s) { this.scene.remove(s.mesh.group); s.mesh.dispose(); this.slots[slot] = null; } };
    if (i === null) { drop(); return; } if (this.slots[slot]?.roster === i && this.slots[slot]?.id === ROSTER[i].id) return; // a number of one's own can stand for another man by now
    const [S, got] = await Promise.all([loadShared(), loadMan(i)]); if (this.dead || this.want[slot] !== i) return; const a = await dressed(this.gl, got); if (this.dead || this.want[slot] !== i) { a.release?.(); return; } drop();
    const mesh = new FighterMesh(a, ROSTER[i], slot, S.detail, this.strands, LEVELS[this.o.quality].layers), state = createFighterState(i, 0); state.x = state.z = 0; this.scene.add(mesh.group); this.slots[slot] = { mesh, anim: new FighterAnim(a.rig, i, S.clips), face: new Face(i + 4), state, roster: i, id: ROSTER[i].id, t: 0 };
  }
  frame(dt: number): void {
    // Whoever is still loading has his place and his height already, or the first man would stand in the middle and jump aside when the second arrives.
    const n = this.want.filter((w) => w !== null).length, v = this.v; let tall: number = PREVIEW_STAGE.shortest; for (const w of this.want) if (w !== null && ROSTER[w]) tall = Math.max(tall, ROSTER[w].physique.heightM);
    for (let i = 0; i < 2; i++) {
      const s = this.slots[i]; if (!s) continue; s.t += dt; const f = s.state, k = s.anim.rig.k; f.breath = (s.t * 0.27) % 1;
      v.s = f; v.x = f.x = n === 2 ? (i ? PREVIEW_STAGE.stand : -PREVIEW_STAGE.stand) : 0; v.z = 0; v.yaw = f.yaw = n === 2 ? (i ? -0.35 : 0.35) : 0.18 * Math.sin(s.t * 0.25); v.tick = s.t * 60; v.breath = f.breath; v.reactT = 9999; tall = Math.max(tall, s.anim.rig.height);
      s.anim.frame(v, dt, undefined, vset(this.look, v.x + Math.sin(v.yaw) * 2, 1.65 * k, Math.cos(v.yaw) * 2 + 0.5), false); s.face.update(s.anim.pose, null, i, dt, this.look, 9999); s.mesh.update(s.anim.pose, dt, f, { sweat: 0.12, flush: 0.12 }, s.face);
    }
    const tan = Math.tan((this.cam.fov * Math.PI) / 360), d = Math.max((tall * PREVIEW_STAGE.headroom) / (2 * tan), (n === 2 ? 2.5 : 1.35) / (2 * tan * this.cam.aspect)); this.cam.position.set(0, tall * 0.56, d); this.cam.lookAt(0, tall * 0.5, 0); this.gl.render(this.scene, this.cam);
  }
  resize(w: number, h: number, dpr: number): void { this.gl.setPixelRatio(Math.min(dpr, LEVELS[this.o.quality].dpr)); this.gl.setSize(w, h, false); this.cam.aspect = w / Math.max(1, h); this.cam.updateProjectionMatrix(); }
  /** For the offline tools. */
  get debug(): { cam: THREE.PerspectiveCamera; scene: THREE.Scene; gl: THREE.WebGLRenderer; slots: (Slot | null)[] } { return { cam: this.cam, scene: this.scene, gl: this.gl, slots: this.slots }; }
  dispose(): void { this.dead = true; for (const s of this.slots) s?.mesh.dispose(); this.env.dispose(); this.strands.dispose(); this.gl.dispose(); this.gl.forceContextLoss(); }
}
export const createPreview = (canvas: HTMLCanvasElement, opts: { quality: Quality }): Preview => new Preview(canvas, opts);
