/**
 * What is printed on the mat, clean, as it left the workshop: 4096 px for 10.2 m. mat.py wears it.
 *   node tools/assets/mat/print.mjs OUT_DIR     (needs the fonts, see page.mjs)
 * The frame is that of the menus: u to the right, v towards the broadcast camera, metres, the middle of the cage at 0.
 */
import { mkdirSync } from 'node:fs'; import { ADS, WORDS, place } from './ads.mjs'; import { draw } from './page.mjs';
const out = process.argv[2] ?? '/tmp/mat', S = 4096, SPAN = 10.2, A = 4.57, k = S / SPAN; mkdirSync(out, { recursive: true });
const oct = (a) => `M${Array.from({ length: 8 }, (_, i) => { const t = ((i + 0.5) * Math.PI) / 4, q = a / Math.cos(Math.PI / 8); return `${(Math.sin(t) * q).toFixed(4)} ${(Math.cos(t) * q).toFixed(4)}`; }).join('L')}Z`;
const cloth = '#aaa8a2', ink = '#22252b', word = (t, x, y, h, a, col, most, more = '') => `<g transform="translate(${x} ${y}) rotate(${a}) scale(${h / 100})"><text text-anchor="middle" y="35" font-family="Archivo" font-weight="800" font-size="100" style="font-stretch:125%" fill="${col}" ${most ? `textLength="${(most / h) * 100}" lengthAdjust="spacingAndGlyphs"` : ''} ${more}>${t}</text></g>`;
let s = `<rect x="-6" y="-6" width="12" height="12" fill="${cloth}"/><path d="${oct(A + 0.3)}" fill="#202328"/><path d="${oct(A - 0.42)}" fill="${cloth}"/><path d="${oct(A - 0.5)}" fill="none" stroke="#7d1b22" stroke-width=".05"/><path d="${oct(A - 0.585)}" fill="none" stroke="${ink}" stroke-width=".014"/>`;
// the corners, painted where each man stands
for (const [q, c] of [[-1, '#1c3f98'], [1, '#961b22']]) s += `<path d="M${q * (A - 0.53)} -.95L${q * (A - 0.74)} -.95L${q * (A - 0.74)} .95L${q * (A - 0.53)} .95Z" fill="${c}"/>`;
// the middle: the house's own mark
s += `<circle r="1.28" fill="none" stroke="${ink}" stroke-width=".075"/><circle r="1.16" fill="none" stroke="${ink}" stroke-width=".018"/>${word('HEADKICKED', 0, 0, 0.236, 0, ink)}`;
for (let i = 0; i < 8; i++) { const a = i * 45; s += `<path d="M0 -1.42L-.05 -1.35L.05 -1.35Z" transform="rotate(${a})" fill="${ink}"/>`; }
// sponsors, in a circle round the middle: whoever stands there reads each of them upright. Starting at the far side, clockwise
const P = [['hornbeck', 2.2, 2.86], ['tarrow', 1.86, 2.92], ['vandmor', 1.62, 2.88], ['ironhusk', 1.72, 2.9], ['oxjolt', 2.05, 2.86], ['moes', 1.16, 2.9], ['yonderly', 1.8, 2.9], ['kilnworth', 1.86, 2.92]];
P.forEach(([id, w, far], i) => { const t = (i * Math.PI) / 4; s += place(id, (Math.sin(t) * far).toFixed(4), (-Math.cos(t) * far).toFixed(4), w, i * 45); });
// along the fence, on the black, one to a side: the far ones stand upright for the broadcast
const ids = Object.keys(ADS); for (let i = 0; i < 8; i++) { const t = (i * Math.PI) / 4, R = A - 0.215; s += word(WORDS[ids[(i * 3 + 1) % 8]], Math.sin(t) * R, Math.cos(t) * R, 0.185, 180 - i * 45, '#cdc8bb'); }
await draw(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="${-SPAN / 2} ${-SPAN / 2} ${SPAN} ${SPAN}">${s}</svg>`, S, S, `${out}/print.png`, '#000');
