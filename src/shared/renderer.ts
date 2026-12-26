import type { CustomSpec } from './custom';
import type { MatchState, SimEvent } from './state';
import type { Night } from '../sim/night';
/** Implemented by src/render (Agent 3). Consumed by src/app and src/ui (Agent 5). Nothing else in render is public. */
export type CameraMode = 'broadcast' | 'corner' | 'overhead' | 'replay' | 'intro' | /** Close on whoever won. */ 'winner';
/** Where the camera stands behind the menus: straight above the mat, over the two of them face to face, or close on one beside a page of text. */
export type MenuShot = 'top' | 'face' | 'blue' | 'red';
/** 'lite' is another, much plainer picture for weak or failing graphics (render/gfx/lite.ts); the others are one picture in three sizes. */
export type Quality = 'lite' | 'low' | 'medium' | 'high';
/** What one picture is drawn from. The moment it shows is `curr.tick - 1 + alpha`: the same number on two screens must give the same picture. */
export interface FightView {
  /** The two ticks to draw between. Online these are a prediction and can be withdrawn. */
  prev: MatchState; curr: MatchState; alpha: number;
  /** The newest state nobody can take back, a round trip behind `curr` online. Missing in tools: use `curr`. Read only, reused. */
  conf?: MatchState;
  /** The last seconds of confirmed ticks, for replays. */
  reel?: Reel;
  /** What the picture has got to (shared/lag.ts): everything but the two bodies is drawn from this. Missing in tools: worked out here. */
  late?: { prev: MatchState; curr: MatchState };
}
/** Confirmed states by tick. Read only, reused: copy what must outlive the frame. */
export interface Reel {
  /** The state after `tick`, or null when it is too old, still to come, or from before this player (re)joined. */
  at(tick: number): MatchState | null;
  /** Newest confirmed tick, -1 when there is none. */
  readonly last: number;
}
export type PortraitKind = 'face' | 'body';
export interface MatchRenderer {
  /** Load/prepare both fighters and the arena. Reports 0..1. */
  load(fighters: [number, number], onProgress?: (p: number) => void, /** Without what only a fight needs. That comes with `rest`. */ later?: boolean, /** As `stock`, side by side with the rest. */ who?: readonly number[]): Promise<void>;
  /** The corner teams and whatever else the picture of two men does without. Draw on while it loads. */
  rest(onProgress?: (p: number) => void): Promise<void>;
  /** Makes everybody who can be asked for, the corner teams and the creator's picture before anybody asks. `gentle`: while a picture is on the screen. */
  stock(who: readonly number[], onProgress?: (p: number) => void, gentle?: boolean): Promise<void>;
  /** The creator's picture, on the same card and canvas. While it draws, `idle` and `frame` must not. */ studio(): StudioView;
  /** Another man in one of the two places, or nobody, while the picture goes on. `before` is called right before he appears. False: overtaken by a later call. */
  put(slot: 0 | 1, rosterIndex: number | null, before?: () => void): Promise<boolean>;
  /** The menus: which shot (the camera glides there), and one picture of the two men waiting. A fight begins from exactly that picture, with the first `frame`. */
  shot(m: MenuShot | null): void; idle(dtSeconds: number): void;
  /** CSS matrix that lays the menus' drawing on the mat as the camera sees it now (shared/menuShots.ts). */
  floor(out: number[]): number[];
  /** Still in the menus: no fight has been drawn since `shot`. */ readonly waiting: boolean;
  /** Copies the picture as it is now, to fade out of it. */ still(into: HTMLCanvasElement): void;
  /** The end of a fight behind the results: both where it left them, the camera a little aside. */ linger(final: MatchState, dtSeconds: number, localIndex: 0 | 1): void;
  /**
   * Draw one frame. `localIndex` keeps the player's fighter on screen-left.
   * `events` come early and are sometimes withdrawn: use them for what is gone within half a second. Whatever stays on
   * the screen comes from confirmed state (`view.conf`, `view.reel`) or the match's Night. See docs/NETWORKING.md, "Both screens agree".
   */
  frame(view: FightView, events: SimEvent[], dtSeconds: number, localIndex: 0 | 1): void;
  setCamera(mode: CameraMode): void;
  setQuality(q: Quality): void;
  /** What it is drawing now. With `climb` it may have settled above or below what it was given. */
  readonly quality: Quality;
  /** The last step the graphics card is known to have finished. For the report. */
  readonly trail?: string;
  /** How much blood to draw, 0..1. Each player's own choice. Cuts, bruises and swelling stay: they are information. */
  setBlood?(amount: number): void;
  resize(w: number, h: number, dpr: number): void;
  /** World point -> CSS pixels, for name tags. */
  project(x: number, y: number, z: number): { x: number; y: number; visible: boolean };
  /** Camera yaw this frame, so src/input can turn screen directions into fighter-relative ones. */
  readonly cameraYaw: number;
  /** What the building remembers (marks on the canvas, the crowd), from the session. Left unset, the renderer keeps one of its own from what it is shown. */
  night?: Night | null;
  /**
   * Fill `into` (at its own size) with this fighter as he looks now: his face with its cuts and swelling, or his whole body from
   * the front, cut out. Done with one of the next frames. `done` gets where his joints are, in shares of the picture.
   */
  portrait?(who: 0 | 1, kind: PortraitKind, into: HTMLCanvasElement, done?: (joints: Record<string, [number, number]>) => void): void;
  /** What is on screen is the finish being shown again, not the present. */
  readonly replaying: boolean;
  dispose(): void;
}
export type StudioFocus = 'body' | 'face' | 'profile' | 'torso' | 'back' | 'arms' | 'shorts' | 'legs' | 'hands';
export type StudioMove = 'combo' | 'uppercut' | 'lowkick' | 'headkick' | 'knee' | 'teep' | 'guard' | 'move' | 'intro' | 'win';
/** The creator's picture of the man being made (src/render/gfx/studio.ts). */
export interface StudioView {
  /** How far it has got with the first picture, 0..1. */ readonly progress: number;
  /** Changes him into this. May be called as often as a slider moves; only the newest counts. */
  show(s: CustomSpec): void;
  focus(f: StudioFocus): void;
  /** Radians. */ turn(dx: number, dy: number): void;
  /** `y`: where the pointer is, metres above (+) or below the middle of the picture. */ zoom(factor: number, y?: number): void;
  /** Arms down, or ready to fight. */ relax(on: boolean): void;
  play(m: StudioMove): void; readonly playing: boolean; /** He is there. */ readonly ready: boolean; /** What was asked for last is not in the picture yet. */ readonly working: boolean;
  frame(dtSeconds: number): void; /** Where he stands in the page, CSS pixels of the window. */ place(x: number, y: number, w: number, h: number): void; /** The arena draws again. */ leave(): void; /** Told when he could not be made. */ fail: ((e: unknown) => void) | null;
}
/**
 * Where broadcast graphics may sit during a round, as shares of the picture HEIGHT (type scales with height, so these
 * hold from 1280x720 to ultra-wide). The camera keeps both fighters, soles and raised hands included, between `top`
 * and `bottom`. `side` is the strip at the left and right edges where option lists and the submission display stand
 * while the pair is tied up or on the floor; keep heads and hands out of it then when the window is wide enough.
 * The HUD is laid out to this and tests/e2e/sizes.mjs holds it to it.
 */
export const SAFE_AREA = { top: 0.09, bottom: 0.14, side: 0.42 } as const;
