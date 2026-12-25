import { Btn } from '../shared/input';
import { padName } from './pads';

/** Everything a player can do in a fight. Directions are screen directions; the rest map to one Btn bit. */
export const ACTIONS = [
  'up', 'down', 'left', 'right',
  'leadPunch', 'rearPunch', 'leadKick', 'rearKick',
  'body', 'mod', 'power', 'guard', 'head',
  'grapple', 'sub', 'burst', 'switchStance', 'disengage',
] as const;
export type Action = (typeof ACTIONS)[number];

export const ACTION_LABEL: Record<Action, string> = {
  up: 'Move up', down: 'Move down', left: 'Move left', right: 'Move right',
  leadPunch: 'Lead punch', rearPunch: 'Rear punch', leadKick: 'Lead kick', rearKick: 'Rear kick',
  body: 'Aim low (hold)', mod: 'Technique (hold)', power: 'Commit (hold)', guard: 'Guard', head: 'Head movement (hold)',
  grapple: 'Grapple', sub: 'Submission', burst: 'Explode', switchStance: 'Switch stance', disengage: 'Disengage',
};
export const ACTION_BIT: Partial<Record<Action, number>> = {
  leadPunch: Btn.LeadPunch, rearPunch: Btn.RearPunch, leadKick: Btn.LeadKick, rearKick: Btn.RearKick,
  body: Btn.Body, mod: Btn.Mod, power: Btn.Power, guard: Btn.Guard, head: Btn.Head,
  grapple: Btn.Grapple, sub: Btn.Sub, burst: Btn.Burst, switchStance: Btn.SwitchStance, disengage: Btn.Disengage,
};
export const actionForBit = (bit: number): Action | null => ACTIONS.find((a) => ACTION_BIT[a] === bit) ?? null;

export type Device = 'keyboard' | 'gamepad';
/** Sets of keys and buttons: for one player, and for two on this machine: the sides of the keyboard, the second controller. */
export const LAYOUTS = ['keyboard', 'gamepad', 'left', 'right', 'second'] as const;
export type Layout = (typeof LAYOUTS)[number];
export const deviceOf = (l: Layout): Device => (l === 'gamepad' || l === 'second' ? 'gamepad' : 'keyboard');
/** Keyboard: KeyboardEvent.code. Gamepad: 'b<index>' for buttons, 'rs' for the right stick. */
export type Bindings = Record<Action, string[]>;

/**
 * Left hand: movement on WASD, thumb on guard, pinky and ring finger on the two things you combine with
 * movement (slipping, committing). Right hand rests on J K L ; and never has to leave it: strikes under the
 * two strong fingers, the two aim modifiers under the weak ones, grappling one key inward.
 */
export const DEFAULT_KEYS: Bindings = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  leadPunch: ['KeyJ'], rearPunch: ['KeyK'], leadKick: ['KeyU'], rearKick: ['KeyI'],
  body: ['KeyL'], mod: ['Semicolon'], power: ['KeyQ'], guard: ['Space'], head: ['ShiftLeft'],
  grapple: ['KeyH'], sub: ['KeyY'], burst: ['KeyE'], switchStance: ['KeyR'], disengage: ['KeyF'],
};
/** Standard mapping. One stick moves and the other moves the head, so those need no button, but can have one. */
export const DEFAULT_PAD: Bindings = {
  up: [], down: [], left: [], right: [],
  leadPunch: ['b2'], rearPunch: ['b3'], leadKick: ['b0'], rearKick: ['b1'],
  body: ['b6'], mod: ['b4'], power: ['b5'], guard: ['b7'], head: ['rs'],
  grapple: ['b11'], sub: ['b12'], burst: ['b10'], switchStance: ['b13'], disengage: ['b15'],
};

/** Two at one keyboard. The left one has W A S D and what is right of it, */
export const DEFAULT_LEFT: Bindings = {
  up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'],
  leadPunch: ['KeyG'], rearPunch: ['KeyH'], leadKick: ['KeyT'], rearKick: ['KeyY'],
  body: ['KeyB'], mod: ['KeyN'], power: ['KeyQ'], guard: ['Space'], head: ['ShiftLeft', 'KeyZ'],
  grapple: ['KeyV'], sub: ['KeyC'], burst: ['KeyE'], switchStance: ['KeyR'], disengage: ['KeyF'],
};
/** the right one the arrows and the keys round K and L, or the number pad if there is one. */
export const DEFAULT_RIGHT: Bindings = {
  up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'],
  leadPunch: ['KeyK', 'Numpad4'], rearPunch: ['KeyL', 'Numpad5'], leadKick: ['KeyI', 'Numpad7'], rearKick: ['KeyO', 'Numpad8'],
  body: ['Comma', 'Numpad1'], mod: ['Period', 'Numpad2'], power: ['KeyP', 'Numpad6'], guard: ['Enter', 'Numpad0'], head: ['Slash', 'NumpadDecimal'],
  grapple: ['KeyJ', 'NumpadAdd'], sub: ['KeyU', 'Numpad9'], burst: ['Semicolon', 'NumpadEnter'], switchStance: ['BracketLeft', 'NumpadSubtract'], disengage: ['KeyM', 'Numpad3'],
};

const KEY_LABEL: Record<string, string> = {
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter',
  Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'Right shift',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`',
  ArrowUp: 'Up arrow', ArrowDown: 'Down arrow', ArrowLeft: 'Left arrow', ArrowRight: 'Right arrow', Enter: 'Enter', CapsLock: 'Caps lock', Backspace: 'Backspace',
};
/**
 * Physical keys print differently on AZERTY, QWERTZ and Dvorak. Chrome and Edge tell us what is on them. Firefox and
 * Safari do not, so there every key pressed teaches us its own name, and what was learned is kept for next time.
 */
const layout = new Map<string, string>(), KEYS_STORE = 'headkicked.keycaps.v1'; let told = false;
export async function learnKeyboardLayout(): Promise<void> {
  try { for (const [k, v] of Object.entries(JSON.parse(localStorage.getItem(KEYS_STORE) ?? '{}') as Record<string, unknown>)) if (typeof v === 'string' && v.length === 1) layout.set(k, v); } catch { /* Nothing learned yet. */ }
  try {
    const kb = (navigator as unknown as { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard;
    if (kb) { (await kb.getLayoutMap()).forEach((v, k) => layout.set(k, v.length === 1 ? v.toUpperCase() : v)); told = true; }
  } catch { /* Labels fall back to what has been learned, then to the US layout. */ }
}
/** A key was pressed without modifiers: remember what is printed on it. */
export function learnKeycap(code: string, key: string): void {
  if (told || key.length !== 1 || key === ' ' || !/^(Key|Digit|Semicolon|Quote|Comma|Period|Slash|Bracket|Backslash|Minus|Equal|Backquote|Intl)/.test(code)) return;
  // Sharp s has no single capital; everything else is shown the way it is printed.
  const cap = key.toUpperCase().length === 1 ? key.toUpperCase() : key; if (layout.get(code) === cap) return; layout.set(code, cap);
  try { localStorage.setItem(KEYS_STORE, JSON.stringify(Object.fromEntries(layout))); } catch { /* Private mode: learned for this visit. */ }
}
export function codeLabel(code: string): string {
  if (/^([lr]s|b\d+)$/.test(code)) return padName(code);
  return layout.get(code) ?? KEY_LABEL[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}

const STORE = 'headkicked.bindings.v1';
/** Keys the browser or the game shell needs. */
export const RESERVED = new Set(['Escape', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'Tab', 'b9']);

const copy = (b: Bindings): Bindings => Object.fromEntries(ACTIONS.map((a) => [a, [...b[a]]])) as Bindings;
const DEFAULTS: Record<Layout, Bindings> = { keyboard: DEFAULT_KEYS, gamepad: DEFAULT_PAD, left: DEFAULT_LEFT, right: DEFAULT_RIGHT, second: DEFAULT_PAD };
export const defaults = (d: Layout): Bindings => copy(DEFAULTS[d]);

export function loadBindings(): Record<Layout, Bindings> {
  const out = Object.fromEntries(LAYOUTS.map((l) => [l, defaults(l)])) as Record<Layout, Bindings>;
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Record<Layout, Partial<Bindings>>>;
    for (const d of LAYOUTS) for (const a of ACTIONS) {
      const v = raw[d]?.[a];
      if (Array.isArray(v) && v.every((x) => typeof x === 'string' && !RESERVED.has(x))) out[d][a] = deviceOf(d) === 'gamepad' && a === 'head' && !v.includes('rs') ? ['rs', ...v] : v;
    }
  } catch { /* Private mode or damaged data: play with defaults. */ }
  return out;
}
export function saveBindings(b: Record<Layout, Bindings>): boolean {
  try { localStorage.setItem(STORE, JSON.stringify(b)); return true; } catch { return false; }
}
/** Up to two buttons for one action. The stick that moves the head is not one of them: it always works. */
export const SLOTS = 2;
export const boundTo = (b: Bindings, a: Action): string[] => b[a].filter((c) => c !== 'rs');
/**
 * Put `code` in one of the places of `action`. If another action had it, that one gets what was here before, so two
 * actions change places and nothing is lost. Returns the other action.
 */
export function rebind(b: Bindings, action: Action, code: string, slot = 0): Action | null {
  if (RESERVED.has(code)) return null;
  const stick = b[action].filter((c) => c === 'rs'), own = boundTo(b, action), old = own[slot]; if (old === code) return null;
  if (own.includes(code)) { own.reverse(); b[action] = [...stick, ...own]; return null; }
  let other: Action | null = null;
  for (const a of ACTIONS) if (a !== action && b[a].includes(code)) { b[a] = b[a].flatMap((c) => (c !== code ? [c] : old ? [old] : [])); other = a; }
  if (slot < own.length) own[slot] = code; else own.push(code);
  b[action] = [...stick, ...own]; return other;
}
/** Both sides of one keyboard: a key is somebody's, so what one takes the other gets back in exchange. */
export function share(other: Bindings, code: string, old: string | undefined): Action | null { let hit: Action | null = null; for (const a of ACTIONS) if (other[a].includes(code)) { other[a] = other[a].flatMap((c) => (c !== code ? [c] : old ? [old] : [])); hit = a; } return hit; }
/** Empty the second place. The first is only ever changed for another. */
export function unbind(b: Bindings, action: Action, slot: number): void { const code = boundTo(b, action)[slot]; b[action] = b[action].filter((c) => c !== code); }
