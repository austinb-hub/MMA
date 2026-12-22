# Combat (Agent 1)

Code: `src/sim/combat`. Audio: `src/audio`. Harness: `tools/balance.ts`.

## STRIKE MAP

Four strike buttons, four modifiers, one idea each:

| Hold | Idea |
|---|---|
| `Body` | go to the body |
| `Mod` | bend the limb: hooks and elbows, teeps and knees |
| `Power` | commit: more damage, slower, dearer, worse when it misses |
| `Burst` | leave your feet, or spin |

**Distance picks the tool.** `Mod`+punch is a hook at arm's length and an elbow in the pocket. `Mod`+kick is a teep at range and a knee up close. The plain rear low kick becomes a calf kick from the outside.

| Hold | LeadPunch | RearPunch | LeadKick | RearKick |
|---|---|---|---|---|
| nothing | Jab | Cross | Inside low kick | Low kick (far: **Calf kick**) |
| `Mod` | Lead hook (close: **Lead elbow**) | Rear hook (close: **Rear elbow**) | Lead teep (close: **Lead knee**) | Rear teep (close: **Rear knee**) |
| `Body` | Body jab | Body cross | Lead body kick | Rear body kick |
| `Body`+`Mod` | Lead body hook | Rear body hook | as `Mod` | as `Mod` |
| `Power` | Lead uppercut | Overhand | Lead head kick | Rear head kick |
| `Power`+`Body` | Lead uppercut | Rear uppercut | loaded body kick | loaded body kick |
| `Power`+`Mod` | loaded lead hook | loaded rear hook | Front kick to the face (close: loaded lead knee) | Front kick to the face (close: loaded rear knee) |
| `Power`+`Body`+`Mod` | loaded body hook | loaded body hook | as `Power`+`Mod` | as `Power`+`Mod` |
| `Burst` | Spinning backfist (close: **Spinning elbow**) | Superman punch | Flying knee | Spinning back kick |
| `Burst`+`Power` | as `Burst` | as `Burst` | as `Burst` | Spinning heel kick |

- Plain punches thrown out of a **duck** are uppercuts.
- `Burst` then a strike within the burst step counts the same as both together.
- Switch distances (centre to centre, average fighter, scaled by reach or leg length): elbow < 0.84 m, spinning elbow < 0.95 m, knee < 1.00 m, calf kick > 1.36 m.
- The table is data: `STRIKE_MAP` in `strikemap.ts`. UI, AI and tests read it; nobody copies it.
