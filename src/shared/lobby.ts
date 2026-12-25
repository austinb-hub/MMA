import type { CustomError } from './custom';
import type { WeightClass } from './ids';
import type { MatchSession } from './session';
/** Implemented by src/net (Agent 4). Consumed by src/ui (Agent 5). Server is authoritative over every field. */
export interface LobbyPlayer { name: string; connected: boolean; fighter: number; /** roster index, -1 none. 96 and up: a number the authority gave to `custom` */ custom?: string; /** a fighter somebody made (shared/custom.ts) */ ready: boolean; rematch: boolean; ping: number }
export interface LobbyView {
  code: string;            // 5 characters, no lookalikes
  inviteUrl: string;       // opens the game straight into this room
  you: 0 | 1;
  players: [LobbyPlayer | null, LobbyPlayer | null];
  weightClass: WeightClass; rounds: 1 | 3 | 5; roundSeconds: number; /** no holds: MatchConfig.striking */ striking: boolean;
  stage: 'waiting' | 'select' | 'confirm' | 'fighting' | 'results';
  /** wins per player in this room */
  score: [number, number];
  /** Set from stage 'results' until the next fight. winner -1 = draw. Survives a page refresh. */
  lastResult?: { finish: number; winner: number; round: number; clock: number };
}
export type LobbyError = /** Told to whoever runs the room in his own browser: the friend at the door has another version of the game. */ 'friend-version' | 'room-not-found' | 'room-full' | 'server-unreachable' | 'version-mismatch' | 'kicked-idle' | 'opponent-left'
  /** Too many rooms open. */ | 'server-full' /** This seat was opened in another tab. */ | 'replaced'
  /** The server was restarted: every room and fight on it is gone. */ | 'server-restarted'
  /** Two browsers found each other but their networks let no direct connection through. */ | 'path-blocked'
  /** The match runs in the other player's browser, and it sent a fighter that no honest one would. */ | 'bad-fighter';
export interface LobbyClient {
  /** The match runs in the browser of whoever opened the room: when he leaves, it is over. */
  readonly peer: boolean;
  create(name: string): Promise<LobbyView>;
  join(code: string, name: string): Promise<LobbyView>;
  /** Host only. */
  configure(o: { weightClass?: WeightClass; rounds?: 1 | 3 | 5; roundSeconds?: number; striking?: boolean }): void;
  /** Change your own name in the room. */
  rename(name: string): void;
  pickFighter(rosterIndex: number): void;
  /** A fighter somebody made, as his code. The authority checks him; if he is not allowed it says why ('refused') and the old choice stands. */
  pickCustom(code: string): void;
  setReady(ready: boolean): void;
  requestRematch(): void;
  /** Back to fighter select together. */
  backToSelect(): void;
  forfeit(): void;
  leave(): void;
  /** Room code of a seat this browser can still take back (page refresh, dropped connection), else null. join(code) resumes it. */
  resumable?(): string | null;
  on(ev: 'view', f: (v: LobbyView) => void): () => void;
  on(ev: 'match', f: (s: MatchSession) => void): () => void;
  on(ev: 'error', f: (e: LobbyError) => void): () => void;
  on(ev: 'refused', f: (why: CustomError) => void): () => void;
  /** create() or join() has waited a few seconds for a server that does not answer: probably a free host waking up, which takes up to a minute. */
  on(ev: 'waking', f: () => void): () => void;
}
