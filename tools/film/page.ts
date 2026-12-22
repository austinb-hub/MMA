/** Page half of tools/film/run.mjs: one CPU fight, exactly repeatable, as pictures and as sound. */
import { createRenderer } from '../../src/render';
import { cameraFor } from '../../src/app/fight';
import { Mix } from '../../src/audio/mix';
import { everything, type Made } from '../../src/audio/soundWorker';
import { ROSTER } from '../../src/data/roster';
import { NEUTRAL_INPUT } from '../../src/shared/input';
import { MatchPhase } from '../../src/shared/ids';
import type { Quality } from '../../src/shared/renderer';
import { cloneState } from '../../src/shared/stateCodec';
import type { MatchState, SimEvent } from '../../src/shared/state';
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu, type Level } from '../../src/sim/ai';
import { Night } from '../../src/sim/night';

export interface Plan { fighters: [number, number]; seed: number; rounds: number; secs: number; intro: boolean; levels: [Level, Level]; /** Sit through introductions and breaks. */ patient: boolean; cut: boolean; from: number; ticks: number; step: number; w: number; h: number; quality: Quality; local: 0 | 1; /** Runs until this is true before `from` counts, e.g. `s.finish`. */ until: string }
interface Tick { prev: MatchState; curr: MatchState; ev: SimEvent[]; night: Night }
/** Plays the fight; `see` is called for every tick, with the tick counted from `from` (negative before it). */
function* play(p: Plan): Generator<Tick> {
  const s = createMatch({ seed: p.seed, weightClass: ROSTER[p.fighters[0]].weightClass, fighters: p.fighters, rounds: p.rounds, roundSeconds: p.secs, intro: p.intro }), cpu = [createCpu(0, p.levels[0], p.seed * 3 + 1), createCpu(1, p.levels[1], p.seed * 5 + 2)], night = new Night(p.seed); if (p.cut) { s.fighters[0].cuts[0] = 0.7; s.fighters[0].cuts[2] = 0.5; s.fighters[1].cuts[6] = 0.7; s.fighters[1].cuts[2] = 0.6; }
  while (s.phase !== MatchPhase.Over) { const prev = cloneState(s), ev: SimEvent[] = [], still = p.patient && s.phase !== MatchPhase.Fighting; stepMatch(s, still ? [NEUTRAL_INPUT, NEUTRAL_INPUT] : [cpu[0].think(s), cpu[1].think(s)], (e) => ev.push(e)); night.step(s, ev); yield { prev, curr: s, ev, night }; }
}
/** Tick number at which the film starts. */
function start(p: Plan): number { if (!p.until) return p.from; const f = new Function('s', `return ${p.until}`) as (s: MatchState) => unknown; for (const t of play(p)) if (f(t.curr)) return t.curr.tick + p.from; return p.from; }
/* eslint-disable @typescript-eslint/no-explicit-any */
let shown: Generator<Tick> | null = null, mr: any = null, first = 0, mode = ''; /** The last ten seconds, for replays, as a session keeps them. */ const reel = { ring: new Map<number, MatchState>(), last: -1, at(t: number): MatchState | null { return this.ring.get(t) ?? null; } };
const keep = (t: Tick): void => { reel.ring.set(t.curr.tick, cloneState(t.curr)); reel.ring.delete(t.curr.tick - 660); reel.last = t.curr.tick; };
const film = {
  async open(p: Plan): Promise<{ first: number }> {
    first = Math.max(1, start(p)); const c = document.getElementById('c') as HTMLCanvasElement; mr = createRenderer(c, { quality: p.quality }); mr.auto = false; mr.resize(p.w, p.h, 1); await mr.load(p.fighters); shown = play(p); mode = '';
    // three seconds of run-up, so that cameras, falls and cloth have settled into the scene
    let t = shown.next().value as Tick; while (t.curr.tick < first - 1) { keep(t); if (t.curr.tick > first - 240) film.see(t, p, false); t = shown.next().value as Tick; } return { first };
  },
  see(t: Tick, p: Plan, draw: boolean): void { mr.night = t.night; const m = cameraFor(t.curr); if (m !== mode) mr.setCamera((mode = m)); mr.skipDraw = !draw; mr.frame({ prev: t.prev, curr: t.curr, alpha: 1, reel }, t.ev, 1 / 60, p.local); mr.skipDraw = false; },
  /** The next picture as a JPEG, or null at the end. */
  next(p: Plan): string | null { let t: Tick | undefined; for (let i = 0; i < p.step; i++) { const n = shown!.next(); if (n.done) return null; t = n.value; keep(t); film.see(t, p, i === p.step - 1); } return (document.getElementById('c') as HTMLCanvasElement).toDataURL('image/jpeg', 0.93); },
  /** What happens in it, for measuring: [seconds, what, power, region, result]. */
  list(p: Plan): (string | number)[][] { const T0 = Math.max(1, start(p)), out: (string | number)[][] = []; for (const t of play(p)) { if (t.curr.tick < T0) continue; if (t.curr.tick > T0 + p.ticks) break; for (const e of t.ev) out.push([(e.tick - T0) / 60, e.type, 'power' in e ? e.power : 0, 'region' in e ? e.region : -1, 'result' in e ? e.result : -1, 'strike' in e ? e.strike : 0]); } return out; },
  /** The same stretch as sound: interleaved stereo, 16 bit, as base64. `solo` leaves only one bus. */
  async sound(p: Plan, solo = ''): Promise<string> {
    const T0 = Math.max(1, start(p)), len = (p.ticks + 30) / 60, lead = Math.min(4, (T0 - 1) / 60), ctx = new OfflineAudioContext(2, Math.ceil((len + lead) * 44100), 44100), mix = new Mix(ctx, { master: 1, crowd: solo && solo !== 'crowd' ? 0 : 0.7 ** 1, effects: solo && solo !== 'effects' ? 0 : 1, ui: 0 }); for (const m of (sounds ??= [...everything()])) mix.add(m);
    for (const t of play(p)) { const k = t.curr.tick; if (k < T0 - lead * 60) continue; if (k > T0 + p.ticks) break; mix.night = t.night; mix.update(t.curr, t.ev, 1 / 60, p.local, (k - T0) / 60 + lead); }
    const b = await ctx.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), o = Math.floor(lead * 44100), n = Math.min(L.length - o, Math.ceil((p.ticks / 60) * 44100)), d = new Int16Array(n * 2); for (let i = 0; i < n; i++) { d[i * 2] = Math.max(-1, Math.min(1, L[o + i])) * 32767; d[i * 2 + 1] = Math.max(-1, Math.min(1, R[o + i])) * 32767; }
    const u = new Uint8Array(d.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s);
  },
};
let sounds: Made[] | null = null;
(window as any).film = film; (window as any).ready = true;
