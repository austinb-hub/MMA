/** On the way into somebody's room, and when that did not work. */
import type { Screen } from '../../app/screen';
import { button, h } from '../dom';
import { page } from '../parts';

export interface WaitScreen extends Screen { busy(text: string): void; error(text: string, retry?: () => void, code?: () => void, retryLabel?: string): void }
export function waitScreen(title: string, back: () => void): WaitScreen {
  const line = h('p', { role: 'status', class: 'soft' }), el = page(title, back, line), head = el.querySelector('h1')!, body = el.querySelector('.body')!;
  return {
    el, shot: 'face',
    busy(t) { line.textContent = t; },
    error(t, retry, code, retryLabel = 'Try again') {
      el.classList.add('failed'); head.textContent = 'Not connected'; body.replaceChildren(h('p', { class: 'alert', role: 'alert' }, t), h('div', { class: 'row ways' }, retry && button(retryLabel, retry, { class: 'main', data: { first: 1 } }), code && button('Enter a code', code), button('Main menu', back)));
      body.querySelector('button')?.focus();
    },
  };
}
/** For when the friend read the code out instead of sending the link. */
export function codeScreen(code: string, join: (code: string) => void, back: () => void): Screen {
  const room = h('input', { class: 'input code', id: 'code', maxlength: 5, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-label': 'Room code', value: code }), go = (): void => { if (room.value.length === 5) join(room.value); else room.focus(); };
  room.addEventListener('input', () => { room.value = room.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); if (room.value.length === 5) go(); });
  room.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  return { shot: 'blue', el: page('Enter a code', back, h('div', { class: 'row ways' }, room, button('Join', go, { class: 'main' }))), enter() { room.focus(); } };
}
