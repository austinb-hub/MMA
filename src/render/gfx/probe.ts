/**
 * Some graphics drivers fall over on one particular thing out of a hundred, and all the page hears is "context lost",
 * a moment later and without a reason. On a card that has not proved itself yet, this draws one thing at a time, waits
 * until the card has really finished it, and so knows exactly which one it was. That one is left out from then on.
 *
 * Reading a pixel back is what makes the card finish. The pixel comes from a target of our own; when the card is gone it
 * does not come at all, and the number put there beforehand is still in its place.
 */
import * as THREE from 'three';

const UNTOUCHED = 77;
export interface Fall { label: string; detail: string; /** A fighter or the referee: there is no fight without him. */ vital: boolean }
/** The men in the picture carry this in `userData`; what they could do without (`spare`), like single hairs, says so. */
export const MAN = 'man';

export class Probe {
  /** What the card has already drawn into a picture of that size once and got through: asking again after every single one of a thousand things takes longer than all the rest. */ private readonly passed = new Set<string>(); on = false; fell: Fall | null = null; draws = 0; /** The last step the card got through. */ trail = '';
  private readonly box: WebGLFramebuffer | null; private readonly tex: WebGLTexture | null; private readonly px = new Uint8Array(4); private readonly ctx: WebGL2RenderingContext;
  constructor(gl: THREE.WebGLRenderer, private readonly skip: ReadonlySet<string>, private readonly tell: (f: Fall) => void) {
    const c = (this.ctx = gl.getContext() as WebGL2RenderingContext), was = c.getParameter(c.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null, tw = c.getParameter(c.TEXTURE_BINDING_2D) as WebGLTexture | null;
    this.box = c.createFramebuffer(); this.tex = c.createTexture(); c.bindTexture(c.TEXTURE_2D, this.tex); c.texImage2D(c.TEXTURE_2D, 0, c.RGBA8, 1, 1, 0, c.RGBA, c.UNSIGNED_BYTE, new Uint8Array(4)); c.bindFramebuffer(c.FRAMEBUFFER, this.box); c.framebufferTexture2D(c.FRAMEBUFFER, c.COLOR_ATTACHMENT0, c.TEXTURE_2D, this.tex, 0); c.bindFramebuffer(c.FRAMEBUFFER, was); c.bindTexture(c.TEXTURE_2D, tw);
    const draw = gl.renderBufferDirect.bind(gl);
    gl.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
      if (!this.on && !this.skip.size) { draw(camera, scene, geometry, material, object, group); return; }
      const label = name(geometry, material, object); if (this.skip.has(label)) return;
      draw(camera, scene, geometry, material, object, group); this.draws++; if (!this.on) return; const once = `${label} ${material.uuid} ${gl.getRenderTarget()?.width ?? 0}`; if (this.passed.has(once)) { this.trail = label; return; } if (this.alive()) { this.passed.add(once); this.trail = label; return; }
      this.on = false; this.fell = { label, vital: man(object), detail: `${object.type} ${material.type} ${describe(geometry, object)} blend=${material.blending} into=${gl.getRenderTarget()?.width ?? 'screen'} draw=${this.draws}` }; this.tell(this.fell);
    };
  }
  /** The same question after something that is not a drawing: a copy, a whole picture. */
  at(label: string): void { this.trail = label; if (!this.on || this.alive()) return; this.on = false; this.fell = { label, vital: false, detail: `after ${this.draws} things` }; this.tell(this.fell); }
  left(label: string): boolean { return this.skip.has(label); }
  private alive(): boolean {
    const c = this.ctx; if (c.isContextLost()) return false; this.px.fill(UNTOUCHED); const was = c.getParameter(c.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    c.bindFramebuffer(c.READ_FRAMEBUFFER, this.box); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, this.px); c.bindFramebuffer(c.READ_FRAMEBUFFER, was); return this.px[0] !== UNTOUCHED && !c.isContextLost();
  }
  dispose(): void { this.ctx.deleteFramebuffer(this.box); this.ctx.deleteTexture(this.tex); }
}
const count = (o: THREE.Object3D, g: THREE.BufferGeometry): number => (o instanceof THREE.InstancedMesh ? o.count : g instanceof THREE.InstancedBufferGeometry ? g.instanceCount : 1);
/** The same thing has the same name at every visit and at every level. */
const name = (g: THREE.BufferGeometry, m: THREE.Material, o: THREE.Object3D): string => o.name || m.name || `${o.type}-${g.getAttribute('position')?.count ?? 0}`;
const describe = (g: THREE.BufferGeometry, o: THREE.Object3D): string => `vertices=${g.getAttribute('position')?.count ?? 0} indices=${g.index?.count ?? 0} copies=${count(o, g)} [${Object.entries(g.attributes).map(([k, a]) => `${k}:${a.itemSize}${a.array.constructor.name.replace('Array', '')}${a instanceof THREE.InstancedBufferAttribute ? '*' : ''}`).join(' ')}]`;
const man = (o: THREE.Object3D): boolean => { if (o.userData.spare) return false; for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.userData[MAN]) return true; return false; };
