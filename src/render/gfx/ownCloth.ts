/**
 * The print of shorts and gloves for a fighter somebody made, drawn with the browser's own pen: colour on one sheet, height
 * (seams, stitches, ribbing, padding; middle grey is level) on another. The layout is that of tools/assets/kit.py: 1024 by
 * 512, shorts wrapped once round on the left with the front at x = 160, glove and plain swatches on the right.
 */
import type { CustomSpec } from '../../shared/custom';
import { CUTS, hex } from '../../shared/customBuild';

export const PATTERNS = ['Plain', 'Side panel', 'Twin stripes', 'Hem band', 'Two halves', 'Sash', 'Arrowheads', 'Splinter'] as const;
export const PRINTS = ['Nothing', 'HEADKICKED', 'Last name', 'Nickname'] as const;
export const GUARDS: readonly (readonly [string, string])[] = [['White', '#e4e0d6'], ['Black', '#1e1f23'], ['Red', '#96242a'], ['Blue', '#24489a'], ['Gold', '#b98a24'], ['Green', '#1f6b3c'], ['Orange', '#c4561a'], ['Pink', '#c0607c']];
const BAND = { muayThai: 35.5, board: 26, vale: 19.5 }, TOP = 30, W = 1024, H = 512;
type P2 = readonly (readonly [number, number])[];
const scale = (c: string, k: number): string => `#${[1, 3, 5].map((i) => Math.max(0, Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('')}`;
const light = (c: string): number => [1, 3, 5].reduce((a, i) => a + parseInt(c.slice(i, i + 2), 16), 0) / 765;

export function drawCloth(s: CustomSpec, hem: number, size: number): { colour: HTMLCanvasElement; height: HTMLCanvasElement } {
  const make = (k: number): [HTMLCanvasElement, CanvasRenderingContext2D] => { const c = document.createElement('canvas'); c.width = W * k; c.height = H * k; const g = c.getContext('2d', { willReadFrequently: false })!; g.scale(k, k); g.lineJoin = 'round'; return [c, g]; }, [colour, d] = make(size), [height, g] = make(1);
  const cut = CUTS[s.shorts], bh = BAND[cut], main = hex(s.main), trim = hex(s.trim), third = hex(s.third), apart = Math.abs(light(trim) - light(main)) > 0.15, grey = (v: number): string => `rgb(${v},${v},${v})`, seam = hem - 13;
  const rect = (c: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, f: string): void => { c.fillStyle = f; c.fillRect(x0, y0, x1 - x0, y1 - y0); }, poly = (c: CanvasRenderingContext2D, p: P2, f: string): void => { c.fillStyle = f; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.fill(); }, line = (c: CanvasRenderingContext2D, p: P2, f: string, w: number): void => { c.strokeStyle = f; c.lineWidth = w; c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); };
  /** A row of thread, with the cloth pulled down along it. */
  const stitch = (p: P2, f: string, w = 1, dash = 5): void => { line(g, p, grey(92), 3.2); for (const [c, q] of [[d, f], [g, grey(150)]] as const) { c.setLineDash([dash * 0.62, dash * 0.38]); line(c, p, q, w); c.setLineDash([]); } };
  const text = (t: string, x: number, y: number, px: number, f: string, room: number, turn = 0): void => { d.save(); d.translate(x, y); d.rotate(turn); d.fillStyle = f; d.textAlign = 'center'; d.textBaseline = 'middle'; for (let z = px; z > 4; z *= 0.94) { d.font = `800 ${z}px Archivo, "Helvetica Neue", Arial, sans-serif`; if (d.measureText(t).width <= room) break; } d.fillText(t, 0, 0); d.restore(); };
  rect(g, 0, 0, W, H, grey(128)); rect(d, 0, 0, W, H, '#18181a'); rect(d, 0, 0, 640, H, main);
  const thread = apart ? scale(trim, 0.8) : scale(main, 1.8), ink = apart ? trim : '#ebebe6';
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
  stitch([[0, TOP + bh + 1.5], [640, TOP + bh + 1.5]], scale(trim, 0.7), 1, 4); const word = s.print === 1 ? 'HEADKICKED' : s.print === 2 ? s.last.toUpperCase() : s.print === 3 ? (s.nick || s.last).toUpperCase() : '';
  if (word) { text(word, 160, TOP + bh / 2 + 0.5, { muayThai: 21, board: 17, vale: 13 }[cut], apart ? main : '#e1e1dc', 150); if (s.print > 1) text(word, 480, TOP + bh / 2 + 0.5, { muayThai: 21, board: 17, vale: 13 }[cut], apart ? main : '#e1e1dc', 150); }
  // on the outside of the thigh the cloth lies flat; across the seat only a name is worth the creases
  const marks = s.print === 1 ? 'HK' : s.print ? `${[...s.first][0] ?? ''}${[...s.last][0] ?? ''}`.toUpperCase() : ''; if (s.print > 1) text(word, 480, TOP + bh + (seam - TOP - bh) * 0.4, 30, ink, 170);
  if (cut === 'board') { if (word) { text(word, 258, 290, 30, ink, 190, -Math.PI / 2); text(marks, 66, 330, 34, ink, 60); } for (const x of [108, 212]) line(g, [[x, TOP + bh], [x - (x - 160) * 0.1, TOP + bh + 16]], grey(108), 2); for (const e of [-1, 1]) { const p: P2 = [[160 + e * 3, TOP + bh * 0.8], [160 + e * 7, TOP + bh + 30]]; line(d, p, '#e1ded4', 2.4); line(g, p, grey(225), 2.6); } } else if (word) for (const x of cut === 'vale' ? [250] : [244, 76]) text(marks, x, TOP + bh + (seam - TOP - bh) * 0.5, cut === 'vale' ? 26 : 34, ink, 60);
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
  return { colour, height };
}
