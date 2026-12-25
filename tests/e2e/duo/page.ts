/**
 * The page half of tests/e2e/duo.mjs: a whole fight on two real screens at once. Two clients (session, renderer, HUD), the
 * real game server and a bad network between them, all in virtual time, so 144 pictures a second at 150 ms are exact on
 * a machine that draws in software. Everything drawn is recorded against the moment of the fight it shows, and compared.
 */
import { FightRunner } from '../../../src/app/fight';
import { ROSTER } from '../../../src/data/roster';
import { InputManager } from '../../../src/input';
import type { OnlineSession } from '../../../src/net/session';
import { createRenderer } from '../../../src/render';
import type { MatchAnim } from '../../../src/render/anim/match';
import { MatchPhase, Mode } from '../../../src/shared/ids';
import type { Quality } from '../../../src/shared/renderer';
import { Btn, type InputFrame } from '../../../src/shared/input';
import type { MatchState } from '../../../src/shared/state';
import { cloneState } from '../../../src/shared/stateCodec';
import { createCpu } from '../../../src/sim/ai';
import { availableMoves } from '../../../src/sim/grapple';
import { Hud } from '../../../src/ui/hud';
import { resultsScreen } from '../../../src/ui/screens/results';
import '../../../src/ui/styles.css';
import '../../../src/ui/hud.css';
import { Machine, World, net, startFight } from '../../integration/net/world';

type CpuLevel = 0 | 1 | 2 | 3;
export interface DuoOptions { rtt: number; loss: number; fps: [number, number]; seed: number; fighters: [number, number]; seconds: number; rounds: 1 | 3 | 5; level: [CpuLevel, CpuLevel]; quality: Quality;
  /** Fight ticks at which player 1 reloads the page. */ refresh: number[]; /** Same, but only the connection breaks. */ cut: number[];
  /** Fight ticks at which both screens are really drawn and handed over as pictures; -1 = 3 s after the stoppage, in the replay. */ shoot: number[]; w: number; h: number; intro: boolean; /** Both walk in and swing instead of the CPU playing well: knockdowns, blood and stoppages within seconds. */ brawl: boolean }
/** Bones whose joints are compared. */
const BONES = ['hips', 'upper', 'head', 'uarmL', 'uarmR', 'farmL', 'farmR', 'handL', 'handR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR'] as const;
type J = Float32Array;
/** One picture: the moment of the fight it shows (in ticks, with its fraction) and what was on it. */
interface Pic { at: number; j: J; ref: [number, number]; pos: number; move: number; phase: number; mode: [number, number]; modeT: [number, number]; /** Replay: the moment being shown again and the bodies in it. */ re: number; rj: J | null }
/** What the graphics said, first picture of each tick. Corner by corner, so that left and right do not matter. */
type Words = Record<string, string>;
interface Screen { m: Machine; el: HTMLElement; s: OnlineSession; run: FightRunner | null; r: any; pics: Pic[]; words: Map<number, Words>; night: Map<number, number>; last: number; final: string; over: boolean; paint: Record<string, Record<string, number>>; shots: Record<string, string>; loads: number; /** Tick of the next measurement of the bodies. */ look: number }

/** Walks in and swings with everything he has. */
const brawler = (i: 0 | 1, seed: number): ((s: MatchState) => InputFrame) => {
  const swings = [Btn.RearPunch, Btn.LeadPunch | Btn.Mod, Btn.RearPunch | Btn.Mod, Btn.LeadPunch, Btn.RearKick, Btn.LeadPunch | Btn.Mod];
  return (s) => { const f = s.fighters[i], o = s.fighters[1 - i], t = s.tick + seed * 7, press = (t & 15) < 5, d = Math.hypot(f.x - o.x, f.z - o.z); return { b: Btn.Power | (press ? (f.mode === Mode.Standing ? swings[((t >> 4) * 7 + seed) % 6] : Btn.Disengage) : 0), mx: d > 0.95 ? 127 : 0, mz: 0 }; };
};
const text = (e: Element | null): string => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
function readHud(el: HTMLElement, s: MatchState): Words {
  const q = (c: string): Element | null => el.querySelector(c), on = (c: string): string => { const e = q(c) as HTMLElement | null; return e && getComputedVisible(e) ? text(e) : ''; }, w: Words = {};
  for (const c of ['blue', 'red']) { const m = q(`.man.${c}`)!; w[`${c} stamina`] = (m.querySelector('.wind i') as HTMLElement)?.style.width ?? ''; w[`${c} lost`] = (m.querySelector('.wind b') as HTMLElement)?.style.width ?? ''; w[`${c} note`] = text(m.querySelector('.cond')); w[`${c} figure`] = [...m.querySelectorAll('[data-v]')].map((e) => (e as HTMLElement).dataset.v).join('|'); }
  w.clock = text(q('.clock')); w.round = text(q('.roundno')); w.referee = on('.refsays'); w.soon = on('.soon'); w.replay = on('.again');
  const third = q('.third')!; w.announcer = third.classList.contains('on') ? (third.querySelector('.cardline') ? [...third.querySelectorAll('.kicker, .cardline.unread')].length + text(third.querySelector('.kicker')) : text(third)) : '';
  const rows = [...el.querySelectorAll('.breakpanel:not([hidden]) tbody tr')].map((r) => { const t = [...r.children].map(text), mine = el.dataset.me === '0'; return mine ? t.join(' ') : t.reverse().join(' '); }); w.statistics = rows.join('; '); void s; return w;
}
const getComputedVisible = (e: HTMLElement): boolean => e.classList.contains('on');
const fnv = (b: ArrayLike<number>): number => { let h = 0x811c9dc5; for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193); return h >>> 0; };
const joints = (an: MatchAnim): J => { const o = new Float32Array(BONES.length * 6); let n = 0; for (let i = 0; i < 2; i++) { const p = an.pose(i); for (const b of BONES) { const v = p.P[p.rig.id[b]]; o[n++] = v[0]; o[n++] = v[1]; o[n++] = v[2]; } } return o; };

/** Every painted surface in the scene (canvases, data and render targets that are repainted during a fight) as pixels. */
function surfaces(r: any): Map<string, Uint8ClampedArray | Uint8Array> {
  const out = new Map<string, Uint8ClampedArray | Uint8Array>(), seen = new Set<any>(), { scene, gl } = r.debug, counts: Record<string, number> = {};
  const take = (name: string, t: any): void => {
    if (!t?.isTexture || seen.has(t)) return; seen.add(t); const key = `${name}#${(counts[name] = (counts[name] ?? 0) + 1)}`;
    if (t.isRenderTargetTexture || t.isFramebufferTexture) { const rt = t.renderTarget; if (!rt) return; const px = new Uint8Array(rt.width * rt.height * 4); try { gl.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, px); out.set(key, px); } catch { /* not a byte target */ } return; }
    const im = t.image; if (im instanceof HTMLCanvasElement) out.set(key, im.getContext('2d')!.getImageData(0, 0, im.width, im.height).data);
  };
  scene.traverse((o: any) => { for (const m of [o.material].flat()) if (m) { for (const [k, v] of Object.entries(m)) take(`${o.name || m.name || o.type}.${k}`, v); for (const [k, v] of Object.entries(m.uniforms ?? {})) take(`${o.name || m.name || o.type}.${k}`, (v as any)?.value); } });
  for (const [i, m] of (r.meshes ?? []).entries()) for (const [k, v] of Object.entries(m.u ?? {})) take(`man${i}.${k}`, (v as any)?.value);
  return out;
}
/** Share of pixels that differ by more than a hair, and the largest difference. */
function pixels(a: ArrayLike<number>, b: ArrayLike<number>): { off: number; most: number } { if (a.length !== b.length) return { off: 1, most: 255 }; let n = 0, most = 0; for (let i = 0; i < a.length; i += 4) { let d = 0; for (let k = 0; k < 4; k++) d = Math.max(d, Math.abs(a[i + k] - b[i + k])); if (d > 6) n++; if (d > most) most = d; } return { off: n / (a.length / 4), most }; }

async function duo(o: DuoOptions): Promise<any> {
  const w = new World(o.seed, { intro: o.intro }), p = net(o.rtt, o.loss), M = [new Machine(w, p, 'Marit'), new Machine(w, p, 'Jonas')] as const;
  // Anything that asks the page for the time gets the fight's time.
  const wall = performance.now.bind(performance), t0 = wall(); performance.now = () => w.now;
  for (const m of M) m.rendering = false;
  const code = await startFight(w, M[0], M[1], { roundSeconds: o.seconds, rounds: o.rounds, weightClass: o.fighters[0] > 3 ? 1 : 0, fighters: o.fighters });
  const host = w.server.rooms.get(code)!.match!, think = o.brawl ? [brawler(0, o.seed), brawler(1, o.seed + 3)] : [createCpu(0, o.level[0], o.seed * 2 + 11), createCpu(1, o.level[1], o.seed * 2 + 12)].map((c) => (s: MatchState): InputFrame => c.think(s)), nightTruth = new Map<number, number>();
  const step = (host as any).step.bind(host); (host as any).step = (n: number) => { step(n); if (host.tick % 30 === 0) nightTruth.set(host.tick, fnv(host.night.encode())); };
  const S: Screen[] = M.map((m, i) => ({ m, el: document.getElementById(`s${i}`)!, s: m.session!, run: null, r: null, pics: [], words: new Map(), night: new Map(), last: w.now, final: '', over: false, paint: {}, shots: {}, loads: 0, look: 20 }));
  const inputs = [new InputManager(), new InputManager()];

  /** The page opens the fight: a renderer of its own, everything loaded, HUD on top. */
  const open = async (i: 0 | 1): Promise<void> => {
    const x = S[i], me = i; x.s = x.m.session!; x.run = null; x.r?.dispose(); x.el.replaceChildren(); x.loads++; const canvas = document.createElement('canvas'); canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%'; const main = document.createElement('main'); main.className = 'fight'; main.append(canvas); x.el.append(main);
    const r = createRenderer(canvas, { quality: o.quality }) as any; r.auto = false; r.resize(o.w, o.h, 1); await r.load(o.fighters); r.skipDraw = true; x.r = r;
    const hud = new Hud(x.s, { input: inputs[i], units: 'metric', hints: () => 'all', moves: availableMoves, tags: ['Marit', 'Jonas'], online: true }); hud.el.dataset.me = String(me); main.append(hud.el);
    const s = x.s, settle = s.rb.night.step.bind(s.rb.night); s.rb.night.step = (st, ev) => { settle(st, ev); if (st.tick % 30 === 0) x.night.set(st.tick, fnv(s.rb.night.encode())); };
    (inputs[i] as any).sample = () => think[i](s.rb.pred);
    x.run = new FightRunner(s, r, inputs[i], null, () => null, { onFrame: (st, ev, dt) => { hud.update(st, ev, dt); hud.replay(r.replaying); }, onOver: (f) => { x.over = true; const scr = resultsScreen(f, { rematch() {}, select() {}, leave() {} }, { rematch: 'Rematch', status: '' }, 'Leave'); x.final = [text(scr.el.querySelector('.verdict')), text(scr.el.querySelector('.stats'))].join(' / '); } });
  };
  await Promise.all([open(0), open(1)]);
  const bodies: { tick: number; what: string; out: number[] }[] = [];
  const frame = (i: 0 | 1): void => {
    const x = S[i]; if (!x.run || x.s.disposed || x.over) return; const dt = Math.min(0.1, (w.now - x.last) / 1000); x.last = w.now;
    const next = x.s.view(), want = o.shoot.filter((t) => !x.shots[t] && (t < 0 ? next.curr.phase === MatchPhase.Stopped && next.curr.phaseT >= -t : next.curr.tick >= t));
    x.r.skipDraw = want.length === 0; x.run.frame(x.m.now(), dt); const v = x.s.view(), c = v.curr, an = x.r.debug.anim as MatchAnim, st = x.r.ref?.solver.pose, hip = st ? st.P[st.rig.id.hips] : [0, 0, 0];
    // On the feet, on the floor and in between: four looks a second would be too slow, one every five seconds is not.
    if (c.tick >= x.look) { x.look = c.tick + 307; bodies.push({ tick: c.tick, what: 'fight', out: x.r.overhang().map((v: number) => Math.round(v * 100) / 100) }); }
    if (want.length) { x.shots[want[0]] = (x.el.querySelector('canvas') as HTMLCanvasElement).toDataURL('image/jpeg', 0.85); x.shots[`${want[0]} hud`] = String(c.tick); }
    if (x.s.status.phase === 'live' || x.s.status.phase === 'ended') {
      const show = x.r.replaying ? x.r.tape.view(c, v.alpha, v.reel) : null, again = x.r.again as MatchAnim | null;
      x.pics.push({ at: c.tick - 1 + v.alpha, j: joints(an), ref: [hip[0], hip[2]], pos: c.grapple.pos, move: c.grapple.move, phase: c.phase, mode: [c.fighters[0].mode, c.fighters[1].mode], modeT: [c.fighters[0].modeT, c.fighters[1].modeT], re: show ? show.prev.tick + show.alpha * (show.curr.tick - show.prev.tick) : -1, rj: show && again ? joints(again) : null });
      if (!x.words.has(c.tick)) x.words.set(c.tick, readHud(x.el, c));
    }
  };
  for (const i of [0, 1] as const) { const go = (): void => { frame(i); w.at(w.now + 1000 / o.fps[i], go); }; w.at(w.now + i * 3.1, go); }
  // -------- play it, with whatever is to happen on the way
  const jobs = [...o.refresh.map((t) => ({ t, what: 'refresh' as const })), ...o.cut.map((t) => ({ t, what: 'cut' as const }))].sort((a, b) => a.t - b.t), log: string[] = [], paints: { tick: number; what: string; rows: Record<string, { off: number; most: number }> }[] = [];
  const both = (): boolean => S.every((x) => x.over || w.server.rooms.get(code)?.match !== host && x.s.status.phase === 'ended');
  /** Both screens' painted surfaces, after both have shown the same confirmed tick for long enough to repaint. */
  const comparePaint = async (what: string): Promise<void> => {
    for (const x of S) bodies.push({ tick: x.s.rb.conf.tick, what, out: x.r.overhang().map((v: number) => Math.round(v * 100) / 100) });
    const a = surfaces(S[0].r), b = surfaces(S[1].r), rows: Record<string, { off: number; most: number }> = {}; for (const [k, px] of a) { const q = b.get(k); rows[k] = q ? pixels(px, q) : { off: 1, most: 255 }; } for (const k of b.keys()) if (!a.has(k)) rows[k] = { off: 1, most: 255 }; paints.push({ tick: S[0].s.rb.conf.tick, what, rows });
  };
  let quiet = 0, phase = -1; const marks = new Set<string>();
  for (const end = w.now + 1.5e6; !both() && w.now < end;) {
    await w.run(50);
    const j = jobs[0]; if (j && host.tick >= j.t && host.mode === 'live' && !host.ended) {
      jobs.shift(); const m = M[1]; log.push(`${j.what} at ${host.tick}`);
      if (j.what === 'cut') m.cut(); else { const old = m.session; m.refresh(); m.rendering = false; void m.lobby.join(code, m.name); await w.until(() => !!m.session && m.session !== old, 60000, 'the seat back'); await open(1); }
      // Everybody is back and the clock runs: whoever left must be looking at the same thing.
      await w.until(() => host.mode === 'live' && host.tick > j.t + 4 && S.every((x) => x.s.rb.confTick > j.t + 4), 60000, 'the fight to go on'); await comparePaint(`after ${j.what}`);
    }
    // In quiet phases both screens have caught up with everything that was painted.
    if (host.state.phase !== phase) { phase = host.state.phase; quiet = 0; } else if ((quiet += 50) === 2500 && phase !== MatchPhase.Fighting && !marks.has(`${phase}${host.state.round}`)) { marks.add(`${phase}${host.state.round}`); await comparePaint(MatchPhase[phase]); }
  }
  const end = { tick: host.tick, finish: host.state.finish, winner: host.state.winner, round: host.state.round, cuts: host.state.fighters.map((f) => Math.max(...f.cuts).toFixed(2)), marks: host.night.count };
  performance.now = wall;

  // -------- the two screens against each other
  const lerp = (L: Pic[], n: { i: number }, t: number): { j: J; a: Pic; b: Pic; u: number } | null => { while (n.i < L.length - 2 && L[n.i + 1].at < t) n.i++; const x = L[n.i], y = L[n.i + 1]; if (!y || x.at > t || y.at < t || y.at - x.at > 3) return null; const u = y.at > x.at ? (t - x.at) / (y.at - x.at) : 0; return { j: x.j.map((v, q) => v + (y.j[q] - v) * u), a: x, b: y, u }; };
  const cm = (x: J, y: J, q: number): number => 100 * Math.hypot(x[q] - y[q], x[q + 1] - y[q + 1], x[q + 2] - y[q + 2]);
  const bones: Record<string, number[]> = Object.fromEntries(BONES.map((b) => [b, []])), worst: { t: number; cm: number; bone: string; man: number; pos: number; move: number; mode: number[]; phase: number }[] = [], kind: Record<string, number[]> = { standing: [], clinch: [], falls: [], breaks: [] }, refs: number[] = [], falls: any[] = [], replay: { pics: number; offTicks: number; cm: number[]; missing: number } = { pics: 0, offTicks: 0, cm: [], missing: 0 };
  const ia = { i: 0 }, ib = { i: 0 };
  for (let t = 30; t < end.tick; t++) {
    const x = lerp(S[0].pics, ia, t), y = lerp(S[1].pics, ib, t); if (!x || !y) continue; let most = 0, at = 0;
    for (let q = 0; q < x.j.length; q += 3) { const d = cm(x.j, y.j, q); bones[BONES[(q / 3) % BONES.length]].push(d); if (d > most) { most = d; at = q / 3; } }
    const down = x.b.mode.some((m) => m === Mode.KnockedDown || m === Mode.Unconscious || m === Mode.Tapped); (kind[x.b.phase !== MatchPhase.Fighting && !down ? 'breaks' : down ? 'falls' : x.b.pos ? 'clinch' : 'standing']).push(most);
    refs.push(100 * Math.hypot(x.a.ref[0] - y.a.ref[0], x.a.ref[1] - y.a.ref[1])); worst.push({ t, cm: most, bone: BONES[at % BONES.length], man: Math.floor(at / BONES.length), pos: x.b.pos, move: x.b.move, mode: x.b.mode, phase: x.b.phase });
    // A fall is over when he has lain for a while: then both must show the same body in the same place.
    for (const i of [0, 1]) if ((x.b.mode[i] === Mode.Unconscious || x.b.mode[i] === Mode.KnockedDown) && Math.round(x.b.modeT[i]) === (x.b.mode[i] === Mode.Unconscious ? 200 : 70)) { let d = 0; for (let q = i * BONES.length * 3; q < (i + 1) * BONES.length * 3; q += 3) d = Math.max(d, cm(x.j, y.j, q)); falls.push({ tick: t, man: i, out: x.b.mode[i] === Mode.Unconscious, cm: Math.round(d * 10) / 10 }); }
  }
  { // replay: same showing at the same moment
    const R = S.map((s) => s.pics.filter((q) => q.re >= 0)), n = { i: 0 }; replay.pics = R[0].length;
    for (const q of R[0]) { const L = R[1]; while (n.i < L.length - 2 && L[n.i + 1].at < q.at) n.i++; const x = L[n.i], y = L[n.i + 1]; if (!x || !y || x.at > q.at || y.at < q.at || y.at - x.at > 3) { replay.missing++; continue; } if (Math.abs(y.re - x.re) > 4) continue; const u = y.at > x.at ? (q.at - x.at) / (y.at - x.at) : 0; replay.offTicks = Math.max(replay.offTicks, Math.abs(q.re - (x.re + (y.re - x.re) * u))); let d = 0; for (let k = 0; k < q.rj!.length; k += 3) { const m = [0, 1, 2].map((c) => x.rj![k + c] + (y.rj![k + c] - x.rj![k + c]) * u - q.rj![k + c]); d = Math.max(d, 100 * Math.hypot(...m)); } replay.cm.push(d); }
  }
  const pct = (a: number[], q: number): number => { const s = a.slice().sort((x, y) => x - y); return s.length ? Math.round(s[Math.min(s.length - 1, Math.floor(s.length * q))] * 10) / 10 : 0; }, sum = (a: number[]): string => `${pct(a, 0.5)} / ${pct(a, 0.95)} / ${pct(a, 1)}`;
  const words: Record<string, { ticks: number; of: number; longest: number; eg: string }> = {}; for (const k of Object.keys([...S[0].words.values()][0] ?? {})) { let n = 0, of = 0, run = 0, longest = 0, eg = ''; for (let t = 30; t < end.tick; t++) { const a = S[0].words.get(t), b = S[1].words.get(t); if (!a || !b) continue; of++; if (a[k] !== b[k]) { n++; run++; if (run > longest) { longest = run; eg = `${t}: "${a[k].slice(0, 90)}" / "${b[k].slice(0, 90)}"`; } } else run = 0; } words[k] = { ticks: n, of, longest, eg }; }
  let nights = 0, nightsOff = 0; for (const [t, h] of nightTruth) for (const x of S) { const y = x.night.get(t); if (y !== undefined) { nights++; if (y !== h) nightsOff++; } }
  const res = { options: o, seconds: Math.round((wall() - t0) / 1000), log, end, pictures: S.map((x) => x.pics.length), joints: Object.fromEntries(Object.entries(bones).map(([k, a]) => [k, sum(a)])), kinds: Object.fromEntries(Object.entries(kind).map(([k, a]) => [k, `${sum(a)} (${a.length})`])), referee: sum(refs), falls, worst: worst.sort((a, b) => b.cm - a.cm).filter((x, i, L) => !L.slice(0, i).some((y) => Math.abs(y.t - x.t) < 30)).slice(0, 12), replay: { pictures: replay.pics, unmatched: replay.missing, offTicks: replay.offTicks, cm: sum(replay.cm) }, bodies, words, night: { compared: nights, different: nightsOff }, paints, results: S.map((x) => x.final), sameResults: S[0].final === S[1].final && S[0].final !== '', errors: M.flatMap((m) => m.errors), shots: S.map((x) => x.shots) };
  for (const x of S) x.r?.dispose(); for (const m of M) m.kill(); return res;
}
void ROSTER; void cloneState; (window as any).duo = duo; (window as any).ready = true;
