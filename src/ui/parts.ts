/** Pieces several screens share. */
import { ROSTER } from '../data/roster';
import { Stance } from '../shared/ids';
import { h, svg, button } from './dom';
import { ratings } from './ratings';

/** The canvas: painted octagon lines running off the edge of the screen. */
export function mat(): HTMLElement {
  const oct = (r: number): string => Array.from({ length: 8 }, (_, k) => { const a = ((k + 0.5) * Math.PI) / 4; return `${(500 + Math.cos(a) * r).toFixed(1)},${(500 + Math.sin(a) * r).toFixed(1)}`; }).join(' ');
  return h('div', { class: 'mat', 'aria-hidden': 'true' }, svg('svg', { viewBox: '0 0 1000 1000' },
    svg('polygon', { points: oct(470), fill: 'var(--canvas-lit)' }), svg('polygon', { points: oct(300), fill: 'none', stroke: 'var(--canvas)', 'stroke-width': 9 })));
}
export function rulers(index: number): HTMLElement {
  const lo = 30, at = (v: number): string => `left:${(((v - lo) / (100 - lo)) * 100).toFixed(1)}%`;
  return h('div', { class: 'rulers' }, ratings(index).flatMap((r) => [
    h('span', { title: r.phase.hint }, r.phase.name),
    h('span', { class: 'ruler', 'aria-hidden': 'true' }, r.field.map((v) => h('i', { style: at(v) })), h('b', { style: at(r.value) })),
    h('span', { class: 'word' }, r.word),
  ]));
}
const sentence = (parts: string[]): string => parts.map((t, i) => (i ? t.replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase()) : t)).join(', ');
export function proscons(index: number): HTMLElement {
  const f = ROSTER[index];
  return h('ul', { class: 'proscons' }, h('li', {}, sentence(f.strengths)), h('li', { class: 'con' }, sentence(f.weaknesses)));
}
/** One fighter's column on the select screen. `side` is the corner colour, `index` null while they choose. */
export function cornerPanel(side: 'blue' | 'red', index: number | null, waiting: string, tag = ''): HTMLElement {
  if (index === null) return h('section', { class: `corner ${side}` }, h('div', { class: 'flag' }), h('p', { class: 'who' }, waiting));
  const f = ROSTER[index];
  return h('section', { class: `corner ${side}` },
    h('div', { class: 'flag' }),
    h('h2', { class: f.last.length + tag.length > 12 ? 'long' : '' }, h('small', {}, f.nickname ? `${f.first} “${f.nickname}”` : f.first), f.last, tag),
    h('p', {}, h('span', { class: 'who' }, `${f.style.archetype}, ${f.stance === Stance.Southpaw ? 'southpaw' : 'orthodox'}`), h('br'), f.from, f.from && f.record && ', ', f.record && h('span', { class: 'num', style: 'white-space:nowrap' }, f.record.replace(/-/g, '–'))),
    rulers(index), proscons(index));
}
export function pick<T extends string | number>(name: string, options: readonly (readonly [T, string])[], value: T, change: (v: T) => void, disabled = false): HTMLElement {
  const btns = options.map(([v, label]) => button(label, () => { btns.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v))); change(v); }, { 'aria-pressed': String(v === value), disabled }));
  return h('div', { class: 'pick', role: 'group', 'aria-label': name }, btns);
}
export const header = (title: string, back?: () => void, backLabel = 'Back'): HTMLElement =>
  h('header', { class: 'head' }, back && button(backLabel, back, { class: 'plain', data: { back: 1 } }), h('h1', {}, title));
