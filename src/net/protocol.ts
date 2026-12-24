/**
 * Wire protocol shared by client and server.
 *  - TEXT frames over the WebSocket: JSON control messages (lobby, signalling, snapshots). Reliable, ordered.
 *  - BINARY packets over the WebRTC data channel, or the WebSocket when WebRTC is unavailable: the fight.
 *    Every binary packet is self-contained and cumulative, so losing, duplicating or reordering one costs nothing.
 */
import type { CustomError } from '../shared/custom';
import type { InputFrame } from '../shared/input';
import type { LobbyError, LobbyView } from '../shared/lobby';
import type { MatchConfig } from '../sim';
import { BadPacket, ByteReader, ByteWriter } from './bytes';

export const PROTOCOL = 5;
export const TICK_MS = 1000 / 60;
/** Room codes avoid every pair people confuse: 0/O, 1/I/L, 2/Z, 5/S, 8/B. */
export const CODE_ALPHABET = 'ACDEFGHJKMNPQRTUVWXY34679';
export const CODE_LENGTH = 5;
export const normalizeCode = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const isRoomCode = (s: string): boolean => s.length === CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c));

/** Furthest a client may send inputs ahead of the server, and furthest it predicts past the last authoritative tick. */
export const MAX_INPUT_AHEAD = 48;
export const MAX_PREDICT = 30;
/** Ticks of authoritative history one packet may carry. Further behind than this and the server sends a snapshot. */
export const MAX_RECORDS = 90;
export const MAX_BINARY = 1200;
export const MAX_TEXT = 16384;

// ---------------------------------------------------------------- control (JSON)
export type C2S =
  | { k: 'hello'; v: number; sim: number }
  | { k: 'create'; name: string }
  | { k: 'join'; code: string; name: string; token?: string; /** Only take the seat back if nobody is in it. */ soft?: boolean }
  | { k: 'configure'; weightClass?: number; rounds?: number; roundSeconds?: number; striking?: boolean }
  | { k: 'rename'; name: string }
  /** `custom`: the code of a fighter somebody made; `fighter` is then ignored. */
  | { k: 'pick'; fighter: number; custom?: string }
  | { k: 'ready'; on: boolean }
  | { k: 'rematch' } | { k: 'select' } | { k: 'forfeit' } | { k: 'leave' }
  /** The client's confirmed state disagreed with the server's hash, or it fell too far behind. */
  | { k: 'resync'; tag: number }
  | { k: 'rtc-want' } | { k: 'rtc-answer'; sdp: string } | { k: 'rtc-ice'; candidate: string; mid: string };

/** `inviteUrl` is filled in by the client, which knows the address it was opened from. */
export type WireView = Omit<LobbyView, 'inviteUrl'>;
export type S2C =
  /** `boot` names this run of the server: a different one after a reconnect means it restarted and every room is gone. */
  | { k: 'hello'; stun: string[]; rtc: boolean; boot: string }
  | { k: 'joined'; token: string; origin: string | null }
  | { k: 'view'; view: WireView }
  /** A fight starts, or continues after a reconnect. `snap` is an encoded snapshot of the server's state. */
  | { k: 'match'; id: string; tag: number; you: 0 | 1; config: MatchConfig; snap: string; /** Codes of fighters somebody made, by corner. The numbers in `config.fighters` are theirs until the room says otherwise. */ customs?: [string | null, string | null] }
  /** The fighter asked for is not allowed, and why. */
  | { k: 'refused'; why: CustomError }
  | { k: 'snap'; tag: number; snap: string }
  | { k: 'error'; code: LobbyError }
  | { k: 'rtc-offer'; sdp: string } | { k: 'rtc-ice'; candidate: string; mid: string };

// ---------------------------------------------------------------- binary
/** `Alive`: sent by the socket's worker while the page itself is too busy to speak. No body, no answer. */
export const Pkt = { Input: 1, Ticks: 2, Ping: 3, Pong: 4, Alive: 5 } as const;

/** Runs of identical inputs: 1 byte length, 2 bytes buttons, 1 + 1 movement. Held inputs cost nothing extra. */
function writeRuns(w: ByteWriter, frames: readonly InputFrame[]): void {
  let i = 0;
  while (i < frames.length) {
    const f = frames[i]; let n = 1;
    while (i + n < frames.length && n < 255 && frames[i + n].b === f.b && frames[i + n].mx === f.mx && frames[i + n].mz === f.mz) n++;
    w.u8(n).u16(f.b).i8(f.mx).i8(f.mz); i += n;
  }
}
function readRuns(r: ByteReader, count: number): InputFrame[] {
  const out: InputFrame[] = [];
  while (out.length < count) {
    const n = r.u8(), b = r.u16() & 0x3fff, mx = Math.max(-127, r.i8()), mz = Math.max(-127, r.i8());
    if (n === 0 || out.length + n > count) throw new BadPacket('bad run');
    for (let i = 0; i < n; i++) out.push({ b, mx, mz });
  }
  return out;
}

export interface InputPacket {
  tag: number; epoch: number;
  /** Client clock, low 16 bits of ms. Echoed back to measure round-trip time. */
  time: number;
  /** Highest tick whose authoritative record (and all before it) the client holds. */
  ack: number;
  /** Rounded RTT the client measured, for display to the opponent. */
  rtt: number;
  /** First update() has happened: assets are loaded. */
  ready: boolean;
  first: number; frames: InputFrame[];
}
export function encodeInput(w: ByteWriter, p: InputPacket): Uint8Array {
  w.reset().u8(Pkt.Input).u8(p.tag).u8(p.epoch).u8(p.ready ? 1 : 0).u16(p.time & 0xffff).u16(Math.min(65535, Math.max(0, Math.round(p.rtt)))).uv(p.ack).uv(p.first).u8(p.frames.length);
  writeRuns(w, p.frames); return w.done();
}
export function decodeInput(r: ByteReader): InputPacket {
  const tag = r.u8(), epoch = r.u8(), flags = r.u8(), time = r.u16(), rtt = r.u16(), ack = r.uv(), first = r.uv(), n = r.u8();
  if (n > MAX_INPUT_AHEAD * 2) throw new BadPacket('too many inputs');
  const frames = readRuns(r, n);
  if (r.left) throw new BadPacket('trailing bytes');
  return { tag, epoch, ready: (flags & 1) === 1, time, rtt, ack, first, frames };
}

export const DirectiveKind = { Salt: 1, Forfeit: 2, Disconnect: 3 } as const;
/** Something only the server may decide, applied by everyone immediately before stepping `tick`. */
export interface Directive { tick: number; kind: number; value: number }

export interface TicksPacket {
  tag: number;
  /** Increments whenever the server clock stops or restarts. Inputs tagged with an older epoch are void. */
  epoch: number;
  paused: boolean; loading: boolean; ended: boolean;
  opponentUnstable: boolean; opponentGone: boolean; graceSeconds: number;
  /** Echo of the newest InputPacket.time and how long the server held it (ms), or -1 when none is fresh. */
  echo: number; hold: number;
  /** The server's clock in ticks, fractional. Below `base` while counting down. */
  clock: number;
  /** Newest tick simulated. */
  tick: number;
  /** Tick at which the current epoch's clock started. */
  base: number;
  /** Highest contiguous input tick received from you. */
  inputAck: number;
  /** The least comfortable input since the last packet: which tick, and ms it arrived before it was needed (negative = late). tick 0 = none. */
  marginTick: number; marginMs: number;
  /** Hash of the server state after `hashTick`; hashTick 0 = none. */
  hashTick: number; hash: number;
  /** Records cover first..tick. `own` is null when the server used exactly what you sent. */
  first: number; opp: InputFrame[]; own: InputFrame[] | null;
  directives: Directive[];
}
export function encodeTicks(w: ByteWriter, p: TicksPacket): Uint8Array {
  const flags = (p.paused ? 1 : 0) | (p.loading ? 2 : 0) | (p.ended ? 4 : 0) | (p.opponentUnstable ? 8 : 0) | (p.opponentGone ? 16 : 0) | (p.own ? 32 : 0) | (p.hashTick ? 64 : 0) | (p.directives.length ? 128 : 0);
  w.reset().u8(Pkt.Ticks).u8(p.tag).u8(p.epoch).u8(flags).u16(p.echo < 0 ? 0 : p.echo).u8(p.echo < 0 ? 255 : Math.min(254, Math.round(p.hold)))
    .i32(Math.round(p.clock * 64)).uv(p.tick).uv(p.tick - p.base).uv(p.inputAck);
  if (p.opponentGone) w.u8(Math.min(255, Math.ceil(p.graceSeconds)));
  w.uv(p.marginTick); if (p.marginTick) w.i16(Math.round(p.marginMs * 8));
  if (p.hashTick) w.uv(p.tick - p.hashTick).u32(p.hash);
  w.u8(p.opp.length); writeRuns(w, p.opp); if (p.own) writeRuns(w, p.own);
  if (p.directives.length) { w.u8(p.directives.length); for (const d of p.directives) w.uv(d.tick).u8(d.kind).u32(d.value); }
  return w.done();
}
export function decodeTicks(r: ByteReader): TicksPacket {
  const tag = r.u8(), epoch = r.u8(), flags = r.u8(), echo = r.u16(), hold = r.u8(), clock = r.i32() / 64, tick = r.uv(), base = tick - r.uv(), inputAck = r.uv();
  const graceSeconds = flags & 16 ? r.u8() : 0;
  const marginTick = r.uv(), marginMs = marginTick ? r.i16() / 8 : 0;
  const hashTick = flags & 64 ? tick - r.uv() : 0, hash = flags & 64 ? r.u32() : 0;
  const n = r.u8(), opp = readRuns(r, n), own = flags & 32 ? readRuns(r, n) : null;
  const directives: Directive[] = [];
  if (flags & 128) { const k = r.u8(); for (let i = 0; i < k; i++) directives.push({ tick: r.uv(), kind: r.u8(), value: r.u32() }); }
  if (r.left) throw new BadPacket('trailing bytes');
  return {
    tag, epoch, paused: !!(flags & 1), loading: !!(flags & 2), ended: !!(flags & 4), opponentUnstable: !!(flags & 8), opponentGone: !!(flags & 16), graceSeconds,
    echo: hold === 255 ? -1 : echo, hold, clock, tick, base, inputAck, marginTick, marginMs, hashTick, hash, first: tick - n + 1, opp, own, directives,
  };
}
export const RTT_UNKNOWN = 65535;
/** Ping also tells the server the last measured RTT, so lobby screens can show it. */
export const encodePing = (w: ByteWriter, time: number, rtt: number): Uint8Array => w.reset().u8(Pkt.Ping).u16(time & 0xffff).u16(Math.min(65535, Math.max(0, Math.round(rtt)))).done();
export const encodePong = (w: ByteWriter, time: number): Uint8Array => w.reset().u8(Pkt.Pong).u16(time & 0xffff).done();
/** Is epoch/tag byte `a` newer than `b`, allowing for wrap-around? */
export const newer8 = (a: number, b: number): boolean => a !== b && ((a - b) & 0xff) < 128;
