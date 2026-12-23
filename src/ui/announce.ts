/** The result, the way it is read out in the cage: who won, how, with what, and when. One place, for every screen. */
import type { MatchState } from '../shared/state';
import { Finish, Stance, StrikeId as S } from '../shared/ids';
import { ROSTER } from '../data/roster';
import { totals } from '../sim/match';
import { SUB_NAME, isDecision, officialTime } from './text';

/** Left and right instead of lead and rear: that is how a crowd saw it. `L` and `R` are filled in from the winner's stance. */
const BLOW: Partial<Record<S, string>> = {
  [S.Jab]: 'a L jab', [S.LeadHook]: 'a L hook', [S.RearHook]: 'a R hook', [S.LeadUppercut]: 'a L uppercut', [S.RearUppercut]: 'a R uppercut', [S.Overhand]: 'an overhand R',
  [S.BodyJab]: 'a L hand to the body', [S.BodyCross]: 'a R hand to the body', [S.LeadBodyHook]: 'a L hook to the body', [S.RearBodyHook]: 'a R hook to the body',
  [S.LeadElbow]: 'a L elbow', [S.RearElbow]: 'a R elbow', [S.SpinningElbow]: 'a spinning elbow', [S.SpinningBackfist]: 'a spinning backfist', [S.SupermanPunch]: 'a superman punch',
  [S.LeadTeep]: 'a front kick to the body', [S.RearTeep]: 'a front kick to the body', [S.FrontKickHead]: 'a front kick to the face', [S.LeadLowKick]: 'leg kicks', [S.RearLowKick]: 'leg kicks', [S.CalfKick]: 'calf kicks',
  [S.LeadBodyKick]: 'a L body kick', [S.RearBodyKick]: 'a R body kick', [S.LeadHeadKick]: 'a L head kick', [S.RearHeadKick]: 'a R head kick', [S.SpinningBackKick]: 'a spinning back kick', [S.SpinningHeelKick]: 'a spinning heel kick',
  [S.LeadKnee]: 'a knee to the body', [S.RearKnee]: 'a knee to the body', [S.FlyingKnee]: 'a flying knee',
  [S.ClinchKneeBody]: 'a knee to the body', [S.ClinchKneeHead]: 'a knee in the clinch', [S.ClinchKneeThigh]: 'knees to the leg', [S.ClinchElbow]: 'an elbow in the clinch', [S.ClinchHook]: 'a hook in the clinch', [S.ClinchUppercut]: 'an uppercut in the clinch', [S.ClinchFootStomp]: 'foot stomps',
  [S.GnpStraight]: 'punches on the ground', [S.GnpHook]: 'punches on the ground', [S.GnpHammerfist]: 'hammerfists', [S.GnpElbow]: 'elbows on the ground', [S.GnpBody]: 'body punches on the ground', [S.GnpKneeBody]: 'knees on the ground',
  [S.GuardPunch]: 'punches from the guard', [S.GuardElbow]: 'elbows from the guard', [S.Upkick]: 'an upkick',
  [S.GazelleHook]: 'a leaping L hook', [S.BoloPunch]: 'a bolo punch', [S.ShovelHook]: 'a shovel hook to the liver', [S.FallingOverhand]: 'a falling overhand', [S.RisingElbow]: 'a rising elbow', [S.LeapingElbow]: 'a leaping elbow',
  [S.QuestionMarkKick]: 'a question mark kick', [S.SwitchKick]: 'a switch kick to the body', [S.AxeKick]: 'an axe kick', [S.TornadoKick]: 'a tornado kick', [S.SideKick]: 'a side kick', [S.SwitchKnee]: 'a flying switch knee',
};
export function blowName(strike: number, stance: number): string {
  const right = stance === Stance.Orthodox;
  // A southpaw's rear straight is a "straight left"; nobody has ever called it a left cross.
  if (strike === S.Cross) return right ? 'a right hand' : 'a straight left';
  return (BLOW[strike as S] ?? '').replace(/\bL\b/, right ? 'left' : 'right').replace(/\bR\b/, right ? 'right' : 'left');
}
const WORD = ['', 'one', 'two', 'three', 'four', 'five'];

export interface Announcement {
  /** "Winner by unanimous decision" */
  how: string;
  /** What goes in the biggest type: the winner's last name, or "Draw". */
  name: string;
  /** "Judges score it 29–28, 29–28, 30–27" / "Dario Quintanal, with punches on the ground, 0:48 of round two" */
  detail: string;
}
export function announce(s: MatchState): Announcement {
  const w = s.winner, win = w >= 0 ? ROSTER[s.fighters[w].def] : null, lose = w >= 0 ? ROSTER[s.fighters[1 - w].def] : null;
  const when = `${officialTime(s)} of round ${WORD[s.round] ?? s.round}`, all = (...p: string[]): string => p.filter(Boolean).join(', ');
  const cards = totals(s), read = (first: 0 | 1): string => cards.map((c) => `${c[first]}–${c[1 - first]}`).join(', ');
  // Cards are only complete when every round was judged: both men knocked out at once is a draw without them.
  const judged = isDecision(s.finish) && s.scoreA[s.rounds - 1] > 0;
  if (!win) {
    if (s.finish !== Finish.Draw) return { how: 'The fight is over', name: 'No contest', detail: when };
    if (!judged) return { how: 'Double knockout', name: 'Draw', detail: `Neither man could continue, ${when}` };
    const level = cards.filter(([a, b]) => a === b).length;
    return { how: level === 3 ? 'A unanimous draw' : level === 2 ? 'A majority draw' : 'A split draw', name: 'Draw', detail: `The judges score it ${read(0)}` };
  }
  const full = `${win.first} ${win.last}`, blow = s.finishStrike ? `with ${blowName(s.finishStrike, s.fighters[w].stance)}` : '';
  switch (s.finish) {
    case Finish.UnanimousDecision: return { how: 'Winner by unanimous decision', name: win.last, detail: `The judges score it ${read(w as 0 | 1)}, all for ${full}` };
    case Finish.SplitDecision: return { how: 'Winner by split decision', name: win.last, detail: `The judges score it ${read(w as 0 | 1)}, for ${full}` };
    case Finish.MajorityDecision: return { how: 'Winner by majority decision', name: win.last, detail: `The judges score it ${read(w as 0 | 1)}, for ${full}` };
    case Finish.KO: return { how: 'Winner by knockout', name: win.last, detail: all(full, blow, when) };
    case Finish.TKO: return { how: 'Winner by technical knockout', name: win.last, detail: all(full, blow, when) };
    case Finish.Submission: return { how: 'Winner by submission', name: win.last, detail: all(full, `with ${article(SUB_NAME[s.finishSub])}`, when) };
    case Finish.TechnicalSubmission: return { how: 'Winner by technical submission', name: win.last, detail: all(full, `with ${article(SUB_NAME[s.finishSub])}`, when) };
    case Finish.DoctorStoppage: return { how: 'Winner by technical knockout', name: win.last, detail: `The doctor stops it between rounds. ${lose!.last} cannot continue after round ${WORD[s.round]}` };
    case Finish.CornerStoppage: return { how: 'Winner by technical knockout', name: win.last, detail: `${lose!.last}'s corner stops it after round ${WORD[s.round]}` };
    case Finish.Forfeit: return { how: 'Winner by forfeit', name: win.last, detail: `${lose!.last} withdraws, ${when}` };
    case Finish.Disconnect: return { how: 'Winner by forfeit', name: win.last, detail: `${lose!.last} lost connection and did not come back, ${when}` };
    default: return { how: 'Winner', name: win.last, detail: all(full, when) };
  }
}
const article = (t = 'submission'): string => `${/^[aeio]/i.test(t) ? 'an' : 'a'} ${t}`;
