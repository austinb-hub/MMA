import { expect, test } from 'vitest';
import { boundTo, defaults, rebind, unbind } from '../../src/input/bindings';
import { brandOf, padLook, padName } from '../../src/input/pads';

test('a taken button changes places, so nothing is lost', () => {
  const b = defaults('gamepad'); expect(rebind(b, 'leadPunch', 'b3')).toBe('rearPunch'); expect([b.leadPunch, b.rearPunch]).toEqual([['b3'], ['b2']]);
  expect(rebind(b, 'leadPunch', 'b9')).toBeNull(); expect(b.leadPunch).toEqual(['b3']); // Start stays what it is
});
test('a second button, its own first one again, and taken away', () => {
  const b = defaults('keyboard'); expect(rebind(b, 'guard', 'KeyG', 1)).toBeNull(); expect(b.guard).toEqual(['Space', 'KeyG']); rebind(b, 'guard', 'KeyG', 0); expect(b.guard).toEqual(['KeyG', 'Space']);
  unbind(b, 'guard', 1); expect(b.guard).toEqual(['KeyG']); expect(rebind(b, 'guard', 'KeyJ', 1)).toBe('leadPunch'); expect(b.leadPunch).toEqual([]);
});
test('the head stick works whatever button is added', () => {
  const b = defaults('gamepad'); rebind(b, 'head', 'b14'); expect(b.head).toEqual(['rs', 'b14']); expect(boundTo(b, 'head')).toEqual(['b14']); rebind(b, 'head', 'b8'); expect(b.head).toEqual(['rs', 'b8']); unbind(b, 'head', 0); expect(b.head).toEqual(['rs']);
});
test('controllers are told apart by what they call themselves', () => {
  expect(['Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)', 'USB Gamepad'].map(brandOf)).toEqual(['xbox', 'playstation', 'nintendo', 'xbox']);
  padLook.brand = 'nintendo'; expect(padName('b0')).toBe('B'); padLook.brand = 'xbox'; expect(padName('b0')).toBe('A');
});
