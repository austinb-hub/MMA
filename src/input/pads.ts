/** What is printed on a controller, whose it is, and how its sticks are read. */
export type Brand = 'xbox' | 'playstation' | 'nintendo';
export interface PadPrefs { /** Movement on the right stick, the head on the left one. */ swapped: boolean; /** Share of a stick's way that does nothing. */ dead: number; rumble: boolean; icons: 'auto' | Brand }
const STORE = 'headkicked.pad.v1';
export const PAD_PREFS: PadPrefs = { swapped: false, dead: 0.22, rumble: true, icons: 'auto' };
export function loadPadPrefs(): PadPrefs {
  try {
    const r = JSON.parse(localStorage.getItem(STORE) ?? '{}') as Partial<Record<keyof PadPrefs, unknown>>;
    return { swapped: r.swapped === true, dead: typeof r.dead === 'number' && r.dead >= 0.05 && r.dead <= 0.5 ? r.dead : PAD_PREFS.dead, rumble: r.rumble !== false, icons: (['auto', 'xbox', 'playstation', 'nintendo'] as const).find((x) => x === r.icons) ?? 'auto' };
  } catch { return { ...PAD_PREFS }; }
}
export function savePadPrefs(p: PadPrefs): void { try { localStorage.setItem(STORE, JSON.stringify(p)); } catch { /* Private mode: for this visit. */ } }

export const brandOf = (id: string): Brand => (/054c|playstation|dual ?(shock|sense)|\bps[2-5]\b/i.test(id) ? 'playstation' : /057e|nintendo|switch|joy-?con/i.test(id) ? 'nintendo' : 'xbox');
/** By the button's place in the standard mapping, so A is where Nintendo prints B. */
const NAMES: Record<Brand, readonly string[]> = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Xbox', 'Share'],
  playstation: ['Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'PS', 'Touchpad'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', 'Minus', 'Plus', 'L3', 'R3', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Home', 'Capture'],
};
/** The controller in the player's hands. Labels and pictures of buttons follow it. */
export const padLook: { brand: Brand; swapped: boolean } = { brand: 'xbox', swapped: false };
export function padName(code: string, brand: Brand = padLook.brand): string {
  if (code === 'rs') return padLook.swapped ? 'Left stick' : 'Right stick'; if (code === 'ls') return padLook.swapped ? 'Right stick' : 'Left stick';
  const i = Number(code.slice(1)); return NAMES[brand][i] ?? `Button ${i}`;
}
/** Nintendo confirms with the button on the right, everybody else with the one below. */
export const menuButtons = (brand: Brand = padLook.brand): { yes: string; no: string } => (brand === 'nintendo' ? { yes: 'b1', no: 'b0' } : { yes: 'b0', no: 'b1' });
