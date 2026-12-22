import type { LobbyClient } from '../shared/lobby';
import { browserEnv } from './browser';
import { NetLobby } from './lobby';

export { LobbyFailure } from './lobby';
export { OnlineSession } from './session';
/** `url`: WebSocket address, default /ws on this origin. Add ?rtc=0 to the page to force the WebSocket path. */
export function createLobby(opts: { url?: string } = {}): LobbyClient { return new NetLobby(browserEnv(opts.url)); }
