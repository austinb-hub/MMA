import { Btn } from '../shared/input';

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
/** Standard mapping. Left stick moves and the right stick moves the head, so those need no button. */
export const DEFAULT_PAD: Bindings = {
  up: [], down: [], left: [], right: [],
  leadPunch: ['b2'], rearPunch: ['b3'], leadKick: ['b0'], rearKick: ['b1'],
  body: ['b6'], mod: ['b4'], power: ['b5'], guard: ['b7'], head: ['rs'],
  grapple: ['b11'], sub: ['b12'], burst: ['b10'], switchStance: ['b13'], disengage: ['b15'],
};

const PAD_LABEL: Record<string, string> = {
  b0: 'A', b1: 'B', b2: 'X', b3: 'Y', b4: 'LB', b5: 'RB', b6: 'LT', b7: 'RT', b8: 'Back', b9: 'Start',
  b10: 'L3', b11: 'R3', b12: 'D-pad up', b13: 'D-pad down', b14: 'D-pad left', b15: 'D-pad right', rs: 'Right stick',
};
const KEY_LABEL: Record<string, string> = {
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
  if (code === 'rs' || /^b\d+$/.test(code)) return PAD_LABEL[code] ?? `Button ${code.slice(1)}`;
  return layout.get(code) ?? KEY_LABEL[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');
}

const STORE = 'headkicked.bindings.v1';
/** Keys the browser or the game shell needs. */
export const RESERVED = new Set(['Escape', 'F5', 'F11', 'F12', 'MetaLeft', 'MetaRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'Tab', 'b9']);

const copy = (b: Bindings): Bindings => Object.fromEntries(ACTIONS.map((a) => [a, [...b[a]]])) as Bindings;
export const defaults = (d: Device): Bindings => copy(d === 'keyboard' ? DEFAULT_KEYS : DEFAULT_PAD);

export function loadBindings(): Record<Device, Bindings> {
  const out = { keyboard: defaults('keyboard'), gamepad: defaults('gamepad') };
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Record<Device, Partial<Bindings>>>;
    for (const d of ['keyboard', 'gamepad'] as const) for (const a of ACTIONS) {
      const v = raw[d]?.[a];
      if (Array.isArray(v) && v.every((x) => typeof x === 'string' && !RESERVED.has(x))) out[d][a] = v;
    }
  } catch { /* Private mode or damaged data: play with defaults. */ }
  return out;
}
export function saveBindings(b: Record<Device, Bindings>): boolean {
  try { localStorage.setItem(STORE, JSON.stringify(b)); return true; } catch { return false; }
}
/** Bind `code` to `action`, taking it away from whatever held it. Returns the action that lost it. */
export function rebind(b: Bindings, action: Action, code: string): Action | null {
  if (RESERVED.has(code)) return null;
  let lost: Action | null = null;
  for (const a of ACTIONS) if (a !== action && b[a].includes(code)) { b[a] = b[a].filter((c) => c !== code); lost = a; }
  b[action] = [code];
  return lost;
}
