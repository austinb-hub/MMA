/** One processor of the search. Gets jobs, sends back what it found; `list` gives the names of all movements. Bundled by tools/pc/build.mjs. */
import { load } from './fs';
import { nodeRig } from '../../src/render/body/loadNode';
import { Search, known, waysOf, type Job } from './search';
let S: Promise<Search> | null = null;
self.onmessage = async (e: MessageEvent<{ base: string; list?: boolean; job: Job }>): Promise<void> => {
  if (e.data.list) { self.postMessage({ list: [...waysOf().keys()] }); return; } const j = e.data.job; j.v ??= known(j.way);
  S ??= load(e.data.base, ['bodies/bodies.json', 'bodies/shared.bin', 'creator/shape.json', 'creator/shape.hkz']).then(() => new Search(nodeRig, [[2, 3], [5, 6], [7, 0]])); try { self.postMessage((await S).run(j)); } catch (x) { self.postMessage({ way: j.way, error: String((x as Error).stack ?? x) }); }
};
