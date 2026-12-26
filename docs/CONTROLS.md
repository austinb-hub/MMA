# Controls

In a fight the left side of the screen shows what you can do now with your own keys: on the feet the four strike buttons with what each gives at this distance, moves with their odds when tied up or on the floor (dimmed ones are not possible for a moment). Settings has it on always, only when tied up, or never. Everything can be changed under Controls, Change buttons, also from the pause menu. The full list of techniques with your own keys is on the same screen, read from the simulation's strike table, so it is always right. The technique table itself is in `docs/COMBAT.md`; every grappling option by position is in `docs/GRAPPLING.md`.

## Keyboard
Keys are physical positions, so the layout works the same on AZERTY and QWERTZ. The game shows your keyboard's own letters: Chrome and Edge tell it, elsewhere it learns each key's name the first time you press it.

| Left hand | | Right hand | |
|---|---|---|---|
| W A S D | Move | J / K | Lead / rear punch |
| Space (hold) | Guard | U / I | Lead / rear kick |
| Shift (hold) | Head movement, with a direction | L (hold) | Aim at the body |
| Q (hold) | Commit: more power, more risk | ; (hold) | Technique: hooks, elbows, teeps, knees |
| E | Explode | H | Grapple |
| R | Switch stance | Y | Submission |
| F | Disengage, feint | Esc | Pause |

The right hand rests on J K L ; and does not have to move. The left thumb owns guard.

## Controller (Xbox names)
| Input | Does | Input | Does |
|---|---|---|---|
| Left stick | Move | Right stick | Slip, pull, duck |
| X / Y | Lead / rear punch | A / B | Lead / rear kick |
| LT (hold) | Aim at the body | RT (hold) | Guard |
| LB (hold) | Technique | RB (hold) | Commit |
| LB + RB (hold) | Spin or jump, with any strike | | |
| R3 | Grapple | L3 | Explode |
| D-pad up | Submission | D-pad down | Switch stance |
| D-pad right | Disengage, feint | Start | Pause |

D-pad left and View are free. The game shows the buttons of the controller in use (Xbox, PlayStation, Nintendo), or the ones chosen under Button icons. Blows shake it. If it goes away in the middle of a fight against the CPU, the fight pauses.

## Changing buttons
Controls has three pages, for the keyboard and for the controller: Moves, Combos, Change buttons. LB and RB turn them. Every action has room for two buttons. A button that is already taken changes places with the one it replaces, and the page says which action that was. Esc or Start calls it off, and so do eight seconds of nothing. Movement and head movement always work on their sticks and can have a button as well. For the controller there are also: which stick moves, dead zone, vibration, button icons.

## Two players on one screen
Play local, on the main menu. Each joins with a button of what he wants to play with: A on a controller, Space for the left side of the keyboard, Enter for the right side. One player alone at the keyboard has all of it, with his usual keys. Then each goes through his own list and says that he is ready; both ready starts the fight. B gives a place back.

A browser cannot tell two keyboards apart, so it is the side that counts, on one keyboard or on two. The right side also works on the number pad.

| | Left side | Right side | Number pad |
|---|---|---|---|
| Move | W A S D | Arrows | |
| Punches, kicks | G H, T Y | K L, I O | 4 5, 7 8 |
| Aim low, technique, commit | B, N, Q | , . P | 1, 2, 6 |
| Guard, head | Space, Shift or Z | Enter, / | 0, . |
| Grapple, submission, disengage | V, C, F | J, U, M | +, 9, 3 |
| Explode, switch stance | E, R | ; [ | Enter, - |

All of them can be changed under Controls: Left side, Right side, Controller 2. Player 2 stands on the right, so for him left is forward. A controller that goes away pauses the fight, and any other one can take its place.

On a phone the same works with controllers connected by Bluetooth or USB. The screen is kept awake during a fight.

## Directions
On the feet, directions are screen directions. Your fighter starts on the left. "Toward him" is measured along the line between you; a key within 32 degrees of that line counts as exactly toward, so holding it never makes you drift round him.

In the clinch the mapping is fixed: **right = advance, left = back out, up or down = go round**.

On the floor the display on the right is the whole of it. The stick pushes the weight, the dot. Four moves lie around it: get the dot over to one and press Grapple with that direction (Submission for the ones in the second row). When he moves, push back to stop him, or go along and press Grapple to take it over. In a submission: the one who holds keeps the dot in the middle and squeezes with Submission, the other gets it out over the rim. Guard covers, Disengage gets up. Nothing else is used there.

## Combinations
Change sides with every press: `J` or `U`, then `K` or `I`, then `J` or `U` again (X or A, Y or B on a controller). Up to four. The third and fourth punch turn into hooks by themselves. From the third on hold `Q` (RB) for a special finish; every button has three, by itself, with `L` (LT) and with `;` (LB). The four buttons on the left of the screen show what goes on and what it gives.

## The ten things to learn first
1. `J` `J` `K`: jab, jab, cross. Everything starts here.
2. `;` + `J`: hook, or an elbow when you are close.
3. `I`: low kick. `L` + `I`: body kick. `Q` + `I`: head kick. `;` + `Q` with any of the four: spinning backfist, superman punch, flying knee, spinning heel kick (with `L` as well: spinning back kick).
4. Hold `Space` to cover. Tap it just as a straight punch arrives to parry.
5. `Shift` + `W` or `S`: slip. Hit back at once; he is open.
6. `Space` + `U`: lift the shin into a low kick.
7. `L` + `H`: shoot. Do it behind a punch, never from far away.
8. `F` or left + `H` when he shoots: sprawl.
9. On the floor: push the dot to one side, then `H` that way. He pushes back? The other side is open now.
10. Caught in a submission: get the dot out over the rim, away from where he pulls it.

In the clinch, keep the direction held down until the move is finished.

Learn to fight, on the main menu, teaches all of this in six short sessions.

## Menus
Arrow keys, W A S D or the d-pad move. Enter, Space or A confirms. Esc or B goes back (with Nintendo buttons A confirms and B goes back, where they are printed). With a controller A on a text field brings up letters: X deletes, Start or B is done. The right stick scrolls a long page and turns the fighter in the creator. Q and E or the shoulder buttons change division on the select screen and the page in the creator.

In the creator, left and right move a slider by one step, and faster the longer they are held. Ctrl+Z takes back, Ctrl+Y or Ctrl+Shift+Z brings it again, Ctrl+S saves. Drag the fighter to turn him, scroll to come closer, double click to see all of him.

## Details
- Input is sampled 60 times a second. A tap shorter than one sample is still delivered as one tick down and one tick up (`src/input/latch.ts`).
- Everything is released when the window loses focus, and a fight against the CPU pauses. An online fight goes on.
- The referee breaks a clinch that goes nowhere and stands up a stalled pair; the last eight seconds are counted down at the top of the screen.
- Ctrl, Alt, the Windows or Command key, Tab, Esc and the function keys cannot be bound, because browsers use them (Ctrl+W closes the tab).
- Bindings are kept in this browser only.
