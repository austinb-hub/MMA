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
  strip(0, [['HEADKICKED', PAPER], ['OXJOLT', GOLD]], '#17357c'); strip(128, [[b.names[0].toUpperCase(), '#8fb6ff'], [b.names[1].toUpperCase(), '#ff9a98']], '#1a2440');
  // the fight card on the hanging screens, with room for the clock at the bottom
  const y0 = 256, H = 576; c.fillStyle = '#0a1120'; c.fillRect(0, y0, S, H); for (const [x, col] of [[0, BLUE], [S / 2, RED]] as const) { const g = c.createLinearGradient(x, y0, x, y0 + H * 0.66); g.addColorStop(0, col); g.addColorStop(1, '#0a1120'); c.fillStyle = g; c.fillRect(x, y0, S / 2, H * 0.66); }
  c.fillStyle = 'rgba(255,255,255,.05)'; for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(i * 150 - 200, y0 + H * 0.66); c.lineTo(i * 150 - 40, y0); c.lineTo(i * 150, y0); c.lineTo(i * 150 - 160, y0 + H * 0.66); c.fill(); }
  text('HEADKICKED FIGHT NIGHT', S / 2, y0 + 44, 38, PAPER, 'center'); for (const i of [0, 1]) { const x = i ? S - 40 : 40, al = i ? 'right' : 'left'; text(b.names[i].toUpperCase(), x, y0 + 168, 88, '#ffffff', al, 118, S / 2 - 90); text(b.records[i], x, y0 + 244, 44, 'rgba(255,255,255,.8)', al); } text('v', S / 2, y0 + 170, 60, GOLD, 'center'); text(`${b.weight}  ·  ${b.rounds} rounds`, S / 2, y0 + 330, 40, PAPER, 'center');
  // digits, eleven to a row, then the word before the round
  c.fillStyle = '#000'; c.fillRect(0, 832, S, 192); const D = '0123456789:'; for (let i = 0; i < D.length; i++) text(D[i], (i + 0.5) * (S / 12), 832 + 100, 140, '#fff', 'center', 100); text('R', 11.5 * (S / 12), 832 + 100, 140, GOLD, 'center', 100);
  return canvasTexture(c, true, true);
}

/**
 * Boards: where they hang, which part of the sheet they show. `kind` 1 ribbon, 2 card, 3 a sign of the clock, 4 plain light, 5 a photographer's flash, 6 a sign of the clock in amber.
 * Every sign of a clock is a surface of its own, chosen where its corners are placed. One surface for all of them, which looked up seven signs in seven branches at every point, stopped the graphics driver of Intel's plain chips.
 */
export class BoardGeometry {
  private readonly p: number[] = []; private readonly u: number[] = []; private readonly k: number[] = []; private readonly t: number[] = []; private readonly i: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[], uv: [number, number, number, number], kind: number, tint = [1, 1, 1]): void { const o = this.p.length / 3; this.p.push(...a, ...b, ...c, ...d); this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); for (let q = 0; q < 4; q++) { this.k.push(kind); this.t.push(...tint); } this.i.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  /** An upright board centred at x, y, z whose face looks along `yaw`: 2 a card with its clock, 3 a clock alone, 5 a flash. */
  board(x: number, y: number, z: number, w: number, h: number, yaw: number, kind: 2 | 3 | 5, tint?: number[], tilt = 0): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt);
    /** e across, f up, both -1 to 1; d in front of the face, metres */
    const P = (e: number, f: number, d = 0): number[] => { const back = st * (h / 2) * -f + d * ct; return [x + ((e * w) / 2) * c + s * back, y + ((f * h) / 2) * ct + d * st, z - ((e * w) / 2) * s + c * back]; };
    const part = (l: number, b: number, r: number, t: number, d: number, uv: [number, number, number, number], k: number, col?: number[]): void => { const X = (v: number): number => v * 2 - 1; this.quad(P(X(l), X(b), d), P(X(r), X(b), d), P(X(r), X(t), d), P(X(l), X(t), d), uv, k, col); };
    if (kind === 5) { part(0, 0, 1, 1, 0, [0, 0, 1, 1], 5, tint); return; } const near = w * 0.004, card = kind === 2, L = card ? 0.27 : 0, B = card ? 0.07 : 0, W = card ? 0.46 : 1, H = card ? 0.21 : 1;
    if (card) part(0, 0, 1, 1, 0, [0, 0, 1, 1], 2); part(L, B, L + W, B + H, card ? near : 0, [0, 0, 1, 1], 4, card ? [0.015, 0.015, 0.015] : [0.0125, 0.0125, 0.0125]);
    // the round, then minutes and seconds: where in sixths of the width, which of `uClock`, and how much of the sign's own cell
    for (const [at, which, l, r] of [[0, 0, 0, 0.92], [0.85, 1, 0.08, 1], [2.3, 2, 0, 1], [3.02, 3, 0.3, 0.7], [3.74, 4, 0, 0.96], [4.66, 5, 0.04, 1]]) part(L + (W * (at + l)) / 6, B, L + (W * (at + r)) / 6, B + H, near * 2, [l, 0, r, 1], card ? 3 : 6, [which, 0, 0]);
  }
  build(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2)); g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(this.k), 1)); g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(this.t), 3)); g.setIndex(this.i); return g; }
}
/** uClock: minutes, tens, ones, round. uCall: 0 the usual ribbons, up to 1 both flash for the corner in uFor. All choices are made here, four times a board; what is left for a point is one look at the sheet. */
export const BOARD_VERT = /* glsl */`
attribute float kind; attribute vec3 tint; uniform vec4 uClock; uniform float uT, uCall, uGain, uFlash; varying vec2 vU; varying vec3 vP, vM, vA, vF;
void main(){
  vP = position; vU = vec2(0.); vM = vec3(uGain); vA = vec3(0.); vF = vec3(0.); vec3 at = position;
  if (kind < 1.5) { float row = step(.5, fract(uT / 24.)); vU = vec2(uv.x - fract(uT * .035), 1. - .125 * (row + 1.) + .125 * uv.y); vF = vec3(uv.x * 6. - mod(uT * 1.6, 6.), uCall, 0.); }
  else if (kind < 2.5) vU = vec2(uv.x, mix(.1875, .75, uv.y));
  else if (kind < 3.5 || kind > 5.5) { float n = tint.x < .5 ? 11. : tint.x < 1.5 ? uClock.w : tint.x < 2.5 ? uClock.x : tint.x < 3.5 ? 10. : tint.x < 4.5 ? uClock.y : uClock.z; vU = vec2((n + mix(.08, .92, uv.x)) / 12., mix(.0, .1875, uv.y)); if (kind > 5.5) vM *= vec3(1., .75, .25); }
  else if (kind < 4.5) { vM = vec3(0.); vA = tint; }
  else { float n = floor(uT * 9.), on = step(1. - .006 - uFlash * 14., fract(sin(tint.x * 91.7 + n * 12.9898) * 43758.5453)); vM = vec3(0.); vA = vec3(16., 17., 19.) * exp(-6. * fract(uT * 9.)); vF = vec3((uv - .5) * vec2(5.6, 4.), 1.); if (on < .5) at = vec3(0.); }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.);
}`;
/** vF: along a ribbon and how much of it calls a corner, or, with 1 last, where in a flash. */
export const BOARD_FRAG = /* glsl */`
uniform sampler2D uSheet; uniform float uFor, uGain; varying vec2 vU; varying vec3 vP, vM, vA, vF;
void main(){
  vec3 c = texture2D(uSheet, vU).rgb * vM, hot = mix(vec3(.12, .34, 1.), vec3(1., .08, .10), uFor) * (.35 + 1.1 * step(.5, fract(vF.x))) * uGain;
  c = mix(c, hot, vF.y * (1. - vF.z)) + vA * mix(1., exp(-dot(vF.xy, vF.xy)), vF.z);
  gl_FragColor = vec4(haze(c, vP), 1.);
}`;
