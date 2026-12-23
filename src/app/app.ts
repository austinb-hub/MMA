/** The shell: which screen is showing, who owns the GPU and the sound, and how a fight starts and ends. */
import { InputManager, learnKeyboardLayout, type NavIntent } from '../input';
import { EIGHT, ROSTER, fightersIn } from '../data/roster';
import { freshSpec, type CustomSpec } from '../shared/custom';
import { Finish, WeightClass } from '../shared/ids';
import type { LobbyClient, LobbyError, LobbyView } from '../shared/lobby';
import type { MatchRenderer, Quality, StudioView } from '../shared/renderer';
import type { MatchSession } from '../shared/session';
import type { MatchState, SimEvent } from '../shared/state';
import { createCpu, type Cpu, type Learned } from '../sim/ai';
import { availableMoves } from '../sim/grapple';
import type { MatchConfig } from '../sim';
import { h, button } from '../ui/dom';
import { adjust, focusFirst, moveFocus } from '../ui/focus';
import type { Photograph } from '../ui/condition';
import { Hud } from '../ui/hud';
import { PreviewHost } from '../ui/previewHost';
import { quickKeys } from '../ui/hints';
import { readMatchup } from '../ui/matchup';
import { controlsScreen } from '../ui/screens/controls';
import { graphicsScreen } from '../ui/screens/graphics';
import { codeScreen, lobbyScreen, nameField, waitScreen, type LobbyScreen, type WaitScreen } from '../ui/screens/online';
import { resultsScreen, type ResultsModel, type ResultsScreen } from '../ui/screens/results';
import { selectScreen, type SelectModel, type SelectScreen } from '../ui/screens/select';
import { pick } from '../ui/parts';
import { cpuChoices, loadingScreen, settingsScreen, touchScreen, type CpuSetup } from '../ui/screens/simple';
import { titleScreen } from '../ui/screens/title';
import { whyNot } from '../ui/whyNot';
import { SITE, makeAudio, makeLobby, makeStudio, warmLobby, warmStudio, makeRenderer, type GameAudio } from './deps';
import type { Own, Stable } from './stable';
import { FightRunner } from './fight';
import { readDebug, roomInAddress, type LocalFight } from './debug';
import { Graphics } from './graphics';
import { LocalSession } from './localSession';
import { Canary, Report } from './report';
import type { Screen } from './screen';
import { bloodAmount, loadSettings, reducedMotion, saveSettings, type HintLevel, type Settings } from './settings';

const LOBBY_TEXT: Record<LobbyError, string> = {
  'room-not-found': 'That room does not exist any more. Check the code, or ask your friend for a new link.',
  'room-full': 'That room already has two people in it.',
  'server-unreachable': 'The game server did not answer. Check your connection and try again.',
  'version-mismatch': 'A newer version of the game is out. Reload the page to get it.',
  'friend-version': 'Your friend’s page is an older version of the game. They have to reload it, and can then walk straight in.',
  'kicked-idle': 'The room closed because nothing happened for a while.',
  'opponent-left': 'Your friend left the room.',
  'bad-fighter': 'Your friend’s game sent a fighter that is not allowed. One of you may have an older or a changed version: both reload the page.',
  'path-blocked': 'You found each other, but your two networks do not let a direct connection through. It usually works when one of you switches to another network, for example a phone hotspot, or turns a VPN off.',
  'server-full': 'Every room is taken right now. Try again in a few minutes.',
  replaced: 'You opened this room in another tab, so this one was closed.',
  'server-restarted': 'The game server was restarted, and the room is gone with it. Open a new one and send your friend the new link.',
};
/** The same, when there is no server and the room is in the other player's browser. */
const PEER_TEXT: Partial<Record<LobbyError, string>> = {
  'server-unreachable': 'Your friend did not answer. The room is open only while their game is: ask them to keep the tab open, or to send you a new link.',
  'room-not-found': 'That room does not exist any more. Ask your friend for a new link.',
};
/** Two pages of different age, and the old one is not this one. */
const FRIEND_OLD = 'Your friend’s page is an older version of the game than yours. Ask them to reload it (F5). The room stays open, so you can then press Try again.', HOST_OLD = 'Your friend has a newer version of the game. Reload this page (F5): your room stays open, and they can walk straight in.';
const TIPS = [
  'Straight punches start faster than round ones. Lead with the jab and finish with the hook.',
  'A kick thrown at someone who has already stepped in is a takedown waiting to happen.',
  'Low kicks do nothing for the highlight reel and everything for round three.',
  'On your back, make space before you try to stand. Hold guard and push away first.',
  'A missed power shot costs more breath than two that land.',
  'In a submission, squeezing into a covered grip loosens it. Move first, then squeeze.',
];
/** What this build is called: the page names it, so a page that names another one is another version. */
const ME = /[^/]+$/.exec(new URL(import.meta.url).pathname)?.[0] ?? '-';
const pickOne = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const newSeed = (): number => (Math.random() * 0xffffffff) >>> 0;

/** What the computer remembers of the person at this keyboard, from one fight to the next. */
const LEARNED = 'headkicked.learned.v1';
function learned(now?: Learned): Learned | null {
  try { if (now) localStorage.setItem(LEARNED, JSON.stringify(now)); return JSON.parse(localStorage.getItem(LEARNED) ?? 'null') as Learned | null; } catch { return now ?? null; }
}
const forget = (): void => { try { localStorage.removeItem(LEARNED); } catch { /* private mode: there is nothing */ } };
interface FightExtras { tags?: [string, string]; /** What the corner has noticed about how the other man reads you. */ advice?: () => string | null; onOver(final: MatchState): void; quit(): void; overlay?: (el: HTMLElement) => { frame?(s: MatchState, events: SimEvent[], dt: number): void; dispose?(): void; menu?: [string, () => void][]; settings?: () => HTMLElement }; practice?: boolean; /** Overrides the player's setting: a lesson shows its own keys. */ hints?: HintLevel }

const FOUGHT = 'headkicked.fought.v1', LAST_CPU = 'headkicked.cpu.v1';
/** Has to draw for this long, ms, before the level counts as one this computer can take. */
const PROVEN_MS = 10000;
interface Pairing extends CpuSetup { fighter: number }
/** What he chose the last time, or something short and forgiving. */
function lastPairing(): Pairing {
  const d: Pairing = { fighter: -1, level: 0, rounds: 3, roundSeconds: 120 };
  try {
    const v = JSON.parse(localStorage.getItem(LAST_CPU) ?? '{}') as Partial<Pairing>, among = <T>(x: unknown, ok: readonly T[], or: T): T => (ok.includes(x as T) ? (x as T) : or);
    return { fighter: Number.isInteger(v.fighter) ? v.fighter! : -1, level: among(v.level, [0, 1, 2, 3] as const, d.level), rounds: among(v.rounds, [1, 3, 5] as const, d.rounds), roundSeconds: among(v.roundSeconds, [120, 300], d.roundSeconds) };
  } catch { return d; }
}
class PictureLost extends Error {}
/** One drawn arena and the two men in it. */
interface Stage { canvas: HTMLCanvasElement; renderer: MatchRenderer; fighters: string }

export class App {
  private readonly input = new InputManager();
  private settings: Settings = loadSettings();
  /** What the computer remembers, for the settings. A fight that is going on when he asks it to forget leaves nothing behind either. */
  private forgets = 0; private readonly memory = { any: () => learned() !== null, clear: () => { this.forgets++; forget(); } };
  private screen: Screen | null = null;
  private pauseEl: HTMLElement | null = null;
  private audio: GameAudio | null = null;
  private readonly layer = h('div');
  private readonly toast = h('p', { class: 'toast', role: 'alert', hidden: true });
  private toastTimer = 0;
  private readonly graphics = new Graphics(((): Storage | null => { try { return localStorage; } catch { return null; } })());
  private readonly preview = new PreviewHost(() => this.quality(), () => this.dpr(), (e) => console.warn('fighter preview unavailable', e), () => this.debug.drawGap,
    (q) => { this.report.add('menu picture lost', { level: q }); this.demote(q); return ++this.previewsLost < 4 && !this.graphics.weary; }, () => !this.graphics.weary);
  private previewsLost = 0;
  /** The last failure is explained: one thing stopped the driver, and it will be left out. */
  private found = false;
  private readonly fell = (f: { label: string; detail: string; vital: boolean }): void => { this.report.add('DRIVER STOPPED AT', { thing: f.label, vital: f.vital, detail: f.detail }); if (!f.vital) { this.graphics.leaveOut(f.label); this.found = true; } };
  private readonly report = new Report();
  private last = 0;
  /** Kept between a fight and its rematch, so running it back does not reload anything. */
  private stage: Stage | null = null;
  /** Bumped on every navigation. Async work checks it before touching the screen. */
  private trip = 0;

  private cpu: Pairing = lastPairing();
  private readonly debug = readDebug(location.search, location.hostname, ROSTER.length);

  // --- online
  private lobby: LobbyClient | null = null;
  private lobbyOff: (() => void)[] = [];
  private view: LobbyView | null = null;
  private online: { kind: 'lobby'; s: LobbyScreen } | { kind: 'select'; s: SelectScreen } | { kind: 'starting' } | { kind: 'fight' } | { kind: 'results'; s: ResultsScreen } | null = null;

  constructor(private readonly root: HTMLElement) {}

  async start(): Promise<void> {
    this.root.append(this.layer, this.toast);
    this.applyMotion();
    void learnKeyboardLayout();
    { const c = this.graphics.read(); this.report.add('page opened', { at: new Date().toISOString(), build: ME, card: c.name, ok: c.ok, chosen: this.settings.picture, memory: this.graphics.memory }); }
    this.input.onNav = (n, r) => this.nav(n, r);
    addEventListener('resize', () => this.resize());
    // Dragging the window to a screen with another pixel density does not count as a resize everywhere.
    const density = (): void => { matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener?.('change', () => { this.resize(); density(); }, { once: true }); }; density();
    addEventListener('blur', () => this.screen?.away?.());
    // A hidden page gets no frames, so whatever was sounding would hang there: breathing, a roar. Silence it until he is back.
    document.addEventListener('visibilitychange', () => { this.applyVolume(); if (document.hidden) this.screen?.away?.(); else void this.audio?.resume(); });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) this.screen?.away?.(); });
    // Browsers only allow sound after the player has done something.
    const wake = (): void => { void this.audio?.resume(); };
    addEventListener('pointerdown', wake); addEventListener('keydown', wake);
    makeAudio().then((a) => { this.audio = a; this.applyVolume(); }).catch((e: unknown) => console.warn('sound unavailable', e));
    warmLobby(); void this.newest(); try { if (localStorage.getItem('headkicked.fighters')) await this.mine(); } catch { /* private mode */ }
    // Leaving is not a crash. Only a page that never got to say goodbye leaves a level marked as being tried.
    addEventListener('pagehide', () => this.graphics.safe());
    const tick = (now: number): void => {
      requestAnimationFrame(tick);
      const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000)); this.last = now;
      this.input.poll(now);
      this.screen?.frame?.(now, dt);
    };
    requestAnimationFrame(tick);

    const room = roomInAddress(location.search);
    const enter = (): void => {
      if (this.debug.fight) this.debugFight(this.debug.fight);
      else if (room) void this.openRoom(room);
      else this.title();
    };
    const touchOnly = matchMedia('(hover: none) and (pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    if (touchOnly && !navigator.getGamepads?.().some(Boolean)) this.show(touchScreen(enter)); else enter();
  }

  // ------------------------------------------------------------------------------------ plumbing
  private show(s: Screen, keepStage = false, keepBench = false): void {
    this.trip++; if (performance.now() - this.saidAt > 1200) this.toast.hidden = true; // it was about the last screen
    this.pauseEl = null; this.input.capture = null; this.input.setFighting(false);
    this.screen?.dispose?.();
    if (!keepStage) this.dropStage(); if (!keepBench) this.closeBench();
    this.screen = s;
    this.layer.replaceChildren(s.el);
    if (s.enter) s.enter();
    if (!s.el.contains(document.activeElement)) focusFirst(s.el);
    this.resize();
  }
  private dropStage(): void { this.stage?.renderer.dispose(); this.stage?.canvas.remove(); this.stage = null; }
  /** Pixels per CSS pixel for 3D. */
  private dpr(): number { return Math.min(devicePixelRatio || 1, 2) * this.debug.res; }
  private resize(): void { this.screen?.resize?.(innerWidth, innerHeight, this.dpr()); }
  /** The picture to draw: what the player chose, or what this card has been seen to manage. */
  private quality(): Quality { return this.debug.gfx ?? (this.settings.picture === 'auto' ? this.graphics.start() : this.settings.picture); }
  /** Something went wrong at this level. The next picture is a lighter one, whatever was chosen. Null: there is none. */
  private demote(q: Quality): Quality | null { if (this.found) { this.found = false; return q; } const next = this.graphics.failed(q); if (this.settings.picture !== 'auto') this.change({ picture: 'auto' }, true); return next; }
  private applyMotion(): void { document.documentElement.classList.toggle('calm', reducedMotion(this.settings)); }
  private applyVolume(): void { this.audio?.setVolume('master', document.hidden ? 0 : this.settings.master); this.audio?.setVolume('crowd', this.settings.crowd); }
  private change(p: Partial<Settings>, quietly = false): void {
    this.settings = { ...this.settings, ...p }; saveSettings(this.settings);
    this.applyMotion(); this.applyVolume();
    if (p.blood) this.stage?.renderer.setBlood?.(bloodAmount(this.settings));
    // Chosen by hand, which also means: forget what went wrong before.
    if (p.picture && !quietly) { this.graphics.forget(); this.previewsLost = 0; if (p.picture !== 'auto') this.stage?.renderer.setQuality(p.picture); }
  }
  private saidAt = 0;
  private say(text: string): void { this.saidAt = performance.now(); this.toast.textContent = text; this.toast.hidden = false; clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => { this.toast.hidden = true; }, 6000); }

  private nav(n: NavIntent, repeat: boolean): boolean {
    const page = this.pauseEl ?? this.screen?.el;
    if (!page) return false;
    // A question laid over a page is all there is until it is answered.
    const root = page.querySelector<HTMLElement>('[role=dialog]:not([hidden])') ?? page;
    if (n === 'pause' && !this.pauseEl) return this.screen?.nav?.(n, repeat) ?? false;
    if (n === 'pause' || n === 'back') {
      if (repeat) return true;
      const b = root.querySelector<HTMLElement>('[data-back]');
      if (!b) return false;
      this.audio?.ui('back'); b.click(); return true;
    }
    if (this.input.fighting) return false;
    if (!this.pauseEl && root === page && this.screen?.nav?.(n, repeat)) return true;
    if (n === 'confirm') {
      const e = document.activeElement;
      if (repeat || !(e instanceof HTMLElement) || !root.contains(e)) return false;
      // Text fields handle their own Enter key.
      if (e.matches('input:not([type=range])')) return false;
      this.audio?.ui('confirm'); e.click(); return true;
    }
    if (n === 'tabPrev' || n === 'tabNext') return false;
    if (adjust(n, repeat)) return true;
    if (moveFocus(root, n)) { if (!repeat) this.audio?.ui('move'); return true; }
    // Nothing further that way: long pages scroll instead.
    if (n === 'up' || n === 'down') { root.scrollBy({ top: (n === 'down' ? 1 : -1) * innerHeight * 0.25 }); return true; }
    return false;
  }

  // ------------------------------------------------------------------------------------ menus
  /** Who stands beside the plain screens: whoever was on the poster last. */
  private face = 0;
  /** The fighters saved here. What they are made of is only fetched when there are any, or somebody wants to make one. */
  private stable: Stable | null = null;
  private async mine(): Promise<Stable> { if (!this.stable) { const { Stable: S } = await import('./stable'); let box: Storage | null = null; try { box = localStorage; } catch { /* private mode */ } this.stable ??= new S(box); } return this.stable; }
  /** Whom he last asked the room for. */
  private tried: Own | undefined;
  private get own(): readonly Own[] { return this.stable?.list ?? []; }
  /** Whom he fought with last, if that man is still around and allowed. */
  private get me(): number { const i = this.cpu.fighter, o = this.stable?.at(i); return ROSTER[i] && (!o || !o.wrong) ? i : -1; }
  /** The creator's picture. Begun while the list of fighters is on the screen and kept between visits, so that opening somebody is not a wait of its own. Gone as soon as he leaves the workshop: a fight needs the whole card. */
  private bench: { canvas: HTMLCanvasElement; view: Promise<StudioView>; fail: (e: unknown) => void } | null = null;
  private openBench(): NonNullable<App['bench']> {
    if (this.bench) return this.bench; const canvas = h('canvas', { class: 'studio' }), b: NonNullable<App['bench']> = { canvas, fail: () => {}, view: makeStudio(canvas, { quality: this.quality(), fail: (e) => b.fail(e) }) };
    b.view.catch(() => { if (this.bench === b) this.bench = null; }); canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.bench === b) { this.bench = null; b.fail('context lost'); } }); return (this.bench = b);
  }
  private closeBench(): void { const b = this.bench; this.bench = null; if (b) void b.view.then((v) => v.dispose(), () => {}); }
  private async workshop(notice = ''): Promise<void> {
    const trip = this.trip, [{ stableScreen }, st] = await Promise.all([import('../ui/screens/stable'), this.mine()]); if (trip !== this.trip) return; if (st.saved) st.read(); /* else the only copy is the one in here */
    this.show(stableScreen(st, { units: this.settings.units, edit: (s, n) => void this.make(s, n), fight: (o) => { this.remember({ fighter: o.index }); this.cpuSetup(); }, back: () => this.title() }, notice), false, true);
    // On a card nobody has seen draw a fight yet, a second picture is not opened on the quiet.
    if (this.bench) return; if ((this.graphics.unproven && !this.debug.gfx) || this.graphics.weary) { warmStudio(); return; }
    const here = this.trip; setTimeout(() => { if (here === this.trip) void this.openBench().view.then((v) => v.show(Object.assign(freshSpec(), this.own[0]?.spec)), () => {}); }, 350);
  }
  private async make(s: CustomSpec, n: number): Promise<void> {
    const trip = this.trip, [{ creatorScreen }, st] = await Promise.all([import('../ui/screens/creator'), this.mine(), this.preview.release()]); if (trip !== this.trip) return;
    this.show(creatorScreen(s, n < 0, { studio: () => this.openBench(), dpr: () => this.dpr(), gap: this.debug.drawGap, back: () => void this.workshop(), save: (x) => { const o = st.save(x, n); if (!o) { this.say('You have as many fighters as there is room for. Delete one first.'); return false; } n = o.n; this.remember({ fighter: o.index }); this.say(st.saved ? `${`${x.first} ${x.last}`.trim()}${o.tag} is saved.` : 'This browser does not let the game save anything. Copy his code in My fighters before you close the page.'); return true; }, fight: () => this.cpuSetup() }), false, true);
  }
  private title(notice?: string): void {
    this.closeRoom();
    // The eight have everything ready. The others are built from parts that a first visit should not have to wait for.
    const pool = fightersIn(pickOne([WeightClass.Lightweight, WeightClass.Heavyweight])).filter((i) => i < EIGHT), a = pickOne(pool), b = pickOne(pool.filter((i) => i !== a)); this.face = a;
    this.show(titleScreen({
      now: () => this.fightNow(), friend: () => this.friend(), make: () => void this.workshop(), cpu: () => this.cpuSetup(), code: () => this.enterCode(), lessons: () => void this.lessons(), practice: () => void this.gym(),
      controls: () => this.show(controlsScreen(this.input, () => this.title())),
      settings: () => this.show(this.preview.beside(settingsScreen(this.settings, (p) => this.change(p), () => this.title(), () => this.report.copy(), this.memory), this.face)),
    }, this.preview, [a, b], notice, this.newcomer()));
  }
  /** Has never finished a lesson or a fight here. */
  private newcomer(): boolean { try { return !localStorage.getItem('headkicked.lessons.v1') && !localStorage.getItem(FOUGHT); } catch { return false; } }
  /** One click: his last fighter, or anyone, against somebody new from the same division. */
  private fightNow(): void {
    const me = this.me >= 0 ? this.me : pickOne(fightersIn(WeightClass.Lightweight));
    void this.cpuFight([me, pickOne(fightersIn(ROSTER[me].weightClass).filter((i) => i !== me))], newSeed(), { intro: false });
  }
  private cpuSetup(): void { this.pickBoth(() => this.title(), 'Computer', (f) => void this.cpuFight(f, newSeed()), cpuChoices(this.cpu, (c) => { this.remember(c); })); }
  private remember(p: Partial<Pairing>): void { this.cpu = { ...this.cpu, ...p }; try { localStorage.setItem(LAST_CPU, JSON.stringify(this.cpu)); } catch { /* private mode */ } }

  /** Both fighters on one screen. Somebody is already standing in each corner, so there is nothing that has to be chosen. */
  private pickBoth(back: () => void, other: string, done: (f: [number, number]) => void, more?: HTMLElement): void {
    const start = this.me >= 0 ? this.me : fightersIn(WeightClass.Lightweight)[0], rival = (i: number): number => pickOne(fightersIn(ROSTER[i].weightClass).filter((x) => x !== i));
    const m: SelectModel = { weightClass: ROSTER[start].weightClass, picks: [start, rival(start)], active: 0, who: ['You', other], empty: ['', ''], heading: '', canChangeWeight: true, own: this.own, confirm: 'Fight', back: 'Back' };
    const turns = pick('Who to choose', [[0, 'You'], [1, other]] as const, 0, (v) => { m.active = v; draw(); });
    const draw = (): void => { m.heading = m.active ? `The ${other.toLowerCase()}’s fighter` : 'Choose your fighter'; s.update(m); };
    const s = selectScreen(m, {
      weight: (w) => { m.weightClass = w; m.picks[0] = fightersIn(w)[0]; m.picks[1] = rival(m.picks[0]); draw(); },
      choose: (i) => { m.picks[m.active!] = i; draw(); },
      confirm: () => { this.remember({ fighter: m.picks[0]! }); done([m.picks[0]!, m.picks[1]!]); }, back,
    }, this.preview, h('div', { class: 'row choices' }, turns, more));
    draw(); this.show(s);
  }

  // ------------------------------------------------------------------------------------ fights
  /** Loads if needed, then runs `session` until it is over. */
  private async fight(f: [number, number], make: () => MatchSession, x: FightExtras): Promise<void> {
    const key = f.map((i) => ROSTER[i].id).join();
    // A picture lost on the results screen, where nothing is watching it, is no good for the rematch.
    if (this.stage?.canvas.getContext('webgl2')?.isContextLost()) this.dropStage();
    if (this.stage?.fighters !== key) {
      const again = (): void => void this.fight(f, make, x);
      if (!this.graphics.read(true).ok) { this.noGraphics(again, () => x.quit()); return; }
      const load = loadingScreen(`${ROSTER[f[0]].last} against ${ROSTER[f[1]].last}`, ROSTER[f[0]].id === ROSTER[f[1]].id ? [pickOne(TIPS)] : [...readMatchup(f[0], f[1], this.settings.units).slice(0, 2), pickOne(TIPS)], quickKeys(this.input));
      this.show(load);
      const trip = this.trip, stale = (): boolean => trip !== this.trip;
      await this.preview.release();
      while (!this.stage) {
        if (stale()) return;
        const q = this.quality();
        try { const stage = await this.build(f, load.el, load.progress, stale, q); if (!stage) return; this.stage = stage; } catch (e) {
          if (stale()) return;
          if (e instanceof PictureLost || (e as Error).name === 'TooSlow' || (e as Error).name === 'Fell') {
            console.warn(`picture "${q}" did not work:`, e); const next = this.demote(q);
            // The browser refuses a new picture for a moment after a driver has gone down.
            await new Promise((ok) => setTimeout(ok, 1200)); if (stale()) return;
            if (next && this.graphics.read(true).ok) continue;
            this.noGraphics(again, () => x.quit()); return;
          }
          console.error(e);
          if (!this.graphics.read(true).ok) this.noGraphics(again, () => x.quit()); else load.fail('Some of the game files did not arrive. Check your connection and try again.', again, () => x.quit());
          return;
        }
      }
    }
    this.runFight(make(), x);
  }
  private noGraphics(go: () => void, back: () => void): void { this.show(graphicsScreen(this.graphics.read(), () => this.graphics.read(true), go, back, () => this.report.copy(), this.graphics.skip.length > 0)); }
  /** A canvas with both fighters loaded, or null when nobody wants it any more. Leaves nothing behind when it fails. */
  private async build(f: [number, number], host: HTMLElement, progress: (p: number) => void, stale: () => boolean, q: Quality): Promise<Stage | null> {
    const canvas = h('canvas', { 'aria-label': 'The fight' }); let renderer: MatchRenderer | null = null;
    // The renderer measures its canvas, so it has to be in the page from the start.
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;visibility:hidden'; host.append(canvas);
    let gone: (e: Error) => void = () => {}; const lost = new Promise<never>((_, no) => { gone = no; }), onLost = (e: Event): void => { e.preventDefault(); gone(new PictureLost('the graphics driver stopped the picture')); };
    canvas.addEventListener('webglcontextlost', onLost); lost.catch(() => {});
    this.graphics.trying(q); const t0 = performance.now(); this.report.add('loading', { level: q, fighters: f.join('-') });
    try {
      renderer = await makeRenderer(canvas, { quality: q, reducedMotion: reducedMotion(this.settings), blood: bloodAmount(this.settings), climb: this.settings.picture === 'auto' && !this.debug.gfx ? this.graphics.climb : null, careful: this.graphics.unproven, skip: this.graphics.skip, fell: this.fell, note: this.report.add });
      if (!stale()) { renderer.resize(innerWidth, innerHeight, this.dpr()); await Promise.race([lost, renderer.load(f, (p) => { if (!stale()) progress(p); })]); }
      canvas.removeEventListener('webglcontextlost', onLost);
      if (stale()) { this.graphics.safe(); renderer.dispose(); canvas.remove(); return null; }
      this.report.add('loaded', { level: renderer.quality, ms: performance.now() - t0, canvas: `${canvas.width}x${canvas.height}` });
      canvas.style.cssText = ''; return { canvas, renderer, fighters: f.map((i) => ROSTER[i].id).join() };
    } catch (e) { canvas.removeEventListener('webglcontextlost', onLost); const died = canvas.getContext('webgl2')?.isContextLost() ?? false; this.report.add('loading failed', { why: String(e), lost: died }); this.graphics.safe(); try { renderer?.dispose(); } catch { /* it had nothing left to give back */ } canvas.remove(); throw died && !(e instanceof PictureLost) ? new PictureLost(String(e)) : e; }
  }
  private runFight(session: MatchSession, x: FightExtras): void {
    const el = h('main', { class: 'fight' }, this.stage!.canvas);
    if (this.debug.probe && session instanceof LocalSession) Object.assign(window, { headkicked: session });
    if (this.debug.probe) Object.assign(window, { headkickedStage: () => this.stage?.renderer });
    const hud = new Hud(session, { input: this.input, units: this.settings.units, hints: () => x.hints ?? this.settings.hints, moves: availableMoves, tags: x.tags, online: session.status.online, practice: x.practice, advice: x.advice, photograph: (...a) => this.stage?.renderer.portrait?.(...a) });
    el.append(hud.el);
    const extra = x.overlay?.(el);
    const run = new FightRunner(session, this.stage!.renderer, this.input, () => this.audio, {
      onFrame: (s, events, dt) => { hud.update(s, events, dt); hud.replay(run.renderer?.replaying ?? false); extra?.frame?.(s, events, dt); },
      onOver: (final) => { if (!x.practice) try { localStorage.setItem(FOUGHT, '1'); } catch { /* Private mode. */ } if (this.screen === screen) x.onOver(final); },
    });
    run.drawGap = this.debug.drawGap;
    // The graphics driver can take the picture away at any moment: a driver update, a laptop switching cards, too many
    // tabs. The fight is not in the picture, so it goes on (or waits, against the CPU) while a new one is built.
    const lost = h('section', { class: 'linkdown', role: 'alert', hidden: true }); el.append(lost); let gone = false, off = (): void => {};
    const note = (head: string, text: string, ...more: HTMLElement[]): void => { lost.hidden = false; lost.replaceChildren(h('h2', {}, head), h('p', {}, text), ...more); };
    const watch = (): void => { const c = this.stage!.canvas, f = (e: Event): void => { e.preventDefault(); const s = session.view().curr; this.report.add('PICTURE LOST', { level: this.stage?.renderer.quality, after: (performance.now() - shownAt) / 1000, pictures, slowest: slowest * 1000, last: lastDt * 1000, other: canary.state(), passed: this.stage?.renderer.trail || '-', said: (e as WebGLContextEvent).statusMessage || '-', phase: s.phase, hidden: document.hidden });
      void rebuild(); }; c.addEventListener('webglcontextlost', f); off = () => c.removeEventListener('webglcontextlost', f); };
    let shownAt = performance.now(), pictures = 0, slowest = 0, lastDt = 0, canary = new Canary();
    const copyReport = (): HTMLElement => { const b = button('Copy report', () => { void this.report.copy().then((ok) => { b.textContent = ok ? 'Copied' : 'Could not copy'; }); }); return b; };
    const rebuild = async (): Promise<void> => {
      if (gone) return; const local = session instanceof LocalSession && !session.paused ? session : null, stale = (): boolean => gone;
      off(); run.renderer = null; if (local) local.paused = true; note('One moment', 'Your graphics driver stopped the picture. Bringing back a lighter one.', copyReport()); this.demote(this.stage?.renderer.quality ?? this.quality()); this.dropStage();
      // A browser can hold 3D back for a minute or two after a driver has gone down, so keep asking.
      for (let n = 0; n < 40; n++) {
        await new Promise((ok) => setTimeout(ok, n ? 4000 : 500)); if (gone) return;
        if (n === 3) note('Still waiting for the picture', `The browser can hold 3D graphics back for a minute or two after that. ${session.status.online ? 'Reloading the page is sometimes quicker: the fight goes on and you walk straight back into it.' : 'If it stays like this, close the browser completely and open it again.'}`, copyReport()); // no button: the fight owns the keyboard, and F5 always works
        const card = this.graphics.read(true); this.report.add('asked for a new picture', { ok: card.ok, says: card.ok ? '-' : card.name }); if (!card.ok) continue;
        const q = this.quality();
        try { const s = await this.build(session.config.fighters, el, () => {}, stale, q); if (!s) return; el.prepend(s.canvas); this.stage = s; run.renderer = s.renderer; canary.dispose(); canary = new Canary(); shownAt = performance.now(); pictures = 0; slowest = 0; prove(); this.say('The picture is back, one level lighter. Settings has a graphics report you can copy.'); watch(); this.resize(); lost.hidden = true; if (local) local.paused = false; return; } catch (e) { console.warn('no picture yet', e); if (e instanceof PictureLost || (e as Error).name === 'TooSlow' || (e as Error).name === 'Fell') this.demote(q); }
      }
      note('The picture will not come back', 'Close the browser completely, open it again, and come back.', copyReport());
    };
    let proof = 0; const prove = (): void => { clearTimeout(proof); proof = window.setTimeout(() => { if (!gone && this.stage) { this.graphics.safe(this.stage.renderer.quality); this.report.add('held up', { level: this.stage.renderer.quality, pictures, seconds: PROVEN_MS / 1000, slowest: slowest * 1000 }); } }, PROVEN_MS); }; prove();
    watch();
    const pause = (): void => {
      if (this.pauseEl) return;
      if (session instanceof LocalSession) session.paused = true;
      this.input.setFighting(false);
      const resume = (): void => { this.pauseEl?.remove(); this.pauseEl = null; if (session instanceof LocalSession) session.paused = false; this.input.setFighting(true); };
      const inner = (title: string, kids: HTMLElement[]): void => { box.replaceChildren(h('h1', {}, title), h('div', { class: 'stack' }, kids)); box.querySelector<HTMLElement>('button')?.focus(); };
      const box = h('div', { class: 'box' }), online = session.status.online;
      const sub = (make: (back: () => void) => Screen): void => {
        const s = make(() => { s.dispose?.(); s.el.remove(); over.inert = false; this.pauseEl = over; menu(); });
        over.inert = true; el.append(s.el); this.pauseEl = s.el; focusFirst(s.el);
      };
      const menu = (): void => inner(online ? 'The fight is still on' : 'Paused', [
        button(online ? 'Back to the fight' : 'Resume', resume, { class: 'main', data: { back: 1 } }),
        ...(extra?.menu ?? []).map(([t, f]) => button(t, () => { resume(); f(); })),
        ...(extra?.settings ? [extra.settings()] : []),
        button('Controls', () => sub((b) => controlsScreen(this.input, b))),
        button('Settings', () => sub((b) => settingsScreen(this.settings, (p) => this.change(p), b, () => this.report.copy(), this.memory))),
        button(online ? 'Forfeit the fight' : x.practice ? 'Leave the gym' : 'Leave the fight', () => { if (!online) { x.quit(); return; } inner('Forfeit?', [h('p', {}, 'Your opponent gets the win.'), button('Keep fighting', resume, { class: 'main', data: { back: 1 } }), button('Forfeit', () => { resume(); this.lobby?.forfeit(); })]); }),
      ]);
      const over = h('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Paused' }, box);
      el.append(over); this.pauseEl = over; menu();
    };
    const screen: Screen = {
      el,
      frame: (now, dt) => { if (run.renderer) { if (pictures++ > 2) slowest = Math.max(slowest, dt); lastDt = dt; } run.frame(now, dt); },
      nav: (n) => { if (n === 'pause') { pause(); return true; } return true; },
      resize: (w, hh, d) => this.stage?.renderer.resize(w, hh, d),
      // Walking away from a fight nobody else is in stops it. Online it would only hide what is happening.
      away: () => { if (session instanceof LocalSession && !this.debug.fight?.auto && !gone) pause(); },
      dispose: () => { gone = true; clearTimeout(proof); this.graphics.safe(); canary.dispose(); off(); extra?.dispose?.(); run.dispose(); },
    };
    this.show(screen, true);
    this.input.setFighting(true);
  }

  /** The record of one of his own. A fight that was called off counts for nobody. */
  private fought(i: number, final: MatchState, me: 0 | 1): void { const own = this.stable?.byCode(ROSTER[i]?.code) ?? this.stable?.at(i); if (own && (final.winner >= 0 || final.finish === Finish.Draw)) this.stable!.fought(own, final.winner < 0 ? 0 : final.winner === me ? 1 : -1); }
  /** Pictures of both men after the fight. Nothing draws the cage behind the results, so each is taken with a frame of its own. */
  private stills(final: MatchState, me: 0 | 1): Photograph { return (who, kind, into, done) => { const r = this.stage?.renderer; let there = false; r?.portrait?.(who, kind, into, (j) => { there = true; done?.(j); }); /* a picture that was asked for before this one comes first */ for (let k = 0; r && k < 6 && !there; k++) r.frame({ prev: final, curr: final, alpha: 1 }, [], 1 / 600, me); }; }
  private async cpuFight(f: [number, number], seed: number, o: { auto?: boolean; intro?: boolean; speed?: number; /** False: a stranger, so that a fight can be repeated exactly. */ known?: boolean } = {}): Promise<void> {
    const known = !o.auto && o.known !== false; let other: Cpu | null = null, since = this.forgets;
    const config: MatchConfig = { seed, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: this.cpu.rounds, roundSeconds: this.cpu.roundSeconds, intro: o.intro ?? true };
    const make = (): MatchSession => {
      since = this.forgets;
      const red = other = createCpu(1, this.cpu.level, seed ^ 0x5bd1e995, known ? learned() : null);
      const blue = o.auto ? createCpu(0, this.cpu.level, seed) : null;
      const session = new LocalSession(config, { opponent: (s) => red.think(s), speed: o.speed, self: blue ? (s) => blue.think(s) : undefined });
      return session;
    };
    await this.fight(f, make, {
      quit: () => this.title(),
      advice: known ? () => other?.insight().find((i) => i.sure > 0.5)?.text ?? null : undefined,
      onOver: (final) => {
        if (known && other && since === this.forgets) learned(other.remember()); if (!o.auto) this.fought(f[0], final, 0);
        const m: ResultsModel = { rematch: 'Rematch', status: '' };
        this.show(resultsScreen(final, { rematch: () => void this.cpuFight(f, newSeed(), o), select: () => this.cpuSetup(), leave: () => this.title() }, m, 'Main menu', this.stills(final, 0)), true);
      },
    });
  }
  private async gym(): Promise<void> { const { openGym } = await import('./practice'); openGym(this.practiceHost()); }
  private async lessons(): Promise<void> { const { openLessons } = await import('./practice'); openLessons(this.practiceHost()); }
  private practiceHost(): PracticeHost {
    return {
      input: this.input, preview: this.preview, title: () => this.title(), show: (s) => this.show(this.preview.beside(s, this.face)),
      pick: (back, done) => this.pickBoth(back, 'Partner', done),
      fight: (f, make, overlay, hints) => this.fight(f, make, { quit: () => this.title(), onOver: () => this.title(), overlay, practice: true, hints }),
    };
  }

  /** Development and tests: straight into a local fight. See debug.ts. */
  private debugFight(d: LocalFight): void { this.cpu = { fighter: d.fighters[0], level: d.level, rounds: d.rounds, roundSeconds: d.roundSeconds }; void this.cpuFight(d.fighters, d.seed, { ...d, known: false }); }

  // ------------------------------------------------------------------------------------ online
  private get peer(): boolean { return SITE || this.debug.p2p; }
  private lobbyText(e: LobbyError): string { return (this.peer ? PEER_TEXT[e] : undefined) ?? LOBBY_TEXT[e]; }
  /** Without 3D there is no fight, and a friend should not be called in to find that out. */
  private ready(go: () => void): boolean { if (this.graphics.read(true).ok) return true; this.noGraphics(go, () => this.title()); return false; }
  /** One click: a room, and its link on the clipboard. */
  private friend(): void {
    this.closeRoom(); if (!this.ready(() => this.friend())) return;
    const s = waitScreen('Play a friend', 'Opening your room', () => this.title()); this.show(s);
    void this.connect(s, (l) => l.create(this.settings.name || 'Blue corner'), () => this.friend()).then(() => { if (this.online?.kind === 'lobby') this.online.s.copy(); });
  }
  private enterCode(code = ''): void { this.closeRoom(); this.show(this.preview.beside(codeScreen(code, (c) => this.openRoom(c), () => this.title()), this.face)); }
  /** Following an invite link, a typed code, or a reload. Nothing to fill in. */
  private openRoom(code: string): void {
    this.closeRoom(); this.setUrl(code); if (!this.ready(() => this.openRoom(code))) return;
    const s = waitScreen('Joining your friend', this.peer ? 'Looking for your friend’s game' : 'Opening the room', () => this.title()); this.show(s);
    void this.connect(s, (l) => l.join(code, this.settings.name || 'Red corner'), () => this.openRoom(code));
  }
  /** The room is gone. Says why, with a way back in. */
  private outside(text: string, code: string): void { this.closeRoom(); const s = waitScreen('', '', () => this.title()); this.show(s); s.error(text, () => (code ? this.openRoom(code) : this.friend()), () => this.enterCode(), code ? undefined : 'Open a new room'); }
  /** Times in a row that this page was newer than the one it wanted to join. */
  private knocks = 0;
  private async connect(s: WaitScreen, how: (l: LobbyClient) => Promise<LobbyView>, retry: () => void): Promise<void> {
    const trip = this.trip;
    let lobby: LobbyClient | null = null;
    try {
      lobby = await makeLobby(this.peer, this.debug.probe);
      this.lobby = lobby;
      this.lobbyOff = [lobby.on('view', (v) => this.onView(v)), lobby.on('match', (m) => this.onMatch(m)), lobby.on('error', (e) => this.onLobbyError(e)), lobby.on('refused', (w) => this.say(whyNot(w, this.tried, this.view?.weightClass, this.settings.units))),
        lobby.on('waking', () => { if (trip === this.trip) s.busy(this.peer ? 'Still looking. This can take half a minute, and your friend has to keep their game open.' : 'Waking the server up. It sleeps while nobody is playing and needs up to a minute.'); })];
      const v = await how(lobby);
      if (trip !== this.trip && this.lobby !== lobby) { lobby.leave(); return; }
      this.knocks = 0; this.onView(v);
      // Tests ask for very short rounds. The server refuses unless it was started for development.
      if (this.debug.ask && v.you === 0) lobby.configure(this.debug.ask);
    } catch (e) {
      if (this.lobby === lobby) { this.lobbyOff.forEach((f) => f()); this.lobbyOff = []; this.lobby = null; lobby?.leave(); /* or the next try finds the meeting place still taken by this one */ }
      if (trip !== this.trip) return;
      const code = (e as { code?: LobbyError }).code;
      if (!code) console.error(e);
      if (code === 'version-mismatch' && this.peer && await this.outdated() === false) {
        if (trip !== this.trip) return;
        // His page has been told as well and fetches the new version by itself, if it is new enough to know how. Give it the time before asking anybody to do anything.
        if (this.knocks++ < 6) { s.busy('Your friend’s page is an older version of the game. Waiting for it to load the new one.'); setTimeout(() => { if (trip === this.trip) retry(); }, 3500); } else { this.knocks = 0; s.error(FRIEND_OLD, retry, () => this.enterCode()); }
        return;
      }
      if (code === 'version-mismatch' || (!code && !lobby && await this.served())) { if (this.renew()) return; s.error(this.lobbyText('version-mismatch'), retry); return; }
      s.error(this.lobbyText(code ?? 'server-unreachable'), retry, () => this.enterCode());
    }
  }
  /** Is the page itself still being served? Then a missing part of the game means that it has been updated since. */
  private served(): Promise<boolean> { return fetch(import.meta.env.BASE_URL, { cache: 'no-store' }).then((r) => r.ok, () => false); }
  /**
   * The host tells browsers to keep the page for ten minutes, so somebody who comes back right after an update gets the old
   * game. Every build has a name of its own; if the page out there no longer names ours, fetch it and start again.
   */
  private async newest(): Promise<void> {
    if (!SITE) return; const here = this.trip; if (!await this.outdated()) return;
    try { await fetch(location.href, { cache: 'reload' }); this.report.add('newer version found', { old: ME }); if (this.trip <= here + 1 && !this.stage && !this.lobby) this.renew(); } catch { /* no line: what we have is good enough */ }
  }
  /** Is there a newer page out there than this one? Null: nobody can say. */
  private async outdated(): Promise<boolean | null> {
    try { const page = await fetch(`${import.meta.env.BASE_URL}?${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : '')); return page.includes('/assets/') ? !page.includes(ME) : null; } catch { return null; }
  }
  /** Load the new version, once: if that did not help, the player should read why instead of watching a page reload for ever. */
  private renew(): boolean {
    try { const at = Number(sessionStorage.getItem('headkicked.renewed')); if (Date.now() - at < 60000) return false; sessionStorage.setItem('headkicked.renewed', String(Date.now())); } catch { return false; }
    location.reload(); return true;
  }
  private closeRoom(): void {
    this.lobbyOff.forEach((f) => f()); this.lobbyOff = [];
    this.lobby?.leave(); this.lobby = null; this.view = null; this.online = null;
    this.setUrl(null);
  }
  /** Keeping the code in the address means a reload walks back into the same room. */
  private setUrl(code: string | null): void {
    const u = new URL(location.href), had = u.searchParams.get('room');
    if (had === code) return;
    if (code) u.searchParams.set('room', code); else u.searchParams.delete('room');
    history.replaceState(null, '', u);
  }
  private onLobbyError(e: LobbyError): void {
    if (e === 'path-blocked') { this.say(this.lobbyText(e)); return; }
    // Somebody with another version is at the door. The room is kept in this tab, so if this page is the old one, loading the new one is all it takes.
    if (e === 'friend-version') { const trip = this.trip; void this.outdated().then((old) => { if (trip !== this.trip) return; if (old && this.online?.kind === 'lobby' && this.renew()) return; this.say(old ? HOST_OLD : this.lobbyText(e)); }); return; }
    if (e === 'opponent-left') {
      // Without a server the room was in his browser. Whoever is looking at a result can go on looking at it.
      if (this.peer && this.view?.you === 1 && this.online?.kind !== 'results' && this.online?.kind !== 'fight') this.title(this.lobbyText(e)); else this.say(this.lobbyText(e));
      return;
    }
    if (e === 'version-mismatch' && this.renew()) return;
    if (e === 'server-restarted') { this.outside(this.lobbyText(e), ''); return; }
    if (e === 'replaced' || e === 'kicked-idle' || !this.view) { this.title(this.lobbyText(e)); return; }
    this.outside(this.lobbyText(e), this.view.code);
  }
  private rename(name: string): void { this.change({ name }); this.lobby?.rename(name || (this.view?.you ? 'Red corner' : 'Blue corner')); }
  private names(v: LobbyView): [string, string] { return [v.players[0]?.name ?? 'Blue corner', v.players[1]?.name ?? 'Red corner']; }

  private onView(v: LobbyView): void {
    if (!this.lobby) return;
    this.view = v; this.setUrl(v.code);
    const cur = this.online;
    switch (v.stage) {
      case 'waiting': {
        if (cur?.kind === 'lobby') { cur.s.update(v); return; }
        const s = lobbyScreen(v, this.settings.name, this.peer, { leave: () => this.title(), name: (n) => this.rename(n), rounds: (rounds) => this.lobby?.configure({ rounds }), length: (roundSeconds) => this.lobby?.configure({ roundSeconds }) });
        this.online = { kind: 'lobby', s }; this.show(this.preview.beside(s, this.face)); return;
      }
      case 'select': {
        const m = this.selectModel(v);
        // Somebody is always standing there: on arrival, after the host changes the weight class, in a room that was opened again.
        if (v.players[v.you]?.fighter === -1) { const last = this.stable?.at(this.me); if (last && last.def.weightClass === v.weightClass) this.lobby.pickCustom(last.code); else this.lobby.pickFighter(fightersIn(v.weightClass)[v.you]); }
        if (cur?.kind === 'select') { cur.s.update(m); return; }
        const s = selectScreen(m, {
          weight: (weightClass) => this.lobby?.configure({ weightClass }),
          choose: (i) => { if (!this.view || this.view.players[this.view.you]?.ready) return; const o = (this.tried = this.stable?.at(i)); if (o) this.lobby?.pickCustom(o.code); else this.lobby?.pickFighter(i); },
          confirm: () => { const me = this.view?.players[this.view.you]; if (me && me.fighter >= 0) this.lobby?.setReady(!me.ready); },
          back: () => this.title(),
        }, this.preview, h('div', { class: 'row choices' }, nameField(this.settings.name, (n) => this.rename(n))));
        this.online = { kind: 'select', s }; this.show(s);
        return;
      }
      // Both have said that they are ready. The server asks once more, because it may be talking to older pages; there is nothing left to ask the player.
      case 'confirm': if (!v.players[v.you]?.ready) this.lobby.setReady(true); this.online = { kind: 'starting' }; return;
      case 'fighting': return; // on('match') brings the session
      case 'results': if (cur?.kind === 'results') cur.s.update(this.resultsModel(v)); return;
    }
  }
  private selectModel(v: LobbyView): SelectModel {
    const names = this.names(v).map((n) => (n === 'Blue corner' || n === 'Red corner' ? 'Your friend' : n)), me = v.players[v.you], them = v.players[1 - v.you], pickOf = (i: 0 | 1): number | null => { const q = v.players[i], f = q?.fighter ?? -1, o = i === v.you ? this.stable?.byCode(q?.custom) : undefined; return o ? o.index : f >= 0 ? f : null; };
    const ready = me?.ready ?? false;
    return {
      weightClass: v.weightClass, picks: [pickOf(0), pickOf(1)], active: ready ? null : v.you, who: [0, 1].map((i) => (i === v.you ? 'You' : names[i])) as [string, string], empty: [`${names[0]} is choosing`, `${names[1]} is choosing`], heading: 'Choose your fighter', canChangeWeight: v.you === 0 && !ready, own: this.own,
      confirm: ready ? 'Not ready' : me && me.fighter >= 0 ? 'Ready' : null, back: 'Leave room',
      status: ready ? `Waiting for ${names[1 - v.you]}` : them?.ready ? `${names[1 - v.you]} is ready` : v.you === 1 ? `${names[0]} sets the weight class` : '',
    };
  }
  private resultsModel(v: LobbyView): ResultsModel {
    const me = v.players[v.you], them = v.players[1 - v.you], other = this.names(v)[1 - v.you];
    return { rematch: !them ? null : me?.rematch ? null : 'Rematch', status: !them ? `${other} has left` : me?.rematch ? `Waiting for ${other}` : them.rematch ? `${other} wants a rematch` : '', score: v.score[0] + v.score[1] > 0 ? `${this.names(v)[0]} ${v.score[0]}, ${this.names(v)[1]} ${v.score[1]}` : undefined };
  }
  private onMatch(session: MatchSession): void {
    this.online = { kind: 'fight' };
    const names: [string, string] = this.view ? this.names(this.view) : ['Blue corner', 'Red corner'];
    void this.fight(session.config.fighters, () => session, {
      tags: names, quit: () => this.title(),
      onOver: (final) => {
        const v = this.view; this.fought(session.config.fighters[session.localIndex], final, session.localIndex); if (!v) { this.title(); return; }
        const s = resultsScreen(final, { rematch: () => this.lobby?.requestRematch(), select: () => this.lobby?.backToSelect(), leave: () => this.title() }, this.resultsModel(v), 'Leave room', this.stills(final, session.localIndex));
        this.online = { kind: 'results', s }; this.show(s, true);
        // The room may have moved on while the last seconds played out here.
        if (v.stage !== 'results' && v.stage !== 'fighting') this.onView(v);
      },
    });
  }
}
/** What practice needs from the shell. */
export interface PracticeHost {
  input: InputManager; preview: PreviewHost; title(): void; show(s: Screen): void;
  pick(back: () => void, done: (f: [number, number]) => void): void;
  fight(f: [number, number], make: () => MatchSession, overlay: NonNullable<FightExtras['overlay']>, hints?: HintLevel): Promise<void>;
}
