/** Which key poses a movement on the canvas goes through, from the state alone, and its name. Shared by whoever plays it, prepares it, or looks for its way. */
import { Move, Pos, type Sub } from '../../../shared/ids';
import type { GrappleState } from '../../../shared/state';
import { By, EDGES, POSITIONS, activeEdge, frameDelta } from '../../../sim/grapple/graph';
import { SUB_ENTRIES } from '../../../sim/grapple/subTable';
import type { Frame } from '../pair';
import type { PairPose } from './poseSpec';
import { POSES, POSES_UP, SUBS, SUBS_AT, clipFor } from './poses';

/** One key: when, which pose of the book, who is on top in it, whether it is wanted on the other side, and where the pair's frame is by then. */
export interface MoveKey { t: number; pose: PairPose; top: number; flip: boolean; f: Frame }
/** Everything is laid out for side 0; the other side is its mirror image. `id`: this movement with this man on top. `way`: the movement whoever is on top. */
export interface Movement { id: string; way: string; top: number; keys: MoveKey[]; moments: number; /** a hold: how far along it is set up, and how far locked */ marks?: readonly [number, number] }
const HERE: Frame = { x: 0, z: 0, yaw: 0 };
export type Going = Pick<GrappleState, 'pos' | 'move' | 'to' | 'top' | 'toTop' | 'side' | 'toSide' | 'mover' | 'entry'>;
/** Standing men walk; the footwork has them. Everything else is a movement: on the canvas, down to it, and up from it as far as the last key. */
export const onMat = (g: Going): boolean => g.move !== Move.None && g.entry !== 1 && !(POSITIONS[g.pos].standing && (g.to === Pos.None || POSITIONS[g.to].standing));
/** The change of position that is under way. Sitting up to hit ends sat up: `rest` goes on from there. */
export function going(g: Going): Movement | null {
  if (!onMat(g)) return null; const toSide = g.side ^ g.toSide, role = g.mover === g.top ? 0 : 1, e = activeEdge(g.pos, g.move, g.to, role), from = POSES[g.pos as Pos], to = g.to === Pos.None ? null : POSES[g.to as Pos] ?? null, up = g.move === Move.PostureUp && g.to === g.pos ? POSES_UP[g.pos as Pos] : undefined, mid = up ? [{ t: 1, pose: up }] : clipFor(g.pos as Pos, g.move as Move, role)?.keys ?? []; if (!e || !from || !to && !mid.length) return null;
  const way = `m${g.pos}:${g.move}:${g.to}:${role}:${g.top === g.toTop ? 0 : 1}${toSide}`, id = `${way}/${g.top}`, keys: MoveKey[] = [{ t: 0, pose: from, top: g.top, flip: false, f: HERE }]; for (const k of mid) keys.push({ t: k.t, pose: k.pose, top: g.top, flip: toSide === 1, f: HERE }); if (to && !up) keys.push({ t: 1, pose: to, top: g.toTop, flip: toSide === 1, f: frameDelta(e, role, 0, toSide) }); return { id, way, top: g.top, keys, moments: MOMENTS };
}
/** Moments a change of position is laid out in, and one from down to up. */ export const MOMENTS = 27, SMALL = 15;
const poses = (way: string, top: number, p: readonly PairPose[], moments: number): Movement => ({ id: `${way}/${top}`, way, top, moments, keys: p.map((pose, i) => ({ t: i / (p.length - 1), pose, top, flip: false, f: HERE })) });
/** Moments from one key to the next: on the way in, into the lock, to the end of it. */ const IN = 10, LOCK = 9, END = 8;
/** Into a hold: from the bare position by way of what he does to get there, then its three keys. */
export function hold(pos: Pos, sub: Sub, attacker: number, top: number): Movement | null {
  const r = attacker === top ? 'top' : 'bottom', d = SUBS_AT[`${sub}:${pos}:${r}`] ?? SUBS_AT[`${sub}:${pos}`] ?? SUBS[sub as keyof typeof SUBS], bare = POSES[pos]; if (!d || !bare) return null;
  const p = [bare, ...d.enter, d.setup, d.locked, d.finishing], n = p.length - 1, at = p.map((_, i) => i <= n - 2 ? i * IN : i === n - 1 ? (n - 2) * IN + LOCK : (n - 2) * IN + LOCK + END), all = at[n], way = `s${sub}:${pos}:${r}`;
  return { id: `${way}/${top}`, way, top, moments: all + 1, marks: [at[n - 2] / all, at[n - 1] / all], keys: p.map((pose, i) => ({ t: at[i] / all, pose, top, flip: false, f: HERE })) };
}
/** How far along its movement a hold is that is `deep` (0 bare, 1 set up, 2 locked, 3 the end of it). */
export function along(m: Movement, deep: number): number { const [a, b] = m.marks ?? [1 / 3, 2 / 3], d = Math.max(0, Math.min(3, deep)); return d < 1 ? a * d : d < 2 ? a + (b - a) * (d - 1) : b + (1 - b) * (d - 2); }
/** Seconds a man needs to get into a hold: a third for every place his arms and legs pass on the way. */ export const takes = (m: Movement): number => Math.max(0.5, (0.36 * (m.marks?.[0] ?? 0) * (m.moments - 1)) / IN);
/** The bare position, and sat up to hit where there is such a thing. */
export function rest(pos: Pos, top: number): Movement | null { const bare = POSES[pos], up = POSES_UP[pos]; return bare ? poses(`u${pos}`, top, [bare, up ?? bare], up ? SMALL : 3) : null; }

let list: readonly Movement[] | null = null;
/** Every movement there is, side 0, whoever is on top: what a couple needs prepared, the likeliest first. */
export function movements(): readonly Movement[] {
  if (list) return list; const o = new Map<string, Movement>(), add = (m: Movement | null): void => { if (m && !o.has(m.id)) o.set(m.id, m); };
  for (const top of [0, 1]) for (const p of POSITIONS) if (p.id && !p.standing) add(rest(p.id, top));
  for (const standing of [true, false]) for (const e of EDGES) { if (POSITIONS[e.from]?.standing !== standing) continue; for (const top of [0, 1]) for (const role of e.by === By.Either ? [0, 1] : [e.by === By.Top ? 0 : 1]) for (const toSide of e.pick ? [0, 1] : [0]) { const mover = role ? 1 - top : top; add(going({ pos: e.from, move: e.move, to: e.to, top, toTop: e.moverTop ? mover : 1 - mover, side: 0, toSide, mover, entry: 0 })); } }
  for (const u of SUB_ENTRIES) for (const top of [0, 1]) if (!POSITIONS[u.pos].standing) add(hold(u.pos, u.sub, u.role === 0 ? top : 1 - top, top)); return (list = [...o.values()]);
}
