/** The controller with what every button does beside it. A plain shape of our own, not anybody's product. */
import { ACTIONS, ACTION_LABEL, type InputManager, type Layout } from '../input';
import { h, svg } from './dom';
import { glyph } from './glyphs';

/** Where each button is on the drawing, 200 by 130. */
const AT: Record<string, [number, number, number]> = {
  b0: [148, 62, 6.2], b1: [160, 50, 6.2], b2: [136, 50, 6.2], b3: [148, 38, 6.2], b8: [86, 48, 4], b9: [114, 48, 4], b10: [52, 50, 11.5], b11: [123, 79, 11.5],
  b12: [77, 70.5, 4.6], b13: [77, 87.5, 4.6], b14: [68.5, 79, 4.6], b15: [85.5, 79, 4.6],
};
const LEFT = ['b6', 'b4', 'ls', 'b10', 'b12', 'b14', 'b15', 'b13', 'b8'], RIGHT = ['b7', 'b5', 'b3', 'b1', 'b2', 'b0', 'rs', 'b11', 'b9'];
export function padPicture(input: InputManager, layout: () => Layout): { readonly el: HTMLElement; show(held: ReadonlySet<string>): void } {
  const parts = new Map<string, SVGElement>(), part = (code: string, e: SVGElement): SVGElement => { parts.set(code, e); return e; }, dot = (code: string): SVGElement => { const [cx, cy, r] = AT[code]; return part(code, svg('circle', { cx, cy, r, class: 'key' })); };
  const body = svg('path', { class: 'shell', d: 'M52 24C62 21 74 26 84 27H116C126 26 138 21 148 24C168 28 178 48 184 74C189 96 190 116 178 119C166 122 156 104 144 97C138 94 132 94 124 94H76C68 94 62 94 56 97C44 104 34 122 22 119C10 116 11 96 16 74C22 48 32 28 52 24Z' });
  const pic = svg('svg', { viewBox: '4 2 192 122', class: 'padpic', 'aria-hidden': 'true' },
    part('b6', svg('path', { class: 'key', d: 'M36 15C38 6 46 4 54 5C62 6 66 9 67 15Z' })), part('b7', svg('path', { class: 'key', d: 'M164 15C162 6 154 4 146 5C138 6 134 9 133 15Z' })),
    part('b4', svg('path', { class: 'key', d: 'M32 27C36 19 46 17 56 18C66 19 72 20 76 24L74 27C64 23 50 21 32 27Z' })), part('b5', svg('path', { class: 'key', d: 'M168 27C164 19 154 17 144 18C134 19 128 20 124 24L126 27C136 23 150 21 168 27Z' })),
    body, dot('b10'), svg('circle', { cx: 52, cy: 50, r: 7.4, class: 'cap' }), dot('b11'), svg('circle', { cx: 123, cy: 79, r: 7.4, class: 'cap' }), ['b0', 'b1', 'b2', 'b3', 'b8', 'b9', 'b12', 'b13', 'b14', 'b15'].map(dot));
  const left = h('ul', {}), right = h('ul', {}), el = h('div', { class: 'padmap' }, left, pic, right); let at = '';
  const label = (code: string): string => { if (code === 'b9') return 'Pause'; if (code === 'ls') return 'Move'; if (code === 'rs') return 'Head movement'; return ACTIONS.filter((a) => input.layouts[layout()][a].includes(code)).map((a) => ACTION_LABEL[a]).join(', '); };
  const rows = new Map<string, HTMLElement>(), row = (code: string): HTMLElement => { const t = label(code), e = h('li', { class: t ? '' : 'free' }, glyph(code), h('span', {}, t || '–')); rows.set(code, e); return e; };
  return { el, show(held) {
    const now = `${layout()}${input.version}`; if (at !== now) { at = now; left.replaceChildren(...LEFT.map((c) => row(input.prefs.swapped && c === 'ls' ? 'rs' : c))); right.replaceChildren(...RIGHT.map((c) => row(input.prefs.swapped && c === 'rs' ? 'ls' : c))); }
    for (const [c, e] of parts) e.classList.toggle('down', held.has(c)); for (const [c, e] of rows) e.classList.toggle('down', held.has(c));
  } };
}
