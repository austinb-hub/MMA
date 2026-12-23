/** Names, results and numbers as people say them. */
import type { MatchState } from '../shared/state';
import { Finish, Sub } from '../shared/ids';
import { TICK_RATE } from '../shared/constants';
import { ROSTER } from '../data/roster';

export const fullName = (i: number): string => `${ROSTER[i].first} ${ROSTER[i].last}`;
export const SUB_NAME: Record<number, string> = {
  [Sub.RearNakedChoke]: 'rear naked choke', [Sub.Guillotine]: 'guillotine', [Sub.Armbar]: 'armbar', [Sub.Triangle]: 'triangle choke', [Sub.Kimura]: 'kimura', [Sub.Americana]: 'americana',
  [Sub.Darce]: "D'Arce choke", [Sub.Anaconda]: 'anaconda choke', [Sub.ArmTriangle]: 'arm triangle', [Sub.Kneebar]: 'kneebar', [Sub.HeelHook]: 'heel hook', [Sub.Omoplata]: 'omoplata', [Sub.NorthSouthChoke]: 'north-south choke',
};
export const clockText = (ticks: number): string => { const s = Math.max(0, Math.ceil(ticks / TICK_RATE)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** Officials give the time that had passed, not the time left. */
export const officialTime = (s: MatchState): string => { const t = Math.max(0, Math.floor((s.rules.roundTicks - s.clock) / TICK_RATE)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export const isDecision = (f: number): boolean => f === Finish.UnanimousDecision || f === Finish.SplitDecision || f === Finish.MajorityDecision || f === Finish.Draw;
export const lengthText = (m: number, units: 'metric' | 'imperial'): string => {
  if (units === 'metric') return `${Math.round(m * 100)} cm`;
  const inch = Math.round(m * 39.3701); return `${Math.floor(inch / 12)}′${inch % 12}″`;
};
export const reachText = (m: number, units: 'metric' | 'imperial'): string => (units === 'metric' ? `${Math.round(m * 100)} cm` : `${Math.round(m * 39.3701)}″`);
export const weightText = (kg: number, units: 'metric' | 'imperial'): string => (units === 'metric' ? `${Math.round(kg)} kg` : `${Math.round(kg * 2.20462)} lb`);
/** What the scales said, tenths of a kilo: here a tenth decides about the class. */
export const weighText = (w: number, units: 'metric' | 'imperial'): string => (units === 'metric' ? `${(w / 10).toFixed(1)} kg` : `${Math.round((w / 10) * 2.20462)} lb`);
