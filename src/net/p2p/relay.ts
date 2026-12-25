/**
 * The way round for two browsers whose networks let no direct line through: both can always reach a web server, and this
 * one passes on what they say (relay/src/index.js, on Cloudflare). A direct line is quicker, so it goes first.
 */
import type { Line } from './meet';

const TEXT = 0, FAST = 1, PING_MS = 25000;
/** Waits between attempts: often for the first ten minutes, because somebody is waiting for his friend, then now and then. */
const AGAIN_MS = 3000, OFTEN = 200, RARELY_MS = 30000;
/** More than this waiting to go out and a fight packet is skipped. */
const BACKLOG = 16384;
const address = (): string | null => {
  try { if (/^(localhost|127\.)/.test(location.hostname)) return sessionStorage.getItem('headkicked.relay'); } catch { return null; }
  return 'wss://relay.headkicked.com';
};
/** The relay never learns the code of a room. */
async function roomOf(code: string): Promise<string> { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`headkicked relay ${code}`))); return Array.from(h.subarray(0, 16), (b) => b.toString(16).padStart(2, '0')).join(''); }

export interface Relay { /** We are connected to it. */ readonly up: boolean; leave(): void }
export function relay(code: string, onLine: (l: Line) => void, onGone: (id: string) => void): Relay {
  const base = address(), others = new Map<number, Line & { shut(): void }>(), enc = new TextEncoder(), dec = new TextDecoder(); let ws: WebSocket | null = null, over = !base, tries = 0, ping = 0, timer = 0;
  const send = (to: number, kind: number, b: Uint8Array): void => { if (ws?.readyState !== 1) return; const m = new Uint8Array(b.length + 2); m[0] = to; m[1] = kind; m.set(b, 2); ws.send(m); };
  const add = (n: number): void => {
    let open = true; const l = { id: `relay${n}-${tries}`, relayed: true, onText: () => {}, onFast: () => {}, onClosed: () => {}, get open() { return open && ws?.readyState === 1; }, text: (s: string) => { if (open) send(n, TEXT, enc.encode(s)); }, fast: (b: Uint8Array) => { if (open && ws && ws.bufferedAmount < BACKLOG) send(n, FAST, b); }, shut: () => { if (!open) return; open = false; l.onClosed(); onGone(l.id); } } as Line & { shut(): void };
    others.get(n)?.shut(); others.set(n, l); onLine(l);
  };
  const lose = (): void => { clearInterval(ping); for (const l of others.values()) l.shut(); others.clear(); };
  const dial = async (room: string): Promise<void> => {
    if (over) return; const s = (ws = new WebSocket(`${base}/r/${room}`)); s.binaryType = 'arraybuffer';
    s.onmessage = (e) => {
      if (typeof e.data === 'string') {
        if (e.data === 'p') return; const m = JSON.parse(e.data) as { k: string; id: number; with?: number[] };
        if (m.k === 'in') { tries = 0; for (const n of m.with ?? []) add(n); } else if (m.k === 'join') add(m.id); else if (m.k === 'left') { others.get(m.id)?.shut(); others.delete(m.id); } return;
      }
      const b = new Uint8Array(e.data as ArrayBuffer), l = others.get(b[0]); if (!l) return; if (b[1] === FAST) l.onFast(b.subarray(2)); else l.onText(dec.decode(b.subarray(2)));
    };
    s.onopen = () => { ping = window.setInterval(() => { if (s.readyState === 1) s.send('p'); }, PING_MS); };
    s.onclose = () => { if (ws !== s) return; lose(); if (over) return; const wait = tries++ < OFTEN ? AGAIN_MS : RARELY_MS; timer = window.setTimeout(() => void dial(room), wait); };
  };
  if (!over) void roomOf(code).then(dial);
  return { get up() { return ws?.readyState === 1; }, leave() { over = true; clearTimeout(timer); lose(); ws?.close(); ws = null; } };
}
