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
| `surfaces.ts`, `roots.ts` | see Loading |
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

## Loading
Everything is fetched and made behind the ring on the mat (`loadingScreen`, `App.everything`), once. After it neither the menus nor the way into a fight nor the creator wait for anything.

1. **Files** (`fetchPeople`): what the first two men need, then the rest, then, with the menu up, hair nobody on the roster wears. Kept by the browser under a name made from what is in them (`gfx/download.ts`, cache `headkicked-files`), so an update costs only what has changed. The package asks for its files with `fetch`; `teach` in `load.ts` answers from what is here.
2. **Surfaces** (`surfaces.ts`): the longest wait on a first visit, begun before any body has arrived. Thirteen programs for everybody. `single` in `shade.ts` keeps three.js from making them again for another count of lamps or shapes, or for the referee, who can be seen through; the creator draws with the same ones.
3. **Bodies** (`Renderer.gather`): everybody on the roster, the player's own, seven for the corners, each made once and kept (`Renderer.people`, `hands`). One body serves in either corner (`FighterMesh.stand`); there are two of a man only when he fights himself.
4. **Finish**: pictures and shapes go to the card with one picture the size of a stamp.

Not done without a graphics card or at `lite`: there a man is made when he is asked for. `?stock=1` or `0` on localhost says otherwise.

Worked out beforehand and written down, because it never changes. After a new package or a change to a fighter `tests/unit/people.test.ts` says which of them to run again:

| File | What | Made by |
|---|---|---|
| `src/data/girths.ts` | how heavy or slight everybody on the roster is built to weigh what he should. Somebody from the creator is tried two or three times and then remembered (`headkicked.girths.v1`) | `npx tsx tools/girths.ts` |
| `public/assets/contact/lays.bin` | how our skin lies on each model | `npx tsx tools/lays.ts` |

`roots.ts` finds where hair grows with a grid, to the same bit as the package. `anim/solids.ts` makes solid bodies in a worker.

`performance.getEntriesByType('measure')` (names begin with `hk`) shows where the time goes.

**Direct3D** compiled one skin in eleven seconds, and nothing on the build machine shows it. `quick` in `shade.ts` makes that three: each surface is told once whether it is a head; noise works out its eight corners at once; the loop over scars is kept a loop. None of it changes a point of the picture.

## Sixteen pictures
A graphics card takes 16 pictures at once in one surface (Direct3D 11, most phones); the software renderer of the build machine takes 32. One more and the surface is not drawn at all on a real card, without any error on ours. The face of the package brings its own, the two shadows of the lamps come on top. `people.test.ts` counts in the text, `tests/e2e/units.mjs` in the running game.

## How a hip bends

The package's own weights keep the front of the pelvis stiff to 10-13 cm below the hip joint, and standing it carries two thirds of the thigh in front of the bone. Raised 30-40 degrees, as the lead leg of a stance is, that broke the thigh in its middle and left a bulge under the shorts. The joint angles were never the problem (`tests/unit/joints.test.ts`). Three things put it right, for skin and cloth alike:

- `fit.ts`, `GROIN` and `hipFold`: pelvis, glute (turns half way) and thigh share the skin along the line of the groin. On the outside the line runs down again (`out`): flesh over the hip bone that swung out with the leg made a lump under the waistband, seen from the fight camera.
- `flesh.ts`, `uGroin.zw`: the flesh of a raised thigh settles round its bone (up to 2.9 cm in front, 1.3 behind, 2 on the outside; from 30 to 55 degrees up to 1.6 times that).
- `flesh.ts`, `uGroin.xy`: from 30 degrees on the groin presses in, so a high knee makes a crease and no shelf.

After any change to `ourWeights` or `hipFold` run `npx tsx tools/lays.ts`: the points that collide carry the same weights. The two shapes in `flesh.ts` are drawn only; collision does not know them.
