/** Where the renderer gets people and what they share. People come from src/render/people, files from files.ts. */
export type { PersonAssets as FighterAssets } from '../people/mesh';
export { loadMan, loadPerson } from '../people/load';
export { loadShared, type Shared } from './files';
