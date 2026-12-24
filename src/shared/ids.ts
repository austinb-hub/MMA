/** Every enum in the game. Numeric so state stays flat and serialisable. APPEND ONLY: never renumber. */
export enum Stance { Orthodox = 0, Southpaw = 1 }
export enum Side { Lead = 0, Rear = 1 }
/** In the order they came into the game, not by weight: CLASS_ORDER in custom.ts has them by weight. */
export enum WeightClass { Lightweight = 0, Heavyweight = 1, Welterweight = 2, Middleweight = 3, LightHeavyweight = 4 }

export enum Mode {
  Standing = 0,     // free movement and striking
  Grappling = 1,    // both fighters are owned by MatchState.grapple (clinch, takedown, ground, scramble)
  KnockedDown = 2,  // on the canvas after a strike, conscious; opponent may follow down
  GettingUp = 3,
  Unconscious = 4,  // KO or choked out
  Tapped = 5,
  Walkout = 6,      // intro / between rounds / after the bell: scripted
}

export enum ActionKind {
  None = 0, Strike = 1, SwitchStance = 2, Burst = 3, HitReact = 4, Stunned = 5,
  Parry = 6, CheckKick = 7,
  /** Reserved, never set: grappling takes over on the tick a kick is caught, so there is nothing for combat to show. */
  CatchKick = 8,
  Shoot = 9, Sprawl = 10, Stumble = 11,
  /** Reserved, never set: no button for it. */
  Taunt = 12,
  /** Reaching for a tie-up (combat owns the reach; grappling takes over on contact). */
  TieUp = 13,
}
export enum Phase { None = 0, Startup = 1, Active = 2, Recovery = 3 }

export enum StrikeId {
  None = 0,
  Jab, Cross, LeadHook, RearHook, LeadUppercut, RearUppercut, Overhand,
  BodyJab, BodyCross, LeadBodyHook, RearBodyHook,
  LeadElbow, RearElbow, SpinningElbow, SpinningBackfist, SupermanPunch,
  LeadTeep, RearTeep, FrontKickHead,
  LeadLowKick, RearLowKick, CalfKick,
  LeadBodyKick, RearBodyKick, LeadHeadKick, RearHeadKick,
  SpinningBackKick, SpinningHeelKick,
  LeadKnee, RearKnee, FlyingKnee,
  // clinch
  ClinchKneeBody, ClinchKneeHead, ClinchKneeThigh, ClinchElbow, ClinchHook, ClinchUppercut, ClinchFootStomp,
  // ground, from top
  GnpStraight, GnpHook, GnpHammerfist, GnpElbow, GnpBody, GnpKneeBody,
  // ground, from bottom
  GuardPunch, GuardElbow, Upkick,
  // only at the end of a combination out of the book (sim/combat/comboBook.ts)
  GazelleHook, BoloPunch, ShovelHook, FallingOverhand, RisingElbow, LeapingElbow,
  QuestionMarkKick, SwitchKick, AxeKick, TornadoKick, SideKick, SwitchKnee,
  COUNT,
}
export enum Limb { LeadHand = 0, RearHand = 1, LeadLeg = 2, RearLeg = 3 }
/** Which part of the limb lands; the renderer puts THIS point on the target. */
export enum Weapon { Fist = 0, Elbow = 1, Forearm = 2, Shin = 3, Foot = 4, Heel = 5, Knee = 6 }
/** Where a blow landed. Left/right are the VICTIM's anatomical sides, never lead/rear (stance can switch mid-fight). */
export enum Region { Head = 0, Body = 1, LeftLeg = 2, RightLeg = 3, LeftArm = 4, RightArm = 5 }
/** What a strike is aimed at. */
export enum Zone { Head = 0, Body = 1, Legs = 2 }
/** Fine location for cosmetics: cuts, swelling, bruising. Left/right are the VICTIM's anatomical sides. */
export enum Spot {
  LeftEye = 0, RightEye, Nose, Mouth, LeftCheek, RightCheek, Forehead, LeftEar, RightEar,
  LeftRibs, RightRibs, Liver, Solar, LeftThigh, RightThigh, LeftCalf, RightCalf, LeftForearm, RightForearm,
  COUNT,
}
export enum HitResult { Miss = 0, Clean = 1, Partial = 2, Blocked = 3, Checked = 4, Parried = 5, Caught = 6, Slipped = 7 }
export enum Guard { None = 0, High = 1, Low = 2 }
export enum HeadMove { None = 0, SlipLeft = 1, SlipRight = 2, Pull = 3, Duck = 4, RollLeft = 5, RollRight = 6 }

/**
 * Grapple positions. "Top" (GrappleState.top) is the index of the fighter in the dominant/first-named role.
 * In neutral positions `top` is simply the initiator.
 */
export enum Pos {
  None = 0,
  // --- standing ---
  CollarTie, OverUnder, DoubleUnderhooks, BodyLock, ThaiClinch, FrontHeadlock, RearStanding, SingleLegHold, FenceClinch,
  // --- transit (short, contested) ---
  DoubleLegShot, SingleLegShot, SprawlPos, Scramble,
  // --- ground (top's position) ---
  FullGuard, ClosedGuard, HalfGuard, SideControl, NorthSouth, KneeOnBelly, Mount,
  BackControl, BackMount, Turtle, SeatedFence, OpenGuardStanding, ButterflyGuard,
  COUNT,
}
/** Every move that changes position. Each has a definition in sim/grapple and a transition animation. */
export enum Move {
  None = 0,
  // entries
  EnterCollarTie, EnterOverUnder, EnterThai, PummelDoubleUnder, LockBody, SnapDown, ArmDragToBack, PushToFence, TurnOffFence,
  ShootDouble, ShootSingle, SprawlDefend, BreakClinch, CatchKickSweep,
  // takedowns
  FinishDouble, FinishSingle, RunThePipe, BodyLockTakedown, OutsideTrip, InsideTrip, HipThrow, LateralDrop, MatReturn, SuplexThrow, Foot_Sweep,
  // ground advances (top)
  PassToHalf, PassToSide, PassToMount, ToNorthSouth, ToKneeOnBelly, ToMount, TakeBack, FlattenOut, OpenGuard, BackToSide, PostureUp, StandInGuard, DropIntoGuard,
  // bottom
  RecoverGuard, RecoverHalf, HipEscape, BridgeAndRoll, ScissorSweep, HipBumpSweep, ButterflySweep, CloseGuard, HookButterfly, ToTurtle, SitOut, GranbyRoll,
  WallWalk, TechnicalStandup, StandFromTurtle, ShakeOffBack, TurnInFromBack, UnderhookGetUp, LetUp, Stalemate,
  // from strikes
  KnockdownFollow, GuillotinePull,
  COUNT,
}
export enum Sub {
  None = 0, RearNakedChoke, Guillotine, Armbar, Triangle, Kimura, Americana, Darce, Anaconda,
  ArmTriangle, Kneebar, HeelHook, Omoplata, NorthSouthChoke,
  COUNT,
}
/** Submission stages. Control -> Setup -> Locked -> Finishing -> tap/sleep/injury, or escape at any stage. */
export enum SubStage { None = 0, Setup = 1, Locked = 2, Finishing = 3 }

export enum MatchPhase { Intro = 0, Fighting = 1, RoundBreak = 2, Stopped = 3, Decision = 4, Over = 5 }
export enum Finish { None = 0, KO, TKO, Submission, TechnicalSubmission, DoctorStoppage, CornerStoppage, UnanimousDecision, SplitDecision, MajorityDecision, Draw, Disconnect, Forfeit }
export enum RefSignal { None = 0, Fight, Stop, StandUp, Watching, Separate, WaveOff, /** Verbal: get busy or I stand you up. */ Work, /** Asking a hurt fighter to show something. */ FightBack, /** Before the bell: to the one, to the other, then a hand between them. */ Ready, /** Before the first round, in the middle: what he expects of them. */ Rules }
