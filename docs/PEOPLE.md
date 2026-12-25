# The people (package from MMAnager)

Everybody in the picture (fighters, made fighters, referee, corner teams) is a person of the package in `vendor/mmanager-people`, on our rig, in our light. The crowd is not.

**The package folder is never touched.** A new version replaces the whole folder; everything of ours lies outside it. Its `README.md` comes first, its `CREDITS.md` is shown on the Credits screen (`src/data/credits.ts`). When an update changes a shader or a name we rely on, `shade.ts` stops with "people package: ..." and says which line it did not find.

| File (`src/render/people`) | What |
|---|---|
| `load.ts` | fetches the package's files over our line (counted, tried again); models travel packed as `x.glb.hkz` (`vite.config.ts` packs them, leaves out moves and the women who do not fight yet) |
| `look.ts` | a `CustomSpec` in the words of the package. Old codes still load: `shared/customFace.ts` works the new fields out from the old |
| `build.ts` | bones set until height, reach, leg length and weight are what the numbers say |
| `fit.ts` | our skin (the one bodies push each other with) laid onto his |
| `mesh.ts` | `FighterMesh`: all that is drawn of a person, driven by a `Pose` |
| `shade.ts` | his surfaces, his own light taken out, lit by the arena |
| `garment.ts`, `cloth.ts` | our shorts, supports, prints on his bodies |
| `crewWear.ts` | referee and corners: shirt and trousers held off the body, team shirts |
| `ink.ts`, `relief.ts`, `skin.ts`, `lids.ts`, `flesh.ts` | tattoos and scars, our muscle relief, damage, eyelids, pressed skin |
| `node.ts` | the same people without a browser. `body/loadNode.ts` keeps finished rigs in `node_modules/.cache` |

Who they are: fighters `data/presets.ts`, `data/house.ts`; referee and corners `data/crew.ts`.

Size: about 12 MB before the first menu picture and 18.5 MB with the first fight, then the browser keeps them. Before the package it was 6.

## Sixteen pictures
A graphics card takes 16 pictures at once in one surface (Direct3D 11, most phones); the software renderer of the build machine takes 32. The face of the package brings 13, so with the surroundings, the shadow, damage and ink it is exactly full. One more and the head is not drawn at all on a real card, without any error on ours. `tests/e2e/units.mjs` counts. Hence `FACE_MARKS` without the relief picture and `noTable` in `shade.ts`.
