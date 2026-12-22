/** Creating, joining and waiting in a private room. */
import type { Screen } from '../../app/screen';
import type { LobbyView } from '../../shared/lobby';
import { button, h } from '../dom';
import { header, mat, pick } from '../parts';

export interface JoinActions { create(name: string): void; join(code: string, name: string): void; back(): void }
export interface JoinScreen extends Screen { busy(text: string | null): void; error(text: string): void }
export function joinScreen(name: string, code: string, act: JoinActions): JoinScreen {
  const who = h('input', { class: 'input', id: 'name', maxlength: 18, autocomplete: 'nickname', spellcheck: 'false', value: name });
  const room = h('input', { class: 'input code', id: 'code', maxlength: 5, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: code, 'aria-describedby': 'codehelp' });
  const msg = h('p', { class: 'alert', role: 'alert', hidden: true }), status = h('p', { role: 'status' });
  const nameOr = (): string => who.value.trim() || 'Fighter';
  const say = (t: string): void => { msg.textContent = t; msg.hidden = false; };
  const create = button('Create a room', () => act.create(nameOr()), { class: code ? '' : 'main' });
  const tryJoin = (): void => {
    const c = room.value.trim().toUpperCase();
    if (c.length !== 5) { say('Room codes have five characters. Check the one your friend sent.'); room.focus(); return; }
    act.join(c, nameOr());
  };
  const join = button('Join room', tryJoin, { class: code ? 'main' : '' });
  room.addEventListener('input', () => { room.value = room.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  const enter = (e: KeyboardEvent): void => { if (e.key === 'Enter') { e.preventDefault(); if (room.value) tryJoin(); else act.create(nameOr()); } };
  who.addEventListener('keydown', enter); room.addEventListener('keydown', enter);
  const joining = h('section', { class: 'stack', style: 'gap:1rem;align-items:flex-start' },
    h('h2', { style: 'font-size:1.5rem' }, code ? 'You have been called out' : 'Join a friend'),
    h('div', { class: 'field' }, h('label', { for: 'code' }, 'Room code'), room, h('span', { id: 'codehelp', class: 'soft' }, 'Five letters or numbers from your friend.')), join);
  const creating = h('section', { class: 'stack', style: 'gap:1rem;align-items:flex-start' },
    h('h2', { style: 'font-size:1.5rem' }, code ? 'Or open your own room' : 'Start a room'),
    h('p', { class: 'note' }, 'You get a link to send. Your friend opens it and lands in the same room, with nothing to install.'), create);
  return {
    el: h('main', { class: 'screen scroll' }, mat(), header('Play a friend', act.back),
      h('div', { class: 'field', style: 'max-width:22rem;margin-bottom:2rem' }, h('label', { for: 'name' }, 'Your name'), who),
      h('div', { class: 'lobby' }, code ? [joining, creating] : [creating, joining]), h('div', { style: 'margin-top:2rem' }, msg, status)),
    enter() { (name ? (code ? join : create) : who).focus(); },
    busy(t) { create.disabled = join.disabled = t !== null; status.textContent = t ?? ''; if (t) msg.hidden = true; },
    error(t) { create.disabled = join.disabled = false; status.textContent = ''; say(t); },
  };
}

export interface LobbyActions { leave(): void; rounds(r: 1 | 3 | 5): void; length(s: number): void }
export interface LobbyScreen extends Screen { update(v: LobbyView): void }
export function lobbyScreen(first: LobbyView, act: LobbyActions): LobbyScreen {
  const link = h('input', { class: 'input', readonly: true, value: first.inviteUrl, 'aria-label': 'Invite link', on: { focus: () => link.select() } });
  let revert = 0;
  const copy = button('Copy invite link', () => {
    const done = (ok: boolean): void => {
      copy.textContent = ok ? 'Invite link copied' : 'Press Ctrl or Cmd with C to copy';
      if (!ok) { link.focus(); link.select(); }
      clearTimeout(revert); revert = window.setTimeout(() => { copy.textContent = 'Copy invite link'; }, 2500);
    };
    // Browsers allow clipboard writes only on HTTPS and localhost. On a LAN address, select the text instead.
    if (navigator.clipboard) navigator.clipboard.writeText(link.value).then(() => done(true), () => done(false)); else done(false);
  }, { class: 'main', data: { first: 1 } });
  const seats = h('div', { class: 'seats' }), rules = h('div', { class: 'stack' });
  let rulesKey = '';
  const update = (v: LobbyView): void => {
    if (link.value !== v.inviteUrl) link.value = v.inviteUrl;
    seats.replaceChildren(...v.players.map((p, i) => p
      ? h('div', { class: `seat ${i ? 'red' : ''}` }, h('strong', {}, p.name), h('span', { class: 'soft num' }, i === v.you ? 'You' : p.connected ? `${Math.round(p.ping)} ms` : 'Reconnecting'))
      : h('div', { class: `seat empty ${i ? 'red' : ''}` }, h('span', {}, 'Waiting for your friend to open the link'))));
    const host = v.you === 0, key = `${v.rounds}|${v.roundSeconds}|${host}`;
    if (key === rulesKey) return;
    rulesKey = key;
    const line = (label: string, el: HTMLElement): HTMLElement => h('div', { class: 'row' }, h('span', { style: 'width:5rem;font-weight:620' }, label), el);
    rules.replaceChildren(
      line('Rounds', pick('Rounds', [[1, 'One'], [3, 'Three'], [5, 'Five']] as const, v.rounds, act.rounds, !host)),
      line('Length', pick('Round length', [[120, '2 minutes'], [180, '3 minutes'], [300, '5 minutes']] as const, v.roundSeconds, act.length, !host)));
  };
  update(first);
  return {
    el: h('main', { class: 'screen scroll' }, mat(), header('Your room', act.leave, 'Leave room'),
      h('div', { class: 'lobby' },
        h('section', { class: 'stack', style: 'gap:1rem;align-items:flex-start' }, h('p', {}, 'Send this link, or read out the code.'), h('p', { class: 'roomcode', 'aria-label': `Room code ${[...first.code].join(' ')}` }, first.code), link, copy),
        h('section', { class: 'stack', style: 'gap:1.6rem' }, seats, rules))),
    update,
    dispose() { clearTimeout(revert); },
  };
}
