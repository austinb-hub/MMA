/** The browser gives the page no 3D. Says what to do about it, and carries on by itself as soon as it does. */
import type { Screen } from '../../app/screen';
import type { Card } from '../../app/graphics';
import { button, h } from '../dom';
import { page } from '../parts';

const RECHECK_MS = 4000;
interface Browser { name: string; settings: string; steps: string }
function browser(): Browser {
  const u = navigator.userAgent;
  if (/Firefox\//.test(u)) return { name: 'Firefox', settings: 'about:preferences', steps: 'scroll to Performance, tick “Use recommended performance settings” and restart Firefox' };
  if (/Edg\//.test(u)) return { name: 'Edge', settings: 'edge://settings/system', steps: 'turn on “Use graphics acceleration when available” and press Restart' };
  if (/Chrome\//.test(u)) return { name: 'Chrome', settings: 'chrome://settings/system', steps: 'turn on “Use graphics acceleration when available” and press Relaunch' };
  return { name: 'your browser', settings: '', steps: 'update it to the newest version' };
}
/** `check` asks the browser again; `go` continues with what the player was about to do. */
export function graphicsScreen(card: Card, check: () => Card, go: () => void, back: () => void, report: () => Promise<boolean>): Screen {
  const copy = button('Copy report', () => { void report().then((ok) => { copy.textContent = ok ? 'Copied' : 'Could not copy'; }); });
  const b = browser(), why = h('p', { class: 'soft' }, card.name), status = h('p', { role: 'status' });
  const copyable = (text: string): HTMLElement => { const c = button('Copy', () => { void navigator.clipboard?.writeText(text).then(() => { c.textContent = 'Copied'; }, () => {}); }, { class: 'plain' }); return h('span', { class: 'row', style: 'display:inline-flex;gap:0.6rem' }, h('kbd', { style: 'user-select:all' }, text), c); };
  let done = false, at = performance.now();
  const look = (asked: boolean): void => { if (done) return; const c = check(); if (c.ok) { done = true; go(); return; } why.textContent = c.name; if (asked) status.textContent = 'Still off'; };
  return {
    el: page('3D is turned off', back,
      h('ol', { class: 'steps' },
        h('li', {}, `Close every ${b.name === 'your browser' ? 'browser' : b.name} window and open it again`),
        h('li', {}, b.settings ? ['Open ', copyable(b.settings), `, ${b.steps}`] : b.steps),
        h('li', {}, /Edge/.test(b.name) ? 'Try Chrome or Firefox: ' : b.name === 'Chrome' ? 'Try Edge: ' : 'Try Chrome or Edge: ', copyable(location.href)),
        h('li', {}, 'Update the graphics driver')),
      h('div', { class: 'row ways' }, button('Check again', () => look(true), { class: 'main', data: { first: 1 } }), copy, status), why),
    // Some blocks run out by themselves after a minute or two.
    frame: (now) => { if (now - at > RECHECK_MS) { at = now; look(false); } },
  };
}
