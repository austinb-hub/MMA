import type { Screen } from '../../app/screen';
import { Btn } from '../../shared/input';
import type { InputManager } from '../../input';
import { ACTIONS, ACTION_LABEL, RESERVED, SLOTS, boundTo, codeLabel, defaults, deviceOf, rebind, share, unbind, type Action, type Layout } from '../../input';
import { ENDINGS, STRIKES } from '../../sim/combat';
import { STRIKE_MAP } from '../../sim/combat/strikemap';
import { button, h } from '../dom';
import { cap, glyph } from '../glyphs';
import { comboKeys, keyFor, keys, type Reader } from '../hints';
import { padPicture } from '../padPicture';
import { page, pick } from '../parts';

type Tab = 'moves' | 'combos' | 'bindings';
const { LeadPunch, RearPunch, LeadKick, RearKick, Power, Mod, Body } = Btn;
/** Every technique with the keys that throw it, read from the simulation's own strike map; and rebinding. */
export function controlsScreen(input: InputManager, back: () => void): Screen {
  let tab: Tab = 'moves', dev: Layout = input.device, was = input.device, drawnAt = input.version, over = false, giveUp = 0;
  const body = h('div'), head = h('div', { class: 'row' }), note = h('p', { role: 'status', class: 'soft' }), look: Reader = { get bindings() { const b = input.layouts[dev]; return { keyboard: b, gamepad: b }; }, get device() { return deviceOf(dev); }, get mirror() { return dev === 'right' || dev === 'second'; } }, map = padPicture(input, () => dev);
  const move = (label: string, k: string[], extra = ''): HTMLElement => h('tr', {}, h('td', {}, label, extra && h('span', { class: 'soft' }, ` ${extra}`)), h('td', {}, keys(k)));
  const K = (...a: Action[]): string[] => a.map((x) => keyFor(look, look.mirror && x === 'left' ? 'right' : look.mirror && x === 'right' ? 'left' : x));
  const table = (title: string, rows: HTMLElement[]): HTMLElement => h('section', {}, h('h3', {}, title), h('table', {}, h('tbody', {}, rows)));

  /** Loaded versions of the same technique are explained once instead of filling the table. */
  const seen = (rows: typeof STRIKE_MAP): typeof STRIKE_MAP => rows.filter((e, i) => rows.findIndex((x) => x.strike === e.strike && x.button === e.button) === i);
  const strikes = (kick: boolean): HTMLElement[] => seen(STRIKE_MAP.filter((e) => ((e.button & (LeadKick | RearKick)) !== 0) === kick)).map((e) => {
    const alt = e.close !== undefined ? `(${STRIKES[e.close].name.toLowerCase()} up close)` : e.far !== undefined ? `(${STRIKES[e.far].name.toLowerCase()} from outside)` : '';
    return move(STRIKES[e.strike].name, comboKeys(look, e.mods | e.button), alt);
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
    table('With any strike', [move('More power', comboKeys(look, Power), '(hold)'), move('To the body', comboKeys(look, Body), '(hold)'), move('Hooks and teeps', comboKeys(look, Mod), '(hold)'), move('Spin or jump', comboKeys(look, Mod | Power), '(hold both)')]));

  /** The rule as buttons, a few that show it, and the twelve special ends where their buttons are. */
  const combos = (): HTMLElement => {
    const side = (...a: Action[]): HTMLElement => h('span', { class: 'press' }, a.map((x) => cap(keyFor(look, x)))), left = (): HTMLElement => side('leadPunch', 'leadKick'), right = (): HTMLElement => side('rearPunch', 'rearKick');
    const row = (name: string, ...press: number[]): HTMLElement => h('tr', {}, h('td', {}, name), h('td', { class: 'combo' }, press.map((b) => h('span', { class: 'press' }, keys(comboKeys(look, b))))));
    const mods = [Power, Power | Body, Power | Mod], limbs = [LeadPunch, RearPunch, LeadKick, RearKick];
    return h('div', { class: 'combopage' },
      h('h3', {}, 'Change sides'), h('p', { class: 'rule' }, left(), right(), left(), right()),
      h('div', { class: 'moves book' }, h('table', {}, h('tbody', {}, row('One-two', LeadPunch, RearPunch), row('One-two, hook', LeadPunch, RearPunch, LeadPunch), row('One-two, hook, low kick', LeadPunch, RearPunch, LeadPunch, RearKick), row('Double jab, cross', LeadPunch, LeadPunch, RearPunch), row('One-two, low kick', LeadPunch, RearPunch, RearKick), row('Low kick, hook', RearKick, LeadPunch)))),
      h('h3', {}, 'Special finish, third hit or later'),
      h('table', { class: 'ends' }, h('thead', {}, h('tr', {}, h('th', {}), mods.map((m) => h('th', {}, keys(comboKeys(look, m)))))), h('tbody', {}, limbs.map((b, l) => h('tr', {}, h('th', {}, keys(comboKeys(look, b))), ENDINGS[l].map((e) => h('td', {}, STRIKES[e].name)))))));
  };
  /** Waiting for a button. It gives up by itself: on a controller there is no other key that always means no. */
  const ask = (a: Action, slot: number, btn: HTMLElement): void => {
    if (input.capture) return; note.textContent = '';
    const stop = (): void => { clearTimeout(giveUp); input.capture = null; draw(); focus(a, slot); };
    btn.classList.add('wait'); btn.replaceChildren(deviceOf(dev) === 'keyboard' ? 'Press a key' : 'Press a button'); giveUp = window.setTimeout(stop, 8000);
    input.capture = (d, code) => {
      if (code === 'Escape' || (d === 'gamepad' && code === 'b9')) { stop(); return; }
      if (d !== deviceOf(dev)) return;
      if (RESERVED.has(code)) { note.textContent = `${codeLabel(code)} is taken`; return; }
      const b = input.layouts[dev], old = boundTo(b, a)[slot], half = dev === 'left' ? 'right' : dev === 'right' ? 'left' : null, mine = rebind(b, a, code, slot), his = half && share(input.layouts[half], code, old), other = mine ?? his, kept = input.setBindings(dev, b); stop();
      note.textContent = other ? `${mine ? '' : half === 'left' ? 'Left side, ' : 'Right side, '}${ACTION_LABEL[other]}: ${input.layouts[mine ? dev : half!][other].map(codeLabel).join(' or ') || 'not set'}` : kept ? '' : 'Not saved in this browser';
    };
  };
  const bindings = (): HTMLElement => {
    const pad = deviceOf(dev) === 'gamepad', b = input.layouts[dev];
    const rows = ACTIONS.map((a) => {
      const own = boundTo(b, a), stick = pad && (a === 'head' ? cap('pad:rs') : ['up', 'down', 'left', 'right'].includes(a) ? cap(`pad:ls-${a}`) : null);
      return h('div', { class: 'bind' }, h('span', {}, ACTION_LABEL[a]), stick, Array.from({ length: SLOTS }, (_, i) => {
        const c = own[i], btn = h('button', { type: 'button', class: `slot ${c ? '' : 'none'}`, data: { action: a, slot: i }, disabled: i > own.length, 'aria-label': `${ACTION_LABEL[a]}${i ? ', second' : ''}, ${c ? codeLabel(c) : 'not set'}. Change.` }, c ? (pad ? glyph(c) : h('kbd', {}, codeLabel(c))) : '+');
        btn.addEventListener('click', () => ask(a, i, btn)); return i && c ? h('span', { class: 'two' }, btn, h('button', { type: 'button', class: 'off', 'aria-label': `${ACTION_LABEL[a]}: remove ${codeLabel(c)}`, on: { click: () => { unbind(b, a, i); input.setBindings(dev, b); draw(); focus(a, i); } } }, '×')) : btn;
      }));
    });
    const p = input.prefs, line = (label: string, ...what: HTMLElement[]): HTMLElement[] => [h('dt', {}, label), h('dd', {}, what)], dead = h('input', { type: 'range', min: 5, max: 50, step: 1, value: Math.round(p.dead * 100), 'aria-label': 'Dead zone' }), out = h('span', { class: 'num', style: 'width:3rem' }, dead.value);
    dead.addEventListener('input', () => { out.textContent = dead.value; input.setPrefs({ dead: Number(dead.value) / 100 }); drawnAt = input.version; });
    return h('div', {},
      pad && map.el, h('div', { class: 'binds' }, rows),
      h('div', { class: 'row ways' }, button('Restore defaults', () => { input.setBindings(dev, defaults(dev)); draw(); body.querySelector<HTMLElement>('.ways button')?.focus(); })),
      pad && h('dl', { class: 'options padset' },
        line('Move with', pick('Move with', [[0, 'Left stick'], [1, 'Right stick']] as const, Number(p.swapped), (v) => input.setPrefs({ swapped: v === 1 }))),
        line('Dead zone', h('div', { class: 'row' }, dead, out)),
        line('Vibration', pick('Vibration', [[1, 'On'], [0, 'Off']] as const, Number(p.rumble), (v) => { input.setPrefs({ rumble: v === 1 }); })),
        line('Button icons', pick('Button icons', [['auto', 'Automatic'], ['xbox', 'Xbox'], ['playstation', 'PlayStation'], ['nintendo', 'Nintendo']] as const, p.icons, (v) => input.setPrefs({ icons: v })))));
  };
  const focus = (a: Action, slot: number): void => (body.querySelector<HTMLElement>(`[data-action="${a}"][data-slot="${slot}"]:not([disabled])`) ?? body.querySelector<HTMLElement>(`[data-action="${a}"]`))?.focus();
  const TABS = [['moves', 'Moves'], ['combos', 'Combos'], ['bindings', 'Change buttons']] as const;
  /** Redrawn with the page, and whoever stood on one of the choices goes on standing there. */
  const top = (): void => { const at = head.contains(document.activeElement) ? document.activeElement!.textContent : null; head.replaceChildren(h('div', { class: 'turn2' }, pick('Show', TABS, tab, (t) => { tab = t; draw(); })), pick('Device', [['keyboard', 'Keyboard'], ['gamepad', 'Controller'], ['left', 'Left side'], ['right', 'Right side'], ['second', 'Controller 2']] as const, dev, (d) => { dev = d; draw(); }), note); if (at) [...head.querySelectorAll<HTMLElement>('button')].find((x) => x.textContent === at)?.focus(); };
  const draw = (): void => { drawnAt = input.version; note.textContent = ''; top(); body.replaceChildren(tab === 'moves' ? moves() : tab === 'combos' ? combos() : bindings()); };
  draw();
  // It follows whatever he picks up, and shows on the picture what he presses. Its own clock, because the pause menu has none.
  const tick = (): void => {
    if (over) return; requestAnimationFrame(tick); if (tab === 'bindings' && deviceOf(dev) === 'gamepad') map.show(input.padButtons);
    if (input.capture) return; if (input.device !== was) { was = input.device; if (deviceOf(dev) !== was) { dev = was; const inside = body.contains(document.activeElement); draw(); if (inside) head.querySelector<HTMLElement>('button')?.focus(); return; } }
    if (drawnAt !== input.version) { const k = (document.activeElement as HTMLElement | null)?.textContent, inside = body.contains(document.activeElement); draw(); if (inside) [...body.querySelectorAll<HTMLElement>('button')].find((x) => x.textContent === k)?.focus(); }
  }; requestAnimationFrame(tick);
  return {
    shot: 'blue', el: page('Controls', back, head, body),
    nav(n) {
      const here = document.activeElement, list = here?.closest('.binds');
      // In the list, left and right stay on their line.
      if (list && (n === 'left' || n === 'right')) { const y = here!.getBoundingClientRect(), line = [...list.querySelectorAll<HTMLElement>('button:not([disabled])')].filter((x) => Math.abs(x.getBoundingClientRect().top + x.offsetHeight / 2 - y.top - y.height / 2) < 14); line[line.indexOf(here as HTMLElement) + (n === 'right' ? 1 : -1)]?.focus(); return true; }
      if (list && n === 'down' && !here!.closest('.bind')!.nextElementSibling?.nextElementSibling) { body.querySelector<HTMLElement>('.ways button')?.focus(); return true; }
      if (n !== 'tabPrev' && n !== 'tabNext') return false; const i = TABS.findIndex((t) => t[0] === tab); tab = TABS[(i + (n === 'tabNext' ? 1 : -1) + TABS.length) % TABS.length][0]; draw(); body.closest('.body')?.scrollTo(0, 0); [...head.querySelectorAll<HTMLElement>('button')][TABS.findIndex((t) => t[0] === tab)]?.focus(); return true; },
    dispose() { over = true; clearTimeout(giveUp); input.capture = null; },
  };
}
