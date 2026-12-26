# Performance

Owner, 2026-12-26: "I want the game to run a lot better on weaker systems. A full optimization pass, with a focus of player experience and performance."

## The weak system: Intel UHD Graphics (10th generation laptop chip), 8 threads, 1920x855, level `low`
Measured with `tools/lab/bench.js` on the published game, build 7acd0d5.

| | pictures a second | card, ms (median) | JavaScript, ms (median / p95 / max) | draws | triangles |
|---|---|---|---|---|---|
| main menu, 1920x855 | 12 | 73 | 33 / 40 / 45 | 195 | 2.2 million |
| fight, two men and referee, already shrunk to 1387x617 by the governor | 15 | 59 | 24-27 / 30 / 161 | 172 | 2.0 million |

Card, fight, by surface (ms a picture, 1632x726): **shadows people throw on each other and the floor (`people-depth`) 38.4**, skin 9.4, MeshStandard with shadow map (cage, floor) 2.1, hair shells (`people-mane`) 1.8, crowd and hall 1.3, clears 1.2, cloth 1.0, floor shade 0.9, strands 0.55, floor 0.5, gloves 0.5, the rest under 0.2 each.
The resolution hardly matters there: it is the vertices (dual quaternion skinning and morphs of the full bodies, several times a picture).
Loading, first menu to fight: more than 45 s from the click on the address to the menu on that machine, single uploads up to 133 ms (4096x4096), 36 ms (2048x2048).

## Where it has to get to, on that machine at its full 1920x855
- Level `low`: 60 pictures a second in menus, fights, on the ground, in the introduction, in the corners. Card at most 10 ms, JavaScript at most 7 ms median and 11 ms p95, nothing over 25 ms after the bell.
- Weaker than that (4 threads, old Intel HD): `lite` at 60, and it should not look like another game.
- Better cards keep what they see now or get more. **The picture must not visibly get worse at any level**: compare the same ticks, side by side, at normal size and close up.
- The fight itself (rules, timing, determinism, netcode, how it plays) stays exactly as it is.
