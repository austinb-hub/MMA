/** Getting two people into one room: waiting for a connection, typing a code, and the room itself. */
import type { Screen } from '../../app/screen';
import type { LobbyView } from '../../shared/lobby';
import { button, h } from '../dom';
import { header, mat, pick } from '../parts';

/** Something is on its way, or did not arrive. There is always a way on. */
export interface WaitScreen extends Screen { busy(text: string): void; error(text: string, retry?: () => void, code?: () => void, retryLabel?: string): void }
export function waitScreen(title: string, text: string, back: () => void): WaitScreen {
  const head = h('div', {}), body = h('div', { class: 'stack', style: 'gap:1.2rem;align-items:flex-start' });
  const put = (t: string, ...k: HTMLElement[]): void => { head.replaceChildren(header(t, back, 'Main menu')); body.replaceChildren(...k); };
  const line = h('p', { role: 'status', class: 'note' }, text); put(title, h('div', { class: 'pulse', 'aria-hidden': 'true' }), line);
  return {
    el: h('main', { class: 'screen scroll' }, mat(), head, body),
    busy(t) { line.textContent = t; },
    error(t, retry, code, retryLabel = 'Try again') {
      put('That did not work', h('p', { class: 'alert', role: 'alert' }, t), h('div', { class: 'row' }, ...(retry ? [button(retryLabel, retry, { class: 'main', data: { first: 1 } })] : []), ...(code ? [button('Enter a code', code)] : []), button('Main menu', back)));
      body.querySelector('button')?.focus();
    },
  };
}

/** For when the friend read the code out instead of sending the link. */
export function codeScreen(code: string, join: (code: string) => void, back: () => void): Screen {
  const room = h('input', { class: 'input code', id: 'code', maxlength: 5, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', value: code }), msg = h('p', { class: 'alert', role: 'alert', hidden: true });
  const go = (): void => { if (room.value.length === 5) { join(room.value); return; } msg.textContent = 'Room codes have five characters. Check the one your friend sent.'; msg.hidden = false; room.focus(); };
  room.addEventListener('input', () => { room.value = room.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); if (room.value.length === 5) go(); });
  room.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  return { el: h('main', { class: 'screen scroll' }, mat(), header('Join with a code', back), h('div', { class: 'stack', style: 'gap:1rem;align-items:flex-start' }, h('div', { class: 'field' }, h('label', { for: 'code' }, 'Five letters or numbers from your friend'), room), button('Join', go, { class: 'main' }), msg)), enter() { room.focus(); } };
}

/** Changes the name when the player is done typing, and never while he is. */
export function nameField(name: string, change: (n: string) => void): HTMLElement {
  const i = h('input', { class: 'input', id: 'name', maxlength: 18, autocomplete: 'nickname', spellcheck: 'false', value: name, placeholder: 'Optional' });
  i.addEventListener('change', () => change(i.value.trim())); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } });
  return h('div', { class: 'row who' }, h('label', { for: 'name' }, 'Your name'), i);
}

export interface LobbyActions { leave(): void; name(n: string): void; rounds(r: 1 | 3 | 5): void; length(s: number): void }
export interface LobbyScreen extends Screen { update(v: LobbyView): void; /** Puts the link on the clipboard. */ copy(): void }
/** Only the player who opened the room sees this: whoever follows the link fills it, and both go on to choose. */
export function lobbyScreen(first: LobbyView, name: string, peer: boolean, act: LobbyActions): LobbyScreen {
  const link = h('input', { class: 'input', readonly: true, value: first.inviteUrl, 'aria-label': 'Invite link', on: { focus: () => link.select() } }), told = h('h2', { role: 'status' }, 'Send this link to your friend');
  const copy = (): void => {
    const no = (): void => { told.textContent = 'Send this link to your friend'; };
    // Browsers allow clipboard writes only on HTTPS and localhost, and only right after a click.
    if (navigator.clipboard) navigator.clipboard.writeText(link.value).then(() => { told.textContent = 'Link copied. Paste it to your friend'; }, no); else { link.focus(); link.select(); no(); }
  };
  const button1 = button('Copy the link', copy, { class: 'main', data: { first: 1 } }), rules = h('div', { class: 'stack' }); let key = '';
  const update = (v: LobbyView): void => {
    if (link.value !== v.inviteUrl) link.value = v.inviteUrl;
    const k = `${v.rounds}|${v.roundSeconds}`; if (k === key) return; key = k;
    rules.replaceChildren(
      pick('Rounds', [[1, '1 round'], [3, '3 rounds'], [5, '5 rounds']] as const, v.rounds, act.rounds),
      pick('Round length', [[120, '2 minutes'], [180, '3 minutes'], [300, '5 minutes']] as const, v.roundSeconds, act.length));
  };
  update(first);
  return {
    el: h('main', { class: 'screen scroll' }, mat(), header('Play a friend', act.leave, 'Leave room'),
      h('div', { class: 'invite' }, told, h('div', { class: 'row' }, link, button1),
        h('p', { class: 'note' }, 'The fight is ready the moment they open it. Nothing to install.', peer ? ' Keep this tab open: the match runs on your computer.' : ''),
        h('div', { class: 'row waiting' }, h('span', { class: 'pulse', 'aria-hidden': 'true' }), h('strong', {}, 'Waiting for your friend')),
        nameField(name, act.name), rules,
        h('p', {}, 'Or read out the code: ', h('strong', { class: 'roomcode', 'aria-label': `Room code ${[...first.code].join(' ')}` }, first.code)))),
    update, copy,
  };
}
