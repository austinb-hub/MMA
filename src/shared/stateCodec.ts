import type { MatchState } from './state';
/**
 * Generic clone / flatten / hash for anything that obeys the Flat State Rule.
 * Key order comes from the object itself, so every state must be built by createMatch().
 */
type Node = number | Node[] | { [k: string]: Node };
function cloneNode(n: Node): Node {
  if (typeof n === 'number') return n;
  if (Array.isArray(n)) {
    const out = new Array(n.length);
    for (let i = 0; i < n.length; i++) { const v = n[i]; out[i] = typeof v === 'number' ? v : cloneNode(v); }
    return out;
  }
  const out: { [k: string]: Node } = {};
  for (const k in n) { const v = n[k]; out[k] = typeof v === 'number' ? v : cloneNode(v); }
  return out;
}
export const cloneState = (s: MatchState): MatchState => cloneNode(s as unknown as Node) as unknown as MatchState;

export function flatten(s: MatchState, out: number[] = []): number[] {
  out.length = 0;
  const walk = (n: Node): void => {
    if (typeof n === 'number') out.push(n);
    else if (Array.isArray(n)) for (let i = 0; i < n.length; i++) walk(n[i]);
    else for (const k in n) walk(n[k]);
  };
  walk(s as unknown as Node);
  return out;
}
/** Write flat values into an existing state of the same shape. */
export function unflatten(flat: ArrayLike<number>, into: MatchState): MatchState {
  let i = 0;
  const walk = (n: Exclude<Node, number>): void => {
    if (Array.isArray(n)) { for (let j = 0; j < n.length; j++) { const v = n[j]; if (typeof v === 'number') n[j] = flat[i++]; else walk(v); } }
    else for (const k in n) { const v = n[k]; if (typeof v === 'number') n[k] = flat[i++]; else walk(v); }
  };
  walk(into as unknown as Exclude<Node, number>);
  if (i !== flat.length) throw new Error(`state shape mismatch: expected ${i} values, got ${flat.length}`);
  return into;
}
const buf = new Float64Array(1);
const words = new Uint32Array(buf.buffer);
const scratch: number[] = [];
/** FNV-1a over the exact bits. */
export function hashState(s: MatchState): number {
  const f = flatten(s, scratch);
  let h = 0x811c9dc5;
  for (let i = 0; i < f.length; i++) {
    buf[0] = f[i] === 0 ? 0 : f[i];
    h = Math.imul(h ^ words[0], 0x01000193); h = Math.imul(h ^ words[1], 0x01000193);
  }
  return h >>> 0;
}
/** Path names for each flat slot, for debugging desyncs. */
export function describeSlots(s: MatchState): string[] {
  const out: string[] = [];
  const walk = (n: Node, p: string): void => {
    if (typeof n === 'number') out.push(p);
    else if (Array.isArray(n)) n.forEach((v, i) => walk(v, `${p}[${i}]`));
    else for (const k in n) walk(n[k], p ? `${p}.${k}` : k);
  };
  walk(s as unknown as Node, '');
  return out;
}
