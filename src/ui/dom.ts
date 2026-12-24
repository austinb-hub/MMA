export type Child = Node | string | number | null | undefined | false | readonly Child[];
type Props = { class?: string; style?: string; data?: Record<string, string | number>; on?: { [K in keyof HTMLElementEventMap]?: (e: HTMLElementEventMap[K]) => void } } & Record<string, unknown>;

const add = (el: Element, c: Child): void => {
  if (Array.isArray(c)) (c as readonly Child[]).forEach((x) => add(el, x));
  else if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c as string | number));
};
const assign = (el: HTMLElement | SVGElement, p: Props): void => {
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') for (const [ev, f] of Object.entries(v as object)) el.addEventListener(ev, f as EventListener);
    else if (k === 'data') for (const [d, x] of Object.entries(v as Record<string, string>)) (el as HTMLElement).dataset[d] = String(x);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
};
/** Build an element. Text always goes in as text, never as HTML: opponents choose their own names. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag); assign(el, props); add(el, kids); return el;
}
export function svg<K extends keyof SVGElementTagNameMap>(tag: K, props: Props = {}, ...kids: Child[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag); assign(el, props); add(el, kids); return el;
}
export const button = (label: Child, click: () => void, props: Props = {}): HTMLButtonElement =>
  h('button', { type: 'button', ...props, class: `btn ${props.class ?? ''}`, on: { click } }, label);

/** Writes only when the value changed: the HUD runs every frame and must not touch layout for nothing. */
export function live(el: Element): (t: string) => void { let last: string | null = null; return (t) => { if (t !== last) { last = t; el.textContent = t; } }; }
export function toggler(el: Element, cls: string): (on: boolean) => void { let last: boolean | null = null; return (on) => { if (on !== last) { last = on; el.classList.toggle(cls, on); } }; }
export function styler(el: HTMLElement | SVGElement, prop: string): (v: string) => void { let last = ''; return (v) => { if (v !== last) { last = v; el.style.setProperty(prop, v); } }; }
/** Shrink big type until it fits its box. Names run from seven letters to twelve and should all shout as loudly as they can. */
export function fitType(root: Element): void {
  root.querySelectorAll<HTMLElement>('.fit').forEach((e) => {
    e.style.removeProperty('--big');
    const box = e.parentElement!, cs = getComputedStyle(box), room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const now = parseFloat(getComputedStyle(e).fontSize), max = Number(e.dataset.max ?? 6) * rem;
    if (e.scrollWidth > 0) e.style.setProperty('--big', `${Math.min(max, (now * room) / e.scrollWidth).toFixed(1)}px`);
  });
}
/**
 * Rebuild part of a screen only when what it shows has changed. Online screens update several times a second, and a
 * button replaced between press and release never gets its click.
 */
export function redrawer(): (key: string, f: () => void) => void { let last: string | null = null; return (key, f) => { if (key !== last) { last = key; f(); } }; }
