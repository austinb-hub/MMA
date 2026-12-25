/**
 * What the people round the fight wear, made more of a shirt and a pair of trousers than of a second skin: the package's clothes held off the body where cloth hangs, and the team's own cut and
 * letters on the shirts of the corners (dark sleeves, the name across the chest and the back). Laid on in the resting pose, so it goes with the cloth.
 */
import * as THREE from 'three';
import type { Layer } from './fit';
import type { Extra } from './shade';

const ease = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Points of a shirt or of trousers where they hang. `tall`: his height, `arm`: how far out his shoulders are. */
export function drape(l: Layer, trousers: boolean, tall: number, arm: number): Float32Array {
  const o = l.pos.slice(), k = tall / 1.8; for (let i = 0; i < o.length; i += 3) {
    const x = l.pos[i], y = l.pos[i + 1] / k, side = Math.abs(x) / arm, n = [l.nor[i], l.nor[i + 1], l.nor[i + 2]]; let d: number;
    if (trousers) { const inner = Math.max(0, -Math.sign(x) * n[0]); d = (0.003 + 0.011 * ease(0.92, 0.72, y) + 0.013 * ease(0.6, 0.22, y)) * (1 - 0.75 * inner * ease(0.62, 0.78, y)); }
    else d = side > 1.05 ? 0.005 : 0.003 + 0.007 * ease(1.36, 1.12, y) + 0.007 * ease(1.1, 0.92, y); // free under the chest, widest at the hem
    const flat = Math.hypot(n[0], n[2]) || 1; o[i] += (n[0] / flat) * d * k * Math.min(1, flat * 1.6); o[i + 2] += (n[2] / flat) * d * k * Math.min(1, flat * 1.6);
  } return o;
}
/** Dark raglan sleeves with a fine edge, and the print. `uCut`: shoulder out, shoulder up, shoulder forward, size of him. */
export const TEAM_SHIRT: Extra = { pars: 'uniform sampler2D uPrint; uniform vec4 uCutting; uniform sampler2D uDetail;', surface: /* glsl */`{ vec3 q = vec3(vBind.x, vBind.y - uCutting.y, vBind.z - uCutting.z) / uCutting.w; float line = .062 + (.065 - q.y) * .50, far = abs(q.x) - line, w = fwidth(far) + .0006, sleeve = smoothstep(-w, w, far) * step(-.17, q.y);
  ALBEDO *= .90 + .22 * texture2D(uDetail, vBind.xy * 9. + vBind.z * 4.).z; ALBEDO = mix(ALBEDO, vec3(.011, .012, .014), sleeve); ALBEDO = mix(ALBEDO, vec3(.62), (1. - smoothstep(.0012, .0012 + w, abs(far))) * step(-.17, q.y));
  bool front = q.z > 0.; vec2 size = front ? vec2(.25, .0625) : vec2(.30, .075); vec2 p = vec2(.5 + (front ? q.x : -q.x) / size.x, .5 + (q.y - (front ? -.125 : -.085)) / size.y); if (p.x > 0. && p.x < 1. && p.y > 0. && p.y < 1.) ALBEDO = mix(ALBEDO, vec3(.70), texture2D(uPrint, vec2(p.x, p.y * .5 + (front ? .5 : 0.))).r * .95); }` };
let print: THREE.Texture | null = null;
/** Letters, white on black: the upper half for the chest, the lower for the back. One for everybody, kept. */
export function teamPrint(): THREE.Texture {
  if (print) return print; const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const put = (t: string, y: number, most: number): void => { let s = 190; do g.font = `800 ${s}px Archivo, "Arial Black", Arial, sans-serif`; while (g.measureText(t).width > most && (s -= 4) > 20); g.fillText(t, 512, y); }; put('HEADKICKED', 128, 960); put('CORNER', 384, 760);
  print = new THREE.CanvasTexture(c); print.anisotropy = 4; print.colorSpace = THREE.NoColorSpace; return print;
}
