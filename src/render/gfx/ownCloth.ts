/**
 * The print of shorts and gloves for a fighter somebody made, drawn with the browser's own pen: colour on one sheet, height
 * (seams, stitches, ribbing, padding; middle grey is level) on another. The layout is that of tools/assets/kit.py: 1024 by
 * 512, shorts wrapped once round on the left with the front at x = 160, glove and plain swatches on the right.
 */
import type { CustomSpec } from '../../shared/custom';
import { CUTS, hex } from '../../shared/customBuild';
import { GUARDS } from '../../shared/customLooks';

const BAND = { muayThai: 35.5, board: 26, vale: 19.5 }, TOP = 30, W = 1024, H = 512;
type P2 = readonly (readonly [number, number])[];
const scale = (c: string, k: number): string => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('')}`;
const light = (c: string): number => [1, 3, 5].reduce((a, i) => a + parseInt(c.slice(i, i + 2), 16), 0) / 765;

/** The shorts as they hang on the base man: metres, places on the print, triangles. */
export interface Sewn { v: Float32Array; uv: Float32Array; tri: Uint16Array }
/** Least difference between letters and what is under them. */
const LEGIBLE = 0.22;
/**
 * Letters are ironed on, not printed on the flat sheet: where the body forks into two legs the sheet is stretched up to six
 * times, and a word drawn across that line comes out in pieces. So a word is held in front of the cloth, `mm` high, over the
 * place that has (u, v) on the sheet, and every face of the cloth behind it takes its part of it.
 */
function iron(d: CanvasRenderingContext2D, g: Sewn, word: HTMLCanvasElement, w: number, h: number, u: number, v: number, turn: number): void {
  const P = (i: number, c: number): number => g.v[i * 3 + c], U = (i: number): number => g.uv[i * 2] * W, V = (i: number): number => g.uv[i * 2 + 1] * H, cross = (a: number[], b: number[]): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: number[], b: number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a: number[]): number[] => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  const faces: { i: number[]; n: number[]; m: number[] }[] = []; let at: number[] | null = null, near: number[] = [0, 0, 0];
  for (let t = 0; t < g.tri.length; t += 3) {
    const i = [g.tri[t], g.tri[t + 1], g.tri[t + 2]]; if (Math.max(...i.map(U)) - Math.min(...i.map(U)) < 3) continue; /* the inside of a leg shows a narrow strip and is not written on */ const p = i.map((q) => [P(q, 0), P(q, 1), P(q, 2)]), n = cross(p[1].map((x, c) => x - p[0][c]), p[2].map((x, c) => x - p[0][c])), m = [0, 1, 2].map((c) => (p[0][c] + p[1][c] + p[2][c]) / 3); faces.push({ i, n, m });
    const D = (V(i[1]) - V(i[2])) * (U(i[0]) - U(i[2])) + (U(i[2]) - U(i[1])) * (V(i[0]) - V(i[2])); if (at || !D) continue; const a = ((V(i[1]) - V(i[2])) * (u - U(i[2])) + (U(i[2]) - U(i[1])) * (v - V(i[2]))) / D, b = ((V(i[2]) - V(i[0])) * (u - U(i[2])) + (U(i[0]) - U(i[2])) * (v - V(i[2]))) / D;
    if (a >= -1e-4 && b >= -1e-4 && a + b <= 1.0002) { at = [0, 1, 2].map((c) => p[0][c] * a + p[1][c] * b + p[2][c] * (1 - a - b)); near = unit(n); }
  }
  if (!at) return; const o = at, sum = [0, 0, 0]; for (const f of faces) if (Math.hypot(...f.m.map((x, c) => x - o[c])) < 0.05 && dot(unit(f.n), near) > 0.3) f.n.forEach((x, c) => { sum[c] += x; });
  // he who reads it stands opposite: right is to his right, down is down along the cloth
  const f = unit(sum), right = unit(cross([0, 1, 0], f)), down = cross(right, f), c = Math.cos(turn), k = Math.sin(turn), R = right.map((x, q) => c * x + k * down[q]), Dn = right.map((x, q) => -k * x + c * down[q]), far = Math.hypot(w, h) / 2 + 0.03;
  for (const { i, n, m } of faces) {
    const e = m.map((x, q) => x - o[q]); if (Math.hypot(...e) > far || dot(unit(n), f) < 0.12) continue; const q = i.map((p) => { const r = [P(p, 0) - o[0], P(p, 1) - o[1], P(p, 2) - o[2]]; return [dot(r, R), dot(r, Dn), U(p), V(p)]; });
    if (Math.min(...q.map((p) => Math.abs(p[0]))) > w / 2 + 0.05 || Math.min(...q.map((p) => Math.abs(p[1]))) > h / 2 + 0.05) continue; const [a, b, z] = q, D = (b[0] - a[0]) * (z[1] - a[1]) - (z[0] - a[0]) * (b[1] - a[1]); if (Math.abs(D) < 1e-9) continue;
    const go = (j: 2 | 3): [number, number, number] => { const x = ((b[j] - a[j]) * (z[1] - a[1]) - (z[j] - a[j]) * (b[1] - a[1])) / D, y = ((z[j] - a[j]) * (b[0] - a[0]) - (b[j] - a[j]) * (z[0] - a[0])) / D; return [x, y, a[j] - x * a[0] - y * a[1]]; }, [xx, xy, x0] = go(2), [yx, yy, y0] = go(3), cx = (a[2] + b[2] + z[2]) / 3, cy = (a[3] + b[3] + z[3]) / 3;
    // a hair's breadth larger than the face, so that no light line stays between two of them
    d.save(); d.beginPath(); for (const p of q) { const l = Math.hypot(p[2] - cx, p[3] - cy) || 1; d.lineTo(p[2] + ((p[2] - cx) / l) * 0.5, p[3] + ((p[3] - cy) / l) * 0.5); } d.clip(); d.transform(xx, yx, xy, yy, x0, y0); d.drawImage(word, -w / 2, -h / 2, w, h); d.restore();
  }
}

/** The browser fetches a typeface when a page uses it, and paints with another one until it has come: a print is made only once. */
export const typeface = async (s: CustomSpec): Promise<void> => { if (s.print) await document.fonts?.load('800 40px Archivo', `HEADKICKED ${s.first} ${s.last} ${s.nick}`.toUpperCase()).catch(() => {}); };

export function drawCloth(s: CustomSpec, hem: number, size: number, sewn: Sewn): { colour: HTMLCanvasElement; height: HTMLCanvasElement } {
  const make = (k: number): [HTMLCanvasElement, CanvasRenderingContext2D] => { const c = document.createElement('canvas'); c.width = W * k; c.height = H * k; const g = c.getContext('2d', { willReadFrequently: false })!; g.scale(k, k); g.lineJoin = 'round'; return [c, g]; }, [colour, d] = make(size), [height, g] = make(1);
  const cut = CUTS[s.shorts], bh = BAND[cut], main = hex(s.main), trim = hex(s.trim), third = hex(s.third), apart = Math.abs(light(trim) - light(main)) > 0.15, grey = (v: number): string => `rgb(${v},${v},${v})`, seam = hem - 13;
  const rect = (c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, f: string): void => { c.fillStyle = f; c.fillRect(x0, y0, x1 - x0, y1 - y0); }, poly = (c: CanvasRenderingContext2D, p: P2, f: string): void => { c.fillStyle = f; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.fill(); }, line = (c: CanvasRenderingContext2D, p: P2, f: string, w: number): void => { c.strokeStyle = f; c.lineWidth = w; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
  /** A row of thread, with the cloth pulled down along it. */
  const stitch = (p: P2, f: string, w = 1, dash = 5): void => { line(g, p, grey(92), 3.2); for (const [c, q] of [[d, f], [g, grey(150)]] as const) { c.setLineDash([dash * 0.62, dash * 0.38]); line(c, p, q, w); c.setLineDash([]); } };
  const text = (t: string, x: number, y: number, px: number, f: string, room: number, turn = 0): void => { d.save(); d.translate(x, y); d.rotate(turn); d.fillStyle = f; d.textAlign = 'center'; d.textBaseline = 'middle'; for (let z = px; z > 4; z *= 0.94) { d.font = `800 ${z}px Archivo, "Helvetica Neue", Arial, sans-serif`; if (d.measureText(t).width <= room) break; } d.fillText(t, 0, 0); d.restore(); };
  rect(g, 0, 0, W, H, grey(128)); rect(d, 0, 0, W, H, '#18181a'); rect(d, 0, 0, 640, H, main);
  const thread = apart ? scale(trim, 0.8) : scale(main, 1.8);
  // ---- pattern. Side seams lie at 0, 320 and 640; the fronts of the thighs near 100 and 220
  d.save(); d.beginPath(); d.rect(0, TOP, 640, H); d.clip();
  const sides = [0, 320, 640];
  if (s.pattern === 1) for (const x of sides) { if (cut === 'board') { poly(d, [[x - 20, TOP], [x + 20, TOP], [x + 34, H], [x - 34, H]], trim); for (const e of [-1, 1]) stitch([[x + e * 21.5, TOP], [x + e * 35.5, H]], thread); } else if (cut === 'muayThai') { rect(d, x - 15, TOP, x + 15, H, trim); rect(d, x - 8, TOP, x + 8, H, third); for (const e of [-1, 1]) stitch([[x + e * 17, TOP], [x + e * 17, H]], thread); } else { poly(d, [[x - 26, TOP], [x + 26, TOP], [x + 15, H], [x - 15, H]], trim); for (const e of [-1, 1]) stitch([[x + e * 27.5, TOP], [x + e * 16.5, H]], thread); } }
  else if (s.pattern === 2) for (const x of sides) for (const e of [-1, 1]) { rect(d, x + e * 12 - 5, TOP, x + e * 12 + 5, H, trim); rect(d, x + e * 26 - 3, TOP, x + e * 26 + 3, H, third); }
  else if (s.pattern === 3) { rect(d, 0, seam - 46, 640, H, trim); rect(d, 0, seam - 58, 640, seam - 50, third); }
  else if (s.pattern === 4) { rect(d, 160, TOP, 480, H, third); stitch([[160, TOP + bh], [160, H]], thread); stitch([[480, TOP + bh], [480, H]], thread); }
  else if (s.pattern === 5) for (const [x, e] of [[90, 1], [410, 1], [730, 1]] as const) { poly(d, [[x - 120 * e, TOP + bh], [x - 62 * e, TOP + bh], [x + 74 * e, H], [x + 6 * e, H]], trim); poly(d, [[x - 52 * e, TOP + bh], [x - 38 * e, TOP + bh], [x + 98 * e, H], [x + 84 * e, H]], third); }
  else if (s.pattern === 6) for (const x of sides) for (let y = TOP + bh + 8, i = 0; y < seam - 8; y += 26, i++) poly(d, [[x - 30, y], [x, y + 18], [x + 30, y], [x + 30, y + 13], [x, y + 31], [x - 30, y + 13]], i % 2 ? third : trim);
  else if (s.pattern === 7) { let r = 7; const rnd = (): number => { r = (Math.imul(r, 48271) >>> 0) % 0x7fffffff; return r / 0x7fffffff; }; for (let i = 0; i < 74; i++) { const x = rnd() * 640, y = TOP + rnd() * (H - TOP), a = rnd() * 6.3, l = 26 + rnd() * 46, w = 7 + rnd() * 15, p: P2 = [[x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l], [x + Math.cos(a + 0.5) * w * 1.4, y + Math.sin(a + 0.5) * w * 1.4]]; for (const o of [-640, 0, 640]) poly(d, p.map(([u, v]) => [u + o, v] as const), i % 3 === 0 ? trim : i % 3 === 1 ? third : scale(main, 0.72)); } }
  d.restore();
  for (const x of sides) line(g, [[x, TOP], [x, H]], grey(88), 2); stitch([[480, TOP + bh], [480, H]], scale(main, 0.8)); stitch([[160, TOP + bh], [160, 170]], scale(main, 0.8)); stitch([[0, seam], [640, seam]], thread, 1, 4); line(g, [[0, seam + 6], [640, seam + 6]], grey(146), 7);
  // ---- waistband
  rect(d, 0, 0, 640, TOP + bh, trim); rect(g, 0, 0, 640, TOP + bh, grey(150)); for (let y = 0; y < TOP + bh; y += 4) { line(g, [[0, y], [640, y]], grey(112), 1); line(d, [[0, y], [640, y]], scale(trim, 0.88), 0.6); }
  stitch([[0, TOP + bh + 1.5], [640, TOP + bh + 1.5]], scale(trim, 0.7), 1, 4);
  // ---- letters. `on`: the colours they have to stand out from; where a pattern runs underneath, the cloth is left plain around them
  const word = s.print === 1 ? 'HEADKICKED' : s.print === 2 ? s.last.toUpperCase() : s.print === 3 ? (s.nick || s.last).toUpperCase() : '', marks = s.print === 1 ? 'HK' : s.print ? `${[...s.first][0] ?? ''}${[...s.last][0] ?? ''}`.toUpperCase() : '', busy = s.pattern > 4, apartFrom = (c: string, on: readonly string[]): boolean => on.every((x) => Math.abs(light(c) - light(x)) > LEGIBLE), inkOn = (...on: string[]): string => [trim, main, '#ebebe6', '#18181a', third].find((c) => apartFrom(c, on)) ?? '#ebebe6';
  const put = (t: string, u: number, v: number, high: number, room: number, ink: string, turn = 0, halo = ''): void => {
    if (!t) return; const Q = 2400, c = document.createElement('canvas'), x = c.getContext('2d')!, font = `800 ${Math.round(high * Q)}px Archivo, "Helvetica Neue", Arial, sans-serif`; x.font = font; const wide = x.measureText(t).width / Q, z = Math.min(1, room / wide), edge = halo ? high * 0.3 : high * 0.05, w = wide + edge * 2, h = high * 1.25 + edge * 2; c.width = Math.ceil(w * Q); c.height = Math.ceil(h * Q);
    x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; if (halo) { x.strokeStyle = halo; x.lineWidth = edge * 1.7 * Q; x.strokeText(t, c.width / 2, c.height / 2); } x.fillStyle = ink; x.fillText(t, c.width / 2, c.height / 2); iron(d, sewn, c, w * z, h * z, u, v, turn);
  };
  const low = seam - (s.pattern === 3 ? 62 : cut === 'muayThai' ? 20 : 4), top = TOP + bh, halo = busy ? main : '', name = s.print > 1, leg = inkOn(main), bandInk = inkOn(trim), left = s.pattern === 4 ? inkOn(third) : leg;
  put(word, 160, TOP + bh / 2, { muayThai: 0.032, board: 0.025, vale: 0.019 }[cut], 0.2, bandInk); if (name) put(word, 480, TOP + bh / 2, { muayThai: 0.032, board: 0.025, vale: 0.019 }[cut], 0.2, bandInk);
  // across the seat only a name is worth the creases; down the outside of the leg the cloth lies flat
  if (name) put(word, 480, top + (Math.min(low, 205) - top) * (cut === 'board' ? 0.5 : 0.55), 0.044, 0.22, s.pattern === 4 ? inkOn(main, third) : leg, 0, halo);
  if (cut === 'board') { put(word, 266, (top + low) / 2 + 10, 0.05, 0.235, left, -Math.PI / 2, halo); put(marks, 66, top + (low - top) * 0.62, 0.062, 0.1, leg, 0, halo); for (const x of [108, 212]) line(g, [[x, top], [x - (x - 160) * 0.1, top + 16]], grey(108), 2); for (const e of [-1, 1]) { const p: P2 = [[160 + e * 3, TOP + bh * 0.8], [160 + e * 7, top + 30]]; line(d, p, '#e1ded4', 2.4); line(g, p, grey(225), 2.6); } }
  else for (const x of cut === 'vale' ? [250] : [244, 76]) put(marks, x, top + (low - top) * 0.5, cut === 'vale' ? 0.045 : 0.062, 0.1, x > 160 ? left : leg, 0, halo);
  if (cut === 'muayThai' && s.pattern !== 3) rect(d, 0, seam - 18, 640, seam - 13, trim);
  // what hangs over the right edge is the same cloth again
  d.drawImage(colour, 0, 0, 32 * size, H * size, 640, 0, 32, H); g.drawImage(height, 0, 0, 32, H, 640, 0, 32, H);
  // ---- gloves: x = 832 is the middle of the back of the hand, 1.5 to a millimetre
  const gl = hex(s.gloves), gt = hex(s.glovet), lo = scale(gl, 0.62); rect(d, 672, 0, 1023, 392, gl); rect(g, 672, 0, 1023, 392, grey(128));
  for (const [y0, y1] of [[184, 252], [256, 304]]) for (const [x0, x1] of [[770, 799], [802, 831], [834, 863], [866, 894]]) { for (let q = 0; q < 6; q++) { g.fillStyle = grey(134 + q * 9); g.beginPath(); g.roundRect?.(x0 + q * 1.6, y0 + q * 1.6, x1 - x0 - q * 3.2, y1 - y0 - q * 3.2, 6); g.fill(); } d.strokeStyle = lo; d.lineWidth = 1; d.beginPath(); d.roundRect?.(x0, y0, x1 - x0, y1 - y0, 6); d.stroke(); }
  stitch([[764, 179], [900, 179], [900, 306]], gt, 0.9, 4); stitch([[764, 179], [764, 306]], gt, 0.9, 4); stitch([[700, 124], [964, 124]], gt, 0.8, 4); for (const x of [786, 878]) line(g, [[x, 126], [x - (832 - x) * 0.12, 178]], grey(112), 1.6);
  if (s.print) text(marks, 832, 151, 26, gt, 60, Math.PI); rect(d, 672, 104, 1023, 111, gt);
  rect(g, 672, 26, 1023, 100, grey(138)); for (let y = 20; y < 98; y += 13) line(g, [[672, y], [1023, y + 9]], grey(108), 1.6); for (let y = 300; y < 392; y += 5) line(g, [[672, y], [1023, y]], grey(116), 1);
  // ---- swatches: sleeves, guard, tied hair, teeth
  const guard = GUARDS[s.guard][1], hair = scale(hex(s.hairc), 1.1), sw = [guard, third, guard, guard, hair, '#24262c', '#34363c', '#cdc8be', '#32353c', '#7a7062']; sw.forEach((c, i) => { const x = 672 + (i % 5) * 64, y = 400 + Math.floor(i / 5) * 56; rect(d, x, y, x + 64, y + 56, c); });
  { let q = 7; const r = (): number => (q = (Math.imul(q, 1103515245) + 12345) >>> 0) / 4294967296; d.save(); g.save(); for (const c of [d, g]) { c.beginPath(); c.rect(928, 400, 64, 56); c.clip(); } for (let i = 0; i < 260; i++) { const y = 398 + r() * 60, k = r(), e = r() * 6, p: P2 = [0, 1, 2, 3, 4].map((j) => [928 + j * 16, y + 1.6 * Math.sin(j * 1.57 + e)]); line(d, p, scale(hex(s.hairc), 0.45 + 1.6 * k * k), 0.7); line(g, p, grey(Math.round(96 + 80 * k)), 0.7); } d.restore(); g.restore(); } // tied hair: locks side by side
  return { colour, height };
}
