/** Pictures of controller buttons, drawn the way they look in the hand. */
import { menuButtons, padLook, padName, type Brand } from '../input/pads';
import { h } from './dom';

const INK = '#17191e', RIM = '#f3f1ec', FACE = "font-family='Archivo,Arial,sans-serif' font-weight='800' text-anchor='middle'";
const XBOX = ['#7fd35c', '#ff7468', '#6db4ff', '#ffd04a'], SHAPE = [
  "<path d='M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8' stroke='#9cc3ff'/>", "<circle cx='12' cy='12' r='4.1' stroke='#ff8585'/>", "<rect x='8.2' y='8.2' width='7.6' height='7.6' stroke='#f3a4dc'/>", "<path d='M12 7.2l4.7 8H7.3z' stroke='#66dcb9'/>",
];
const text = (t: string, x: number, y: number, size: number, fill = RIM): string => `<text x='${x}' y='${y}' font-size='${size}' ${FACE} fill='${fill}'>${t}</text>`;
const disc = (inner: string): [number, string] => [24, `<circle cx='12' cy='12' r='10.6' fill='${INK}' stroke='${RIM}' stroke-width='1.3'/>${inner}`];
const TIP: Record<string, string> = { up: 'M12 2.6l3 3.8H9z', down: 'M12 21.4l3-3.8H9z', left: 'M2.6 12l3.8-3v6z', right: 'M21.4 12l-3.8-3v6z' };
/** Width and content of a picture 24 high. */
function draw(code: string, b: Brand): [number, string] {
  const [id, way] = code.split('-'), n = Number(id.slice(1));
  if (id === 'ls' || id === 'rs') { const L = (id === 'ls') !== padLook.swapped, tips = ['up', 'down', 'left', 'right'];
    // Pushed one way: the stick, and an arrow big enough to be read in the middle of a fight.
    if (way) return [38, `<circle cx='11' cy='12' r='9.4' fill='${INK}' stroke='${RIM}' stroke-width='1.3'/>${text(L ? 'L' : 'R', 11, 16.2, 11.6)}<path transform='rotate(${{ up: 270, down: 90, left: 180, right: 0 }[way]} 29.5 12)' d='M23 9.6h6V5.2L36.4 12 29 18.8v-4.4h-6z' fill='${RIM}' stroke='${INK}' stroke-width='1.2' stroke-linejoin='round'/>`]; return disc(`<circle cx='12' cy='12' r='${5.4}' fill='#444a55'/>${text(L ? 'L' : 'R', 12, 15, 8.4)}${tips.map((t) => `<path d='${TIP[t]}' fill='${RIM}'/>`).join('')}`); }
  if (n < 4) return disc(b === 'playstation' ? `<g fill='none' stroke-width='2'>${SHAPE[n]}</g>` : text(padName(id, b), 12, 16.9, 13.6, b === 'xbox' ? XBOX[n] : RIM));
  if (n < 8) { const t = padName(id, b), trigger = n > 5, d = trigger ? 'M3.2 21V12Q3.2 2.8 12.4 2.8H19.6Q28.8 2.8 28.8 12V21Z' : 'M1.4 19.4V11Q1.4 4.8 7.6 4.8H24.4Q30.6 4.8 30.6 11V19.4Z'; return [32, `<path d='${d}' fill='${INK}' stroke='${RIM}' stroke-width='1.3' stroke-linejoin='round'/>${text(t, 16, trigger ? 17.4 : 16.6, 11.6)}`]; }
  if (n === 10 || n === 11) return disc(`${text(n === 10 ? 'L' : 'R', 12, 19.2, 10.5)}<path d='M12 10.2l3.6-4.6H8.4z' fill='${RIM}'/>`); // pressed in
  if (n > 11 && n < 16) { const lit = ['M9 1.8h6v7.2l-3 3-3-3z', 'M9 22.2h6V15l-3-3-3 3z', 'M1.8 9v6H9l3-3-3-3z', 'M22.2 9v6H15l-3-3 3-3z'][n - 12]; return [24, `<path d='M9 1.8h6V9h7.2v6H15v7.2H9V15H1.8V9H9z' fill='${INK}' stroke='${RIM}' stroke-width='1.3' stroke-linejoin='round'/><path d='${lit}' fill='${RIM}'/>`]; }
  const t = padName(id, b), w = 12 + t.length * 6.6; return [w, `<rect x='.8' y='4' width='${w - 1.6}' height='16' rx='8' fill='${INK}' stroke='${RIM}' stroke-width='1.3'/>${text(t, w / 2, 16, 10.6)}`];
}
const source = (code: string, b: Brand = padLook.brand): string => { const [w, s] = draw(code, b); return `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} 24' width='${w}' height='24' aria-hidden='true'>${s}</svg>`; };
/** The drawing is made of our own constants, never of anything a player typed. */
/** One button of the controller in use, or with '@' and a brand of another one. */
export function glyph(what: string): HTMLElement { const [code, own] = what.split('@') as [string, Brand | undefined], k = h('kbd', { class: 'pad', role: 'img', 'aria-label': padName(code.split('-')[0], own) + (code.includes('-') ? ` ${code.split('-')[1]}` : '') }); k.innerHTML = source(code, own); return k; }
/** A label from hints.ts: a key's name, or 'pad:' and a button. */
export const cap = (label: string, cls = ''): HTMLElement => { if (!label.startsWith('pad:')) return h('kbd', { class: cls }, label); const g = glyph(label.slice(4)); if (cls) g.className += ` ${cls}`; return g; };
/** The buttons that work in every menu, for the style sheet: it shows them on Back and beside tabs while a controller is in use. */
export function menuGlyphs(root: HTMLElement): void { for (const [n, c] of [['back', menuButtons().no], ['prev', 'b4'], ['next', 'b5']]) root.style.setProperty(`--pad-${n}`, `url("data:image/svg+xml,${encodeURIComponent(source(c))}")`); }
