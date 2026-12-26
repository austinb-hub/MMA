/**
 * The place and its light. Puts together the cage (cage.ts), what the night leaves on the canvas (stains.ts), the hall
 * (hall.ts), the corner teams (corners.ts) and the lamps, and keeps them in step with the fight.
 *
 * Light: the key comes from the ring of lamps straight above the cage and is the one that throws a real shadow; it never
 * moves with the camera. The other lamps of the ring matter to a man only by which side of him they are on as the lens
 * sees him, so four lights without shadows stand for them: one from the front and to the side, a weak one opposite, and
 * two from behind that draw the outline. They turn with the camera, which is why nobody goes flat or black when the pair
 * turns. The canvas is large, pale and close, and its bounce is what fills eyes and undersides.
 */
import * as THREE from 'three';
import type { Pose } from '../anim/solver';
import { isLite, surface } from './lite';
import type { MatchState } from '../../shared/state';
import type { Night } from '../../sim/night';
import type { CapsuleSet } from '../anim/solver';
import type { Bill } from './boards';
import { Cage } from './cage';
import { Corners } from './corners';
import { Drops } from './drops';
import { Lens } from './grade';
import { Hall } from './hall';
import { Pile, linear } from './kit3';
import type { Prints } from './mat';
import type { People } from './people';
import { Shade, Stains, WHEN } from './stains';
import { CASTS } from '../people/cast';

export { FENCE_H } from './cage';
export { FLOOR_DROP } from './hall';
export interface ArenaLevel { shadow: number; stains: number; crowd: number; hall: number; taps: number; lamps: boolean; beams: boolean }

export class Arena {
  readonly group = new THREE.Group(); readonly key: THREE.SpotLight; readonly env: THREE.Texture; readonly hall: Hall; readonly cage: Cage; readonly drops = new Drops(); readonly lens = new Lens();
  private stains: Stains; private readonly shade = new Shade(); readonly corners: Corners; private readonly rig: THREE.Mesh; private readonly lamps: THREE.Mesh; private readonly beams: THREE.Mesh; private readonly junk: { dispose(): void }[] = [];
  private readonly front = new THREE.DirectionalLight(0xffeedb, 1.22); private readonly fill = new THREE.DirectionalLight(0xc4d4ff, 0.20); private readonly rimL = new THREE.DirectionalLight(0xc2d2f6, 4.3); private readonly rimR = new THREE.DirectionalLight(0xffe6cc, 2.9); private readonly sky = new THREE.HemisphereLight(0xaebbd6, 0x8f8578, 0.34); private beamsOn = true;

  constructor(private readonly gl: THREE.WebGLRenderer, private readonly scene: THREE.Scene, people: People, prints: Prints) {
    const G = this.group, keep = <T extends { dispose(): void }>(x: T): T => { this.junk.push(x); return x; }; this.stains = new Stains(isLite() ? 512 : 2048); this.cage = new Cage(this.stains, this.shade, prints); this.hall = new Hall(gl, people); this.corners = new Corners(); G.add(this.cage.group, this.corners.group, this.drops.mesh, this.hall.backdrop, this.lens.mesh);
    // ---- the rig over the cage: two rings of truss, fixtures with their yokes, chains
    const P = new Pile(), steel = linear(0x34363d), black = linear(0x0d0e11), L = new Pile(); for (const [r, y] of [[4.6, 7.0], [2.1, 7.6]]) for (let k = 0; k < 8; k++) { const a = (k * Math.PI) / 4, w = 2 * r * Math.tan(Math.PI / 8); for (const [dy, dr] of [[0, 0], [0.36, 0], [0.18, 0.3]]) P.box(Math.sin(a) * (r + dr), y + dy, Math.cos(a) * (r + dr), w, 0.05, 0.05, steel, a); for (let j = 0; j < 7; j++) { const e = (j / 6 - 0.5) * w; P.box(Math.sin(a) * r + Math.cos(a) * e, y + 0.18, Math.cos(a) * r - Math.sin(a) * e, 0.03, 0.38, 0.03, steel, a); } const b = a + Math.PI / 8; P.box((Math.sin(b) * r) / Math.cos(Math.PI / 8), y + 4, (Math.cos(b) * r) / Math.cos(Math.PI / 8), 0.03, 7.6, 0.03, steel); }
    for (let k = 0; k < 24; k++) { const a = ((k + 0.5) / 24) * 6.2832, r = k % 3 === 1 ? 2.2 : 4.55, y = r > 3 ? 6.82 : 7.42, tilt = r > 3 ? 0.45 : 0.15, M = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(tilt)).setPosition(Math.sin(a) * r, y, Math.cos(a) * r); P.add(new THREE.CylinderGeometry(0.13, 0.19, 0.34, 10, 1, true), M, black); L.add(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 12), M.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.15, 0)), linear(0xffffff)); }
    this.rig = new THREE.Mesh(keep(P.build()), keep(surface({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, forceSinglePass: true }))); this.lamps = new THREE.Mesh(keep(L.build()), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.8, 8.2) }))); G.add(this.rig, this.lamps);
    const bg = new Pile(); for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283 + 0.2, g = new THREE.CylinderGeometry(0.16, 1.5, 6.6, 14, 1, true); g.translate(0, -3.3, 0); g.rotateX(-0.42); g.rotateY(a); bg.add(g, new THREE.Matrix4().makeTranslation(Math.sin(a) * 4.5, 6.8, Math.cos(a) * 4.5), linear(0xffffff)); }
    this.beams = new THREE.Mesh(keep(bg.build()), keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, vertexShader: 'varying vec3 vN, vV; varying float vY; void main(){ vec4 m = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -m.xyz; vY = position.y; gl_Position = projectionMatrix * m; }', fragmentShader: 'varying vec3 vN, vV; varying float vY; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(1., .96, .88) * pow(f, 3.) * smoothstep(.6, 6.8, vY) * .020, 1.); }' }))); this.beams.renderOrder = 8; G.add(this.beams); this.rig.name = 'rig'; this.lamps.name = 'rig-lamps'; this.beams.name = 'rig-beams'; this.drops.mesh.name = 'drops'; this.lens.mesh.name = 'lens'; for (const o of [this.rig, this.lamps, this.beams]) o.frustumCulled = false;
    // ---- light
    const key = (this.key = new THREE.SpotLight(0xfff3e4, 485, 0, 0.66, 0.9, 2)); key.position.set(-1.1, 8.7, -0.8); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 5; key.shadow.camera.far = 10.5; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.018; key.shadow.radius = 3.4; key.shadow.intensity = 0.82; key.shadow.camera.layers.enable(CASTS);
    G.add(key, key.target, this.sky); for (const l of [this.front, this.fill, this.rimL, this.rimR]) G.add(l, l.target); if (isLite()) { this.env = keep(new THREE.Texture()); this.front.visible = this.fill.visible = this.rimR.visible = false; key.castShadow = false; this.sky.intensity = 2.1; this.rimL.intensity = 1.3; } else { this.env = keep(environment(gl)); scene.environment = this.env; scene.environmentIntensity = 0.34; } scene.add(G);
  }
  bill(b: Bill): void { this.hall.bill(b); this.drops.clear(); }
  /** Everything that is sometimes hidden, shown for the pre-warm; `false` puts it away again. */
  warm(on: boolean): void { this.corners.warm(on); this.drops.warm(on); this.rig.visible = this.lamps.visible = true; if (on) { this.stains.warm(this.gl); this.cage.update(0, this.key.position, false); } }
  private aim(l: THREE.DirectionalLight, x: number, z: number, yaw: number, up: number): void { l.position.set(x + Math.sin(yaw) * Math.cos(up) * 8, 1 + Math.sin(up) * 8, z + Math.cos(yaw) * Math.cos(up) * 8); l.target.position.set(x, 1, z); }
  /** `open`: the camera stands somewhere in the hall and wants to see all of it. */
  update(dt: number, s: MatchState, tick: number, cam: THREE.PerspectiveCamera, x: number, z: number, night: Night, open: boolean, dim: number, heads: readonly ArrayLike<number>[], men: readonly [Pose, Pose]): void {
    const c = cam.position, look = Math.atan2(c.x - x, c.z - z); this.key.target.position.set(x * 0.7, 0, z * 0.7);
    this.aim(this.front, x, z, look + 0.98, 0.72); this.aim(this.fill, x, z, look - 0.95, 0.22); this.aim(this.rimL, x, z, look + Math.PI - 0.72, 0.62); this.aim(this.rimR, x, z, look + Math.PI + 0.85, 0.75);
    this.cage.update(dt, c, open); this.corners.update(s, tick, dt, heads, men); this.hall.update(dt, s, tick, night); this.stains.update(this.gl, night, tick); this.cage.floorUniforms.uNow.value = tick / WHEN; this.lens.update(tick, cam.aspect, dim);
    // the rig is over the picture nearly always: do not draw what nobody can see
    const top = Math.asin(Math.max(-1, Math.min(1, new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion).y))) + (cam.fov * Math.PI) / 360, seen = c.y > 6 || Math.tan(top) * (Math.hypot(c.x, c.z) + 5) + c.y > 6.6; this.rig.visible = this.lamps.visible = seen; this.beams.visible = this.beamsOn && (seen || Math.tan(top) * 9 + c.y > 2.5);
  }
  /** What has to be drawn into maps before the picture itself. */
  before(cam: THREE.PerspectiveCamera, bodies: readonly CapsuleSet[], x: number, z: number, open: boolean): void { this.shade.update(this.gl, bodies, x, z); this.hall.render(this.gl, cam, open); }
  setBlood(v: number): void { this.cage.floorUniforms.uBlood.value = v; this.drops.amount = v; }
  setQuality(l: ArenaLevel): void {
    const s = this.key.shadow; if (l.shadow && s.mapSize.x !== l.shadow) { s.mapSize.set(l.shadow, l.shadow); s.map?.dispose(); s.map = null; } this.beamsOn = l.beams; this.shade.lamps = l.lamps; this.hall.setQuality(l.crowd, l.hall, l.taps);
    if (this.stains.target.width !== l.stains) { this.stains.dispose(); this.stains = new Stains(l.stains); this.cage.floorUniforms.uStain.value = this.stains.map; }
  }
  dispose(): void { for (const d of [...this.junk, this.stains, this.shade, this.cage, this.hall, this.corners, this.drops, this.lens]) d.dispose(); this.key.dispose(); }
}
/** Image-based light: black hall, ring of overhead softboxes, warm bounce off the canvas. `studio` = the select screen. */
export function environment(r: THREE.WebGLRenderer, studio = false): THREE.Texture {
  const s = new THREE.Scene(), box = (w: number, h: number, x: number, y: number, z: number, c: number, i: number): void => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.background = new THREE.Color(studio ? 0x9a9b9e : 0x10131b); if (studio) { box(6, 4, 0, 7, 3, 0xffffff, 6); box(3, 6, -7, 2, 2, 0xfff3e2, 3.5); box(2, 6, 7, 2, -3, 0xdde8ff, 4); } else for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.283; box(1.6, 1.0, Math.sin(a) * 5, 6.4, Math.cos(a) * 5, k % 2 ? 0xfff4e6 : 0xe6eeff, 14); }
  box(14, 14, 0, -2.4, 0, studio ? 0xd0cec8 : 0xa79f93, studio ? 0.9 : 0.62);
  const g = new THREE.PMREMGenerator(r), t = g.fromScene(s, 0.03, 0.1, 100, { size: studio ? 64 : 256 }).texture; g.dispose(); s.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); return t;
}
