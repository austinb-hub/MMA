/**
 * Grappling lab: two bots with human reaction delay play through stepMatch. Prints takedown, get-up and submission rates.
 *   npx tsx tools/grapple-balance.ts [episodes per pairing] [reaction ticks] [read quality 0..1]
 */
import { createMatch, stepMatch } from '../src/sim';
import type { MatchState, SimEvent } from '../src/shared/state';
import type { InputFrame } from '../src/shared/input';
import { Btn } from '../src/shared/input';
import { Mode, Move, Pos, Sub } from '../src/shared/ids';
import { POSITIONS, availableMoves, tryEnterGrapple } from '../src/sim/grapple';
import type { GrappleEntry } from '../src/sim/grapple';
import { activeEdge } from '../src/sim/grapple/graph';
import { ROSTER } from '../src/data/roster';

const N = Number(process.argv[2] ?? 60), REACT = Number(process.argv[3] ?? 20), READ = Number(process.argv[4] ?? 0.55);
let seed = 12345;
const R = (): number => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 16777216; };
const DIRS: [number, number][] = [[127, 0], [-127, 0], [0, 127]];

/** Reacts late, reads right only sometimes, picks sensible options. Not the game's CPU: a measuring stick. */
class Bot {
  private seen = 0; private key = ''; private ans = 0; private wait = 0; private hold: InputFrame = { b: 0, mx: 0, mz: 0 }; private holdT = 0;
  private trail: [number, number][] = []; private aim: [number, number] = [1, 0]; private plan = 0;
  constructor(readonly who: number, readonly mode: 'fight' | 'survive' | 'ride') {}
  act(s: MatchState): InputFrame {
    const g = s.grapple, me = this.who, out: InputFrame = { b: 0, mx: 0, mz: 0 };
    if (g.pos === 0) return out;
    if (g.sub.id) return this.sub(s);
    this.trail.length = 0;
    const k = `${g.pos}|${g.move}|${g.mover}`;
    if (k !== this.key) { this.key = k; this.seen = 0; this.ans = R() < READ ? 1 : 0; const g2 = s.grapple; this.wait = g2.pos === Pos.DoubleLegShot || g2.pos === Pos.SingleLegHold ? 6 + R() * 25 : 30 + R() * 110; }
    this.seen++;
    if (this.holdT > 0) { this.holdT--; return this.hold; }
    if (g.move) {
      const e = activeEdge(g.pos, g.move, g.to, g.mover === g.top ? 0 : 1)!;
      if (g.mover === me) { [out.mx, out.mz] = DIRS[e.dir]; return out; }
      if (this.seen < REACT) return out;
      const shot = g.move === Move.ShootDouble || g.move === Move.ShootSingle;
      if (shot && this.ans && this.seen === REACT && R() < 0.5) return this.press(Btn.Disengage, 0, 0, 2);
      out.b = Btn.Guard;
      [out.mx, out.mz] = DIRS[this.ans ? e.stop : (e.stop + 1) % 3];
      return out;
    }
    if (this.seen < this.wait) {
      const ground = !POSITIONS[g.pos].standing, top = g.top === me;
      if (ground && !top) { out.b = Btn.Guard; out.mx = -127; } else if (ground && this.mode === 'ride') out.mx = 127;
      return out;
    }
    const ms = availableMoves(s, me).filter((m) => !m.wait && this.wants(s, m));
    this.wait = this.seen + 40 + R() * 80;
    if (!ms.length) return out;
    const w = ms.map((m) => (0.05 + m.chance) ** 3); let r = R() * w.reduce((a, b) => a + b, 0), i = 0;
    while (i < ms.length - 1 && (r -= w[i]) > 0) i++;
    const m = ms[i];
    return this.press(m.b, m.mx * 127, m.mz * (R() < 0.5 ? 127 : -127), 3);
  }
  private press(b: number, mx: number, mz: number, n: number): InputFrame { this.hold = { b, mx, mz }; this.holdT = n; return this.hold; }
  private wants(s: MatchState, m: ReturnType<typeof availableMoves>[number]): boolean {
    const g = s.grapple, top = g.top === this.who, st = POSITIONS[g.pos].standing;
    if (m.kind === 'move' && (m.id === Move.LetUp || m.id === Move.PostureUp)) return false;
    if (m.kind === 'move' && m.id === Move.BreakClinch) return !top || this.mode === 'survive';
    if (this.mode === 'survive') return m.kind === 'move';
    if (m.kind === 'strike') return R() < 0.5;
    if (st && m.kind === 'sub') return R() < 0.3;
    return true;
  }
  private sub(s: MatchState): InputFrame {
    const u = s.grapple.sub, out: InputFrame = { b: 0, mx: 0, mz: 0 };
    if (u.attacker === this.who) {
      if (u.stage === 1) { out.b = Btn.Sub; return out; }
      const gap = Math.hypot(u.ax - u.dx, u.ay - u.dy);
      if (this.plan-- <= 0 || (gap < 0.45 && u.still > 12)) {
        const c: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
        const far = c.filter(([x, y]) => Math.hypot(x - u.dx, y - u.dy) > 0.9);
        this.aim = far[Math.floor(R() * far.length)] ?? c[0]; this.plan = 45 + R() * 30;
      }
      out.mx = this.aim[0] * 127; out.mz = this.aim[1] * 127;
      if (u.still >= 6 && gap > 0.42) out.b = Btn.Sub;
      return out;
    }
    this.trail.push([u.ax, u.ay]); if (this.trail.length > REACT) this.trail.shift();
    const [ax, ay] = this.trail[0];
    out.mx = Math.abs(ax) > 0.3 ? Math.sign(ax) * 127 : 0; out.mz = Math.abs(ay) > 0.3 ? Math.sign(ay) * 127 : 0;
    out.b = u.stage === 1 && this.trail.length < REACT ? 0 : Btn.Guard;
    if (u.stage === 1) { if (this.trail.length === REACT && u.cdD === 0 && R() < READ * 0.2) out.b |= Btn.Sub; }
    else if (u.cdD === 0 && Math.hypot(ax - u.dx, ay - u.dy) < 0.35 && s.tick % 2 === 0) out.b |= Btn.Sub;
    return out;
  }
}
const start = (a: number, b: number, sd: number): MatchState => {
  const s = createMatch({ seed: sd, weightClass: ROSTER[a].weightClass, fighters: [a, b], rounds: 1, roundSeconds: 300 });
  s.phase = 1; s.fighters[0].mode = s.fighters[1].mode = Mode.Standing;
  s.fighters[0].z = -0.6; s.fighters[1].z = 0.6; s.fighters[0].x = s.fighters[1].x = 0;
  return s;
};
const pct = (n: number, d: number): string => (d ? `${Math.round((100 * n) / d)}%` : '-').padStart(5);
const names = ROSTER.map((f) => f.last.slice(0, 7).padEnd(7));

/** One committed takedown try, chains included: does he end on top on the canvas? */
function takedown(a: number, b: number, entry: GrappleEntry, i: number): boolean {
  const s = start(a, b, i * 7919 + a * 31 + b);
  if (entry === 'tieUp') s.fighters[0].z = -0.4;
  tryEnterGrapple(s, 0, entry, () => {});
  const A = new Bot(0, 'fight'), B = new Bot(1, 'survive');
  for (let t = 0; t < 900; t++) {
    stepMatch(s, [A.act(s), B.act(s)]);
    const g = s.grapple;
    if (g.pos === 0) return false;
    if (g.move === 0 && !POSITIONS[g.pos].standing && g.pos !== Pos.SprawlPos && g.pos !== Pos.Scramble) return g.top === 0;
  }
  return false;
}
for (const w of [0, 4]) {
  console.log(`\nTAKEDOWNS, single naked shot + chain, % ending on top (row shoots on column), ${N} each`);
  let all = 0, n = 0;
  for (let a = w; a < w + 4; a++) {
    let row = names[a];
    for (let b = w; b < w + 4; b++) {
      if (a === b) { row += '     .'; continue; }
      let k = 0; for (let i = 0; i < N; i++) if (takedown(a, b, (['shootDouble', 'shootSingle', 'tieUp'] as const)[i % 3], i)) k++;
      all += k; n += N; row += ' ' + pct(k, N);
    }
    console.log(row);
  }
  console.log('mean', pct(all, n));
}
/** Five minutes starting in guard: positions, escapes, submissions. */
const tally: Record<string, number> = {}, posT: Record<string, number> = {}, subT: Record<string, [number, number, number, number]> = {};
const bump = (k: string, by = 1): void => { tally[k] = (tally[k] ?? 0) + by; };
for (const w of [0, 4]) for (let a = w; a < w + 4; a++) for (let b = w; b < w + 4; b++) if (a !== b) for (let i = 0; i < Math.max(4, N / 6); i++) {
  const s = start(a, b, i * 104729 + a * 13 + b * 7);
  const bots = [new Bot(0, 'fight'), new Bot(1, 'fight')], cls = w ? 'HW ' : 'LW ';
  tryEnterGrapple(s, 0, 'shootDouble', () => {});
  let ground = 0, episodes = 0, wasG = false;
  const ev = (e: SimEvent): void => {
    if (e.type === 'sub') { const k = Sub[e.sub], v = (subT[k] ??= [0, 0, 0, 0]); if (e.outcome === 'attempt') v[0]++; else if (e.outcome === 'advance' && e.stage === 2) v[1]++; else if (e.outcome === 'escaped') v[2]++; else if (e.outcome === 'finish') { v[3]++; bump(cls + 'sub finish'); } if (e.outcome === 'attempt') bump(cls + 'sub attempt'); }
    if (e.type === 'grapple' && e.outcome !== 'start') bump(`${Move[e.move]} ${e.outcome}`);
  };
  for (let t = 0; t < 18000; t++) {
    stepMatch(s, [bots[0].act(s), bots[1].act(s)], ev);
    const g = s.grapple, isG = g.pos !== 0 && !POSITIONS[g.pos].standing;
    posT[Pos[g.pos]] = (posT[Pos[g.pos]] ?? 0) + 1;
    if (isG) ground++; if (isG && !wasG) episodes++; wasG = isG;
    if (s.fighters.some((f) => f.mode !== Mode.Grappling && f.mode !== Mode.Standing && f.mode !== Mode.KnockedDown)) { bump(cls + (s.fighters.some((f) => f.mode === Mode.Unconscious && g.sub.id === 0) ? 'KO' : 'tap/sleep')); break; }
    if (g.pos === 0) { if (s.fighters[0].mode === 0 && s.fighters[1].mode === 0 && t % 90 === 0) { const w2 = R() < 0.5 ? 0 : 1; s.fighters[0].x = 0; s.fighters[1].x = 0; s.fighters[0].z = -0.6; s.fighters[1].z = 0.6; tryEnterGrapple(s, w2, R() < 0.6 ? 'shootDouble' : 'shootSingle', ev); } }
  }
  bump(cls + 'fights'); bump(cls + 'ground s', ground / 60); bump(cls + 'episodes', episodes);
}
console.log('\nGRAPPLING-ONLY ROUNDS (5 min)');
for (const c of ['LW ', 'HW ']) { const f = tally[c + 'fights']; console.log(`${c} ground ${(tally[c + 'ground s'] / f).toFixed(0)} s, episodes ${(tally[c + 'episodes'] / f).toFixed(1)}, mean spell ${(tally[c + 'ground s'] / tally[c + 'episodes']).toFixed(0)} s, sub attempts ${(tally[c + 'sub attempt'] / f).toFixed(1)}, sub finishes ${pct(tally[c + 'sub finish'] ?? 0, f)} of rounds, ${pct(tally[c + 'sub finish'] ?? 0, tally[c + 'sub attempt'])} of attempts, KO ${pct(tally[c + 'KO'] ?? 0, f)}`); }
const tot = Object.values(posT).reduce((x, y) => x + y, 0);
console.log(Object.entries(posT).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${((100 * v) / tot).toFixed(1)}%`).join('  '));
console.log('\nmove                 success  tries');
for (const m of Object.values(Move)) if (typeof m === 'string') { const ok = tally[`${m} success`] ?? 0, no = tally[`${m} fail`] ?? 0; if (ok + no) console.log(`${m.padEnd(20)} ${pct(ok, ok + no)} ${String(ok + no).padStart(6)}`); }
console.log('\nsub              attempts locked escaped finished');
for (const [k, v] of Object.entries(subT)) console.log(`${k.padEnd(16)} ${v.map((x) => String(x).padStart(6)).join(' ')}`);
