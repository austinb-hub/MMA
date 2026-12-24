/**
 * Finds the other player's browser and opens a direct line to it. Two browsers cannot call each other without having
 * been introduced, so each leaves a note under the room's code on public message boards (Nostr relays, several at once,
 * so one that is down does not matter). The notes are encrypted with the code; the fight itself never goes there.
 */
import { joinRoom } from 'trystero';
import { relay } from './relay';

/** One direct line. `text` arrives, all of it and in order; `fast` arrives soon or not at all. */
export interface Line { readonly id: string; text(s: string): void; fast(b: Uint8Array): void; onText: (s: string) => void; onFast: (b: Uint8Array) => void; onClosed: () => void; readonly open: boolean; /** Goes through the relay (relay.ts). */ readonly relayed?: boolean }
export interface Meeting { readonly lines: ReadonlyMap<string, Line>; leave(): void; /** The relay can be reached, so nobody is ever cut off. */ readonly helped: boolean }

const APP = 'headkicked.fight', STUN = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];
/** More than this waiting to go out and a fight packet is skipped: each repeats what the last ones said. */
const BACKLOG = 16384;
/** Only tests on this machine set this: message boards of their own. */
const boards = (): string[] | undefined => { try { const v = /^(localhost|127\.)/.test(location.hostname) ? sessionStorage.getItem('headkicked.boards') : null; return v ? v.split(',') : undefined; } catch { return undefined; } };

function lineOver(pc: RTCPeerConnection, id: string, ready: (l: Line) => void): { close(): void } {
  // Both ends create the same two channels under agreed numbers, so nothing has to be negotiated again.
  const T = pc.createDataChannel('cw-text', { negotiated: true, id: 700 }), F = pc.createDataChannel('cw-fast', { negotiated: true, id: 701, ordered: false, maxRetransmits: 0 }); T.binaryType = F.binaryType = 'arraybuffer';
  let done = false, told = false;
  const line: Line = {
    id, onText: () => {}, onFast: () => {}, onClosed: () => {}, get open() { return !done && T.readyState === 'open'; },
    text: (s) => { if (T.readyState === 'open') T.send(s); },
    fast: (b) => { if (F.readyState === 'open' && F.bufferedAmount < BACKLOG) F.send(b as Uint8Array<ArrayBuffer>); },
  };
  T.onmessage = (e) => line.onText(e.data as string); F.onmessage = (e) => line.onFast(new Uint8Array(e.data as ArrayBuffer));
  const up = (): void => { if (!told && !done && T.readyState === 'open' && F.readyState === 'open') { told = true; ready(line); } };
  const close = (): void => { if (done) return; done = true; try { T.close(); F.close(); } catch { /* gone with the connection */ } line.onClosed(); };
  T.onopen = F.onopen = up; T.onclose = close; up();
  return { close };
}

export function meet(code: string, onLine: (l: Line) => void, onBlocked: () => void): Meeting {
  const urls = boards(), lines = new Map<string, Line>(), ends = new Map<string, { close(): void }>();
  const room = joinRoom({ appId: APP, password: code, identity: 'none', rtcConfig: { iceServers: [{ urls: STUN }] }, relayConfig: urls ? { urls } : { redundancy: 7 } }, code);
  room.onPeerJoin(({ peerId }) => {
    const pc = room.getPeers()[peerId]?.connection; if (!pc) return; ends.get(peerId)?.close();
    ends.set(peerId, lineOver(pc, peerId, (l) => { lines.set(peerId, l); onLine(l); }));
  });
  room.onPeerLeave(({ peerId }) => { lines.delete(peerId); const e = ends.get(peerId); ends.delete(peerId); e?.close(); });
  room.onError((e) => { if (e.code === 'peer-connect-failed') onBlocked(); else console.warn('matchmaking:', e.message); });
  const round = relay(code, (l) => { lines.set(l.id, l); onLine(l); }, (id) => lines.delete(id));
  return { lines, get helped() { return round.up; }, leave: () => { round.leave(); for (const e of ends.values()) e.close(); ends.clear(); lines.clear(); void room.leave(); } };
}
