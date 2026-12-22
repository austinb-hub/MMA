/**
 * Exact, compact snapshots of MatchState. Encoded against the state createMatch(config) gives both sides,
 * so untouched fields cost 2 bits. Values survive bit for bit: a snapshot that rounded would itself be a desync.
 */
import type { MatchState } from '../shared/state';
import { flatten, unflatten } from '../shared/stateCodec';
import { createMatch, type MatchConfig } from '../sim';
import { BadPacket, ByteReader, ByteWriter } from './bytes';
import type { Directive } from './protocol';
import type { InputFrame } from '../shared/input';

const SAME = 0, INT = 1, F32 = 2, F64 = 3;
const isSmallInt = (v: number): boolean => Number.isInteger(v) && v >= -0x40000000 && v < 0x40000000 && !Object.is(v, -0);

export function writeState(w: ByteWriter, s: MatchState, config: MatchConfig): void {
  const base = flatten(createMatch(config)), f = flatten(s);
  const tag = f.map((v, i) => (Object.is(v, base[i]) ? SAME : isSmallInt(v) ? INT : Math.fround(v) === v && !Object.is(v, -0) ? F32 : F64));
  w.uv(f.length);
  for (let i = 0; i < tag.length; i += 4) w.u8(tag[i] | ((tag[i + 1] ?? 0) << 2) | ((tag[i + 2] ?? 0) << 4) | ((tag[i + 3] ?? 0) << 6));
  f.forEach((v, i) => { if (tag[i] === INT) w.sv(v); else if (tag[i] === F32) w.f32(v); else if (tag[i] === F64) w.f64(v); });
}
export function readState(r: ByteReader, config: MatchConfig): MatchState {
  const s = createMatch(config), f = flatten(s), n = r.uv();
  if (n !== f.length) throw new BadPacket(`snapshot has ${n} fields, expected ${f.length}`);
  const tags: number[] = [];
  for (let i = 0; i < n; i += 4) { const b = r.u8(); tags.push(b & 3, (b >> 2) & 3, (b >> 4) & 3, (b >> 6) & 3); }
  for (let i = 0; i < n; i++) if (tags[i] === INT) f[i] = r.sv(); else if (tags[i] === F32) f[i] = r.f32(); else if (tags[i] === F64) f[i] = r.f64();
  return unflatten(f, s);
}

export interface Snapshot { state: MatchState; tick: number; epoch: number; inputs: [InputFrame, InputFrame]; directives: Directive[] }
export function encodeSnapshot(s: Snapshot, config: MatchConfig): Uint8Array {
  const w = new ByteWriter();
  w.uv(s.tick).u8(s.epoch);
  for (const i of s.inputs) w.u16(i.b).i8(i.mx).i8(i.mz);
  w.u8(s.directives.length); for (const d of s.directives) w.uv(d.tick).u8(d.kind).u32(d.value);
  writeState(w, s.state, config);
  return w.done();
}
export function decodeSnapshot(b: Uint8Array, config: MatchConfig): Snapshot {
  const r = new ByteReader(b), tick = r.uv(), epoch = r.u8();
  const input = (): InputFrame => ({ b: r.u16(), mx: r.i8(), mz: r.i8() });
  const inputs: [InputFrame, InputFrame] = [input(), input()];
  const directives: Directive[] = [];
  for (let n = r.u8(); n > 0; n--) directives.push({ tick: r.uv(), kind: r.u8(), value: r.u32() });
  return { tick, epoch, inputs, directives, state: readState(r, config) };
}

type Node = Record<string, unknown>;
/** Overwrite `to` with `from` (same shape) without allocating. Runs several times a frame during rollback. */
export function copyState(from: MatchState, to: MatchState): void {
  const walk = (a: Node, b: Node): void => { for (const k in a) { const v = a[k]; if (typeof v === 'number') b[k] = v; else walk(v as Node, b[k] as Node); } };
  walk(from as unknown as Node, to as unknown as Node);
}
