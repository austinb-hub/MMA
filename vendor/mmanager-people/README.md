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
| `creator.js`, `index.html` | The creator, as an example. Its menu is made from `people/people.json` |
| `people/` | Models, moves, hair, pictures and shaders. Loaded when somebody needs them |

## A person is a small piece of JSON

`{ "version": 1, "model": "woman", "look": { ... } }`. This is what to store and send. `kit.looks.toText(p)` and `fromText(text)` write and read it. `fromText` gives `null` for anything else, and brings values that are out of bounds back in, so it is safe on text from somebody else.

- `looks.options(model)` lists every choice with its `kind`: `slider` (`min`, `max`), `pick` (`values`), `colour`, and `part` (one of `values` and how strong, 0 to 1).
- `looks.value(p, option)` reads and `looks.put(p, option, value)` changes one. Then build again: `kit.person(p)` takes some 50 ms once the files are there. Remove the one before with `person.dispose()`.
- New choices may be added to the list later. Code that makes its menu from the list, as `creator.js` does, needs no change.

## Somebody in the scene

- `person.group` is where he stands, facing +Z. Metres, Y is up, the floor is at 0.
- `person.play(name, { fade, speed, from })`. The names: `Object.keys(await kit.moves(model))`. Fighters have 89 moves, the referee 13, coaches 4.
- `person.bones` has the 63 bones by name, for moves of your own. Turn bones between `person.mixer` and drawing: put your own code in place of `person.mixer.update` and still call `person.update(seconds)`, which does shoulders, blinking, hair and the ponytail.
- `person.setMarks({ sweat, bruise, cut, body, legs })`, each 0 to 1.
- `person.shape('open', 1)` sets a shape by hand: `blink`, `angry`, `grit`, `open`, `swell`. `update` sets them again.

## Light

The shaders draw their own light and need `SpotLight`s: a white one is the key, 10 strong, and a bluish one becomes the thin light along the edges. `Lamps` hangs both. Other kinds of lamps, fog and environment maps do nothing to these people. Use no tone mapping on them.

## What to know

- The browser needs WebGL 2, AVIF and `DecompressionStream`.
- One person is 3 to 7 MB to load, the whole folder is about 32 MB.
- Hair is the heaviest thing to draw: up to 8,000 ribbons for a haircut. For somebody far away set `mesh.geometry.instanceCount` lower on the ribbons, they are in no order.
- Women have no separate noses, mouths, eyes and ears yet.

## Credits you have to give

See `CREDITS.md`. Whoever uses these people has to name the people in it in the game.
