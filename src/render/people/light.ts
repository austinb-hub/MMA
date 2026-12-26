/**
 * The light the people are made for: `Lamps` of the package. Two lamps that hang round whoever is looked at and go with the camera, a warm one in front and a cool one behind.
 * Position, colour and strength are read from the package. What is ours is the way there: the lamps are plain numbers and not lights of the scene, so the arena neither pays for them nor sees
 * them, and their shadows are drawn here, of people only.
 */
import * as THREE from 'three';
import type { FighterMesh } from './mesh';

/** What each of his shaders needs. All lamp numbers are as the camera sees them. */
export const LAMP_PARS = /* glsl */`uniform vec3 uLampAt[2]; uniform vec3 uLampHue[2]; uniform mat4 uLampM[2]; uniform highp sampler2DShadow uLampS0, uLampS1; uniform vec4 uLampHow;
/** Six looks round the place, each blended by the card. The shadow begins a forearm behind whatever throws it, so nobody shades himself in ragged patches (shaded_ in the package). */
float lampSeen(highp sampler2DShadow m, mat4 to, vec3 at, vec3 n, vec3 way){ vec4 q = to * vec4(at + way * .35 + n * .02, 1.); vec3 c = q.xyz / q.w; if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1. || q.w < 0.) return 1.; c.z -= .0015; float o = 0., r = uLampHow.z; for (int k = 0; k < 6; k++) { float t = 1.0472 * float(k); vec2 d = vec2(cos(t), sin(t)); o += textureLod(m, vec3(c.xy + d * r, c.z), 0.) + textureLod(m, vec3(c.xy + d.yx * r * .5, c.z), 0.); } return o / 12.; }`;
/** In place of the loop over the lights of the scene. */
export const LAMPS = /* glsl */`for (int i_ = 0; i_ < 2; i_++) { LIGHT = normalize(uLampAt[i_] - g_vertex); LIGHT_COLOR = uLampHue[i_]; float seen_ = 1.; vec3 n_ = normalize(g_normal);
		if (i_ == 0) { if (uLampHow.x > .5) seen_ = lampSeen(uLampS0, uLampM[0], g_vertex, n_, LIGHT); } else if (uLampHow.y > .5) seen_ = lampSeen(uLampS1, uLampM[1], g_vertex, n_, LIGHT);
		ATTENUATION = 0.68 * seen_; own_light(); }`;

type LampData = readonly [hex: string, at: readonly [number, number, number], energy: number];
/** Metres between the sharp edge of a shadow and its end. */ const SOFT = 0.02;
const UP = new THREE.Vector3(0, 1, 0), BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
export class PeopleLight {
  readonly u: Record<string, THREE.IUniform> = { uLampAt: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uLampHue: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uLampM: { value: [new THREE.Matrix4(), new THREE.Matrix4()] }, uLampS0: { value: null }, uLampS1: { value: null }, uLampHow: { value: new THREE.Vector4(0, 0, 0.0045, 0) } };
  /** The package has two ways to use its lamp in front: soft, as in its creator, or hard from above, as over a cage. */
  set cage(on: boolean) { (this.u.uLampHow.value as THREE.Vector4).w = on ? 1 : 0; }
  /** What is looked at, and how far round it people stand, metres. */ readonly middle = new THREE.Vector3(0, 0.9, 0); reach = 2.2;
  private lamps: LampData[] = []; private readonly dark = new THREE.Scene(); private readonly cams = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()]; private readonly maps: (THREE.WebGLRenderTarget | null)[] = [null, null]; private readonly twins = new Map<FighterMesh, THREE.Mesh>(); private size = 0;
  private readonly right = new THREE.Vector3(); private readonly near = new THREE.Vector3(); private readonly at = [new THREE.Vector3(), new THREE.Vector3()]; private readonly M = new THREE.Matrix4();
  /** Points along the side of a shadow map; 0: nobody throws a shadow on anybody. Below 1500 only the lamp in front throws any. */
  set detail(n: number) { if (n === this.size) return; this.size = n; for (const k of [0, 1] as const) { this.maps[k]?.dispose(); this.maps[k] = null; this.u[`uLampS${k}`].value = null; } }
  add(m: FighterMesh): void {
    if (!this.lamps.length) { this.lamps = m.a.person.kit.data.lamps as LampData[]; this.lamps.forEach(([hex, , energy], i) => { const c = new THREE.Color(`#${hex}`); (this.u.uLampHue.value as THREE.Vector3[])[i].set(c.r, c.g, c.b).multiplyScalar(energy * Math.PI); }); }
    if (!m.cast) return; const twin = new THREE.Mesh(m.cast.geometry, m.castFor!); twin.name = 'cast'; twin.matrixAutoUpdate = twin.matrixWorldAutoUpdate = false; twin.frustumCulled = false; this.dark.add(twin); this.twins.set(m, twin);
  }
  remove(m: FighterMesh): void { const t = this.twins.get(m); if (t) this.dark.remove(t); this.twins.delete(m); }
  /** Once for every picture, before it is drawn. `shadows`: false for a second small picture, which does without. */
  follow(cam: THREE.Camera, shadows = true): void {
    cam.updateMatrixWorld(); const far = Math.max(1, this.reach / 2.2), A = this.u.uLampAt.value as THREE.Vector3[], how = this.u.uLampHow.value as THREE.Vector4; this.right.setFromMatrixColumn(cam.matrixWorld, 0).setY(0).normalize(); this.near.crossVectors(this.right, UP); const view = cam.matrixWorldInverse;
    this.lamps.forEach(([, [x, y, z]], i) => { this.at[i].copy(this.middle).addScaledVector(this.right, x * far).addScaledVector(this.near, z * far); this.at[i].y += y * far; A[i].copy(this.at[i]).applyMatrix4(view); });
    how.x = shadows && this.maps[0] ? 1 : 0; how.y = shadows && this.maps[1] ? 1 : 0; if (!shadows) return; const back = this.M.copy(cam.matrixWorld); this.cams.forEach((c, i) => { if (this.maps[i]) (this.u.uLampM.value as THREE.Matrix4[])[i].copy(BIAS).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse).multiply(back); });
  }
  /** The lamps only light so far round the middle: whoever stands outside of that throws his shadow where the map does not reach. */
  private inReach(m: FighterMesh): boolean { return !m.where(this.spot) || Math.hypot(this.spot.x - this.middle.x, this.spot.z - this.middle.z) < this.reach * 1.5 + 1.3; }
  private readonly spot = new THREE.Vector3();
  /** Draws the shadows as the lamps hang for this camera, then `follow`. */
  draw(gl: THREE.WebGLRenderer, cam: THREE.Camera): void {
    this.follow(cam, false); if (this.size && this.lamps.length) {
      const was = gl.getRenderTarget(), auto = gl.autoClear, sh = gl.shadowMap.autoUpdate; gl.autoClear = true; gl.shadowMap.autoUpdate = false; for (const [m, t] of this.twins) t.visible = m.throws && this.inReach(m);
      for (const i of [0, 1] as const) {
        if (i && this.size < 1500) continue; const c = this.cams[i], d = this.at[i].distanceTo(this.middle); c.position.copy(this.at[i]); c.up.copy(UP); c.lookAt(this.middle); c.aspect = 1; c.fov = (2 * Math.asin(Math.min(0.9, this.reach / d)) * 180) / Math.PI; c.near = Math.max(0.5, d - this.reach - 1); c.far = d + this.reach + 1; c.updateProjectionMatrix(); c.updateMatrixWorld();
        let t = this.maps[i]; if (!t) { t = this.maps[i] = new THREE.WebGLRenderTarget(this.size, this.size); const z = (t.depthTexture = new THREE.DepthTexture(this.size, this.size, THREE.UnsignedIntType)); z.compareFunction = THREE.LessEqualCompare; z.minFilter = z.magFilter = THREE.LinearFilter; this.u[`uLampS${i}`].value = z; }
        gl.setRenderTarget(t); gl.render(this.dark, c);
      } (this.u.uLampHow.value as THREE.Vector4).z = SOFT / (2 * this.reach); gl.setRenderTarget(was); gl.autoClear = auto; gl.shadowMap.autoUpdate = sh;
    } this.follow(cam);
  }
  dispose(): void { this.detail = -1; this.twins.clear(); this.dark.clear(); }
}
