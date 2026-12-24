/** Pieces several screens share. */
import { h, button, type Child } from './dom';
import { ratings } from './ratings';

export function rulers(index: number): HTMLElement {
  const lo = 30, at = (v: number): string => `left:${(((v - lo) / (100 - lo)) * 100).toFixed(1)}%`;
  return h('div', { class: 'rulers' }, ratings(index).flatMap((r) => [
    h('span', { title: r.phase.hint }, r.phase.name),
    h('span', { class: 'ruler', 'aria-hidden': 'true' }, r.field.map((v) => h('i', { style: at(v) })), h('b', { style: at(r.value) })),
    h('span', { class: 'word' }, r.word),
  ]));
}
export function pick<T extends string | number>(name: string, options: readonly (readonly [T, string])[], value: T, change: (v: T) => void, disabled = false): HTMLElement {
  const btns = options.map(([v, label]) => button(label, () => { btns.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === v))); change(v); }, { 'aria-pressed': String(v === value), disabled }));
  return h('div', { class: 'pick', role: 'group', 'aria-label': name }, btns);
}
/** The black bar over a page and what is under it, beside a man in the cage. `wide`: a page with a lot on it. */
export const page = (title: string, back: (() => void) | null, ...kids: Child[]): HTMLElement =>
  h('main', { class: 'screen page' }, h('header', { class: 'bar' }, back && button('Back', back, { class: 'back', data: { back: 1 } }), h('h1', {}, title)), h('div', { class: 'body' }, kids));
