import { expect, test } from 'vitest';
import { ACTIONS, DEFAULT_LEFT, DEFAULT_RIGHT, LAYOUTS, defaults, share, type Bindings, type Layout } from '../../src/input/bindings';
import { PAD_PREFS } from '../../src/input/pads';
import { Seat, sameSource } from '../../src/input/seat';
import { comboKeys } from '../../src/ui/hints';
import { Btn } from '../../src/shared/input';

const home = { layouts: Object.fromEntries(LAYOUTS.map((l) => [l, defaults(l)])) as Record<Layout, Bindings>, prefs: { ...PAD_PREFS }, version: 0 };
const pair = (): [Seat, Seat] => { const a = new Seat(home, 0, { kind: 'keys', side: 'left' }, false), b = new Seat(home, 1, { kind: 'keys', side: 'right' }, false); a.live = b.live = true; a.cameraYaw = b.cameraYaw = 0; a.fighterYaw = -Math.PI / 2; b.fighterYaw = Math.PI / 2; return [a, b]; };

test('two at one keyboard never want the same key', () => { const l = ACTIONS.flatMap((a) => DEFAULT_LEFT[a]), r = ACTIONS.flatMap((a) => DEFAULT_RIGHT[a]); expect(new Set([...l, ...r]).size).toBe(l.length + r.length); });
test('forward is toward the other man for both', () => {
  const [a, b] = pair(); a.key('KeyD', true); b.key('ArrowLeft', true); expect(a.sample()).toMatchObject({ mx: 127, mz: 0 }); expect(b.sample()).toMatchObject({ mx: 127, mz: 0 });
});
test('tied up too, except in a submission, where the display is the same for both', () => {
  const [, b] = pair(); b.grappling = true; b.key('ArrowLeft', true); expect(b.sample().mx).toBe(127); b.releaseAll(); b.sample(); b.mirror = false; b.key('ArrowRight', true); expect(b.sample().mx).toBe(127);
});
test('before the bell a held key already means forward', () => { const [a, b] = pair(); a.live = b.live = false; a.cameraYaw = b.cameraYaw = 1.3; a.key('KeyD', true); b.key('ArrowLeft', true); expect([a.sample().mx, b.sample().mx]).toEqual([127, 127]); });
test('hints name his own keys, the way round he sees it', () => {
  const [a, b] = pair(); expect(comboKeys(a, Btn.LeadPunch, 1)).toEqual(['D', 'G']); expect(comboKeys(b, Btn.LeadPunch, 1)).toEqual(['Left arrow', 'K']); b.key('Numpad4', true); expect(comboKeys(b, Btn.LeadPunch)).toEqual(['Num 4']); expect(b.sample().b & Btn.LeadPunch).toBeTruthy();
});
test('alone at the keyboard he has his usual keys', () => { const s = new Seat(home, 0, { kind: 'keys', side: 'right' }, true); expect(s.owns('KeyJ') && s.owns('ArrowUp') && s.owns('KeyW')).toBe(true); s.key('KeyJ', true); expect(s.sample().b & Btn.LeadPunch).toBeTruthy(); });
test('a key taken from the other side is given back in exchange', () => { const r = defaults('right'); expect(share(r, 'KeyK', 'KeyG')).toBe('leadPunch'); expect(r.leadPunch).toEqual(['KeyG', 'Numpad4']); });
test('whose button it was', () => { expect(sameSource({ kind: 'pad', index: 1 }, { kind: 'pad', index: 1 })).toBe(true); expect(sameSource({ kind: 'pad', index: 1 }, { kind: 'pad', index: 0 })).toBe(false); expect(sameSource(null, { kind: 'keys', side: 'left' })).toBe(false); });
