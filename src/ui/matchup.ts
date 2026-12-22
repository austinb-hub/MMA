/** Two fighters compared in a few plain sentences, for the seconds while the fight loads. */
import { ROSTER } from '../data/roster';
import { Stance } from '../shared/ids';
import type { FighterDef } from '../shared/fighter';
import { ratings } from './ratings';

/** What the measurements mean once they are standing in front of each other. */
export function readMatchup(a: number, b: number, units: 'metric' | 'imperial'): string[] {
  const fa = ROSTER[a], fb = ROSTER[b], out: string[] = [];
  const reach = Math.round((fa.physique.reachM - fb.physique.reachM) * 100);
  const [long, short] = reach >= 0 ? [fa, fb] : [fb, fa];
  if (Math.abs(reach) >= 5) out.push(`${long.last} can touch from ${units === 'metric' ? `${Math.abs(reach)} cm` : `${Math.round(Math.abs(reach) / 2.54)} inches`} further out. ${short.last} has to get inside or get it to the floor.`);
  if (fa.stance !== fb.stance) { const s = fa.stance === Stance.Southpaw ? fa : fb, o = s === fa ? fb : fa; out.push(`${s.last} is a southpaw against ${o.last}'s orthodox stance: lead feet clash, and the rear hand and rear kick are open.`); }
  const ra = ratings(a), rb = ratings(b);
  const gap = (atk: string, def: string, x: typeof ra, y: typeof rb): number => x.find((r) => r.phase.id === atk)!.value - y.find((r) => r.phase.id === def)!.value;
  const lines: [number, string][] = [];
  for (const [f, o, x, y] of [[fa, fb, ra, rb], [fb, fa, rb, ra]] as [FighterDef, FighterDef, typeof ra, typeof rb][]) {
    lines.push([gap('wrestling', 'tdd', x, y), `${f.last}'s takedowns are ahead of ${o.last}'s defence.`]);
    lines.push([gap('hands', 'defence', x, y), `${f.last}'s hands should find ${o.last}.`]);
    lines.push([gap('subs', 'ground', x, y) * 0.8, `On the floor, ${o.last} has to respect ${f.last}'s submissions.`]);
    lines.push([gap('engine', 'engine', x, y) * 0.7, `The longer it goes, the more it suits ${f.last}.`]);
    lines.push([gap('clinch', 'clinch', x, y) * 0.7, `${f.last} wants the clinch more than ${o.last} does.`]);
  }
  lines.sort((p, q) => q[0] - p[0]);
  for (const [g, t] of lines) if (g > 8 && out.length < 3) out.push(t);
  return out.length ? out : ['Very little between them on paper.'];
}
