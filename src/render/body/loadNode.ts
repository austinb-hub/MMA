/** Node-side access to the baked bodies, for checks and offline tools. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ROSTER } from '../../data/roster';
import { Rig, type RawBodies } from './rig';
export const ASSETS = fileURLToPath(new URL('../../../public/assets/', import.meta.url));
let raw: RawBodies | undefined;
export const loadRaw = (): RawBodies => (raw ??= JSON.parse(readFileSync(`${ASSETS}bodies/bodies.json`, 'utf8')) as RawBodies);
export const nodeRig = (roster: number): Rig => { const r = loadRaw(); return new Rig(r, r.bodies[ROSTER[roster].id]); };
import { ClipLibrary } from '../anim/clips';
export const nodeClips = (): ClipLibrary => new ClipLibrary(JSON.parse(readFileSync(`${ASSETS}motion/clips.json`, 'utf8')));
