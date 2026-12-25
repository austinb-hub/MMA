# The people (package from MMAnager)

Everybody in the picture (fighters, made fighters, referee, corner teams) is a person of the package in `vendor/mmanager-people` (version 3), on our rig, in the package's own light. The crowd is not. Nothing older is left and nothing older is fallen back on.

**The package folder is never touched.** A new version replaces the whole folder; everything of ours lies outside it. Its `README.md` comes first, its `CREDITS.md` is shown on the Credits screen (`src/data/credits.ts`). When an update changes a shader or a name we rely on, `shade.ts` stops with "people package: ..." and says which line it did not find.

| File (`src/render/people`) | What |
|---|---|
| `load.ts` | fetches the package's files over our line (counted, tried again); models travel packed as `x.glb.gz` (`vite.config.ts` packs them, leaves out moves and the women who do not fight yet) |
| `look.ts` | a `CustomSpec` in the words of the package. Old codes still load: `shared/customFace.ts` works the new fields out from the old |
| `build.ts` | bones set until height, reach, leg length and weight are what the numbers say |
| `fit.ts` | our skin (the one bodies push each other with) laid onto his |
| `mesh.ts` | `FighterMesh`: all that is drawn of a person, driven by a `Pose` |
| `shade.ts` | the package's surfaces to the letter (`own_fragment`, `own_light`), with our vertex half, its two lamps as plain numbers, and `quick`: the same picture for less work |
| `light.ts` | `PeopleLight`: the package's two lamps round whoever is looked at, going with the camera, and their shadows, thrown by people on people only |
| `wounds.ts` | `Marks`: which cuts, bruises, grazes and stains (`person.wounds`) come out of the record of the night, at most twelve; `Places`: where a point of ours is on his resting body |
| `worn.ts` | how far shorts and gloves stand off his skin, for the rig |
| `crewWear.ts` | referee and corners: shirt and trousers held off the body, team shirts |
| `lids.ts`, `flesh.ts` | eyelids, pressed skin. Blows go in through the package's `dent` (`FighterMesh.sink` brings its dents into the world) |
| `node.ts` | the same people without a browser. `body/loadNode.ts` keeps finished rigs in `node_modules/.cache` |

Who they are: fighters `data/presets.ts`, `data/house.ts`; referee and corners `data/crew.ts`.

Size: about 12 MB before the first menu picture and 18.5 MB with the first fight, then the browser keeps them. Before the package it was 6.

`public/assets/contact` is the rig and the points bodies push each other with. It is never drawn.

**Two keys.** The package has a friendly key (its creator) and a harder one from above (over a cage). `PeopleLight.cage` chooses: hard in the arena, friendly in the creator and in portraits.

**Older fighters.** Codes of version 1 and 2 are read; `kitOf` (`shared/customKit.ts`) gives them the nearest tattoos, scars, shorts and letters the package has. What it has nothing for is gone: freckles, moles, supports, cuts of shorts, size, turn and colour of tattoos.

## Fast enough for Windows
Direct3D compiled one skin in eleven seconds, four of them for a fight, and nothing on the build machine shows it. `quick` in `shade.ts` makes that three: each surface is told once whether it is a head, a woman, tattooed; noise works out its eight corners at once; the loop over scars is kept a loop. None of it changes a point of the picture (`people.test.ts` checks that every place is still found after an update). In the creator a new look replaces the old one only when the card is ready for it.

## Sixteen pictures
A graphics card takes 16 pictures at once in one surface (Direct3D 11, most phones); the software renderer of the build machine takes 32. One more and the surface is not drawn at all on a real card, without any error on ours. The face of the package brings its own, the two shadows of the lamps come on top. `people.test.ts` counts in the text, `tests/e2e/units.mjs` in the running game.
