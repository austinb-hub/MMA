/**
 * Pictures of the fighters for the graphics: his face as it looks now, and his whole body once. Taken with the man who is
 * already in the scene, so they cost no memory and show the very damage the fight shows: before a frame is drawn he is
 * stood up straight in front of a second lens, drawn into a corner of the same canvas, copied out, and the real picture
 * goes on top. A few draw calls, only when the graphics ask.
 */
import * as THREE from 'three';
import type { FighterState } from '../../shared/state';
import { Spot } from '../../shared/ids';
import type { PortraitKind } from '../../shared/renderer';
import { Face } from '../anim/face';
import { Pose } from '../anim/solver';
import { type Quat, q4, qaxis, qmul, qrot, vset } from '../core/q';
import type { FighterMesh } from './fighterMesh';

/** Only what is on this layer, lights included, gets into a portrait. */
const LAYER = 5;
const TURN: Record<PortraitKind, number> = { face: 0.16, body: 0 };
/** Joints of the front view, for whoever wants to colour parts of it: x and y in shares of the picture, from its top left. */
export type Joints = Record<string, [number, number]>;
const NAMES = ['head', 'neck', 'upper', 'spine3', 'hips', 'uarmL', 'farmL', 'handL', 'uarmR', 'farmR', 'handR', 'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR'];

export class Photographer {
  private readonly cam = new THREE.PerspectiveCamera(20, 1, 0.2, 20); private readonly calm = new Face(9); private readonly poses = new Map<FighterMesh, Pose>(); private readonly v = new THREE.Vector3(); private readonly ground = new THREE.Color();
  private readonly queue: { who: 0 | 1; kind: PortraitKind; into: HTMLCanvasElement; done?: (j: Joints) => void }[] = [];
  constructor(private readonly gl: THREE.WebGLRenderer, private readonly scene: THREE.Scene) { this.cam.layers.set(LAYER); }
  ask(who: 0 | 1, kind: PortraitKind, into: HTMLCanvasElement, done?: (j: Joints) => void): void { const i = this.queue.findIndex((q) => q.into === into); if (i >= 0) this.queue.splice(i, 1); this.queue.push({ who, kind, into, done }); }
  clear(): void { this.queue.length = 0; this.poses.clear(); }

  /** Stands him at the origin facing `yaw`, arms a little away from his sides. */
  private stand(m: FighterMesh, yaw: number): Pose {
    const R = m.a.rig; let p = this.poses.get(m); if (!p) this.poses.set(m, (p = new Pose(R))); const root = q4(), tmp = q4(); qaxis(root, 0, 1, 0, yaw); const turned: (Quat | null)[] = new Array<Quat | null>(R.n).fill(null);
    for (const [n, a] of [['uarmL', -0.3], ['uarmR', 0.3]] as const) qaxis((turned[R.id[n]] = q4()), 0, 0, 1, a);
    // parents come before children, so a turn is handed down the arm on the way
    for (let i = 0; i < R.n; i++) { const up = R.parent[i]; turned[i] ??= up >= 0 ? turned[up] : null; if (turned[i]) qmul(p.W[i], root, qmul(tmp, turned[i]!, q4())); else p.W[i].set(root); if (up < 0) { vset(p.P[i], R.rest[i * 3], R.rest[i * 3 + 1], R.rest[i * 3 + 2]); qrot(p.P[i], root, p.P[i]); } else p.fk(i); }
    return p;
  }
  /** One picture a frame at most. Call before the frame's own poses are set: this leaves the man in the wrong one. */
  take(meshes: readonly FighterMesh[], fighters: readonly FighterState[], look: THREE.Camera, key: THREE.SpotLight): void {
    const job = this.queue.shift(); if (!job) return; const m = meshes[job.who], W = job.into.width, H = job.into.height, cv = this.gl.domElement, ctx = job.into.getContext('2d', { willReadFrequently: job.kind === 'body' }); if (!m || !ctx) return;
    const across = job.kind === 'body' ? 2 : 1, w = Math.min(cv.width, W * across), h = Math.min(cv.height, H); if (W < 2 || H < 2) return;
    // The lamps in front of him follow the broadcast camera, so he faces it, wherever it is.
    this.v.set(0, 0, 1).applyQuaternion(look.quaternion); const toward = Math.atan2(this.v.x, this.v.z), f = fighters[job.who], C = this.calm, side = job.who ? -1 : 1; C.lidL = 0.95 * f.swelling[Spot.LeftEye]; C.lidR = 0.95 * f.swelling[Spot.RightEye]; C.brow = 0.12; C.lips = C.pain = C.raise = C.blow = C.jaw = 0;
    const p = this.stand(m, toward + TURN[job.kind] * side), id = m.a.rig.id, k = m.a.rig.k, cam = this.cam; m.update(p, 0, null, { sweat: 0.2, flush: 0.2 }, C);
    m.group.traverse((o) => o.layers.enable(LAYER)); this.scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(LAYER); });
    const head = p.P[id.head], cy = job.kind === 'face' ? head[1] + 0.052 * k : 0.905 * k, tall = job.kind === 'face' ? 0.335 * k : 1.99 * k, d = tall / (2 * Math.tan((cam.fov * Math.PI) / 360)), hx = job.kind === 'face' ? head[0] : 0, hz = job.kind === 'face' ? head[2] : 0;
    cam.aspect = W / H; cam.position.set(hx + Math.sin(toward) * d, cy, hz + Math.cos(toward) * d); cam.lookAt(hx, cy, hz); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const g = this.gl, r = g.getPixelRatio(), bg = this.scene.background, fog = this.scene.fog, shade = key.shadow.intensity, auto = g.shadowMap.autoUpdate; this.scene.background = null; g.shadowMap.autoUpdate = false; key.shadow.intensity = 0; g.setScissorTest(true); const was = g.getClearColor(this.ground).clone(), wasA = g.getClearAlpha();
    if (fog instanceof THREE.Fog) { fog.near += 100; fog.far += 100; }
    for (let i = 0; i < across; i++) {
      // The body is wanted cut out: on black and on white, and what differs between the two is not him.
      const x = (i * w) / across / r; g.setViewport(x, 0, w / across / r, h / r); g.setScissor(x, 0, w / across / r, h / r); g.setClearColor(job.kind === 'face' ? 0x1b2738 : i ? 0xffffff : 0x000000, 1); g.render(this.scene, cam);
    }
    if (fog instanceof THREE.Fog) { fog.near -= 100; fog.far -= 100; }
    g.setClearColor(was, wasA); g.setScissorTest(false); const size = g.getSize(new THREE.Vector2()); g.setViewport(0, 0, size.x, size.y); g.shadowMap.autoUpdate = auto; key.shadow.intensity = shade; this.scene.background = bg;
    m.group.traverse((o) => o.layers.disable(LAYER));
    if (across === 1) ctx.drawImage(cv, 0, cv.height - h, w, h, 0, 0, W, H);
    else {
      const half = w / 2, read = (sx: number): Uint8ClampedArray => { ctx.drawImage(cv, sx, cv.height - h, half, h, 0, 0, W, H); return ctx.getImageData(0, 0, W, H).data; }, dark = read(0), light = read(half), out = ctx.createImageData(W, H), o = out.data;
      for (let i = 0; i < o.length; i += 4) { const a = 1 - Math.max(0, Math.min(1, (light[i] - dark[i] + light[i + 1] - dark[i + 1] + light[i + 2] - dark[i + 2]) / 765)); o[i + 3] = Math.round(a * 255); for (let c = 0; c < 3; c++) o[i + c] = a > 0.02 ? Math.min(255, dark[i + c] / a) : 0; } ctx.putImageData(out, 0, 0);
    }
    const J: Joints = {}; for (const n of NAMES) { const q = p.P[id[n]]; if (!q) continue; this.v.set(q[0], q[1], q[2]).project(cam); J[n] = [this.v.x * 0.5 + 0.5, 0.5 - this.v.y * 0.5]; } job.done?.(J);
  }
}
