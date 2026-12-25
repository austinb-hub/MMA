/**
 * Every development and test option in the page's address, read here and nowhere else.
 *
 * They exist only when the page comes from this machine (localhost). On any other host the address can carry a room
 * code and nothing more, so no link anybody sends can slow down, blur, shorten or replace an online fight. Even on
 * localhost none of them reaches the simulation of an online match: `ask` is a request the server clamps to its own
 * limits, and `res` and `drawGap` only change how this browser paints.
 *
 *   cpu=0,1      straight into a local fight    auto        the CPU plays both corners
 *   level=0..3   rounds=1..5   secs=N           speed=N     simulated seconds per second (local fights only)
 *   p2p          play online without the server, as the public website does          gfx=lite..high  this picture, untested
 *   seed=N       intro                          res=0.4     coarser 3D    drawms=1500  ms between 3D pictures
 *   stock=0|1    the loading screen in front of the menu, or none
 */
import type { Quality } from '../shared/renderer';
import { ORDER } from './graphics';
import type { Level } from '../ui/screens/simple';

export interface LocalFight { fighters: [number, number]; auto: boolean; intro: boolean; level: Level; rounds: 1 | 3 | 5; roundSeconds: number; speed: number; seed: number; striking: boolean }
export interface DebugOptions {
  /** Multiplies the pixel density of the 3D picture. */
  res: number;
  /** Milliseconds between 3D pictures. 0 draws every frame. */
  drawGap: number;
  /** Start this fight instead of the title screen. */
  fight: LocalFight | null;
  /** Rounds to ask the server for after opening a room. */
  ask: { roundSeconds: number; rounds?: 1 | 3 | 5 } | null;
  /** Put the running local session on `window.headkicked`, for the browser tests. */
  probe: boolean;
  /** Peer to peer, as on the public website. */
  p2p: boolean;
  /** Draw at this level whatever the card can do. */
  gfx: Quality | null;
  /** Make everything beforehand (1) or not (0), whatever this machine is. */
  stock: boolean | null;
}
const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/;
const NONE: DebugOptions = { res: 1, drawGap: 0, fight: null, ask: null, probe: false, p2p: false, gfx: null, stock: null };

export function readDebug(search: string, hostname: string, fighters: number): DebugOptions {
  if (!LOOPBACK.test(hostname)) return NONE;
  const q = new URLSearchParams(search);
  const num = (k: string, d: number, lo: number, hi: number): number => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
  const wanted = Number(q.get('rounds')), rounds = wanted === 1 || wanted === 3 || wanted === 5 ? wanted : undefined, secs = num('secs', 0, 0, 300);
  const pair = (q.get('cpu') ?? '').split(',').map(Number), ok = pair.length === 2 && pair.every((i) => Number.isInteger(i) && i >= 0 && i < fighters);
  return {
    probe: true, stock: q.has('stock') ? q.get('stock') !== '0' : null, p2p: q.has('p2p'), gfx: ORDER.find((o) => o === q.get('gfx')) ?? null, res: num('res', 1, 0.05, 1), drawGap: num('drawms', 0, 0, 60000),
    ask: secs > 0 && !ok ? { roundSeconds: secs, rounds } : null,
    fight: ok ? { fighters: [pair[0], pair[1]], auto: q.has('auto'), intro: q.has('intro'), striking: q.has('striking'), level: Math.round(num('level', 1, 0, 3)) as Level, rounds: rounds ?? 3, roundSeconds: Math.max(5, secs || 300), speed: num('speed', 1, 0.1, 40), seed: num('seed', 7, 0, 0xffffffff) >>> 0 } : null,
  };
}
/** The only thing an address may carry in production. */
export const roomInAddress = (search: string): string => (new URLSearchParams(search).get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
