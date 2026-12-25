/** Sliders, swatches and choices of the creator. Each knows how to read itself from a fighter again, so undo and presets need no redrawing. */
import type { CustomSpec, Field } from '../../shared/custom';
import { LONGEST, RANGE, cleanText, type Text } from '../../shared/custom';
import { hex } from '../../shared/customBuild';
import { h } from '../dom';

export interface Bench { /** the man as he is now */ get(): CustomSpec; /** Change him. `key` names the control: a drag on one slider is one step for undo. */ set(p: Partial<CustomSpec>, key: string): void }
export interface Control { el: HTMLElement; /** the setting behind a slider */ field?: Field; /** Show what he is now. */ sync(): void }

/** `ends`: what the slider means at either end. `text`: how the value reads. `span`: the part that is possible right now. */
export interface SliderOptions { ends?: readonly [string, string]; text?: (v: number) => string; span?: (s: CustomSpec) => [number, number]; big?: boolean; step?: number; value?: (s: CustomSpec) => number; put?: (v: number, s: CustomSpec) => Partial<CustomSpec>; min?: number; max?: number; note?: string; reset?: number }
const off = (v: number): string => (v === 0 ? '0' : v > 0 ? `+${v}` : `−${-v}`);
export function slider(b: Bench, f: Field, name: string, o: SliderOptions = {}): Control {
  const [lo, hi, start] = o.value ? [o.min!, o.max!, o.reset ?? o.min!] : RANGE[f], signed = lo < 0 && hi > 0 && !o.text, out = h('output', { class: 'num' }), text = o.text ?? (signed ? off : String), value = o.value ?? ((s: CustomSpec): number => s[f]);
  const i = h('input', { type: 'range', min: lo, max: hi, step: o.step ?? 1, 'aria-label': name, class: o.span ? 'span' : signed ? 'mid' : '' }), el = h('div', { class: `slide ${o.big ? 'big' : ''}` }, h('span', { class: 'n' }, name), out, i, o.ends && h('span', { class: 'ends', 'aria-hidden': 'true' }, h('i', {}, o.ends[0]), h('i', {}, o.ends[1])), o.note && h('p', { class: 'soft' }, o.note));
  const put = (v: number): void => { const s = b.get(); if (o.span) { const [a, z] = o.span(s); v = Math.max(a, Math.min(z, v)); } b.set(o.put ? o.put(v, s) : ({ [f]: v } as Partial<CustomSpec>), f + (o.value ? name : '')); };
  i.addEventListener('input', () => put(Number(i.value))); i.addEventListener('dblclick', () => put(start));
  const sync = (): void => { const s = b.get(), v = value(s); i.value = String(v); out.textContent = text(v); const pc = (x: number): string => `${(((x - lo) / (hi - lo)) * 100).toFixed(1)}%`; if (o.span) { const [a, z] = o.span(s); el.style.setProperty('--a', pc(a)); el.style.setProperty('--z', pc(z)); } }; sync(); return { el, sync, field: f };
}
export function choice(b: Bench, f: Field, name: string, options: readonly string[], also?: (v: number) => Partial<CustomSpec>, about?: readonly string[]): Control {
  const btns = options.map((t, v) => h('button', { type: 'button', class: 'btn', on: { click: () => b.set({ [f]: v, ...also?.(v) } as Partial<CustomSpec>, `${f}=${v}`) } }, about ? [h('strong', {}, t), h('span', {}, about[v])] : t)), el = h('div', { class: `choice ${about ? 'wide' : ''}`, role: 'group', 'aria-label': name }, h('span', { class: 'n' }, name), h('div', {}, btns));
  const sync = (): void => { const v = b.get()[f]; btns.forEach((x, i) => x.setAttribute('aria-pressed', String(i === v))); }; sync(); return { el, sync };
}
/** Several yes-or-no things kept in the bits of one number. */
export function ticks(b: Bench, f: Field, name: string, options: readonly string[]): Control {
  const btns = options.map((t, i) => h('button', { type: 'button', class: 'btn', on: { click: () => b.set({ [f]: b.get()[f] ^ (1 << i) } as Partial<CustomSpec>, `${f}=${i}`) } }, t)), el = h('div', { class: 'choice', role: 'group', 'aria-label': name }, h('span', { class: 'n' }, name), h('div', {}, btns)); const sync = (): void => { const v = b.get()[f]; btns.forEach((x, i) => x.setAttribute('aria-pressed', String(((v >> i) & 1) === 1))); }; sync(); return { el, sync };
}
/** Ready colours and, behind the last field, any other. */
export function colour(b: Bench, f: Field, name: string, ready: readonly number[]): Control {
  const btns = ready.map((c) => h('button', { type: 'button', class: 'dot', style: `--c:${hex(c)}`, 'aria-label': `${name} ${hex(c)}`, on: { click: () => b.set({ [f]: c } as Partial<CustomSpec>, `${f}=${c}`) } })), any = h('input', { type: 'color', 'aria-label': `${name}: any colour` }), el = h('div', { class: 'choice', role: 'group', 'aria-label': name }, h('span', { class: 'n' }, name), h('div', { class: 'dots' }, btns, any));
  any.addEventListener('input', () => b.set({ [f]: parseInt(any.value.slice(1), 16) } as Partial<CustomSpec>, f)); const sync = (): void => { const v = b.get()[f]; any.value = hex(v); btns.forEach((x, i) => x.setAttribute('aria-pressed', String(ready[i] === v))); }; sync(); return { el, sync };
}
/** `options`: value and name. */
export function select(b: Bench, f: Field, name: string, options: readonly (readonly [number, string])[]): Control { const i = h('select', { 'aria-label': name }, options.map(([v, t]) => h('option', { value: v }, t))), el = h('label', { class: 'choose' }, h('span', { class: 'n' }, name), i); i.addEventListener('change', () => b.set({ [f]: Number(i.value) } as Partial<CustomSpec>, `${f}=${i.value}`)); const sync = (): void => { i.value = String(b.get()[f]); }; sync(); return { el, sync }; }
/** Letters somebody types: only what can be sewn on gets through. */
export function letters(b: Bench, k: Text, name: string): Control {
  const i = h('input', { class: 'input', maxlength: LONGEST[k], autocomplete: 'off', spellcheck: 'false', 'aria-label': name, value: b.get()[k] }), el = h('label', { class: 'choose sewn' }, h('span', { class: 'n' }, name), i);
  const typed = (): void => { const raw = i.value, t = cleanText(raw, k), end = raw.endsWith(' ') ? ' ' : ''; if (t + end !== raw) { const c = cleanText(raw.slice(0, i.selectionStart ?? raw.length), k).length; i.value = t + end; i.setSelectionRange(c, c); } b.set({ [k]: t } as Partial<CustomSpec>, k); };
  i.addEventListener('input', (e) => { if (!(e as InputEvent).isComposing) typed(); }); i.addEventListener('compositionend', typed); const sync = (): void => { if (document.activeElement !== i && i.value !== b.get()[k]) i.value = b.get()[k]; }; return { el, sync };
}
/** A heading with what belongs under it. Closed ones stay out of the way. */
export const group = (title: string, kids: (Control | HTMLElement)[], open = true): { el: HTMLElement; controls: Control[] } => ({ el: h('details', { class: 'group', open }, h('summary', {}, title), kids.map((k) => (k instanceof HTMLElement ? k : k.el))), controls: kids.filter((k): k is Control => !(k instanceof HTMLElement)) });
