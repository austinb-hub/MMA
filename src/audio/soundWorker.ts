/** OWNER: Arena. Makes the sounds of the night off the page's own thread, the ones needed first first. */
import { type Sound, TAKES, make } from './bank';
import { hallResponse } from './dsp';
import { HOUSE_TAKES, type House, makeHouse } from './house';

export interface Made { name: Sound | House | 'hall'; take: number; data: Float32Array[]; house: boolean }
/** Everything there is, in the order it will be wanted. */
export function* everything(): Generator<Made> {
  yield { name: 'hall', take: 0, data: [hallResponse(1), hallResponse(2)], house: false }; yield { name: 'murmur', take: 0, data: makeHouse('murmur', 0), house: true };
  for (const n of Object.keys(TAKES) as Sound[]) for (let i = 0; i < TAKES[n]; i++) yield { name: n, take: i, data: [make(n, i)], house: false };
  for (const n of ['roar', 'ooh', 'buzz', 'music', 'clap', 'chant', 'whistle', 'boo'] as const) for (let i = 0; i < HOUSE_TAKES[n]; i++) yield { name: n, take: i, data: makeHouse(n, i), house: true };
}
if (typeof document === 'undefined' && typeof self !== 'undefined' && 'postMessage' in self) (self as unknown as { onmessage: () => void; postMessage(m: Made | null, t: Transferable[]): void }).onmessage = function () { for (const m of everything()) this.postMessage(m, m.data.map((d) => d.buffer as ArrayBuffer)); this.postMessage(null, []); };
