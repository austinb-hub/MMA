/**
 * Doors to the other folders. Heavy modules (three.js, the lobby client, sound) load on demand, so the title
 * screen appears before the renderer has been downloaded.
 */
import type { FighterPreview, MatchRenderer, Quality } from '../shared/renderer';
import type { LobbyClient } from '../shared/lobby';

export type GameAudio = ReturnType<(typeof import('../audio'))['createAudio']>;
export async function makeRenderer(canvas: HTMLCanvasElement, o: { quality: Quality; reducedMotion?: boolean }): Promise<MatchRenderer> { return (await import('../render')).createRenderer(canvas, o); }
export async function makePreview(canvas: HTMLCanvasElement, o: { quality: Quality }): Promise<FighterPreview> { return (await import('../render')).createPreview(canvas, o); }
export async function makeLobby(): Promise<LobbyClient> { return (await import('../net')).createLobby(); }
export async function makeAudio(): Promise<GameAudio> { return (await import('../audio')).createAudio(); }
