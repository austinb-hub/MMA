import type { Screen } from '../../app/screen';
import { CREDITS } from '../../data/credits';
import { h } from '../dom';
import { page } from '../parts';

export const creditsScreen = (back: () => void): Screen => ({ shot: 'red', el: page('Credits', back, h('ul', { class: 'credits' }, CREDITS.map((c) => h('li', {}, c.url ? h('a', { href: c.url, target: '_blank', rel: 'noopener' }, c.name) : h('strong', {}, c.name), h('span', {}, c.by), c.licence && h('span', {}, c.licence))))) });
