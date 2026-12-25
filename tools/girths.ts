/** Writes src/data/girths.ts: how heavy or slight everybody on the roster has to be built to weigh what he should. Run it after a new people package or a changed fighter; tests/unit/people.test.ts says when.   npx tsx tools/girths.ts */
import { writeFileSync } from 'node:fs';
import { presetOf } from '../src/data/presets';
import { buildFighter, known } from '../src/render/people/build';
import { nodeFitter, nodePeople } from '../src/render/people/node';

known.all.clear(); const k = await nodePeople(), F = nodeFitter(), rows: string[] = []; let looks = 0; const real = k.person.bind(k); k.person = (d) => { looks++; return real(d); };
known.found = (key, g) => { rows.push(`  ['${key}', ${Math.round(g * 1e4) / 1e4}],`); }; for (let i = 0; i < 20; i++) (await buildFighter(k, F, presetOf(i))).person.dispose();
writeFileSync('src/data/girths.ts', `/** Made by tools/girths.ts: how far everybody on the roster is pushed towards heavy (1) or slight (-1) to weigh what he should. */\nexport const GIRTHS: readonly (readonly [string, number])[] = [\n${rows.join('\n')}\n];\n`); console.log(`${rows.length} fighters, ${looks} bodies built`);
