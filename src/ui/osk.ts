/** Letters for somebody who holds a controller and nothing else. */
import { CODE_ALPHABET } from '../net/protocol';
import { padName, menuButtons } from '../input/pads';
import type { NavIntent } from '../input';
import { button, h } from './dom';
import { glyph } from './glyphs';
import { moveFocus } from './focus';

export interface Osk { readonly el: HTMLElement; nav(n: NavIntent, repeat: boolean): boolean; close(): void }
export function osk(field: HTMLInputElement, host: HTMLElement, sound: (s: 'move' | 'confirm' | 'back') => void, done: () => void): Osk {
  // The page behind may write its own value into the field while this is open, so what counts is kept here.
  let v = field.value, big = !v; const code = field.classList.contains('code'), max = field.maxLength > 0 ? field.maxLength : 40, show = h('p', { class: 'typed', role: 'status' });
  const rows = code ? [CODE_ALPHABET.slice(0, 9), CODE_ALPHABET.slice(9, 18), CODE_ALPHABET.slice(18)] : ['1234567890', 'qwertyuiop', "asdfghjkl'", 'zxcvbnm-.'];
  const put = (): void => { field.value = v; field.dispatchEvent(new Event('input', { bubbles: true })); }, draw = (): void => { show.textContent = v || ' '; for (const b of keys) { const k = b.dataset.k!; b.textContent = big ? k.toUpperCase() : k; } };
  const add = (c: string): void => { if (v.length >= max) return; v += c; big = !code && (c === ' ' || c === '-'); draw(); put(); }, erase = (): void => { v = v.slice(0, -1); if (!v) big = !code; draw(); put(); };
  const letter = (k: string): HTMLButtonElement => button(k, () => add(big ? k.toUpperCase() : k), { data: { k } }), lines = rows.map((r) => h('div', { class: 'line' }, [...r].map(letter))), keys = lines.flatMap((l) => [...l.children] as HTMLButtonElement[]);
  const close = (): void => { if (!el.isConnected) return; el.remove(); done(); if (field.isConnected) { field.focus(); field.value = v; field.dispatchEvent(new Event('change', { bubbles: true })); } };
  const tools = h('div', { class: 'line tools' }, !code && button('Shift', () => { big = !big; draw(); }), !code && button('Space', () => add(' '), { class: 'space' }), button([glyph('b2'), 'Delete'], erase, { 'aria-label': `Delete, ${padName('b2')}` }), button([glyph('b9'), 'Done'], close, { class: 'main', 'aria-label': `Done, ${padName('b9')}` }));
  const el = h('div', { class: 'osk', role: 'dialog', 'aria-label': field.getAttribute('aria-label') ?? 'Text' }, show, lines, tools); host.append(el); if (code) big = false; draw(); keys[code ? 0 : 10].focus(); void menuButtons;
  return { el, close, nav(n, repeat) {
    if (n === 'erase') { erase(); sound('back'); } else if (n === 'back' || n === 'pause') { if (!repeat) { sound('back'); close(); } }
    else if (n === 'confirm') { const e = document.activeElement; if (!repeat && e instanceof HTMLElement && el.contains(e)) { sound('confirm'); e.click(); } }
    else if (n === 'tabPrev' || n === 'tabNext') { /* nothing to turn */ } else if (moveFocus(el, n) && !repeat) sound('move');
    return true;
  } };
}
