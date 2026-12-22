import type { Screen } from '../../app/screen';
import { ROSTER } from '../../data/roster';
import { button, fitType, h } from '../dom';
import { mat } from '../parts';
import type { PreviewHost } from '../previewHost';

export interface TitleActions { friend(): void; cpu(): void; lessons(): void; practice(): void; controls(): void; settings(): void }

/** The door. Two men from one division are already standing there. */
export function titleScreen(go: TitleActions, preview: PreviewHost, pair: [number, number], notice?: string, newcomer = false): Screen {
  const hooks = [h('div', { class: 'slab' }), h('div', { class: 'slab red' })] as const;
  const el = h('main', { class: 'screen title' }, mat(),
    h('div', { class: 'poster' }, hooks, h('div', { class: 'billing' }, pair.map((i) => h('div', {}, h('small', {}, ROSTER[i].first), h('span', { class: 'fit', data: { max: 5.4 } }, ROSTER[i].last))))),
    h('div', { class: 'stack', style: 'justify-content:space-between;z-index:1' },
      h('div', {}, h('h1', { class: 'wordmark' }, 'CAGE', h('br'), 'WORK'), h('p', { style: 'margin-top:1rem;max-width:19rem' }, 'Mixed martial arts, one on one, in the browser. Send a friend a link and fight.')),
      h('nav', { class: 'menu stack', 'aria-label': 'Main menu' },
        notice && h('p', { class: 'alert', role: 'alert' }, notice),
        button('Play a friend', go.friend, { class: 'main', data: { first: 1 } }),
        button('Fight the CPU', go.cpu),
        button(newcomer ? ['Learn to fight', h('small', {}, 'New here? Start with this')] : 'Learn to fight', go.lessons),
        button('Open gym', go.practice),
        h('div', { class: 'row', style: 'gap:1.6rem' }, button('Controls', go.controls, { class: 'plain' }), button('Settings', go.settings, { class: 'plain' })))));
  return {
    el,
    enter() { fitType(el); void document.fonts.ready.then(() => fitType(el)); preview.hang(hooks[0], hooks[1], 1.5); preview.show(0, pair[0]); preview.show(1, pair[1]); },
    frame: (_n, dt) => preview.frame(dt),
    resize: () => { fitType(el); preview.fit(); },
  };
}
