/**
 * Straight-line copy and hash for MatchState, generated once from its shape. During a rollback these run several
 * times per frame, and a generic walk costs twice as much as the simulation step it supports.
 * Where a security policy forbids generated code, the generic versions in shared/stateCodec do the same work.
 */
import type { MatchState } from '../shared/state';
import { flatten, unflatten } from '../shared/stateCodec';
import { DEFAULT_CONFIG, createMatch } from '../sim';

/** One entry per object or array that directly holds numbers: its path, its numeric keys and where they start in the flat order. */
interface Part { path: string; keys: string[]; slots: number[] }
const parts: Part[] = [];
let count = 0;
function visit(n: object, path: string): void {
  const part: Part = { path, keys: [], slots: [] }; parts.push(part);
  for (const k of Object.keys(n)) {
    const v = (n as Record<string, unknown>)[k], key = Array.isArray(n) ? `[${k}]` : `.${k}`;
    if (typeof v === 'number') { part.keys.push(key); part.slots.push(count++); } else visit(v as object, path + key);
  }
}
visit(createMatch(DEFAULT_CONFIG), '');
const scratch: number[] = [];
const flat = new Float64Array(count), words = new Uint32Array(flat.buffer);

function compile(): { copy(a: MatchState, b: MatchState): void; fill(a: MatchState, f: Float64Array): void } {
  try {
    return {
      copy: new Function('a', 'b', parts.map((p) => `{const x=a${p.path},y=b${p.path};${p.keys.map((k) => `y${k}=x${k};`).join('')}}`).join('')) as (a: MatchState, b: MatchState) => void,
      // Adding 0 turns -0 into 0, as hashState does.
      fill: new Function('a', 'f', parts.map((p) => `{const x=a${p.path};${p.keys.map((k, i) => `f[${p.slots[i]}]=x${k}+0;`).join('')}}`).join('')) as (a: MatchState, f: Float64Array) => void,
    };
  } catch {
    return { copy: (a, b) => { unflatten(flatten(a, scratch), b); }, fill: (a, f) => { f.set(flatten(a, scratch)); for (let i = 0; i < f.length; i++) f[i] += 0; } };
  }
}
const code = compile();
/**
 * Overwrite `to` with `from` without allocating. Make `to` with createMatch, not cloneState: objects built key by key
 * get a different, slower layout in V8, and mixing layouts slows the simulation itself.
 */
export const copyState: (from: MatchState, to: MatchState) => void = code.copy;
/** Same value as shared hashState. */
export function fastHash(s: MatchState): number {
  code.fill(s, flat);
  let h = 0x811c9dc5;
  for (let i = 0; i < words.length; i++) h = Math.imul(h ^ words[i], 0x01000193);
  return h >>> 0;
}
