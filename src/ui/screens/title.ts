import type { Screen } from '../../app/screen';
import { ROSTER } from '../../data/roster';
import { WEIGHT_CLASSES } from '../../data/roster';
import { button, h } from '../dom';
import { mat } from '../parts';
import { fullName } from '../text';
import type { PreviewHost } from '../previewHost';

export interface TitleActions { friend(): void; cpu(): void; lessons(): void; practice(): void; controls(): void; settings(): void }

/** The door. Two men from one division are already standing there. */
export function titleScreen(go: TitleActions, preview: PreviewHost, pair: [number, number], notice?: string): Screen {
  const stage = h('div', { class: 'stage' }), wc = WEIGHT_CLASSES[ROSTER[pair[0]].weightClass];
  const el = h('main', { class: 'screen title' }, mat(), stage,
    h('div', { class: 'stack', style: 'justify-content:space-between;z-index:1' },
      h('div', {}, h('h1', { class: 'wordmark' }, 'CAGE', h('br'), 'WORK'), h('p', { style: 'margin-top:1rem;max-width:19rem' }, 'Mixed martial arts, one on one, in the browser. Send a friend a link and fight.')),
      h('nav', { class: 'menu stack', 'aria-label': 'Main menu' },
        notice && h('p', { class: 'alert', role: 'alert' }, notice),
        button('Play a friend', go.friend, { class: 'main', data: { first: 1 } }),
        button('Fight the CPU', go.cpu),
        button('Learn to fight', go.lessons),
        button('Open gym', go.practice),
        h('div', { class: 'row', style: 'gap:1.6rem' }, button('Controls', go.controls, { class: 'plain' }), button('Settings', go.settings, { class: 'plain' })))),
    h('p', { class: 'bill' }, h('strong', {}, `${fullName(pair[0])} against ${fullName(pair[1])}`), h('br'), `${wc.name}, ${wc.limit}`));
  return {
    el,
    enter() { preview.attach(stage); preview.show(0, pair[0]); preview.show(1, pair[1]); },
    frame: (_n, dt) => preview.frame(dt),
    resize: () => preview.fit(),
  };
}
