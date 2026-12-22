/** Bench for single techniques: `npx tsx tools/balance-lab.ts`. Puts every standing strike at a range of distances against a man who does nothing. */
import { createMatch } from '../src/sim';
import { STANDING_STRIKES, STRIKES, STRIKE_MAP, rangeScale, stepCombat } from '../src/sim/combat';
import { HitResult, MatchPhase, StrikeId } from '../src/shared/ids';
import { ROSTER } from '../src/data/roster';
import type { SimEvent } from '../src/shared/state';

export interface LabResult { result: number; power: number; region: number; contactTick: number; strike: number; ticks: number }
/** Throw one strike from `dist` (centre to centre when the button goes down) and report what happened. */
export function throwOnce(id: StrikeId, dist: number, seed: number, att = 0, def = 1, hold = (_t: number): { b: number; mx: number; mz: number } => ({ b: 0, mx: 0, mz: 0 })): LabResult {
  const s = createMatch({ seed, weightClass: ROSTER[att].weightClass, fighters: [att, def], rounds: 3, roundSeconds: 300 });
  s.phase = MatchPhase.Fighting;
  for (const f of s.fighters) f.mode = 0;
  s.fighters[0].x = 0; s.fighters[0].z = -dist / 2; s.fighters[1].x = 0; s.fighters[1].z = dist / 2; s.fighters[0].yaw = 0; s.fighters[1].yaw = Math.PI;
  const k = dist / rangeScale(ROSTER[att], STRIKES[id].limb >= 2);
  const e = STRIKE_MAP.find((m) => (m.strike === id && (m.close === undefined || k >= m.closeUnder!) && (m.far === undefined || k <= m.farOver!)) || (m.close === id && k < m.closeUnder!) || (m.far === id && k > m.farOver!));
  const out: LabResult = { result: -1, power: 0, region: -1, contactTick: -1, strike: 0, ticks: 0 };
  if (!e) return out;
  const emit = (ev: SimEvent): void => {
    if (ev.type === 'strike' && ev.who === 0) out.strike = ev.strike;
    if (ev.type === 'contact' && ev.who === 0) { out.result = ev.result; out.power = ev.power; out.region = ev.region; out.contactTick = s.tick; }
  };
  for (let t = 0; t < 110; t++) {
    s.tick++;
    const i0 = { b: t === 0 ? e.button | e.mods : 0, mx: 0, mz: 0 }, i1 = hold(t);
    stepCombat(s, [i0, i1], emit);
    s.fighters[0].prevButtons = i0.b; s.fighters[1].prevButtons = i1.b;
    if (t > 0 && s.fighters[0].action.kind === 0) { out.ticks = t; break; }
  }
  return out;
}
if (process.argv[1]?.endsWith('balance-lab.ts')) {
  const dists = [0.65, 0.75, 0.85, 0.95, 1.05, 1.15, 1.25, 1.35, 1.45, 1.55, 1.65, 1.8, 2.0, 2.2, 2.5];
  console.log('mean impact on contact | hit% , by starting distance'); console.log(''.padEnd(18) + dists.map((d) => d.toFixed(2).padStart(9)).join(''));
  for (const id of STANDING_STRIKES) {
    let row = StrikeId[id].padEnd(18);
    for (const d of dists) {
      let hit = 0, pw = 0, n = 0;
      for (let k = 0; k < 40; k++) { const r = throwOnce(id, d, 1000 + k * 77); if (r.strike !== id) continue; n++; if (r.result === HitResult.Clean || r.result === HitResult.Partial) { hit++; pw += r.power; } }
      row += n === 0 ? '        -' : `${(hit ? pw / hit : 0).toFixed(2)}|${String(Math.round((100 * hit) / n)).padStart(3)}`.padStart(9);
    }
    console.log(row);
  }
}
