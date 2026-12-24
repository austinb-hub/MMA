/** What a decent corner man would say after watching that round. Reads only what both corners could see. */
import type { MatchState } from '../shared/state';
import { ROSTER } from '../data/roster';
import { roundWork } from '../sim/match';
import { TICK_RATE } from '../shared/constants';

export function cornerAdvice(s: MatchState, me: number): string[] {
  const them = 1 - me, a = roundWork(s, me), b = roundWork(s, them), f = s.fighters[me], o = s.fighters[them], fd = ROSTER[f.def], od = ROSTER[o.def];
  const tips: [number, string][] = [];
  const acc = a.thrown > 8 ? a.sigLanded / a.thrown : 0.5, legs = Math.max(f.body.leftLeg, f.body.rightLeg), oLegs = Math.max(o.body.leftLeg, o.body.rightLeg);
  const ctl = (b.controlTicks - a.controlTicks) / TICK_RATE;
  if (f.body.stun > 0.3 || b.knockdowns > 0) tips.push([10, 'Hands up and move for the first minute. Get your legs back before you trade.']);
  if (o.body.stun > 0.3 || a.knockdowns > 0) tips.push([9, `${od.last} is hurt. Stay patient and make the guard open up before you load up.`]);
  if (legs > 0.45) tips.push([8, 'You are leaving the leg out there. Check the kick or step out of it.']);
  if (oLegs > 0.45) tips.push([7.5, 'That leg is going. Keep kicking it.']);
  if (b.tdLanded >= 2) tips.push([8.5, 'Stop letting the hips get close. Sprawl early, and get back to your feet against the fence.']);
  if (ctl > 60) tips.push([7, 'You spent too long underneath. When you go down, start working up at once.']);
  if (acc < 0.28 && a.thrown > 15) tips.push([6.5, 'You are swinging at air. Take half a step in and lead with the jab.']);
  if (a.thrown < 20 && ctl > -60) tips.push([6, 'You have to throw more. The judges cannot score what you do not do.']);
  if (o.body.body > 0.35) tips.push([6, `${od.last} does not like it to the body. Go back there.`]);
  if (f.stamina < 0.45) tips.push([5.5, s.rules.striking ? 'You are burning too much. Fewer big shots.' : 'You are burning too much. Fewer big shots, and breathe in the clinch.']);
  if (o.staminaMax < 0.7) tips.push([5, `${od.last} is fading. Push the pace now.`]);
  if (a.tdLanded > 0 && od.attr.getUps < 72) tips.push([4.5, 'The takedown is there every time. Keep mixing it in.']);
  if (fd.attr.takedowns > od.attr.takedownDefense + 6 && a.tdAttempts === 0 && !s.rules.striking) tips.push([5.2, 'You can take this one down. Punch your way in and change levels.']);
  if (fd.physique.reachM > od.physique.reachM + 0.05) tips.push([2, 'Use your length. Make every step in cost something.']);
  if (fd.physique.reachM < od.physique.reachM - 0.05) tips.push([2.2, 'Head movement on the way in, then stay close once you are there.']);
  tips.push([1, 'Good round. Same again, and finish the round strong.']);
  return tips.sort((x, y) => y[0] - x[0]).slice(0, 2).map((t) => t[1]);
}
