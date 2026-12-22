import type { LobbyClient } from '../shared/lobby';
import { browserEnv } from './browser';
import { NetLobby } from './lobby';

export { LobbyFailure } from './lobby';
export { OnlineSession } from './session';
/** `url`: WebSocket address, default /ws on this origin. Add ?rtc=0 to the page to force the WebSocket path. */
export function createLobby(opts: { url?: string } = {}): LobbyClient { return new NetLobby(browserEnv(opts.url)); }
/** No server: the match runs in the browser of whoever opens the room. `short` allows the very short rounds tests ask for. */
export async function createPeerLobby(short: boolean): Promise<LobbyClient> { return new (await import('./p2p')).PeerLobby(browserEnv(undefined), short); }
