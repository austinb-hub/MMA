/** The browser gives the page no 3D. Says what to do about it, and carries on by itself as soon as it does. */
import type { Screen } from '../../app/screen';
import type { Card } from '../../app/graphics';
import { button, h } from '../dom';
import { header, mat } from '../parts';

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
export function graphicsScreen(card: Card, check: () => Card, go: () => void, back: () => void, report: () => Promise<boolean>, found: boolean): Screen {
  const copy = button('Copy report', () => { void report().then((ok) => { copy.textContent = ok ? 'Copied' : 'Could not copy'; }); });
  const b = browser(), why = h('p', { class: 'soft' }, card.name), status = h('p', { role: 'status' });
  const copyable = (text: string): HTMLElement => { const c = button('Copy', () => { void navigator.clipboard?.writeText(text).then(() => { c.textContent = 'Copied'; }, () => {}); }, { class: 'plain' }); return h('span', { class: 'row', style: 'display:inline-flex;gap:0.6rem' }, h('kbd', { style: 'user-select:all' }, text), c); };
  let done = false, at = performance.now();
  const look = (asked: boolean): void => { if (done) return; const c = check(); if (c.ok) { done = true; go(); return; } why.textContent = c.name; if (asked) status.textContent = 'Still blocked. Try the next step.'; };
  return {
    el: h('main', { class: 'screen scroll' }, mat(), header(`${b.name[0].toUpperCase()}${b.name.slice(1)} has turned 3D graphics off`, back, 'Main menu'),
      h('p', { class: 'note' }, found ? 'The game has found what your graphics driver trips over, and leaves it out from now on. The browser only has to be restarted once more. ' : '', 'The game itself is fine. After a graphics driver has crashed, or on a driver it does not trust, the browser refuses to draw 3D. One of these brings it back, quickest first:'),
      h('ol', { class: 'steps' },
        h('li', {}, h('strong', {}, 'Restart the browser. '), `Close every ${b.name === 'your browser' ? 'browser' : b.name} window, open it again and come back here.`),
        h('li', {}, h('strong', {}, 'Check one setting. '), b.settings ? ['Open ', copyable(b.settings), ` in a new tab, ${b.steps}.`] : `If that is not enough, ${b.steps}.`),
        h('li', {}, h('strong', {}, 'Try another browser. '), /Edge/.test(b.name) ? 'Chrome or Firefox: ' : b.name === 'Chrome' ? 'Edge is already on every Windows computer: ' : 'Chrome or Edge: ', copyable(location.href)),
        h('li', {}, h('strong', {}, 'Update the graphics driver '), 'from the website of Intel, AMD or NVIDIA, then restart the computer.')),
      h('div', { class: 'row', style: 'margin-top:1.4rem' }, button('Check again', () => look(true), { class: 'main', data: { first: 1 } }), copy, status), why),
    // Some blocks run out by themselves after a minute or two.
    frame: (now) => { if (now - at > RECHECK_MS) { at = now; look(false); } },
  };
}
