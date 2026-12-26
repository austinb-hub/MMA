# The strike pass: one brief for three threads

The owner of the game wants: "check over every animation in the game and improve them within the context of being able to be thrown individually or in a combo. Make every single strike
in the game feel like it has more weight, make regular jabs feel real, with feet planting and hips rotating realistically when they're thrown. Do this for every attack and combo."

## Yardstick
`npx tsx tools/probe/form.ts [Jab ..] ["Jab,Cross,LeadHook"] [--move 127,0] [--film x.png --step 2 --view side|front|back] [--trace] [--air]` measures and films the drawn bodies. Read its header.
Look at the film of every strike you touch, from the side and from the front, standing, walking in (127,0), sideways (0,127), backing (-127,0). Numbers are there to find faults, eyes decide.

What a real one looks like (captured boxers and fighters):
- The ground first. He pushes off a foot, the stepping foot is *down* 0 to 4 ticks before a straight punch lands (3 to 8 before a hook or a kick), and from then on it is nailed: slide under 2 cm a tick (a standing foot turns on its ball, it does not skate).
- Then hips, chest, shoulder, hand: fastest one after the other, 1 to 3 ticks apart, the last within 2 ticks of contact. Hips have not finished turning 10 ticks early. The chest lags behind the hips (10 to 30 degrees on power punches) and is pulled round by them; the arm lags behind the chest.
- Turn of the hips, wind-up to contact: jab 10 to 20 degrees, cross 35 to 50, lead hook 35 to 50, rear hook 40 to 55, uppercuts 30 to 50, overhand 40 to 60, body punches 25 to 45, elbows 40 to 70, round kicks 80 to 120.
- Weight goes from the back foot onto the front one through a cross, rear hook, overhand (about 40 > 35 > 60-70 %), and the other way on a lead hook. The head does not stay where it was, the front knee takes it.
- Hand at its fastest: jab 7-8 m/s, cross 8-10, hooks 8-11, uppercuts 7-9, overhand 9-11, body punches 7-9; at contact still at least 70 % of that. Shin or foot of a kick 13-18. A blow that lands stops *in* him, the body behind it goes on a little; a miss carries him through and he has to catch himself.
- Back by the way it went, quick, while the hips unwind; feet are under him again before the next one.
- In a combination nothing goes back to the stance in between: where one blow ends is where the next is wound up (the cross leaves the hips turned: that *is* the load of the hook), the weight goes from leg to leg, the feet take small steps with it.
- Weight means speed that is built up and has to be paid for: dip and drive, a heel that comes up because the hip pulls it, not decoration.

## Rules that never bend
- No jitter, no jumps, no flailing, no floating, no stretched joints, joints inside human range, bodies not inside each other, planted feet planted. `tools/probe/jumps.ts`, `mess.ts`, `leap.ts`, `reach.ts`, `hitbox.ts`, `hunch.ts` must not get worse. What counts must be what is seen to touch, at the tick it counts.
- `src/sim` is a deterministic pure function. Do not change timing, damage, reach or balance of strikes: this pass is about the picture. If something can only be right with a changed number, write it down for the integrator.
- Jumps and spins (`anim/feats.ts`) were rebuilt just now. That whole-body way (keys for hips, chest, feet, limbs; the feet owned by the movement) is available to you where a strike profits.
- "Now and then he does it slightly differently" (`vary`) stays. Identity of the fighters (stance, guard) stays.

## Who does what
1. **Punches and elbows, standing** (`Jab` to `RearBodyHook`, elbows, `GazelleHook BoloPunch ShovelHook FallingOverhand RisingElbow LeapingElbow`), each alone and out of any movement. Worktree `/home/claude/mma-punch`, branch `punch`. Put new code in `src/render/anim/punch.ts`; small hooks only in `fighter.ts` (the parts of `update` that are for hands, `blow`, `stepIn` for hands), rows in `strikeSpecs.ts` for hands.
2. **Kicks and knees, standing** (teeps, low, calf, body, head kicks, knees, `QuestionMarkKick SwitchKick AxeKick SideKick`, checks). Worktree `/home/claude/mma-kick`, branch `kick`. New code in `src/render/anim/kick.ts`; hooks in the kick parts of `fighter.ts` (`roundKick`, `pushKick`, `setLeg`, knees in `landJoint`), rows for legs.
3. **Combinations and what a blow does**: how one strike runs into the next for everything in `COMBO_BOOK` and for free chains (hands, feet, hips, weight), feet between blows, getting back to the stance; the man who is hit (`shock.ts`, `live.ts`: he is moved by what hit him, readable by strike and by strength; only really big body shots fold him over, keep that), weight of the impact in camera, sound timing and hit-stop if they exist; clinch, ground-and-pound and upkick blows (`grapple/blows.ts`, `pairStrike`). Worktree `/home/claude/mma-combo`, branch `combo`. New code in `src/render/anim/chainflow.ts`; hooks elsewhere as small as possible.

`fighter.ts` has very long lines and is shared: change as few lines as you can and never reformat, so that three branches can be merged. Commit often on your branch, small commits. Do not push, do not publish, do not merge.

## Machine
Two processor cores for three threads and no graphics card: one job at a time, `nice -n 5`, nothing longer than 10 minutes, never the whole test suite; run only the test files that your change touches (`render-anim road joints solid combination walk stage` are the usual ones). Headless browser only through `tools/browser-lock.sh`. Everything temporary goes to `/tmp/<your branch>/`. No sub-agents.

## Done
When every strike of your part has been looked at in film from two sides, standing and moving, meets the picture above, the usual tests pass and the probes are not worse. Not before: go on until you would show it to somebody who fights. Then report: what was wrong, what you did, numbers before and after for each strike, what is still not right, what the integrator should know. Plain words.
