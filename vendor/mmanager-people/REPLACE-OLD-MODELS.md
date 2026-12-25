# Replace the old models

For whoever puts this package into a game that already has fighters, above all headkicked.com. The names of old files below are those of the published site on 24 December 2026. In the source they may be called differently.

The goal: the game shows the people of this package and nothing of the old ones is left, neither files nor code.

## Why the old ones have to go

The fighters in the game now were rebuilt from parts of an older MMAnager: fewer points, one picture for the whole skin, another skin shader, another light and fewer hairs. That is why they look like plastic. Improvements to this package never reach them.

So these rules matter more than anything else here:

1. **Use the files as they are.** Do not merge or thin out the meshes, repack or shrink the pictures, or convert the hair.
2. **Use `people.js` and its shaders as they are.** Do not swap them for `MeshPhysicalMaterial` or for a shader of the game.
3. **Light the people with `Lamps`** from `people.js`.
4. **Take people only from this folder.** Not from the MMAnager source, not from GitHub, not from an older copy.
5. **No fallback to the old models.** If a person does not load, show an error. Otherwise the old ones come back without anybody noticing.

## 1. Before you start

- Work on a branch. The old models stay in the history of the repository, so nothing is lost when they are deleted.
- Open `index.html` of this package through a web server (`npx serve .`). This is how the people have to look in the game too.

## 2. Put the package in

- Copy `people.js`, `looks.js`, `surface.js`, `wounds.js` and `dents.js` to the source, side by side, and the folder `people/` to where files are served unchanged (`public/people/` with Vite). `Kit.load('./people/')` gets the address of that folder.
- The game already uses three.js r188, the version this is made for. Use that one. The folder `three/` is only for `index.html`: do not ship a second copy.
- Show one fighter with the code in `README.md`, in the scene of the game, with `Lamps`. Compare with `index.html`.
- The lamps, fog and tone mapping of the game do not change these people, and `Lamps` does not light the cage. The people do throw shadows from the lamps of the game. At most one `SpotLight` of the game may have a shadow, see "Light" in `README.md`.

## 3. Move the game over

- **Fighters, referee, corner:** `man` and `woman`, `referee`, `coach_man` and `coach_woman`.
- **Creator:** build the menu from `kit.looks.options(model)`, as `creator.js` does. The old sliders do not fit these people. Remove them.
- **Moves:** begin with the moves of the package, `person.play(name)`. For moves of the game's own see below.
- **Damage:** see "Wounds" and "Dents from a blow" in `README.md`. When a blow lands, look the place up once and use it for both:

  ```js
  const spot = him.spot(fist);                                  // fist: a point in the world
  if (spot.far < 0.06) {                                        // it landed
  	him.wound({ spot, kind: 'cut', bad: 0.5 });
  	him.dent({ spot, way: [0, 0, -1], force: 0.8 });
  	other.wound({ point: fist, kind: 'stain', bad: 0.4 });      // blood on the glove that hit
  }
  ```

  `person.setMarks({ sweat, bruise, cut, body, legs })` does sweat and general wear. Its `cut` is one split brow that is always in the same place: leave it at 0 when you use wounds.
- **Tattoos and scars:** they are in the list of choices, so a menu made from it has them already.
- **Names on the shorts:** `kit.looks.putName(p, 'band', 'SILVA')`. They are typed and not chosen, so they are not in that list: add the three fields of `kit.looks.places(model)`, as `nameRow` in `creator.js` does.
- **A logo of the game:** `person.setPrint('right', canvas)`, again on every new person.
- **Saved fighters:** do not delete what players have made. Keep name, skills and record, and replace only the look: begin with `kit.looks.plain('man')`, put in what has an equal (height, skin, hair and shorts colours, the name on the shorts, a scar in the same place, the nearest tattoo), and run it through `kit.looks.finish`. Tell players that the faces have changed.
- **Playing online:** send `kit.looks.toText(person)` and read it with `fromText`, which gives `null` for anything broken. Raise the version of the connection, so that an old and a new game do not meet. `person.wounds` and what `person.dent` returns are plain numbers to send as well.

### Not in this package

- Tattoo and scar designs of the old models. There are others here.
- Tattoos on the face and hands, red or green ink, scars on the body.
- Blood on the clothes of coaches and the referee, and stains on the canvas. What the game itself paints on the canvas can stay.

Do not keep the old models to have any of it. Say what the game needs, then it can be added to the package.

### Moves of the game's own

`motion/clips.json` holds movement, not a model. It may stay as long as fights need it, but it has to turn the bones of this package.

- Put your own code in place of `person.mixer.update` and still call `person.update(seconds)`.
- The skeletons rest in different poses, so do not copy rotations. Take how far each old bone has turned from its own rest, in the frame of the model, and turn the new bone by as much from its rest (`person.rest[name]`). Arms rest at another angle and need that difference as well. This has not been tried with the moves of the game.
- Probable pairs (L and R become `_l` and `_r`). Check them on screen:

| Old | New |
|---|---|
| hips, spine1, spine2, chest, neck, head, jaw | hips, spine, spine2, chest, neck, head, jaw |
| clav, uarm, uarmT, farm, farmT, hand | clav, uarm, uarm2, farm, farm2, hand |
| f11 to f13, f21 to f23, f31, f41, f51 and on | thumb1 to thumb3, index1 to index3, middle, ring, pinky |
| thigh, shin, foot, toe | thigh, shin, foot, toes |
| spine3, upper, delt, glute | none: add their turn to the next bone |

## 4. Delete the old models

Do this in the same change, not later. Delete:

- [ ] `creator/`, every file: `shape.*`, `kit.hkz`, `crew.*`, `skin_*`, `hair*`, `beard*`, `brow*`, `bodyhair.bin`, `ink.webp`, `creator.json`
- [ ] `bodies/`: `bodies.json`, `shared.bin`
- [ ] `skin/detail_n.webp`
- [ ] the originals and the scripts these files were made with
- [ ] their lines in the list of files with sizes that the game loads from
- [ ] the code that unpacks them, builds the bodies, clothes and hair, and paints the skin picture
- [ ] the old skin, hair, eye and cloth shaders
- [ ] the old face and body sliders, ready heads and random looks
- [ ] any switch or fallback between old and new people
- [ ] `motion/clips.json` and the old skeleton, once no fight needs them

`arena/people.*`, the audience, are tiny figures of 400 triangles. They may stay. Never seat people of this package there, they are far too heavy for a crowd.

If something else in the game still reads an old file, such as where a punch lands, move that over to `person.bones` first and then delete the file.

## 5. Make sure nothing is left

Empty the build folder, build again, and run this with the name of that folder in place of `dist`:

```sh
grep -rlE "creator/(shape|kit|crew|skin_|hair|beard|brow|bodyhair|ink|creator)|bodies/|skin/detail_n|\.hkz" dist
find dist -name "*.hkz" -o -path "*/bodies/*" -o -name "skin_*.webp"
```

Both have to print nothing. If the names in the source were different, search for those as well.

Then, in a fresh private window with the network list open:

- [ ] Creator, fight, entrance and replay all work, and no file of the list above is loaded. Bodies come from `people/`.
- [ ] Save a fighter in `index.html` and open the same file in the game. Face, hair and skin look the same in both. If they do not, a rule at the top was broken.
- [ ] A fighter who was saved before the change still opens.
- [ ] Look at the published site once more after it is online.

## 6. Credits

The people named in `CREDITS.md` have to be named in the game. That list is longer than the one there now. Keep the credits for whatever else stays in the game.
