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
import type { PeopleLight } from '../people/light';

/** Only what is on this layer, lights included, gets into a portrait. */
const LAYER = 5;
const TURN: Record<PortraitKind, number> = { face: 0.16, body: 0 };
/** Joints of the front view, for whoever wants to colour parts of it: x and y in shares of the picture, from its top left. */
export type Joints = Record<string, [number, number]>;
const NAMES = ['head', 'neck', 'upper', 'spine3', 'hips', 'uarmL', 'farmL', 'handL', 'uarmR', 'farmR', 'handR', 'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR'];

export class Photographer {
  private readonly cam = new THREE.PerspectiveCamera(20, 1, 0.2, 20); private readonly calm = new Face(9); private readonly poses = new Map<FighterMesh, Pose>(); private readonly v = new THREE.Vector3(); private readonly ground = new THREE.Color();
  private readonly queue: { who: 0 | 1; kind: PortraitKind; into: HTMLCanvasElement; done?: (j: Joints) => void }[] = [];
  constructor(private readonly gl: THREE.WebGLRenderer, private readonly scene: THREE.Scene, private readonly light: PeopleLight) { this.cam.layers.set(LAYER); }
  /**
   * How far anything of this body is drawn outside the box around its joints, in metres, seen from the front and from the side.
   * Measured on what the graphics card made of it, so it catches whatever goes wrong with a body: bones, skin, swelling, cloth,
   * a mesh and a skeleton that do not belong together. About 0.25 for a man. For tests.
   */
  overhang(m: FighterMesh, p: Pose): number {
    const N = 160, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const q of p.P) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } if (!lo.concat(hi).every(Number.isFinite)) return Infinity;
    const g = this.gl, rt = new THREE.WebGLRenderTarget(N, N), px = new Uint8Array(N * N * 4), mid = lo.map((v, k) => (v + hi[k]) / 2), half = Math.max(...hi.map((v, k) => v - lo[k])) / 2 + 1.5, cam = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 40), bg = this.scene.background, auto = g.shadowMap.autoUpdate, was = g.getClearColor(this.ground).clone(), wasA = g.getClearAlpha(); let most = 0;
    cam.layers.set(LAYER); m.group.traverse((o) => o.layers.enable(LAYER)); this.scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(LAYER); }); this.scene.background = null; g.shadowMap.autoUpdate = false; g.setClearColor(0, 0);
    for (const side of [false, true]) {
      cam.position.set(mid[0] + (side ? 15 : 0), mid[1], mid[2] + (side ? 0 : 15)); cam.lookAt(mid[0], mid[1], mid[2]); cam.updateMatrixWorld(); g.setRenderTarget(rt); g.clear(); g.render(this.scene, cam); g.readRenderTargetPixels(rt, 0, 0, N, N, px);
      let l = N, r = -1, b = N, t = -1; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (px[(y * N + x) * 4 + 3] > 40) { l = Math.min(l, x); r = Math.max(r, x); b = Math.min(b, y); t = Math.max(t, y); } if (r < 0) { most = Infinity; break; } // nothing drawn at all is no better
      const k = side ? 2 : 0, at = (i: number): number => (i / N) * 2 * half - half, w = (hi[k] - lo[k]) / 2, h = (hi[1] - lo[1]) / 2; most = Math.max(most, -at(l) - w, at(r + 1) - w, -at(b) - h, at(t + 1) - h);
    }
    g.setRenderTarget(null); g.setClearColor(was, wasA); g.shadowMap.autoUpdate = auto; this.scene.background = bg; m.group.traverse((o) => o.layers.disable(LAYER)); rt.dispose(); return most;
  }
  /** Whoever is waiting already keeps his turn: a face changes faster than a slow machine draws, and sent to the back every time the second man would never be reached. */
  ask(who: 0 | 1, kind: PortraitKind, into: HTMLCanvasElement, done?: (j: Joints) => void): void { const job = { who, kind, into, done }, i = this.queue.findIndex((q) => q.into === into); if (i >= 0) this.queue[i] = job; else this.queue.push(job); }
  clear(): void { this.queue.length = 0; this.poses.clear(); }

  /** Stands him at the origin facing `yaw`, arms a little away from his sides. */
  private stand(m: FighterMesh, yaw: number): Pose {
    const R = m.a.rig; let p = this.poses.get(m); if (!p) this.poses.set(m, (p = new Pose(R))); const root = q4(), tmp = q4(); qaxis(root, 0, 1, 0, yaw); const turned: (Quat | null)[] = new Array<Quat | null>(R.n).fill(null);
    for (const [n, a] of [['uarmL', -0.3], ['uarmR', 0.3]] as const) qaxis((turned[R.id[n]] = q4()), 0, 0, 1, a);
    // parents come before children, so a turn is handed down the arm on the way
    for (let i = 0; i < R.n; i++) { const up = R.parent[i]; turned[i] ??= up >= 0 ? turned[up] : null; if (turned[i]) qmul(p.W[i], root, qmul(tmp, turned[i]!, q4())); else p.W[i].set(root); if (up < 0) { vset(p.P[i], R.rest[i * 3], R.rest[i * 3 + 1], R.rest[i * 3 + 2]); qrot(p.P[i], root, p.P[i]); } else p.fk(i); }
    return p;
  }
  private readonly filled = new WeakSet<HTMLCanvasElement>();
  /**
   * One picture a frame, except for places that have shown nothing yet: those are all filled at once, or on a slow computer the last of the four stays empty for the first ten seconds.
   * Call before the frame's own poses are set: this leaves the man in the wrong one. `well` is asked after each one: a driver that
   * stops at the copy has to be caught there, or the next man's body gets the blame.
   */
  take(meshes: readonly FighterMesh[], fighters: readonly FighterState[], look: THREE.Camera, key: THREE.SpotLight, well: () => boolean = () => true): void {
    for (let n = 0; n < 4; n++) { let job = this.queue.shift(); while (job && job.into.isConnected === false) job = this.queue.shift(); /* its screen has gone */ if (!job) return; this.shoot(job, meshes, fighters, look, key); this.filled.add(job.into); if (!well()) return; const next = this.queue[0]; if (!next || this.filled.has(next.into)) return; }
  }
  private shoot(job: Photographer['queue'][number], meshes: readonly FighterMesh[], fighters: readonly FighterState[], look: THREE.Camera, key: THREE.SpotLight): void {
    const m = meshes[job.who], W = job.into.width, H = job.into.height, cv = this.gl.domElement, ctx = job.into.getContext('2d', { willReadFrequently: job.kind === 'body' }); if (!m || !ctx) return;
    const across = job.kind === 'body' ? 2 : 1, w = Math.min(cv.width, W * across), h = Math.min(cv.height, H); if (W < 2 || H < 2) return;
    // The lamps in front of him follow the broadcast camera, so he faces it, wherever it is.
    this.v.set(0, 0, 1).applyQuaternion(look.quaternion); const toward = Math.atan2(this.v.x, this.v.z), f = fighters[job.who], C = this.calm, side = job.who ? -1 : 1; C.lidL = 0.95 * f.swelling[Spot.LeftEye]; C.lidR = 0.95 * f.swelling[Spot.RightEye]; C.brow = 0.12; C.lips = C.pain = C.raise = C.blow = C.jaw = 0;
    const p = this.stand(m, toward + TURN[job.kind] * side), id = m.a.rig.id, k = m.a.rig.k, cam = this.cam; m.update(p, 0, null, { sweat: 0.2, flush: 0.2 }, C);
    m.group.traverse((o) => o.layers.enable(LAYER)); this.scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(LAYER); });
    const head = p.P[id.head], cy = job.kind === 'face' ? head[1] + 0.052 * k : 0.905 * k, tall = job.kind === 'face' ? 0.335 * k : 1.99 * k, d = tall / (2 * Math.tan((cam.fov * Math.PI) / 360)), hx = job.kind === 'face' ? head[0] : 0, hz = job.kind === 'face' ? head[2] : 0;
    cam.aspect = W / H; cam.position.set(hx + Math.sin(toward) * d, cy, hz + Math.cos(toward) * d); cam.lookAt(hx, cy, hz); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    { const L = this.light, was = L.middle.clone(), far = L.reach; L.middle.set(p.P[id.hips][0], 0.95 * k, p.P[id.hips][2]); L.reach = 2.2; L.cage = false; L.follow(cam, false); L.middle.copy(was); L.reach = far; } // his lamps, without shadows: those are drawn for the picture of the fight
    const g = this.gl, r = g.getPixelRatio(), bg = this.scene.background, fog = this.scene.fog, shade = key.shadow.intensity, auto = g.shadowMap.autoUpdate; this.scene.background = null; g.shadowMap.autoUpdate = false; key.shadow.intensity = 0; g.setScissorTest(true); const was = g.getClearColor(this.ground).clone(), wasA = g.getClearAlpha();
    if (fog instanceof THREE.Fog) { fog.near += 100; fog.far += 100; }
    for (let i = 0; i < across; i++) {
      // The body is wanted cut out: on black and on white, and what differs between the two is not him.
      const x = (i * w) / across / r; g.setViewport(x, 0, w / across / r, h / r); g.setScissor(x, 0, w / across / r, h / r); g.setClearColor(job.kind === 'face' ? 0x1b2738 : i ? 0xffffff : 0x000000, 1); g.render(this.scene, cam);
    }
    if (fog instanceof THREE.Fog) { fog.near -= 100; fog.far -= 100; }
    g.setClearColor(was, wasA); g.setScissorTest(false); const size = g.getSize(new THREE.Vector2()); g.setViewport(0, 0, size.x, size.y); g.shadowMap.autoUpdate = auto; key.shadow.intensity = shade; this.light.cage = true; this.scene.background = bg;
    m.group.traverse((o) => o.layers.disable(LAYER));
    if (across === 1) ctx.drawImage(cv, 0, cv.height - h, w, h, 0, 0, W, H);
    else {
      const half = w / 2, read = (sx: number): Uint8ClampedArray => { ctx.drawImage(cv, sx, cv.height - h, half, h, 0, 0, W, H); return ctx.getImageData(0, 0, W, H).data; }, dark = read(0), light = read(half), out = ctx.createImageData(W, H), o = out.data;
      for (let i = 0; i < o.length; i += 4) { const a = 1 - Math.max(0, Math.min(1, (light[i] - dark[i] + light[i + 1] - dark[i + 1] + light[i + 2] - dark[i + 2]) / 765)); o[i + 3] = Math.round(a * 255); for (let c = 0; c < 3; c++) o[i + c] = a > 0.02 ? Math.min(255, dark[i + c] / a) : 0; } ctx.putImageData(out, 0, 0);
    }
    const J: Joints = {}; for (const n of NAMES) { const q = p.P[id[n]]; if (!q) continue; this.v.set(q[0], q[1], q[2]).project(cam); J[n] = [this.v.x * 0.5 + 0.5, 0.5 - this.v.y * 0.5]; } job.done?.(J);
  }
}
