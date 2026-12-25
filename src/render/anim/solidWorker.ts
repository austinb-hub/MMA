/** Makes solid bodies off the page's own thread (solids.ts asks). */
import { Rig, type RawBodies, type RawBody } from '../body/rig';
import { type SkinIn, makeSolid } from './solid';

export interface SolidOrder { n: number; bones: RawBodies['bones']; body: RawBody; skin: SkinIn }
const scope = self as unknown as { onmessage: ((e: MessageEvent<SolidOrder>) => void) | null; postMessage(m: unknown, move: Transferable[]): void };
scope.onmessage = (e) => { const { n, bones, body, skin } = e.data, solid = makeSolid(new Rig({ bones } as RawBodies, body), skin); scope.postMessage({ n, solid }, [solid.of.buffer as ArrayBuffer, ...solid.parts.flatMap((p) => [p.pts.buffer as ArrayBuffer, p.nrm.buffer as ArrayBuffer, p.d.buffer as ArrayBuffer])]); };
