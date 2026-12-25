/** Small things every part of the arena uses. */
import * as THREE from 'three';

export const seeded = (s: number) => (): number => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; let t = s ^ (s >>> 15); t = Math.imul(t, 0x2c1b3c6d); return ((t ^ (t >>> 13)) >>> 0) / 4294967296; };
export const canvas2d = (w: number, h: number): CanvasRenderingContext2D => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true /* lettered by the processor: a canvas the card has drawn itself took the browser's graphics process down when it was handed over (RTX 4070, Direct3D 11) */ })!; };
export const canvasTexture = (c: CanvasRenderingContext2D, srgb = true, repeat = false): THREE.CanvasTexture => { const t = new THREE.CanvasTexture(c.canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
export const FACE = 'Archivo, "Arial Narrow", Arial, sans-serif';
export const linear = (hex: number): THREE.Color => new THREE.Color(hex);

/** Collects boxes, tubes and quads with a colour per corner, for everything that is drawn in one go. `extra` is a free number per vertex. */
export class Pile {
  private readonly p: number[] = []; private readonly n: number[] = []; private readonly c: number[] = []; private readonly e: number[] = []; private readonly i: number[] = [];
  private readonly A = new THREE.Vector3(); private readonly B = new THREE.Vector3(); private readonly N = new THREE.Vector3();
  get tris(): number { return this.i.length / 3; }
  quad(a: number[], b: number[], c: number[], d: number[], col: THREE.Color, extra: number[] = [0, 0, 0, 0]): void {
    const o = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); this.N.crossVectors(this.A.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]), this.B.set(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize();
    for (let k = 0; k < 4; k++) { this.n.push(this.N.x, this.N.y, this.N.z); this.c.push(col.r, col.g, col.b); this.e.push(extra[k]); } this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  /** Any indexed three.js geometry, moved by `m`. */
  add(g: THREE.BufferGeometry, m: THREE.Matrix4, col: THREE.Color, extra = 0): void {
    const o = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal, q = new THREE.Matrix3().getNormalMatrix(m); for (let k = 0; k < P.count; k++) { this.A.fromBufferAttribute(P, k).applyMatrix4(m); this.p.push(this.A.x, this.A.y, this.A.z); this.A.fromBufferAttribute(N, k).applyMatrix3(q).normalize(); this.n.push(this.A.x, this.A.y, this.A.z); this.c.push(col.r, col.g, col.b); this.e.push(extra); }
    if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(o + g.index.getX(k)); else for (let k = 0; k < P.count; k++) this.i.push(o + k); g.dispose();
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, col: THREE.Color, yaw = 0, extra = 0): void { this.add(new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z), col, extra); }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), f = (n: string, a: number[], s: number): void => { g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s)); }; f('position', this.p, 3); f('normal', this.n, 3); f('color', this.c, 3); f('extra', this.e, 1);
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); g.computeBoundingSphere(); return g;
  }
}
