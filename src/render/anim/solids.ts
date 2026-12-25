/** Bodies as solid things (solid.ts) take a tenth of a second each. Whoever may be asked for soon has his made here, beside the page; whoever is needed sooner than that makes his own, as ever. */
import type { RawBodies, Rig } from '../body/rig';
import type { Solid } from './solid';
import type { SolidOrder } from './solidWorker';

let crew: Worker[] | null = null, count = 0; const open = new Map<number, { rig: Rig; done: () => void }>();
function workers(): Worker[] {
  if (crew) return crew; crew = []; if (typeof Worker === 'undefined') return crew; const all = (globalThis.navigator?.hardwareConcurrency ?? 2) >= 6 ? 2 : 1;
  try { for (let i = 0; i < all; i++) { const w = new Worker(new URL('./solidWorker.ts', import.meta.url), { type: 'module' }); w.onmessage = (e: MessageEvent<{ n: number; solid: Solid }>) => { const o = open.get(e.data.n); open.delete(e.data.n); o?.rig.give(e.data.solid); o?.done(); }; w.onerror = () => { for (const o of open.values()) o.done(); open.clear(); crew = []; }; crew.push(w); } } catch { crew = []; } return crew;
}
export function solidify(raw: RawBodies, rig: Rig): Promise<void> {
  const l = workers(); if (!l.length || !rig.skin || rig.made) return Promise.resolve(); const n = count++, s = rig.skin(), order: SolidOrder = { n, bones: raw.bones, body: rig.body, skin: { pos: s.pos, tri: s.tri, bi: s.bi, bw: s.bw } }; return new Promise((done) => { open.set(n, { rig, done }); l[n % l.length].postMessage(order); });
}
