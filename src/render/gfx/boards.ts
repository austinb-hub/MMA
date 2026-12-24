/** What the boards and screens show: an invented fight night. One picture for everything; the clock is put together in the shader from its digits, so nothing is uploaded during a fight. */
import * as THREE from 'three';
import { FACE, canvas2d, canvasTexture } from './kit3';

export interface Bill { names: [string, string]; records: [string, string]; weight: string; rounds: number }
/** Rows of the picture, as shares of its height from the top. */
export const SHEET = { stripA: [0, 0.125], stripB: [0.125, 0.25], card: [0.25, 0.8125], digits: [0.8125, 1] } as const;
const NAVY = '#0c1526', BLUE = '#1d57c4', RED = '#b3202a', PAPER = '#e9ecef', GOLD = '#d8ac3a';
export function boardSheet(b: Bill): THREE.CanvasTexture {
  const S = 1024, c = canvas2d(S, S); c.fillStyle = NAVY; c.fillRect(0, 0, S, S); c.textBaseline = 'middle';
  const text = (t: string, x: number, y: number, size: number, col: string, align: CanvasTextAlign = 'left', wide = 118, most = 1e9): number => { c.font = `800 ${size}px ${FACE}`; (c as unknown as { fontStretch: string }).fontStretch = wide > 110 ? 'expanded' : 'normal'; c.fillStyle = col; c.textAlign = align; const w = c.measureText(t).width; c.save(); c.translate(x, y); if (w > most) c.scale(most / w, 1); c.fillText(t, 0, 0); c.restore(); return Math.min(w, most); };
  // two ribbons, each repeating round the hall
  const strip = (y: number, words: [string, string][], bg: string): void => { c.fillStyle = bg; c.fillRect(0, y, S, 128); c.save(); c.beginPath(); c.rect(0, y, S, 128); c.clip(); let w = 0; const gap = 40; c.font = `800 74px ${FACE}`; (c as unknown as { fontStretch: string }).fontStretch = 'expanded'; // as text() draws them, or the last word runs off the end
    for (const [t] of words) w += c.measureText(t).width + gap * 2; const k = S / w; c.translate(0, y + 66); c.scale(k, 1); let x = gap; for (const [t, col] of words) { x += text(t, x, 0, 74, col) + gap; c.fillStyle = GOLD; c.fillRect(x - 5, -24, 10, 48); x += gap; } c.restore(); };
  strip(0, [['HEADKICKED', PAPER], ['FIGHT NIGHT', GOLD]], '#17357c'); strip(128, [[b.names[0].toUpperCase(), '#8fb6ff'], [b.names[1].toUpperCase(), '#ff9a98']], '#1a2440');
  // the fight card on the hanging screens, with room for the clock at the bottom
  const y0 = 256, H = 576; c.fillStyle = '#0a1120'; c.fillRect(0, y0, S, H); for (const [x, col] of [[0, BLUE], [S / 2, RED]] as const) { const g = c.createLinearGradient(x, y0, x, y0 + H * 0.66); g.addColorStop(0, col); g.addColorStop(1, '#0a1120'); c.fillStyle = g; c.fillRect(x, y0, S / 2, H * 0.66); }
  c.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(i * 150 - 200, y0 + H * 0.66); c.lineTo(i * 150 - 40, y0); c.lineTo(i * 150, y0); c.lineTo(i * 150 - 160, y0 + H * 0.66); c.fill(); }
  text('HEADKICKED FIGHT NIGHT', S / 2, y0 + 44, 38, PAPER, 'center'); for (const i of [0, 1]) { const x = i ? S - 40 : 40, al = i ? 'right' : 'left'; text(b.names[i].toUpperCase(), x, y0 + 168, 88, '#ffffff', al, 118, S / 2 - 90); text(b.records[i], x, y0 + 244, 44, 'rgba(255,255,255,.8)', al); } text('v', S / 2, y0 + 170, 60, GOLD, 'center'); text(`${b.weight}  ·  ${b.rounds} rounds`, S / 2, y0 + 330, 40, PAPER, 'center');
  // digits, eleven to a row, then the word before the round
  c.fillStyle = '#000'; c.fillRect(0, 832, S, 192); const D = '0123456789:'; for (let i = 0; i < D.length; i++) text(D[i], (i + 0.5) * (S / 12), 832 + 100, 140, '#fff', 'center', 100); text('R', 11.5 * (S / 12), 832 + 100, 140, GOLD, 'center', 100);
  return canvasTexture(c, true, true);
}

/** Boards: where they hang, which part of the sheet they show. `kind` 1 ribbon, 2 card with clock, 3 clock alone, 4 plain lamp, 5 a photographer's flash. */
export class BoardGeometry {
  private readonly p: number[] = []; private readonly u: number[] = []; private readonly k: number[] = []; private readonly t: number[] = []; private readonly i: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[], uv: [number, number, number, number], kind: number, tint = [1, 1, 1]): void { const o = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); for (let q = 0; q < 4; q++) { this.k.push(kind); this.t.push(...tint); } this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  /** An upright board centred at x, y, z whose face looks along `yaw`. */
  board(x: number, y: number, z: number, w: number, h: number, yaw: number, kind: number, tint?: number[], tilt = 0): void { const c = Math.cos(yaw), s = Math.sin(yaw), t = Math.sin(tilt) * h / 2, P = (e: number, f: number): number[] => [x + (e * w / 2) * c + s * t * -f, y + (f * h) / 2 * Math.cos(tilt), z - (e * w / 2) * s + c * t * -f]; this.quad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), [0, 0, 1, 1], kind, tint); }
  build(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(this.k), 1)); g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(this.t), 3)); g.setIndex(this.i); return g; }
}
export const BOARD_VERT = 'attribute float kind; attribute vec3 tint; varying vec2 vU; varying float vK; varying vec3 vT, vP; void main(){ vU = uv; vK = kind; vT = tint; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
/** uClock: minutes, tens, ones, round. uCall: 0 the usual ribbons, up to 1 both flash for the corner in uFor. */
export const BOARD_FRAG = /* glsl */`
uniform sampler2D uSheet; uniform vec4 uClock; uniform float uT, uCall, uFor, uGain, uFlash; varying vec2 vU; varying float vK; varying vec3 vT, vP;
vec3 digit(float n, vec2 u){ if (u.x < 0. || u.x > 1. || u.y < 0. || u.y > 1.) return vec3(0.); return texture2D(uSheet, vec2((n + mix(.08, .92, u.x)) / 12., mix(.0, .1875, u.y))).rgb; }
vec3 clock(vec2 u){ float x = u.x * 6.; vec3 c = digit(11., vec2(x, u.y)) + digit(uClock.w, vec2(x - .85, u.y)); x -= 2.3; c += digit(uClock.x, vec2(x, u.y)) + digit(10., vec2(x - .72, u.y)) + digit(uClock.y, vec2(x - 1.44, u.y)) + digit(uClock.z, vec2(x - 2.36, u.y)); return c; }
void main(){
  vec3 c;
  if (vK < 1.5) { float row = step(.5, fract(uT / 24.)), x = vU.x - uT * .035; c = texture2D(uSheet, vec2(fract(x), 1. - .125 * (row + 1.) + .125 * vU.y)).rgb; vec3 hot = mix(vec3(.12, .34, 1.), vec3(1., .08, .10), uFor); c = mix(c, hot * (.35 + 1.1 * step(.5, fract(vU.x * 6. - uT * 1.6))), uCall); }
  else if (vK < 2.5) { c = texture2D(uSheet, vec2(vU.x, mix(.1875, .75, vU.y))).rgb; vec2 q = (vU - vec2(.27, .07)) / vec2(.46, .21); if (q.x > 0. && q.x < 1. && q.y > 0. && q.y < 1.) c = clock(q) + .012; }
  else if (vK < 3.5) c = clock(vU) * vec3(1., .75, .25) + .01;
  else if (vK < 4.5) c = vT;
  else { float n = floor(uT * 9.), e = length((vU - .5) * vec2(1.4, 1.)); c = vec3(16., 17., 19.) * step(1. - .006 - uFlash * 14., fract(sin(vT.x * 91.7 + n * 12.9898) * 43758.5453)) * exp(-6. * fract(uT * 9.) - e * e * 16.); if (c.r < .05) discard; }
  gl_FragColor = vec4(c * (vK < 3.5 ? uGain : 1.), 1.);
}`;
