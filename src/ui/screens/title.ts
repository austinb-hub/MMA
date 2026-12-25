import type { Screen } from '../../app/screen';
import { button, h } from '../dom';

export interface TitleActions { online(): void; cpu(): void; local(): void; make(): void; lessons(): void; practice(): void; controls(): void; settings(): void; credits(): void }

/** The mat from straight above, a man in each corner. Everything is painted on it (app/cage.ts keeps it there). */
export function titleScreen(go: TitleActions, notice?: string): Screen {
  const small = (t: string, f: () => void): HTMLElement => button(t, f, { class: 'line' });
  return { shot: 'top', el: h('main', { class: 'screen title' }, h('h1', { class: 'sr' }, 'HEADKICKED'),
    h('div', { class: 'floor' }, h('div', { class: 'above' },
      button(['Play', h('br'), 'online'], go.online, { class: 'corner blue', data: { first: 1 }, 'aria-label': 'Play online' }), button(['Play', h('br'), 'CPU'], go.cpu, { class: 'corner red', 'aria-label': 'Play CPU' }), button('Play local', go.local, { class: 'neutral' }),
      h('nav', { class: 'six', 'aria-label': 'More' }, small('Create fighter', go.make), small('Learn to fight', go.lessons), small('Practice', go.practice), small('Controls', go.controls), small('Settings', go.settings), small('Credits', go.credits)))),
    notice && h('p', { class: 'alert notice', role: 'alert' }, notice)) };
}
