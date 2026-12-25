import type { NavIntent } from '../input';

const FOCUSABLE = 'button:not([disabled]):not([tabindex="-1"]), a[href], input:not([disabled]), select:not([disabled]), summary, [tabindex="0"]';
const list = (root: Element): HTMLElement[] => [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((e) => (e.tagName === 'SUMMARY' || !e.closest('details:not([open])')) && (e.offsetParent !== null || e.getClientRects().length > 0)); // what is in a closed group has a place on the page, but cannot be focused

/** Arrow keys and the d-pad move to the nearest control in that direction, judged by what is on screen. */
export function moveFocus(root: Element, dir: NavIntent): boolean {
  const all = list(root);
  if (!all.length) return false;
  const cur = all.includes(document.activeElement as HTMLElement) ? (document.activeElement as HTMLElement) : null;
  if (!cur) { focusFirst(root); return true; }
  const a = cur.getBoundingClientRect(), horiz = dir === 'left' || dir === 'right', sign = dir === 'right' || dir === 'down' ? 1 : -1;
  let best: HTMLElement | null = null, bestCost = Infinity;
  for (const e of all) {
    if (e === cur) continue;
    const b = e.getBoundingClientRect();
    const along = horiz ? (sign > 0 ? b.left - a.right : a.left - b.right) : sign > 0 ? b.top - a.bottom : a.top - b.bottom;
    if (along < -2) continue;
    // Overlap on the other axis matters more than distance: rows and columns should feel like rows and columns.
    const gap = horiz ? Math.max(0, b.top - a.bottom, a.top - b.bottom) : Math.max(0, b.left - a.right, a.left - b.right);
    const centre = horiz ? Math.abs(b.top + b.height / 2 - a.top - a.height / 2) : Math.abs(b.left - a.left);
    const c = Math.max(0, along) + gap * 3 + centre * 0.15;
    if (c < bestCost) { bestCost = c; best = e; }
  }
  if (!best) return false;
  best.focus({ preventScroll: false });
  best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  return true;
}
export function focusFirst(root: Element): void { (root.querySelector<HTMLElement>('[data-first]:not([disabled])') ?? list(root)[0])?.focus({ preventScroll: true }); }
/** Left and right nudge a slider or step through a choice instead of leaving it. */
export function adjust(dir: NavIntent, repeat = false): boolean {
  const e = document.activeElement; if (dir !== 'left' && dir !== 'right') return false;
  // A list opens for a mouse only. From the keys and the pad one steps through it where it stands.
  if (e instanceof HTMLSelectElement) { const i = e.selectedIndex + (dir === 'right' ? 1 : -1); if (i >= 0 && i < e.options.length) { e.selectedIndex = i; e.dispatchEvent(new Event('change', { bubbles: true })); } return true; }
  if (!(e instanceof HTMLInputElement) || e.type !== 'range') return false;
  // Held down, a long scale moves in steps that get him somewhere; a single press is always the smallest there is.
  const n = repeat ? Math.max(1, Math.round((Number(e.max) - Number(e.min)) / (Number(e.step) || 1) / 60)) : 1;
  if (dir === 'right') e.stepUp(n); else e.stepDown(n);
  e.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}
