/**
 * Doors to the other folders. Heavy modules (three.js, the lobby client, sound) load on demand, so the title
 * screen appears before the renderer has been downloaded.
 */
import type { FighterPreview, MatchRenderer, Quality, StudioView } from '../shared/renderer';
import type { LobbyClient } from '../shared/lobby';

export type GameAudio = ReturnType<(typeof import('../audio'))['createAudio']>;
export async function makeRenderer(canvas: HTMLCanvasElement, o: { quality: Quality; reducedMotion?: boolean; blood?: number; climb?: Quality | null; careful?: boolean; skip?: readonly string[]; fell?: (f: { label: string; detail: string; vital: boolean }) => void; note?: (what: string, more?: Record<string, unknown>) => void }): Promise<MatchRenderer> { return (await import('../render')).createRenderer(canvas, o); }
export async function makePreview(canvas: HTMLCanvasElement, o: { quality: Quality; blood?: number }): Promise<FighterPreview> { return (await import('../render')).createPreview(canvas, o); }
export async function makeStudio(canvas: HTMLCanvasElement, o: { quality: Quality; fail(e: unknown): void }): Promise<StudioView> { return (await import('../render')).createStudio(canvas, o); }
export const warmStudio = (): void => { void import('../render').then((r) => r.warmStudio()).catch(() => {}); };
/** Fetched while the title is up: a tab left open for an hour may otherwise ask a sleeping or updated server for a file it no longer has. */
export const warmLobby = (): void => { void import('../net').catch(() => {}); };
/** Built with `--mode site` the game is a plain website: whoever opens a room runs the match in his own browser. */
export const SITE = import.meta.env.MODE === 'site';
export async function makeLobby(peer: boolean, short: boolean): Promise<LobbyClient> { const net = await import('../net'); return peer ? net.createPeerLobby(short) : net.createLobby(); }
export async function makeAudio(): Promise<GameAudio> { return (await import('../audio')).createAudio(); }
