/** Everything the bodies are ever asked to do, one tick at a time, for whoever wants to look at the drawn result: tools/probe/joints.ts and tests/unit/joints.test.ts. */
import { createMatch, stepMatch } from '../../src/sim';
import { createCpu } from '../../src/sim/ai';
import { FINISHERS, STANDING_STRIKES, STRIKES } from '../../src/sim/combat/strikes';
import { STRIKE_MAP } from '../../src/sim/combat/strikemap';
import { DECISION, INTRO } from '../../src/sim/match/timing';
import { cloneState } from '../../src/shared/stateCodec';
import { Btn, type InputFrame } from '../../src/shared/input';
import { ActionKind, MatchPhase, Mode, Pos, RefSignal, Region, Spot, StrikeId } from '../../src/shared/ids';
import type { MatchState } from '../../src/shared/state';
import { ROSTER, fightersIn } from '../../src/data/roster';
import { MatchAnim } from '../../src/render/anim/match';
import { RefAnim } from '../../src/render/anim/referee';
import { Rig } from '../../src/render/body/rig';
import { loadRaw, nodeClips, nodeRig } from '../../src/render/body/loadNode';
import { Rig2, cases as grips } from '../grapple-audit';
import { typist } from './typist';

export type Kind = 'strikes' | 'defence' | 'reactions' | 'falls' | 'cpu' | 'holds' | 'moves' | 'entries' | 'subs' | 'blows' | 'stage' | 'referee';
export const KINDS: Kind[] = ['strikes', 'defence', 'reactions', 'falls', 'cpu', 'holds', 'moves', 'entries', 'subs', 'blows', 'stage', 'referee'];
/** One drawn tick. */ export interface Frame { an: MatchAnim; s: MatchState; what: string; ref?: RefAnim }
export interface Case { kind: Kind; name: string; pair: [number, number]; run: (see: (f: Frame) => void) => void }
const none: InputFrame = { b: 0, mx: 0, mz: 0 }, clips = nodeClips(), rigs = ROSTER.map((_, i) => nodeRig(i));
const foeOf = (w: number): number => { const c = fightersIn(ROSTER[w].weightClass), i = c.indexOf(w); return c[(i + 1) % c.length]; };
export const anim = (F: [number, number]): MatchAnim => new MatchAnim([rigs[F[0]], rigs[F[1]]], F, clips);
const act = (s: MatchState, i: number): string => { const f = s.fighters[i], a = f.action; return `${Mode[f.mode]}${a.kind === ActionKind.Strike ? ` ${StrikeId[a.strike]}@${a.t}/${a.startup}` : a.kind ? ` ${ActionKind[a.kind]}@${a.t}` : ''}${f.react.t < 40 && f.react.mag ? ` hit@${f.react.t}` : ''}${s.grapple.pos ? ` ${Pos[s.grapple.pos]}` : ''}`; };
export const describeMan = act;
const fight = (F: [number, number], dist: number, seed = 5): MatchState => { const s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }); s.fighters[0].z = -dist / 2; s.fighters[1].z = dist / 2; return s; };
const play = (F: [number, number], s: MatchState, n: number, inp: (t: number) => [InputFrame, InputFrame], see: (f: Frame) => void, what = '', from = 20): void => { const an = anim(F); for (let t = -from; t < n; t++) { const p = cloneState(s); stepMatch(s, t < 0 ? [none, none] : inp(t)); an.update(p, s, 1, 1 / 60); if (t >= 0) see({ an, s, what }); } };

export function cases(kind: Kind, who: number[] = ROSTER.map((_, i) => i), /** a few of each instead of all */ few = false): Case[] {
  const out: Case[] = [], add = (name: string, pair: [number, number], run: Case['run']): void => { out.push({ kind, name, pair, run }); };
  for (const w of who) {
    const F: [number, number] = [w, foeOf(w)];
    if (kind === 'strikes') for (const id of STANDING_STRIKES) for (const st of few ? [ROSTER[w].stance] : [0, 1]) for (const hit of few ? [1] : [1, 0]) {
      const e = STRIKE_MAP.find((x) => x.strike === id) ?? STRIKE_MAP.find((x) => x.close === id || x.far === id), d = STRIKES[id]; if (!e) continue; const dist = e.close === id ? 0.7 : e.far === id ? 1.5 : d.bestRange;
      add(`${StrikeId[id]} ${st ? 'southpaw' : 'orthodox'}${hit ? '' : ' at air'}`, F, (see) => { const s = fight(F, hit ? dist : dist + 0.9); s.fighters[0].stance = st; play(F, s, d.startup + d.active + d.recovery + 20, (t) => [t < 2 ? { b: e.button | e.mods, mx: 0, mz: 0 } : none, none], see); });
    }
    if (kind === 'strikes') for (const id of FINISHERS) for (const at of few ? [0] : [0, 1]) for (const st of few ? [ROSTER[w].stance] : [0, 1]) add(`${StrikeId[id]} ${at} ${st ? 'southpaw' : 'orthodox'}`, F, (see) => { const s = fight(F, 1), type = typist(id, at), an = anim(F); s.fighters[0].stance = st; let since = -1; for (let t = -20; t < 420 && since < 80; t++) { const p = cloneState(s), i = t < 0 ? none : type(s); if (t >= 0 && i === null || since >= 0) since++; stepMatch(s, [i ?? none, none]); an.update(p, s, 1, 1 / 60); if (t >= 0) see({ an, s, what: 'combination' }); } });
    if (kind === 'defence') for (const [n, b, mx, mz] of [['stance', 0, 0, 0], ['high guard', Btn.Guard, 0, 0], ['low guard', Btn.Guard | Btn.Body, 0, 0], ['slip left', Btn.Head, 0, -127], ['slip right', Btn.Head, 0, 127], ['pull', Btn.Head, -127, 0], ['duck', Btn.Head, 127, 0], ['roll left', Btn.Head, 127, -127], ['roll right', Btn.Head, 127, 127], ['forward', 0, 127, 0], ['back', 0, -127, 0], ['left', 0, 0, -127], ['right', 0, 0, 127], ['dash in', Btn.Burst, 127, 0], ['dash out', Btn.Burst, -127, 0], ['dash left', Btn.Burst, 0, -127], ['dash right', Btn.Burst, 0, 127], ['switch', Btn.SwitchStance, 0, 0], ['shoot', Btn.Grapple | Btn.Body, 127, 0], ['tie up', Btn.Grapple, 127, 0], ['sprawl', Btn.Disengage, -127, 0]] as const) add(n, F, (see) => { const s = fight(F, 1.7); play(F, s, 90, (t) => [t > 60 ? none : { b: b & Btn.Burst || b & Btn.SwitchStance ? (t % 40 < 2 ? b : 0) : b, mx, mz }, none], see); });
    if (kind === 'defence') add('check and stumble', F, (see) => { const s = fight(F, 1.2), an = anim(F); for (let t = -20; t < 120; t++) { const p = cloneState(s), a = s.fighters[0].action; stepMatch(s, [none, none]); if (t === 0) Object.assign(a, { kind: ActionKind.CheckKick, t: 0, startup: 8, active: 14, recovery: 12, phase: 1 }); if (t === 60) Object.assign(a, { kind: ActionKind.Stumble, t: 0, startup: 0, active: 30, recovery: 10, phase: 2 }); an.update(p, s, 1, 1 / 60); if (t >= 0) see({ an, s, what: t < 60 ? 'check' : 'stumble' }); } });
    if (kind === 'reactions') for (const [n, region, spot, dir, mag, result] of BLOWS) for (const m of few ? [1.2] : [mag * 0.6, mag * 1.1, mag * 1.7]) add(`${n} ${m.toFixed(1)}`, F, (see) => { const s = fight(F, 1.4), an = anim(F); for (let t = -30; t < 50; t++) { const p = cloneState(s); stepMatch(s, [none, none]); if (t === 0 || t === 9 && m > 1) { const f = s.fighters[0], c = Math.cos(f.yaw), q = Math.sin(f.yaw), l = Math.hypot(...dir); Object.assign(f.react, { t: 0, dur: Math.round(14 + 26 * m), region, spot, mag: m, result, strike: 1, dx: (dir[0] * c + dir[2] * q) / l, dy: dir[1] / l, dz: (dir[2] * c - dir[0] * q) / l }); if (m > 1) { f.body.stun = 0.7; f.body.stunTicks = 60; } } an.update(p, s, 1, 1 / 60); if (t >= 0) see({ an, s, what: '' }); } });
    if (kind === 'falls') for (const mode of [Mode.Unconscious, Mode.KnockedDown]) FALLS.forEach(([n, region, dx, dy, dz], k) => { if (mode === Mode.Unconscious && region === 1 || few && k % 2) return; add(`${Mode[mode]} ${n}`, F, (see) => { const s = fight(F, 1.1, 3), an = anim(F); for (let t = -20; t < (mode === Mode.KnockedDown ? 260 : 130); t++) { const p = cloneState(s); stepMatch(s, [none, none]); if (t === 0) { const v = s.fighters[0]; v.mode = mode; v.modeT = 0; v.downT = mode === Mode.KnockedDown ? 150 : 400; Object.assign(v.react, { t: 0, dur: 30, region, mag: 1.2, dx, dy, dz, result: 1 }); } if (t === 170 && mode === Mode.KnockedDown) { const v = s.fighters[0]; v.mode = Mode.GettingUp; v.modeT = 0; } an.update(p, s, 1, 1 / 60); if (t >= 0) see({ an, s, what: '' }); } }); });
  }
  const pairs: [number, number][] = few ? [[2, 0], [5, 7]] : ([[2, 0], [1, 3], [7, 5], [5, 7], [0, 1], [4, 6]] as [number, number][]).filter((p) => who.includes(p[0]) || who.includes(p[1]));
  if (kind === 'cpu') for (const [F, seed] of (few ? [[[0, 1], 3]] : [[[0, 1], 3], [[2, 3], 5], [[4, 5], 7], [[6, 7], 9], [[1, 3], 11], [[5, 6], 13]]) as [[number, number], number][]) add(`fight ${seed}`, F, (see) => { const s = createMatch({ seed, weightClass: ROSTER[F[0]].weightClass, fighters: F, rounds: 3, roundSeconds: 300 }), c = [createCpu(0, 2, seed), createCpu(1, 2, seed + 1)], an = anim(F); for (let t = 0; t < (few ? 1500 : 7000) && s.phase !== MatchPhase.Over; t++) { const p = cloneState(s); stepMatch(s, [c[0].think(s), c[1].think(s)]); an.update(p, s, 1, 1 / 60); see({ an, s, what: `tick ${s.tick}` }); } });
  const G = { holds: 'holds', moves: 'moves', entries: 'entries', subs: 'subs', blows: 'strikes' }[kind as string];
  if (G) for (const F of pairs) { let r: Rig2 | null = null; let n = 0; for (const c of grips(G)) { n++; if (few && (n % ({ holds: 6, moves: 29, entries: 31, subs: 23, blows: 47 }[kind as string] ?? 1))) continue; if (!few && kind === 'entries' && n % 4 || !few && kind === 'blows' && n % 2) continue; add(c.name, F, (see) => { r ??= new Rig2(F[0], F[1]); const R = r, look = R as unknown as { look: (m: boolean, tag: string) => void }; look.look = (m) => { if (m) { const g = R.s.grapple; see({ an: R.an, s: R.s, what: g.move ? `p${(g.mt / Math.max(1, g.mdur)).toFixed(2)}` : g.sub.id ? `sub${g.sub.stage}` : `hold${g.t}` }); } }; c.run(R); }); } }
  if (kind === 'stage') for (const w of who) for (const ph of ['intro', 'won', 'cards', 'break'] as const) { const F: [number, number] = [w, foeOf(w)]; add(ph, F, (see) => {
    const s = createMatch({ seed: 5, weightClass: ROSTER[w].weightClass, fighters: F, rounds: 3, roundSeconds: 300, intro: ph === 'intro' }), an = anim(F); if (ph === 'won') s.fighters[1].mode = Mode.Unconscious; else if (ph === 'cards') { s.phase = MatchPhase.Decision; s.phaseT = 0; s.winner = 0; for (const f of s.fighters) f.mode = Mode.Walkout; } else if (ph === 'break') s.clock = 2;
    for (let t = 0; t < (few ? 300 : ph === 'intro' ? INTRO.marks : ph === 'won' ? 470 : ph === 'break' ? 700 : DECISION.end - 5); t++) { const p = cloneState(s); stepMatch(s, [none, none]); an.update(p, s, 1, 1 / 60); see({ an, s, what: `${ph} t${t}` }); } }); }
  if (kind === 'referee') { const raw = loadRaw(); add('signals', [0, 1], (see) => {
    const F: [number, number] = [0, 1], ref = new RefAnim(new Rig(raw, raw.bodies.referee)); for (const sig of [RefSignal.None, RefSignal.Fight, RefSignal.Stop, RefSignal.StandUp, RefSignal.Separate, RefSignal.WaveOff, RefSignal.Work, RefSignal.FightBack]) for (const low of [0, 1]) { const s = fight(F, 1.4), an = anim(F); for (let t = 0; t < 170; t++) { const p = cloneState(s); stepMatch(s, [none, none]); Object.assign(s.ref, { signal: sig, t }); s.ref.vx = t > 60 && t < 110 ? 0.9 : 0; s.ref.x = 1.4 + (t > 60 ? Math.min(50, t - 60) * 0.015 : 0); an.update(p, s, 1, 1 / 60); if (low) { an.head[0][1] = 0.4; an.head[1][1] = 0.4; } ref.update(p, s, 1, 1 / 60, an.head, null); see({ an, s, what: RefSignal[sig] + (low ? ' low' : ''), ref }); } } }); }
  return out;
}
const BLOWS: [string, number, number, [number, number, number], number, number][] = [
  ['cross', Region.Head, Spot.Mouth, [0, 0, -1], 1, 1], ['hook on the left', Region.Head, Spot.LeftCheek, [-0.8, 0, -0.6], 1, 1], ['hook on the right', Region.Head, Spot.RightCheek, [0.8, 0, -0.6], 1, 1], ['uppercut', Region.Head, Spot.Mouth, [0, 0.8, -0.6], 1, 1], ['overhand', Region.Head, Spot.Forehead, [-0.4, -0.5, -0.75], 1, 1], ['head kick', Region.Head, Spot.LeftEar, [-1, 0, 0], 1, 1],
  ['teep', Region.Body, Spot.Solar, [0, 0, -1], 1, 1], ['liver', Region.Body, Spot.Liver, [1, 0, -0.2], 1, 1], ['outside leg', Region.LeftLeg, Spot.LeftThigh, [-1, 0, -0.3], 0.9, 1], ['inside leg', Region.LeftLeg, Spot.LeftThigh, [1, 0, -0.2], 0.7, 1], ['rear leg', Region.RightLeg, Spot.RightThigh, [1, 0, -0.3], 0.9, 1], ['on the guard', Region.LeftArm, Spot.LeftForearm, [-0.9, 0, -0.5], 0.8, 3],
];
const FALLS: [string, number, number, number, number][] = [['straight back', 0, 0, 0.15, 1], ['hook from his left', 0, -0.95, 0.05, 0.3], ['hook from his right', 0, 0.95, 0.05, 0.3], ['uppercut', 0, 0.1, 0.8, 0.5], ['overhand down', 0, 0.3, -0.5, 0.8], ['liver', 1, 0.5, 0, 0.8]];
void Pos;
