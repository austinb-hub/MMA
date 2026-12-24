import type { Screen } from '../../app/screen';
import { Btn } from '../../shared/input';
import type { InputManager } from '../../input';
import { ACTIONS, ACTION_LABEL, RESERVED, codeLabel, defaults, rebind, type Action, type Device } from '../../input';
import { COMBO_BOOK, STRIKES, buttonsFor, type BookCombo } from '../../sim/combat';
import { STRIKE_MAP } from '../../sim/combat/strikemap';
import { button, h } from '../dom';
import { comboKeys, keyFor, keys } from '../hints';
import { page, pick } from '../parts';

type Tab = 'moves' | 'combos' | 'bindings';
const { LeadKick, RearKick, Power, Mod, Body } = Btn;
/** Every technique with the keys that throw it, read from the simulation's own strike map; and rebinding. */
export function controlsScreen(input: InputManager, back: () => void): Screen {
  let tab: Tab = 'moves', dev: Device = input.device;
  const body = h('div'), note = h('p', { role: 'status', class: 'soft' });
  const move = (label: string, k: string[], extra = ''): HTMLElement => h('tr', {}, h('td', {}, label, extra && h('span', { class: 'soft' }, ` ${extra}`)), h('td', {}, keys(k)));
  const K = (...a: Action[]): string[] => a.map((x) => keyFor(input, x));
  const table = (title: string, rows: HTMLElement[]): HTMLElement => h('section', {}, h('h3', {}, title), h('table', {}, h('tbody', {}, rows)));

  /** Loaded versions of the same technique are explained once instead of filling the table. */
  const seen = (rows: typeof STRIKE_MAP): typeof STRIKE_MAP => rows.filter((e, i) => rows.findIndex((x) => x.strike === e.strike && x.button === e.button) === i);
  const strikes = (kick: boolean): HTMLElement[] => seen(STRIKE_MAP.filter((e) => ((e.button & (LeadKick | RearKick)) !== 0) === kick)).map((e) => {
    const alt = e.close !== undefined ? `(${STRIKES[e.close].name.toLowerCase()} up close)` : e.far !== undefined ? `(${STRIKES[e.far].name.toLowerCase()} from outside)` : '';
    return move(STRIKES[e.strike].name, comboKeys(input, e.mods | e.button), alt);
  });
  const moves = (): HTMLElement => h('div', { class: 'moves' },
    table('Punches and elbows', strikes(false)), table('Kicks and knees', strikes(true)),
    table('Defence and feet', [
      move('High guard', K('guard'), '(hold)'), move('Low guard', K('guard', 'body'), '(hold)'), move('Parry a straight punch', K('guard'), '(as it arrives)'),
      move('Check a kick', K('guard', 'leadKick'), '(or rear kick)'), move('Catch a body kick', K('guard', 'body'), '(as it arrives)'),
      move('Slip', K('head', 'up'), '(or down)'), move('Pull back', K('head', 'left')), move('Duck', K('head', 'right')),
      move('Explosive step', K('burst'), '(with a direction)'), move('Feint', K('disengage'), '(just after starting a strike)'), move('Switch stance', K('switchStance')),
    ]),
    table('Grappling', [
      move('Tie up, or double leg from range', K('grapple')), move('Double leg', K('body', 'grapple')), move('Single leg', K('body', 'mod', 'grapple')), move('Double collar tie', K('mod', 'grapple')),
      move('Advance, pass, trip or escape', K('grapple'), '(with a direction)'), move('The second option that way', K('mod', 'grapple'), '(with a direction)'), move('The same, all out', K('burst'), '(with a direction)'),
      move('Start or squeeze a submission', K('sub')), move('Let go, break or stand up', K('disengage')), move('Hand fight and frame', K('guard'), '(hold)'),
    ]),
    table('With any strike', [move('More power', comboKeys(input, Power), '(hold)'), move('To the body', comboKeys(input, Body), '(hold)'), move('Hooks and teeps', comboKeys(input, Mod), '(hold)')]));

  /** The whole combo book, press by press. */
  const combos = (): HTMLElement => {
    const row = (b: BookCombo): HTMLElement => h('tr', {}, h('td', {}, b.name, b.ends !== undefined && h('small', {}, b.steps.map((x, i) => (i ? STRIKES[x].name.toLowerCase() : STRIKES[x].name)).join(', '))), h('td', { class: 'combo' }, b.steps.map((x) => h('span', { class: 'press' }, keys(comboKeys(input, buttonsFor(x)))))));
    const plain = COMBO_BOOK.filter((b) => b.ends === undefined), special = COMBO_BOOK.filter((b) => b.ends !== undefined), ends = [...new Set(special.map((b) => b.ends!))];
    return h('div', {},
      h('h3', { class: 'part' }, 'Special endings'), h('div', { class: 'moves book' }, ends.map((e) => table(STRIKES[e].name, special.filter((b) => b.ends === e).map(row)))),
      h('h3', { class: 'part' }, 'Basic combos'), h('div', { class: 'moves book' },
        table('Two strikes', plain.filter((b) => b.steps.length === 2).map(row)), table('Three and four strikes', plain.filter((b) => b.steps.length > 2).map(row))),
    );
  };
  const bindings = (): HTMLElement => {
    const b = input.bindings[dev];
    // Sticks are fixed: a stick is not something you press.
    const rows = ACTIONS.filter((a) => !(dev === 'gamepad' && ['up', 'down', 'left', 'right', 'head'].includes(a))).map((a) => {
      const shown = b[a].map(codeLabel).join(' or ') || 'Not set', val = h('kbd', {}, shown);
      const btn = h('button', { type: 'button', class: 'bind', 'aria-label': `${ACTION_LABEL[a]}, ${shown}. Change.` }, h('span', {}, ACTION_LABEL[a]), val);
      btn.addEventListener('click', () => {
        if (input.capture) return;
        btn.classList.add('wait'); val.textContent = dev === 'keyboard' ? 'Press a key' : 'Press a button';
        input.capture = (d, code) => {
          if (code === 'Escape') { input.capture = null; draw(); focusRow(a); return; }
          if (d !== dev) return;
          if (RESERVED.has(code)) { note.textContent = `${codeLabel(code)} is taken`; return; }
          input.capture = null;
          const lost = rebind(b, a, code), kept = input.setBindings(dev, b);
          draw(); focusRow(a);
          note.textContent = lost ? `${ACTION_LABEL[lost]} is not set` : kept ? '' : 'Not saved in this browser';
        };
      });
      btn.dataset.action = a;
      return btn;
    });
    return h('div', {},
      h('div', { class: 'row', style: 'margin-bottom:1rem' }, pick('Device', [['keyboard', 'Keyboard'], ['gamepad', 'Gamepad']] as const, dev, (d) => { dev = d; draw(); }), button('Restore defaults', () => { input.setBindings(dev, defaults(dev)); draw(); }, { class: 'plain' })),
      h('div', { class: 'binds' }, rows));
  };
  const focusRow = (a: Action): void => body.querySelector<HTMLElement>(`[data-action="${a}"]`)?.focus();
  const draw = (): void => { note.textContent = ''; body.replaceChildren(tab === 'moves' ? moves() : tab === 'combos' ? combos() : bindings()); };
  draw();
  return {
    shot: 'blue', el: page('Controls', back, h('div', { class: 'row' }, pick('Show', [['moves', 'Moves'], ['combos', 'Combos'], ['bindings', 'Keys']] as const, tab, (t) => { tab = t; draw(); }), note), body),
    dispose() { input.capture = null; },
  };
}
