# People for three.js

Men and women who fight, coaches of both kinds and a referee, with a character creator. Made for three.js r188 and `WebGLRenderer`. Everything is in this folder, there is nothing to build.

Look at it: serve this folder with any web server (`npx serve .`) and open `index.html`. Opening the file directly does not work, browsers block that.

## Use it

```js
import { Kit, Lamps } from './people.js';

const kit = await Kit.load('./people/');
const person = await kit.person(kit.looks.random('woman'));      // man, woman, coach_man, coach_woman, referee
scene.add(person.group);
await person.play('idle');

const lamps = new Lamps(kit);
scene.add(lamps);
renderer.shadowMap.enabled = true;

// every frame
person.update(seconds);
lamps.follow(camera);
renderer.render(scene, camera);
```

`people.js` imports `three` and `three/addons/`. With a bundler that works as it is, without one see the import map in `index.html`.

| File | What it is |
|---|---|
| `looks.js` | What can be chosen, limits, random people, save and load. Knows nothing about three.js |
| `people.js` | `Kit` loads files, `Person` is somebody in the scene, `Lamps` is the light they are made for |
| `surface.js` | Where on somebody a point of the world is. `Person` calls it |
| `wounds.js` | The wounds of a fight. `Person` calls it |
| `dents.js` | The dents of a blow. `Person` calls it |
| `creator.js`, `index.html` | The creator, as an example. Its menu is made from `people/people.json` |
| `people/` | Models, moves, hair, pictures and shaders. Loaded when somebody needs them |

## A person is a small piece of JSON

`{ "version": 1, "model": "woman", "look": { ... } }`. This is what to store and send. `kit.looks.toText(p)` and `fromText(text)` write and read it. `fromText` gives `null` for anything else, and brings values that are out of bounds back in, so it is safe on text from somebody else.

- `looks.options(model)` lists every choice with its `kind`: `slider` (`min`, `max`), `pick` (`values`), `colour`, and `part` (one of `values` and how strong, 0 to 1).
- `looks.value(p, option)` reads and `looks.put(p, option, value)` changes one. Then build again: `kit.person(p)` takes some 50 ms once the files are there. Remove the one before with `person.dispose()`.
- Tattoos are the group `Tattoos`: one `pick` for each place (`ink_neck_l`, `ink_arm_l`, `ink_forearm_l`, `ink_chest_l`, `ink_chest`, `ink_belly`, `ink_ribs_l`, `ink_shoulders`, `ink_back`, `ink_thigh_l`, `ink_calf_l`, and `_r` for the right side), 0 for none or the number of a design, and the slider `ink_old` from fresh and black to pale and soft. Every place can have one at the same time. Nobody has any unless you put it there, and random people never do. Fighters have all places (women without `ink_chest_l` and `ink_chest_r`, which their tops hide), `coach_man` and `referee` those of neck and arms, `coach_woman` none.
- Healed scars are eight sliders in the group `Scars`, 0 (none) to 1 (clear): `scar_brow_l`, `scar_brow_r`, `scar_cheek_l`, `scar_cheek_r`, `scar_nose`, `scar_lip`, `scar_chin`, `scar_forehead`. `l` is his own left. They are off unless a look asks for them, `random` gives nobody any, and a file from before there were scars opens as it did. No hair grows on a scar, so it leaves a gap in a brow or a beard. A new one shows after building again, like every other choice.
- New choices may be added to the list later. Code that makes its menu from the list, as `creator.js` does, needs no change.

## A name on the shorts

Fighters can have a name or a few letters embroidered on the waistband and on each leg. It is saved with the person: `look.names`, for example `{ "band": "SILVA", "left": "AS" }`. Whoever has none has no such field, random people never have one, and older files open as before.

```js
for (const { id, name } of kit.looks.places(p.model)) ...      // band, left, right. Empty for coaches and the referee
kit.looks.putName(p, 'band', 'O\'Neill');                       // '' takes it away. Then build again
kit.looks.name(p, 'band');                                     // O’NEILL
```

- This is **not** in `looks.options()`, because it is typed and not chosen: a menu made from that list goes on working, and `nameRow` in `creator.js` shows the three fields to add.
- `finish`, `fromText` and `putName` all bring a text within what there is: 20 letters at most, capitals of every language in Latin letters (Vietnamese too), numbers, space and `. - ! # ’`. Anything else is left out, so nothing that means something in HTML gets through. Other alphabets such as Cyrillic are left out as well: draw those yourself, as below. It is still a text a stranger chose. Check it for bad words if others see it, and do not use it as a file name.
- Letters take the colour `trim`, or a light or a dark one where nobody could read that. Long names get smaller.

A picture of your own, such as the logo of your game or of a sponsor, goes in one of the same three places and covers the name there:

```js
person.setPrint('right', canvas);      // or an image that is loaded. person.setPrint('right') brings the name back
```

It is copied at that moment, so call it again after you change the canvas. It is not saved in the file and has to be set again on every new `kit.person(p)`. See-through parts stay see-through. The waistband has room for 224 x 31 mm, a leg for 140 x 90 mm: the picture is made to fit and keeps its form. 512 points along the longer side are plenty. An image from another server needs CORS (`crossOrigin`), as everything a page puts on a graphics card does.

## Somebody in the scene

- `person.group` is where he stands, facing +Z. Metres, Y is up, the floor is at 0.
- `person.play(name, { fade, speed, from })`. The names: `Object.keys(await kit.moves(model))`. Fighters have 89 moves, the referee 13, coaches 4.
- `person.bones` has the 63 bones by name, for moves of your own. Turn bones between `person.mixer` and drawing: put your own code in place of `person.mixer.update` and still call `person.update(seconds)`, which does shoulders, blinking, hair and the ponytail.
- `person.setMarks({ sweat, bruise, cut, body, legs })`, each 0 to 1.
- `person.spot(point)` finds what of him is next to a point of the world (a `Vector3` or three numbers), in the pose he has now: `{ on, at, out, far, mesh, points, part }`. `on` is `body`, `glove_l` or `glove_r`. `at` is the place on the resting body, three numbers that mean the same place on everybody and are all you need to store. `far` is how many metres the point was from him. The first search for a person takes some 30 ms, every other one 2 to 5: once a blow is fine, every frame is not.
- `person.place(at)` gives the same for a place on the resting body, and `person.whereIs(spot)` where a spot is in the world by now, for something that has to stay with him.
- `person.wound({ point, kind, bad })` and `person.wounds`, see below.
- `person.dent({ point, way, force, wide })` when a blow lands: the flesh gives way there and swings back within a quarter of a second, see below.
- `person.setPrint(place, picture)`, see above.
- `person.shape('open', 1)` sets a shape by hand: `blink`, `angry`, `grit`, `open`, `swell`. `update` sets them again.

## Dents from a blow

```js
person.dent({ point: fist, way: [0, 0, -1], force: 0.8 });      // once, when it lands
```

- `point` is where it lands and `way` which way the blow goes, both in the world, as a `Vector3` or three numbers. `force` is 0 to 1, 1 is the hardest there is. `wide` is how far the thing that hits reaches from its middle, in metres: 0.045 for a fist, some 0.055 for a knee or a shin.
- He gives way more where he is soft: at force 1 the belly some 6 cm, the cheek 4, the skull and the shin 1. Beard, hair, shorts, tops and shirts go along.
- `person.update(seconds)` does the rest. In slow motion hand it less time and the dent is slow as well. At most five at once on one person, then the oldest gives way. Nothing of it stays, and nothing of it is in the file of a person.
- It searches for the point as `spot` does. If you have looked it up already, for blood for example, hand that over and save the time: `person.dent({ spot, way })`.
- It returns `{ place, way, force, wide, ago }`, plain numbers on the resting body. Send them to another computer or keep them for a replay and give them to `dent` again: the same numbers make the same dent, however many pictures a second there are. `ago` is how many seconds ago it landed. It returns `null` for a glove.

## Wounds

```js
const w = person.wound({ point, kind: 'cut', bad: 0.6 });      // point: where the blow landed, in the world
other.wound({ point, kind: 'stain', bad: 0.5 });               // the same point, on the glove that hit him
const list = person.wounds;                                    // plain numbers, to store or to send
person.wounds = list;                                          // on another computer, or later in a replay
person.wounds = [];                                            // clean again
```

- `kind` is `cut` (opens, bleeds, the blood runs down and dries), `bruise` (red at first, purple after a minute or two), `graze` (skin rubbed off) or `stain` (blood of somebody else). `bad` goes from 0 to 1. A cut of 0.25 is a scratch with one short run, 0.95 has three runs down to the jaw.
- The place next to `point` is taken, however far away he is: ask `person.spot(point).far` first when a blow may have missed. In place of `point` give `at`, a place on the resting body, or `spot`, what `person.spot` has found already. `age` in seconds makes one that is not fresh.
- A wound is `{ on, at: [x, y, z], kind, bad, age }`. The same numbers show the same on every computer, for a person made from the same file. What comes from outside is brought within limits, and what is no wound is left out.
- `person.update(seconds)` makes them older. Blood runs for some ten seconds and is dry after two to three minutes. If a minute of your fight is shorter, pass over `age` yourself with `person.wounds = ...`; giving back the same wounds with another `age` is cheap.
- Up to 12 at once, the weakest and oldest gives way. Two of a kind within 8 mm become one that is worse.
- Skin, hair, beard, shorts, tops and gloves show them. Cloth is only stained: `wound` gives `null` for a cut that lands on it. Gloves show stains, whatever `kind` says. Shirts, trousers and shoes of coaches and the referee show none, nor do buns and braids.
- Wounds belong to a fight and are not in the file of a person. `setMarks` works as before and goes with them.

## Light

`Lamps` lights these people and nothing else, and nothing else lights them: the lamps of your game, fog, environment maps and the tone mapping of the renderer do nothing to them. So `Lamps` can hang in the scene of your game as it is. Effects over the finished picture do change them. The people do throw shadows in the light of your lamps. Give at most one `SpotLight` of your own a shadow: every one takes one of the 16 pictures a material may use, and a head needs nearly all.

## What to know

- The browser needs WebGL 2, AVIF and `DecompressionStream`.
- One person is 3 to 8 MB to load, the whole folder is about 38 MB.
- Hair is the heaviest thing to draw: up to 8,000 ribbons for a haircut. For somebody far away set `mesh.geometry.instanceCount` lower on the ribbons, they are in no order.
- A woman without parts of the face (`part.nose` and so on) looks as she did before there were any, and so does every person saved then.

## Credits you have to give

See `CREDITS.md`. Whoever uses these people has to name the people in it in the game.
