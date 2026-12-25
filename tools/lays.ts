/** Writes public/assets/contact/lays.bin: how our skin lies on each model of the people package. Run it after a new package or a change to fit.ts; tests/unit/people.test.ts says when.   npx tsx tools/lays.ts */
import { writeFileSync } from 'node:fs';
import { REFEREE_MAN, STAFF } from '../src/data/crew';
import { Fitter } from '../src/render/people/fit';
import { presetOf } from '../src/data/presets';
import { buildFighter, stretch } from '../src/render/people/build';
import { nodeBase, nodePeople } from '../src/render/people/node';

const k = await nodePeople(), F = new Fitter(nodeBase()), plain = async (model: string, style?: unknown): Promise<void> => { const d = k.looks.plain(model); if (style !== undefined) d.look.style = style; const p = await k.person(k.looks.finish(d)); stretch(p, F, { height: 1.8 }); F.fit(p); p.dispose(); };
(await buildFighter(k, F, presetOf(0))).person.dispose(); /* a man who fights, not the plain one: what is right for him is right for the others */ for (const w of [REFEREE_MAN, ...Object.values(STAFF)]) await plain(w.model, w.model === 'coach_woman' ? w.look.style : undefined);
const b = F.pack(); writeFileSync('public/assets/contact/lays.bin', b); console.log(`${F.worked} models, ${(b.length / 1024).toFixed(0)} KB`);
