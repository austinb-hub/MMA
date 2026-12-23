import type { Screen } from '../../app/screen';
import { ROSTER } from '../../data/roster';
import { button, fitType, h } from '../dom';
import { mat } from '../parts';
import type { PreviewHost } from '../previewHost';

export interface TitleActions { /** Straight into a fight. */ now(): void; friend(): void; /** Fighters of one's own. */ make(): void; /** Choose both fighters first. */ cpu(): void; code(): void; lessons(): void; practice(): void; controls(): void; settings(): void }

/** The door. Two men from one division are already standing there. */
export function titleScreen(go: TitleActions, preview: PreviewHost, pair: [number, number], notice?: string, newcomer = false): Screen {
  const hooks = [h('div', { class: 'slab' }), h('div', { class: 'slab red' })] as const;
  const el = h('main', { class: 'screen title' }, mat(),
    h('div', { class: 'poster' }, hooks, h('div', { class: 'billing' }, pair.map((i) => h('div', {}, h('small', {}, ROSTER[i].first), h('span', { class: 'fit', data: { max: 5.4 } }, ROSTER[i].last))))),
    h('div', { class: 'stack', style: 'justify-content:space-between;z-index:1' },
      h('div', {}, h('h1', { class: 'wordmark' }, 'HEAD', h('br'), 'KICKED'), h('p', { style: 'margin-top:1rem;max-width:19rem' }, 'Mixed martial arts, one on one, in the browser. Send a friend a link and fight.')),
      h('nav', { class: 'menu stack', 'aria-label': 'Main menu' },
        notice && h('p', { class: 'alert', role: 'alert' }, notice),
        button(['Fight now', h('small', {}, 'Against the computer')], go.now, { class: 'main', data: { first: 1 } }),
        button(['Play a friend', h('small', {}, 'Get a link to send')], go.friend, { class: 'main second' }),
        button(['Make your own fighter', h('small', {}, 'Then fight with him, online too')], go.make),
        button(newcomer ? ['Learn to fight', h('small', {}, 'New here? Start with this')] : 'Learn to fight', go.lessons),
        h('div', { class: 'row more' }, button('Choose fighters', go.cpu, { class: 'plain' }), button('Enter a code', go.code, { class: 'plain' }), button('Open gym', go.practice, { class: 'plain' }), button('Controls', go.controls, { class: 'plain' }), button('Settings', go.settings, { class: 'plain' })))));
  return {
    el,
    enter() { fitType(el); void document.fonts.ready.then(() => fitType(el)); preview.hang(hooks[0], hooks[1], 1.5); preview.show(0, pair[0]); preview.show(1, pair[1]); },
    frame: (_n, dt) => preview.frame(dt),
    resize: () => { fitType(el); preview.fit(); },
  };
}
