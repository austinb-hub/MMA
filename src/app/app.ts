/** The shell: which screen is showing, who owns the GPU and the sound, and how a fight starts and ends. */
import { InputManager, learnKeyboardLayout, menuButtons, sameSource, type NavIntent, type Seat, type Source } from '../input';
import { EIGHT, ROSTER, fightersIn } from '../data/roster';
import { CLASS_ORDER, freshSpec, type CustomSpec } from '../shared/custom';
import { Finish, WeightClass } from '../shared/ids';
import type { LobbyClient, LobbyError, LobbyView } from '../shared/lobby';
import type { MatchRenderer, Quality, StudioView } from '../shared/renderer';
import type { MatchSession } from '../shared/session';
import type { MatchState, SimEvent } from '../shared/state';
import { createCpu, type Cpu, type Learned } from '../sim/ai';
import { availableMoves } from '../sim/grapple';
import type { MatchConfig } from '../sim';
import { h, button, svg } from '../ui/dom';
import { adjust, focusFirst, moveFocus } from '../ui/focus';
import type { Photograph } from '../ui/condition';
import { Hud } from '../ui/hud';
import { controlsScreen } from '../ui/screens/controls';
import { glyph, menuGlyphs } from '../ui/glyphs';
import { osk, type Osk } from '../ui/osk';
import { graphicsScreen } from '../ui/screens/graphics';
import { creditsScreen } from '../ui/screens/credits';
import { codeScreen, waitScreen, type WaitScreen } from '../ui/screens/online';
import { resultsScreen, type ResultsModel, type ResultsScreen } from '../ui/screens/results';
import { selectScreen, type SelectModel, type SelectScreen, type Setting, type Side } from '../ui/screens/select';
import { LEVELS, failScreen, loadingScreen, settingsScreen, touchScreen, wide, type CpuSetup } from '../ui/screens/simple';
import { titleScreen } from '../ui/screens/title';
import { whyNot } from '../ui/whyNot';
import { SITE, fetchAll, fetchRest, makeAudio, makeLobby, warmLobby, makeRenderer, type GameAudio } from './deps';
import type { Own, Stable } from './stable';
import { Cage, type Stage } from './cage';
import { FightRunner } from './fight';
import { readDebug, roomInAddress, type LocalFight } from './debug';
import { Graphics } from './graphics';
import { LocalSession } from './localSession';
import { Canary, Report } from './report';
import type { Screen } from './screen';
import { bloodAmount, loadSettings, reducedMotion, saveSettings, type HintLevel, type Settings } from './settings';

const LOBBY_TEXT: Record<LobbyError, string> = {
  'room-not-found': 'Room not found', 'room-full': 'Room is full', 'server-unreachable': 'The game server is not answering', 'version-mismatch': 'There is a newer version. Reload the page.',
  'friend-version': 'Your friend has to reload the page', 'kicked-idle': 'Room closed', 'opponent-left': 'Your friend left', 'bad-fighter': 'That fighter is not allowed. Both reload the page.',
  'path-blocked': 'Still connecting to your friend', 'server-full': 'The server is full', replaced: 'Room opened in another tab', 'server-restarted': 'The server was restarted',
};
/** The same, when there is no server and the room is in the other player's browser. */
const PEER_TEXT: Partial<Record<LobbyError, string>> = { 'server-unreachable': 'Your friend is not answering' };
/** Two pages of different age, and the old one is not this one. */
const FRIEND_OLD = 'Your friend has to reload the page (F5)', HOST_OLD = 'There is a newer version. Reload the page (F5).';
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
interface FightExtras { tags?: [string, string]; /** Two people at this screen. */ players?: readonly [Seat, Seat]; /** What the corner has noticed about how the other man reads you. */ advice?: () => string | null; onOver(final: MatchState): void; quit(): void; /** Where its menu is, for when it cannot begin. */ overlay?: (el: HTMLElement) => { frame?(s: MatchState, events: SimEvent[], dt: number): void; dispose?(): void; menu?: [string, () => void][]; settings?: () => HTMLElement }; practice?: boolean; /** Overrides the player's setting: a lesson shows its own keys. */ hints?: HintLevel }

const FOUGHT = 'headkicked.fought.v1', LAST_CPU = 'headkicked.cpu.v1';
/** Has to draw for this long, ms, before the level counts as one this computer can take. */
const PROVEN_MS = 10000;
interface Pairing extends CpuSetup { fighter: number }
/** What he chose the last time, or something short and forgiving. */
function lastPairing(): Pairing {
  const d: Pairing = { fighter: -1, level: 0, rounds: 3, roundSeconds: 120, striking: false };
  try {
    const v = JSON.parse(localStorage.getItem(LAST_CPU) ?? '{}') as Partial<Pairing>, among = <T>(x: unknown, ok: readonly T[], or: T): T => (ok.includes(x as T) ? (x as T) : or);
    return { fighter: Number.isInteger(v.fighter) ? v.fighter! : -1, level: among(v.level, [0, 1, 2, 3] as const, d.level), rounds: among(v.rounds, [1, 3, 5] as const, d.rounds), roundSeconds: among(v.roundSeconds, [120, 180, 300], d.roundSeconds), striking: v.striking === true };
  } catch { return d; }
}
class PictureLost extends Error {}

/** The cage from above. */
const WHEEL = 'M15.7 4h16.6L44 15.7v16.6L32.3 44H15.7L4 32.3V15.7z';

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
  private readonly cage = new Cage({
    build: (f, host, stale, q, who, tell) => this.build(f, host, stale, q, true, who, tell), quality: () => this.quality(), dpr: () => this.dpr(), gap: () => this.debug.drawGap, demote: (q) => this.demote(q),
    allowed: () => !this.graphics.weary && this.graphics.read(true).ok, cards: (e) => e instanceof PictureLost || (e as Error).name === 'TooSlow' || (e as Error).name === 'Fell',
    lost: (q) => { this.report.add('menu picture lost', { level: q }); this.demote(q); (this.screen as { lost?(): void } | null)?.lost?.(); },
  });
  /** Turns in the corner while something is on its way and there is nothing to do about it. */
  private readonly wheel = h('div', { class: 'wheel', role: 'status', 'aria-label': 'Loading', hidden: true }, svg('svg', { viewBox: '0 0 48 48' }, svg('path', { d: WHEEL, class: 'track' }), svg('path', { d: WHEEL, class: 'run', pathLength: 100 })));
  private wait(on: boolean): void { this.wheel.hidden = !on; }
  /** The last failure is explained: one thing stopped the driver, and it will be left out. */
  private found = false;
  private readonly fell = (f: { label: string; detail: string; vital: boolean }): void => { this.report.add('DRIVER STOPPED AT', { thing: f.label, vital: f.vital, detail: f.detail }); if (!f.vital) { this.graphics.leaveOut(f.label); this.found = true; } };
  private readonly report = new Report();
  private last = 0;
  /** Bumped on every navigation. Async work checks it before touching the screen. */
  private trip = 0;

  private cpu: Pairing = lastPairing();
  private readonly debug = readDebug(location.search, location.hostname, ROSTER.length);

  // --- online
  private lobby: LobbyClient | null = null;
  private lobbyOff: (() => void)[] = [];
  private view: LobbyView | null = null;
  private online: { kind: 'select'; s: SelectScreen } | { kind: 'fight' } | { kind: 'results'; s: ResultsScreen } | null = null;

  constructor(private readonly root: HTMLElement) {}

  async start(): Promise<void> {
    this.root.append(this.cage.el, this.layer, this.wheel, this.toast);
    this.applyMotion();
    void learnKeyboardLayout();
    { const c = this.graphics.read(); this.report.add('page opened', { at: new Date().toISOString(), build: ME, card: c.name, ok: c.ok, chosen: this.settings.picture, memory: this.graphics.memory }); }
    this.input.onNav = (n, r, from) => this.nav(n, r, from);
    const hands = (): void => { document.documentElement.dataset.device = this.input.device; menuGlyphs(document.documentElement); }; hands(); this.input.onDevice = hands;
    // The hands are off it, so nothing may go on happening to him that he could still stop.
this.input.onPad = (here, index) => {
      const seat = this.input.seats?.findIndex((x) => x.source.kind === 'pad' && x.source.index === index) ?? -1, whose = seat >= 0 ? `Player ${seat + 1}: controller` : 'Controller';
      this.say(`${whose} ${here ? 'connected' : 'disconnected'}`); if (!here && this.input.fighting && (this.input.seats ? seat >= 0 : this.input.device === 'gamepad' && this.input.last === index)) this.screen?.away?.();
    };
    addEventListener('resize', () => this.resize());
    // Dragging the window to a screen with another pixel density does not count as a resize everywhere.
    const density = (): void => { matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener?.('change', () => { this.resize(); density(); }, { once: true }); }; density();
    addEventListener('blur', () => this.screen?.away?.());
    // A hidden page gets no frames, so whatever was sounding would hang there: breathing, a roar. Silence it until he is back.
    document.addEventListener('visibilitychange', () => { this.applyVolume(); if (document.hidden) this.screen?.away?.(); else { void this.audio?.resume(); if (this.waking) { this.lock = null; this.awake(true); } } });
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
      // A page that redraws itself can take the cursor away with the button it stood on. With a mouse nobody notices.
      if (this.input.device === 'gamepad' && !this.input.fighting && (!document.activeElement || document.activeElement === document.body)) { const p = this.letters?.el.isConnected ? this.letters.el : this.pauseEl ?? this.screen?.el; if (p) focusFirst(p.querySelector('[role=dialog]:not([hidden])') ?? p); }
      if (this.input.turn) this.screen?.turn?.(this.input.turn * dt * 2.8);
      if (this.input.scroll) this.scroller()?.scrollBy(0, -this.input.scroll * dt * innerHeight * 1.6);
      this.cage.frame(dt); this.screen?.frame?.(now, dt);
    };
    requestAnimationFrame(tick);

    const room = roomInAddress(location.search);
    const enter = (): void => {
      if (this.debug.fight) this.debugFight(this.debug.fight);
      else if (room) void this.openRoom(room);
      else this.title();
    };
    const touchOnly = matchMedia('(hover: none) and (pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    const phone = touchOnly && !navigator.getGamepads?.().some(Boolean), first = async (go: () => void): Promise<void> => { if (this.debug.fight || !this.worth()) { go(); if (room || this.debug.fight) setTimeout(() => void this.cage.open(), 4000); /* somebody on his way into a room is told in a moment who has to stand there */ else void this.cage.open(); return; } this.two(); const l = loadingScreen(), done = this.everything(l.set); this.show(l); await done; go(); };
    if (phone) this.show(touchScreen(() => { void wide(); void first(enter); })); else await first(enter);
  }
  /** Is everything made beforehand? Not without a graphics card: there it would take minutes. */
  private worth(): boolean { return this.debug.stock ?? (this.quality() !== 'lite' && !this.graphics.read().software && !this.graphics.weary && this.graphics.read().ok); }
  /** Fetches and makes everything there is, once, so that nothing in the game has to be waited for afterwards. */
  private async everything(set: (v: number) => void): Promise<void> {
    const t0 = performance.now(), roomy = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) >= 8, w = ROSTER[this.two()[0]].weightClass, all = CLASS_ORDER.flatMap((c) => fightersIn(c)).sort((a, b) => Number(ROSTER[b].weightClass === w) - Number(ROSTER[a].weightClass === w)), who = [...(roomy ? all : all.slice(0, 4)), ...this.own.filter((o) => !o.wrong).slice(0, roomy ? 8 : 2).map((o) => o.index)];
    let files = 0, bodies = 0; const tell = (): void => set(0.5 * files + 0.5 * bodies); this.cage.hush = true;
    try { const got = fetchAll(who, (v) => { files = Math.max(files, v); tell(); }).then(() => { files = 1; tell(); }); const made = this.cage.stock(who, (v) => { bodies = v; tell(); }); await Promise.all([got, made]); } catch (e) { console.warn('loading', e); } finally { this.cage.hush = false; }
    set(1); this.report.add('everything ready', { ms: performance.now() - t0, fighters: who.length }); setTimeout(fetchRest, 4000);
  }

  // ------------------------------------------------------------------------------------ plumbing
  /** `held`: this screen draws the cage itself. */
  private show(s: Screen, held = false, bench = false): void {
    this.trip++; if (performance.now() - this.saidAt > 1200) this.toast.hidden = true; // it was about the last screen
    this.pauseEl = null; this.sub = null; this.letters = null; this.input.capture = null; this.input.setFighting(false); this.input.seats = null; this.wait(false); this.awake(false);
    const old = this.screen; old?.dispose?.(); if (!bench) this.cage.unpark();
    if (held) this.cage.held = true; else if (s.shot) { this.cage.shot(s.shot); this.cage.release(); } this.screen = s;
    // The old one fades where it is, on the mat or beside it, while the camera is already leaving.
    if (old && old.el !== s.el) { const e = old.el; for (const x of this.layer.querySelectorAll('.going')) x.remove(); e.inert = true; e.setAttribute('aria-hidden', 'true'); e.classList.add('going'); setTimeout(() => e.remove(), document.documentElement.classList.contains('calm') ? 0 : 260); }
    this.layer.append(s.el); this.cage.flat = [...this.layer.querySelectorAll<HTMLElement>('.floor')]; this.cage.shot(s.shot ?? this.cage.now);
    if (s.enter) s.enter();
    if (!s.el.contains(document.activeElement)) focusFirst(s.el);
    this.resize();
  }
  /** Pixels per CSS pixel for 3D. */
  private dpr(): number { return Math.min(devicePixelRatio || 1, 2) * this.debug.res; }
  private resize(): void { this.cage.resize(innerWidth, innerHeight); this.screen?.resize?.(innerWidth, innerHeight, this.dpr()); }
  /** The picture to draw: what the player chose, or what this card has been seen to manage. */
  private quality(): Quality { return this.debug.gfx ?? (this.settings.picture === 'auto' ? this.graphics.start() : this.settings.picture); }
  /** Something went wrong at this level. The next picture is a lighter one, whatever was chosen. Null: there is none. */
  private demote(q: Quality): Quality | null { if (this.found) { this.found = false; return q; } const next = this.graphics.failed(q); if (this.settings.picture !== 'auto') this.change({ picture: 'auto' }, true); return next; }
  private applyMotion(): void { document.documentElement.classList.toggle('calm', reducedMotion(this.settings)); }
  private applyVolume(): void { this.audio?.setVolume('master', document.hidden ? 0 : this.settings.master); this.audio?.setVolume('crowd', this.settings.crowd); }
  private change(p: Partial<Settings>, quietly = false): void {
    this.settings = { ...this.settings, ...p }; saveSettings(this.settings);
    this.applyMotion(); this.applyVolume();
    if (p.blood) this.cage.stage?.renderer.setBlood?.(bloodAmount(this.settings));
    // Chosen by hand, which also means: forget what went wrong before.
    if (p.picture && !quietly) { this.graphics.forget(); const st = this.cage.stage; if (p.picture !== 'auto' && st) { if (!this.cage.held && (p.picture === 'lite') !== (st.renderer.quality === 'lite')) { this.cage.drop(); void this.cage.open(); } else st.renderer.setQuality(p.picture); } else if (!st && !this.cage.held) void this.cage.open(); }
  }
  private saidAt = 0;
  private say(text: string): void { this.saidAt = performance.now(); this.toast.textContent = text; this.toast.hidden = false; clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => { this.toast.hidden = true; }, 6000); }

  private letters: Osk | null = null;
  /** A page opened from the pause menu. */
  private sub: Screen | null = null;
  /** The part of the page that is longer than its window. */
  private scroller(): Element | null { const p = this.pauseEl ?? this.screen?.el; return p ? [...p.querySelectorAll('.body, .panel'), p].find((e) => e.scrollHeight > e.clientHeight + 4 && getComputedStyle(e).overflowY !== 'hidden') ?? null : null; }
  private nav(n: NavIntent, repeat: boolean, from: Source): boolean {
    const page = this.pauseEl ?? this.screen?.el;
    if (!page) return false;
    if (this.letters && !this.letters.el.isConnected) this.letters = null;
    if (this.letters && this.input.device === 'gamepad') return this.letters.nav(n, repeat);
    if (n === 'erase') return false;
    if (!this.pauseEl && !this.input.fighting && this.screen?.before?.(n, repeat, from)) return true;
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
    if (root === page && (this.pauseEl ? this.sub?.el === page ? this.sub : null : this.screen)?.nav?.(n, repeat)) return true;
    if (n === 'confirm') {
      const e = document.activeElement;
      if (repeat || !(e instanceof HTMLElement) || !root.contains(e)) return false;
      // Text fields handle their own Enter key.
      if (e instanceof HTMLInputElement && e.matches('input:not([type=range]):not([readonly])') && this.input.device === 'gamepad') { this.audio?.ui('confirm'); this.letters = osk(e, page, (x) => this.audio?.ui(x), () => { this.letters = null; }); return true; }
      if (e.matches('input:not([type=range])')) return false;
      this.audio?.ui('confirm'); e.click(); return true;
    }
    if (n === 'tabPrev' || n === 'tabNext') return false;
    if (adjust(n, repeat)) return true;
    // Reading further down with the cursor still at the top: up means back up the page before it means the next button.
    const long = this.scroller(), step = innerHeight * 0.25; if (n === 'up' && long && long.scrollTop > 0 && (document.activeElement?.getBoundingClientRect().bottom ?? 0) < long.getBoundingClientRect().top + 4) { long.scrollBy({ top: -step }); return true; }
    if (moveFocus(root, n)) { if (!repeat) this.audio?.ui('move'); return true; }
    // Nothing further that way: long pages scroll instead.
    if (n === 'up' || n === 'down') { (long ?? root).scrollBy({ top: (n === 'down' ? 1 : -1) * step }); return true; }
    return false;
  }

  // ------------------------------------------------------------------------------------ menus
  /** The fighters saved here. What they are made of is only fetched when there are any, or somebody wants to make one. */
  private stable: Stable | null = null;
  private async mine(): Promise<Stable> { if (!this.stable) { const { Stable: S } = await import('./stable'); let box: Storage | null = null; try { box = localStorage; } catch { /* private mode */ } this.stable ??= new S(box); } return this.stable; }
  /** Whom he last asked the room for. */
  private tried: Own | undefined;
  private get own(): readonly Own[] { return this.stable?.list ?? []; }
  /** Whom he fought with last, if that man is still around and allowed. */
  private get me(): number { const i = this.cpu.fighter, o = this.stable?.at(i); return ROSTER[i] && (!o || !o.wrong) ? i : -1; }
  /** Straight to making somebody, if there is nobody yet. */
  private async create(): Promise<void> { const trip = this.trip, st = await this.mine(); if (trip !== this.trip) return; if (st.list.length) { void this.workshop(); return; } const { spendFor } = await import('../shared/customBuild'), s = freshSpec(); if (trip === this.trip) void this.make({ ...s, ...spendFor(s) }, -1); }
  private async workshop(notice = ''): Promise<void> {
    const trip = this.trip, [{ stableScreen }, st] = await Promise.all([import('../ui/screens/stable'), this.mine()]); if (trip !== this.trip) return; if (st.saved) st.read(); /* else the only copy is the one in here */
    this.two(); this.show(stableScreen(st, { units: this.settings.units, edit: (s, n) => void this.make(s, n), fight: (o) => { this.remember({ fighter: o.index }); this.cpuSetup(); }, look: (o) => { this.cage.put(0, o.index); }, back: () => this.title() }, notice)); if (st.list[0]) this.cage.put(0, st.list[0].index);
  }
  private async make(s: CustomSpec, n: number): Promise<void> {
    this.wait(true); const trip = this.trip, [{ creatorScreen }, st] = await Promise.all([import('../ui/screens/creator'), this.mine()]); if (trip !== this.trip) return;
    this.show(creatorScreen(s, n < 0, { studio: () => this.cage.bench(), gap: this.debug.drawGap, back: () => void this.workshop(), save: (x) => { const o = st.save(x, n); if (!o) { this.say('Too many fighters. Delete one first.'); return false; } n = o.n; this.remember({ fighter: o.index }); this.say(st.saved ? 'Saved' : 'This browser does not save. Copy his code in My fighters.'); return true; }, fight: () => this.cpuSetup() }), false, true);
  }
  /** Who stands in the cage: his last fighter, or somebody, and somebody else from the same division. */
  private rival = -1;
  private two(): [number, number] {
    const a = this.me >= 0 ? this.me : pickOne(fightersIn(WeightClass.Lightweight)), w = ROSTER[a].weightClass; if (this.me < 0) this.cpu = { ...this.cpu, fighter: a }; if (this.rival < 0 || this.rival === a || !ROSTER[this.rival] || ROSTER[this.rival].weightClass !== w) this.rival = this.other(a);
    this.cage.put(0, a); this.cage.put(1, this.rival); return [a, this.rival];
  }
  private other(a: number): number { return pickOne(fightersIn(ROSTER[a].weightClass).filter((i) => i !== a)); }
  private title(notice?: string): void {
    this.closeRoom(); this.two();
    this.show(titleScreen({
      online: () => this.friend(), cpu: () => this.cpuSetup(), local: () => void this.localSetup(), make: () => void this.create(), lessons: () => void this.lessons(), practice: () => void this.gym(), controls: () => this.show(controlsScreen(this.input, () => this.title())),
      settings: () => this.show(settingsScreen(this.settings, (p) => this.change(p), () => this.title(), () => this.report.copy(), this.memory)), credits: () => this.show(creditsScreen(() => this.title())),
    }, notice));
  }
  private cpuSetup(): void {
    const c = (): Setting[] => [{ label: 'Difficulty', options: LEVELS.map((l, i) => [i, l] as const), value: this.cpu.level, wide: 180, change: (v) => set({ level: v as Pairing['level'] }) }, ...this.clock(this.cpu, set)], set = (p: Partial<Pairing>): void => { this.remember(p); again(); };
    const again = this.pickBoth(() => this.title(), 'CPU', 'Fight', (f) => void this.cpuFight(f, newSeed()), c);
  }
  /** Two people, one screen. What they play with and the rules, for as long as the page is open. */
  private readonly pair = { seats: [null, null] as [Source | null, Source | null], rules: { rounds: 3 as 1 | 3 | 5, roundSeconds: 180, striking: false }, picks: null as [number, number] | null, score: [0, 0] };
  /** First each takes a controller or a side of the keyboard, then each chooses his man with it. `again`: they have done the first already. */
  private async localSetup(again = false): Promise<void> {
    try { if (localStorage.getItem('headkicked.fighters')) await this.mine(); } catch { /* private mode */ }
    const p = this.pair, picks: [number, number] = p.picks?.every((i) => ROSTER[i]) ? [...p.picks] : [...this.two()], ready: [boolean, boolean] = [false, false]; let picking = again && p.seats.every(Boolean), begun = false;
    const touch = matchMedia('(hover: none) and (pointer: coarse)').matches, yes = (index = -1): HTMLElement => glyph(`${menuButtons(index < 0 ? undefined : this.input.brandAt(index)).yes}${index < 0 ? '' : `@${this.input.brandAt(index)}`}`), key = (t: string): HTMLElement => h('kbd', {}, t);
    const keyed = (side: 'left' | 'right'): boolean => p.seats.some((x) => x?.kind === 'keys' && x.side === side), sides = (): boolean => keyed('left') && keyed('right');
    const card = (i: 0 | 1): HTMLElement => { const x = p.seats[i]; return x ? h('div', { class: 'with on' }, x.kind === 'pad' ? 'Controller' : sides() ? (x.side === 'left' ? 'Left side of the keyboard' : 'Right side of the keyboard') : 'Keyboard') : h('div', { class: 'with' }, 'Press', h('span', {}, yes(), !touch && !keyed('left') && key('Space'), !touch && !keyed('right') && key('Enter'))); };
    const press = (i: 0 | 1) => (): HTMLElement => { const x = p.seats[i]; return x?.kind === 'pad' ? yes(x.index) : key(x?.kind === 'keys' && x.side === 'right' ? 'Enter' : 'Space'); };
    const set = (c: Partial<typeof p.rules>): void => { Object.assign(p.rules, c); draw(); };
    const model = (): SelectModel => ({ weightClass: ROSTER[picks[0]].weightClass, weights: picking && !ready[0] && !ready[1], own: this.own, sides: picking ? [0, 1].map((i) => ({ who: `Player ${i + 1}`, pick: picks[i], mine: true, ready: ready[i], press: press(i as 0 | 1) })) as SelectModel['sides'] : [null, null],
      join: picking ? undefined : { key: JSON.stringify([p.seats, this.input.version]), card }, settings: picking ? [] : this.clock(p.rules, set), go: picking ? { text: 'Fight', colour: 'red' } : p.seats.every(Boolean) ? { text: 'Continue', colour: 'ink' } : null });
    const draw = (): void => { this.cage.put(0, picks[0]); this.cage.put(1, picks[1]); s.update(model()); s.el.classList.toggle('pairing', picking); };
    const begin = (): void => { if (begun) return; begun = true; p.picks = [...picks]; void this.localFight([...picks]); }, next = (): void => { picking = true; ready[0] = ready[1] = false; draw(); }, undo = (): void => { picking = false; draw(); };
    const weight = (w: WeightClass): void => { const l = fightersIn(w); picks[0] = l[0]; picks[1] = l[1] ?? l[0]; draw(); };
    const choose = (i: 0 | 1, d: number): void => { picks[i] = d; if (ROSTER[picks[1 - i]].weightClass !== ROSTER[d].weightClass) picks[1 - i] = this.other(d); draw(); };
    const s = Object.assign(selectScreen(model(), { weight, choose, go: () => (picking ? begin() : next()), back: () => (picking ? undo() : this.title()) }), {
      frame: () => { p.seats.forEach((x, i) => { if (x?.kind === 'pad' && !this.input.hasPad(x.index)) { p.seats[i] = null; if (picking) undo(); else draw(); } }); },
      before: (n: NavIntent, repeat: boolean, from: Source): boolean => {
        let i = p.seats.findIndex((x) => sameSource(x, from)); if (picking && i < 0 && from.kind === 'keys') i = p.seats.findIndex((x) => x?.kind === 'keys'); // alone at the keyboard he has all of it
        if (!picking) {
          if (n === 'confirm' && i < 0) { const free = p.seats.indexOf(null); if (free < 0) return false; if (!repeat) { this.audio?.ui('confirm'); p.seats[free] = from; const [a, b] = p.seats; if (a?.kind === 'keys' && b?.kind === 'keys' && a.side === 'right') p.seats = [b, a]; draw(); } return true; }
          if (n === 'back' && i >= 0) { if (!repeat) { this.audio?.ui('back'); p.seats[i] = null; draw(); } return true; }
          if (n === 'pause' && p.seats.every(Boolean)) { next(); return true; } return false;
        }
        if (n === 'back' && !repeat) { this.audio?.ui('back'); if (i >= 0 && ready[i]) { ready[i] = false; draw(); } else undo(); return true; }
        if (i < 0 || begun) return true; const who = i as 0 | 1, w = ROSTER[picks[0]].weightClass;
        if (n === 'confirm' && !repeat) { this.audio?.ui('confirm'); ready[who] = !ready[who]; draw(); if (ready[0] && ready[1]) begin(); }
        else if ((n === 'up' || n === 'down') && !ready[who]) { const all = [...fightersIn(w), ...this.own.filter((o) => !o.wrong && o.def.weightClass === w).map((o) => o.index)], at = all.indexOf(picks[who]); this.audio?.ui('move'); choose(who, all[(at + (n === 'down' ? 1 : -1) + all.length) % all.length]); }
        else if ((n === 'tabPrev' || n === 'tabNext') && !repeat && !ready[0] && !ready[1]) { this.audio?.ui('move'); weight(CLASS_ORDER[(CLASS_ORDER.indexOf(w) + (n === 'tabNext' ? 1 : -1) + CLASS_ORDER.length) % CLASS_ORDER.length]); }
        return true;
      },
    });
    this.show(s); draw();
  }
  private async localFight(f: [number, number]): Promise<void> {
    const p = this.pair, [a, b] = p.seats; if (!a || !b) { void this.localSetup(); return; } const players = this.input.seat(a, b); this.input.seats = null; // they sit down when the fight is there
    const config: MatchConfig = { seed: newSeed(), weightClass: ROSTER[f[0]].weightClass, fighters: f, ...p.rules, intro: true };
    await this.fight(f, () => new LocalSession(config, { opponent: () => players[1].sample() }), {
      tags: ['Player 1', 'Player 2'], players, quit: () => this.title(),
      onOver: (final) => {
        players.forEach((x, i) => { p.seats[i] = x.source; }); if (final.winner >= 0) p.score[final.winner]++;
        const m: ResultsModel = { rematch: 'Rematch', status: '', score: `Player 1  ${p.score[0]}–${p.score[1]}  Player 2` };
        this.show(this.after(resultsScreen(final, { rematch: () => void this.localFight(f), select: () => void this.localSetup(true), leave: () => this.title() }, m, 'Main menu', this.stills), final, 0), true);
      },
    });
  }
  /** Phones and laptops dim a screen nobody touches, and a controller is not a touch. */
  private lock: { release(): Promise<void> } | null = null; private waking = false;
  private awake(on: boolean): void {
    this.waking = on; const w = (navigator as unknown as { wakeLock?: { request(k: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock; if (!on) { void this.lock?.release().catch(() => {}); this.lock = null; return; }
    if (w && !document.hidden) w.request('screen').then((l) => { if (this.waking && !this.lock) this.lock = l; else void l.release(); }, () => {});
  }
  private clock(c: Pick<Pairing, 'rounds' | 'roundSeconds' | 'striking'>, set: (p: Partial<Pick<Pairing, 'rounds' | 'roundSeconds' | 'striking'>>) => void): Setting[] {
    return [{ label: 'Rules', options: [[0, 'MMA'], [1, 'Striking only']], value: c.striking ? 1 : 0, wide: 0, change: (v) => set({ striking: v === 1 }) }, { label: 'Rounds', options: [[1, '1'], [3, '3'], [5, '5']], value: c.rounds, wide: 110, change: (v) => set({ rounds: v as 1 | 3 | 5 }) }, { label: 'Round length', options: [[120, '2 min'], [180, '3 min'], [300, '5 min']], value: c.roundSeconds, wide: 160, change: (v) => set({ roundSeconds: v }) }];
  }
  private remember(p: Partial<Pairing>): void { this.cpu = { ...this.cpu, ...p }; try { localStorage.setItem(LAST_CPU, JSON.stringify(this.cpu)); } catch { /* private mode */ } }

  /** Both fighters on one screen. Somebody is already standing in each corner, so there is nothing that has to be chosen. */
  private pickBoth(back: () => void, other: string, go: string, done: (f: [number, number]) => void, settings: () => Setting[] = () => []): () => void {
    const picks = this.two(), model = (): SelectModel => ({ weightClass: ROSTER[picks[0]].weightClass, weights: true, follows: true, sides: [{ who: 'You', pick: picks[0], mine: true }, { who: other, pick: picks[1], mine: true }], own: this.own, settings: settings(), go: { text: go, colour: 'red' } });
    const draw = (): void => { this.cage.put(0, picks[0]); this.cage.put(1, picks[1]); s.update(model()); }, s = selectScreen(model(), {
      weight: (w) => { picks[0] = fightersIn(w)[0]; picks[1] = this.rival = this.other(picks[0]); this.remember({ fighter: picks[0] }); draw(); }, choose: (slot, i) => { picks[slot] = i; if (ROSTER[picks[1 - slot]].weightClass !== ROSTER[i].weightClass) picks[1 - slot] = this.other(i); this.rival = picks[1]; this.remember({ fighter: picks[0] }); draw(); },
      go: () => done([picks[0], picks[1]]), back, make: () => void this.workshop(),
    }); this.show(s); return draw;
  }

  // ------------------------------------------------------------------------------------ fights
  /** Whatever is on the screen lets go of the mat, the two go on moving, and as soon as everything is there the camera takes off into the fight. */
  private async fight(f: [number, number], make: () => MatchSession, x: FightExtras): Promise<void> {
    const again = (): void => { this.show({ el: h('main', { class: 'screen' }), shot: 'face' }); void this.fight(f, make, x); }, quit = (): void => x.quit();
    // A picture lost on the results screen, where nothing is watching it, is no good for the rematch.
    if (this.cage.stage?.canvas.getContext('webgl2')?.isContextLost()) this.cage.drop();
    if (!this.graphics.read(true).ok) { this.noGraphics(again, quit); return; }
    if (!this.screen) this.show({ el: h('main', { class: 'screen' }), shot: 'face' });
    const here = this.screen!; here.el.classList.add('locked'); here.el.inert = true; (document.activeElement as HTMLElement | null)?.blur(); this.cage.put(0, f[0]); this.cage.put(1, f[1]); if (!this.cage.held) this.cage.shot('face');
    const trip = this.trip, slow = window.setTimeout(() => { if (trip === this.trip) this.wait(true); }, 140), got = await this.cage.ready(); clearTimeout(slow); if (trip !== this.trip) return;
    if (got === 'ok') { this.runFight(make(), x); return; } this.wait(false);
    if (got === 'files' && this.graphics.read(true).ok) this.show(failScreen('The fight did not load', '', ['Try again', again], ['Back', quit])); else this.noGraphics(again, quit);
  }
  private noGraphics(go: () => void, back: () => void): void { this.show(graphicsScreen(this.graphics.read(), () => this.graphics.read(true), go, back, () => this.report.copy())); }
  /** A canvas with both fighters loaded, or null when nobody wants it any more. Leaves nothing behind when it fails. `later`: the corner teams can wait. */
  private async build(f: [number, number], host: HTMLElement, stale: () => boolean, q: Quality, later: boolean, who: readonly number[] = [], tell: (p: number) => void = () => {}): Promise<Stage | null> {
    const canvas = h('canvas', { 'aria-label': 'The fight' }); let renderer: MatchRenderer | null = null;
    // The renderer measures its canvas, so it has to be in the page from the start.
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;visibility:hidden'; host.prepend(canvas);
    let gone: (e: Error) => void = () => {}; const lost = new Promise<never>((_, no) => { gone = no; }), onLost = (e: Event): void => { e.preventDefault(); gone(new PictureLost('the graphics driver stopped the picture')); };
    canvas.addEventListener('webglcontextlost', onLost); lost.catch(() => {});
    this.graphics.trying(q); const t0 = performance.now(); this.report.add('loading', { level: q, fighters: f.join('-') });
    try {
      renderer = await makeRenderer(canvas, { quality: q, reducedMotion: reducedMotion(this.settings), blood: bloodAmount(this.settings), climb: this.settings.picture === 'auto' && !this.debug.gfx ? this.graphics.climb : null, careful: this.graphics.unproven, skip: this.graphics.skip, fell: this.fell, note: this.report.add });
      if (!stale()) { renderer.resize(innerWidth, innerHeight, this.dpr()); await Promise.race([lost, renderer.load(f, tell, later, who)]); }
      canvas.removeEventListener('webglcontextlost', onLost);
      if (stale()) { this.graphics.safe(); renderer.dispose(); canvas.remove(); return null; }
      this.report.add('loaded', { level: renderer.quality, ms: performance.now() - t0, canvas: `${canvas.width}x${canvas.height}` });
      canvas.style.cssText = ''; return { canvas, renderer };
    } catch (e) { canvas.removeEventListener('webglcontextlost', onLost); const died = canvas.getContext('webgl2')?.isContextLost() ?? false; this.report.add('loading failed', { why: String(e), lost: died }); this.graphics.safe(); try { renderer?.dispose(); } catch { /* it had nothing left to give back */ } canvas.remove(); throw died && !(e instanceof PictureLost) ? new PictureLost(String(e)) : e; }
  }
  private runFight(session: MatchSession, x: FightExtras): void {
    const el = h('main', { class: 'fight' }), cage = this.cage; if (cage.held) cage.fade(420);
    if (this.debug.probe && session instanceof LocalSession) Object.assign(window, { headkicked: session });
    if (this.debug.probe) Object.assign(window, { headkickedStage: () => cage.stage?.renderer });
    const hud = new Hud(session, { input: x.players?.[0] ?? this.input, second: x.players?.[1], units: this.settings.units, hints: () => x.hints ?? this.settings.hints, moves: availableMoves, tags: x.tags, online: session.status.online, practice: x.practice, advice: x.advice, photograph: (...a) => cage.stage?.renderer.portrait?.(...a) });
    el.append(hud.el);
    const extra = x.overlay?.(el);
    const run = new FightRunner(session, cage.stage!.renderer, x.players?.[0] ?? this.input, x.players?.[1] ?? null, () => this.audio, {
      onFrame: (s, events, dt) => { hud.update(s, events, dt); hud.replay(run.renderer?.replaying ?? false); extra?.frame?.(s, events, dt); },
      onWait: (on) => { el.classList.toggle('early', on); this.wait(on); },
      onOver: (final) => { if (!x.practice) try { localStorage.setItem(FOUGHT, '1'); } catch { /* Private mode. */ } if (this.screen === screen) x.onOver(final); },
    });
    run.drawGap = this.debug.drawGap;
    // The graphics driver can take the picture away at any moment: a driver update, a laptop switching cards, too many
    // tabs. The fight is not in the picture, so it goes on (or waits, against the CPU) while a new one is built.
    const lost = h('section', { class: 'linkdown', role: 'alert', hidden: true }); el.append(lost); let gone = false, off = (): void => {};
    const note = (head: string, text: string, ...more: HTMLElement[]): void => { lost.hidden = false; lost.replaceChildren(h('h2', {}, head), h('p', {}, text), ...more); };
    const watch = (): void => { const c = cage.stage!.canvas, f = (e: Event): void => { e.preventDefault(); const s = session.view().curr; this.report.add('PICTURE LOST', { level: cage.stage?.renderer.quality, after: (performance.now() - shownAt) / 1000, pictures, slowest: slowest * 1000, last: lastDt * 1000, other: canary.state(), passed: cage.stage?.renderer.trail || '-', said: (e as WebGLContextEvent).statusMessage || '-', phase: s.phase, hidden: document.hidden });
      void rebuild(); }; c.addEventListener('webglcontextlost', f); off = () => c.removeEventListener('webglcontextlost', f); };
    let shownAt = performance.now(), pictures = 0, slowest = 0, lastDt = 0, canary = new Canary();
    const copyReport = (): HTMLElement => { const b = button('Copy report', () => { void this.report.copy().then((ok) => { b.textContent = ok ? 'Copied' : 'Could not copy'; }); }); return b; };
    const rebuild = async (): Promise<void> => {
      if (gone) return; const local = session instanceof LocalSession && !session.paused ? session : null, stale = (): boolean => gone;
      off(); run.renderer = null; if (local) local.paused = true; note('One moment', 'Your graphics driver stopped the picture. Bringing back a lighter one.', copyReport()); this.demote(cage.stage?.renderer.quality ?? this.quality()); cage.drop();
      // A browser can hold 3D back for a minute or two after a driver has gone down, so keep asking.
      for (let n = 0; n < 40; n++) {
        await new Promise((ok) => setTimeout(ok, n ? 4000 : 500)); if (gone) return;
        if (n === 3) note('Still waiting for the picture', `The browser can hold 3D graphics back for a minute or two after that. ${session.status.online ? 'Reloading the page is sometimes quicker: the fight goes on and you walk straight back into it.' : 'If it stays like this, close the browser completely and open it again.'}`, copyReport()); // no button: the fight owns the keyboard, and F5 always works
        const card = this.graphics.read(true); this.report.add('asked for a new picture', { ok: card.ok, says: card.ok ? '-' : card.name }); if (!card.ok) continue;
        const q = this.quality();
        try { const s = await this.build(session.config.fighters, cage.el, stale, q, false); if (!s) return; cage.take(s); run.renderer = s.renderer; canary.dispose(); canary = new Canary(); shownAt = performance.now(); pictures = 0; slowest = 0; prove(); this.say('The picture is back, one level lighter. Settings has a graphics report you can copy.'); watch(); this.resize(); lost.hidden = true; if (local) local.paused = false; return; } catch (e) { console.warn('no picture yet', e); if (e instanceof PictureLost || (e as Error).name === 'TooSlow' || (e as Error).name === 'Fell') this.demote(q); }
      }
      note('The picture will not come back', 'Close the browser completely, open it again, and come back.', copyReport());
    };
    let proof = 0; const prove = (): void => { clearTimeout(proof); proof = window.setTimeout(() => { if (!gone && cage.stage) { this.graphics.safe(cage.stage.renderer.quality); this.report.add('held up', { level: cage.stage.renderer.quality, pictures, seconds: PROVEN_MS / 1000, slowest: slowest * 1000 }); } }, PROVEN_MS); }; prove();
    watch();
    const pause = (): void => {
      if (this.pauseEl) return;
      if (session instanceof LocalSession) session.paused = true;
      this.input.setFighting(false);
      const resume = (): void => { this.pauseEl?.remove(); this.pauseEl = null; if (session instanceof LocalSession) session.paused = false; this.input.setFighting(true); };
      const inner = (title: string, kids: HTMLElement[]): void => { box.replaceChildren(h('h1', {}, title), h('div', { class: 'stack' }, kids)); box.querySelector<HTMLElement>('button')?.focus(); };
      const box = h('div', { class: 'box' }), online = session.status.online;
      const sub = (make: (back: () => void) => Screen): void => {
        const s = make(() => { this.sub = null; s.dispose?.(); s.el.remove(); over.inert = false; this.pauseEl = over; menu(); });
        over.inert = true; el.append(s.el); this.pauseEl = s.el; this.sub = s; focusFirst(s.el);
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
      resize: (w, hh, d) => cage.stage?.renderer.resize(w, hh, d),
      // Walking away from a fight nobody else is in stops it. Online it would only hide what is happening.
      away: () => { if (session instanceof LocalSession && !this.debug.fight?.auto && !gone) pause(); },
      dispose: () => { gone = true; clearTimeout(proof); this.graphics.safe(); canary.dispose(); off(); extra?.dispose?.(); run.dispose(); },
    };
    this.show(screen, true); this.awake(true);
    this.input.seats = x.players ?? null; this.input.setFighting(true);
  }

  /** The record of one of his own. A fight that was called off counts for nobody. */
  private fought(i: number, final: MatchState, me: 0 | 1): void { const own = this.stable?.byCode(ROSTER[i]?.code) ?? this.stable?.at(i); if (own && (final.winner >= 0 || final.finish === Finish.Draw)) this.stable!.fought(own, final.winner < 0 ? 0 : final.winner === me ? 1 : -1); }
  /** Pictures of both men after the fight. The cage goes on being drawn beside the results, and each is taken with one of its next frames. */
  private readonly stills: Photograph = (who, kind, into, done) => { this.cage.stage?.renderer.portrait?.(who, kind, into, done); };
  /** The results lie beside what is left of the fight. */
  private after(s: ResultsScreen, final: MatchState, me: 0 | 1): Screen { let owed = 0, drawn = -1e9; const f = s.frame; s.frame = (now, dt) => { owed += dt; if (now - drawn >= this.debug.drawGap) { this.cage.stage?.renderer.linger(final, owed, me); owed = 0; drawn = performance.now(); } f?.(now, dt); }; return s; }
  private async cpuFight(f: [number, number], seed: number, o: { auto?: boolean; intro?: boolean; speed?: number; /** False: a stranger, so that a fight can be repeated exactly. */ known?: boolean } = {}): Promise<void> {
    const known = !o.auto && o.known !== false; let other: Cpu | null = null, since = this.forgets;
    const config: MatchConfig = { seed, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: this.cpu.rounds, roundSeconds: this.cpu.roundSeconds, intro: o.intro ?? true, striking: this.cpu.striking };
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
        this.show(this.after(resultsScreen(final, { rematch: () => void this.cpuFight(f, newSeed(), o), select: () => this.cpuSetup(), leave: () => this.title() }, m, 'Main menu', this.stills), final, 0), true);
      },
    });
  }
  private async gym(): Promise<void> { const { openGym } = await import('./practice'); openGym(this.practiceHost()); }
  private async lessons(): Promise<void> { const { openLessons } = await import('./practice'); openLessons(this.practiceHost()); }
  private practiceHost(): PracticeHost {
    return {
      input: this.input, title: () => this.title(), show: (s) => { this.two(); this.show(s); },
      pick: (back, done) => { this.pickBoth(back, 'Partner', 'Start', done); },
      fight: (f, make, overlay, hints) => this.fight(f, make, { quit: () => this.title(), onOver: () => this.title(), overlay, practice: true, hints }),
    };
  }

  /** Development and tests: straight into a local fight. See debug.ts. */
  private debugFight(d: LocalFight): void { this.cpu = { fighter: d.fighters[0], level: d.level, rounds: d.rounds, roundSeconds: d.roundSeconds, striking: d.striking }; void this.cpuFight(d.fighters, d.seed, { ...d, known: false }); }

  // ------------------------------------------------------------------------------------ online
  private get peer(): boolean { return SITE || this.debug.p2p; }
  private lobbyText(e: LobbyError): string { return (this.peer ? PEER_TEXT[e] : undefined) ?? LOBBY_TEXT[e]; }
  /** Without 3D there is no fight, and a friend should not be called in to find that out. */
  private ready(go: () => void): boolean { if (this.graphics.read(true).ok) return true; this.noGraphics(go, () => this.title()); return false; }
  /** One click: a room, with its code beside the man who is waiting in it. */
  private friend(): void {
    this.closeRoom(); if (!this.ready(() => this.friend())) return;
    const s = this.lobbyScreen(); this.online = { kind: 'select', s }; this.meet(null); this.show(s); this.wait(true);
    const fail = (t: string, retry?: () => void, code?: () => void, label?: string): void => { const w = waitScreen('', () => this.title()); this.show(w); w.error(t, retry, code, label); };
    void this.connect({ busy: () => {}, error: fail }, (l) => l.create(this.settings.name || 'Blue corner'), () => this.friend());
  }
  private enterCode(code = ''): void { this.closeRoom(); this.two(); this.show(codeScreen(code, (c) => this.openRoom(c), () => this.title())); }
  /** Following an invite link, a typed code, or a reload. Nothing to fill in. */
  private openRoom(code: string): void {
    this.closeRoom(); this.setUrl(code); if (!this.ready(() => this.openRoom(code))) return;
    this.two(); const s = waitScreen(`Joining ${code}`, () => this.title()); this.show(s); this.wait(true);
    void this.connect(s, (l) => l.join(code, this.settings.name || 'Red corner'), () => this.openRoom(code));
  }
  /** The room is gone. Says why, with a way back in. */
  private outside(text: string, code: string): void { this.closeRoom(); const s = waitScreen('', () => this.title()); this.show(s); s.error(text, () => (code ? this.openRoom(code) : this.friend()), () => this.enterCode(), code ? undefined : 'Open a new room'); }
  /** Times in a row that this page was newer than the one it wanted to join. */
  private knocks = 0;
  private async connect(s: Pick<WaitScreen, 'busy' | 'error'>, how: (l: LobbyClient) => Promise<LobbyView>, retry: () => void): Promise<void> {
    const trip = this.trip;
    let lobby: LobbyClient | null = null;
    try {
      lobby = await makeLobby(this.peer, this.debug.probe);
      this.lobby = lobby;
      this.lobbyOff = [lobby.on('view', (v) => this.onView(v)), lobby.on('match', (m) => this.onMatch(m)), lobby.on('error', (e) => this.onLobbyError(e)), lobby.on('refused', (w) => this.say(whyNot(w, this.tried, this.view?.weightClass))),
        lobby.on('waking', () => { if (trip === this.trip) s.busy(this.peer ? 'Still looking' : 'Starting the server'); })];
      const v = await how(lobby);
      if (trip !== this.trip && this.lobby !== lobby) { lobby.leave(); return; }
      this.knocks = 0; this.onView(v);
      // Tests ask for very short rounds. The server refuses unless it was started for development.
      if (this.debug.ask && v.you === 0) lobby.configure(this.debug.ask);
    } catch (e) {
      if (this.lobby === lobby) { this.lobbyOff.forEach((f) => f()); this.lobbyOff = []; this.lobby = null; lobby?.leave(); /* or the next try finds the meeting place still taken by this one */ }
      if (trip !== this.trip) return; this.wait(false);
      const code = (e as { code?: LobbyError }).code;
      if (!code) console.error(e);
      if (code === 'version-mismatch' && this.peer && await this.outdated() === false) {
        if (trip !== this.trip) return;
        // His page has been told as well and fetches the new version by itself, if it is new enough to know how. Give it the time before asking anybody to do anything.
        if (this.knocks++ < 6) { s.busy('Your friend’s game is updating'); setTimeout(() => { if (trip === this.trip) retry(); }, 3500); } else { this.knocks = 0; s.error(FRIEND_OLD, retry, () => this.enterCode()); }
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
    try { await fetch(location.href, { cache: 'reload' }); this.report.add('newer version found', { old: ME }); if (this.trip <= here + 1 && !this.cage.held && !this.lobby) this.renew(); } catch { /* no line: what we have is good enough */ }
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
    if (e === 'friend-version') { const trip = this.trip; void this.outdated().then((old) => { if (trip !== this.trip) return; if (old && this.view?.stage === 'waiting' && this.renew()) return; this.say(old ? HOST_OLD : this.lobbyText(e)); }); return; }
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
      case 'waiting': case 'select': {
        // Somebody is always standing there: on arrival, after the host changes the weight class, in a room that was opened again.
        if (v.players[v.you]?.fighter === -1) { const last = this.stable?.at(this.me), pro = this.me >= 0 && !last && ROSTER[this.me].weightClass === v.weightClass ? this.me : -1; if (last && last.def.weightClass === v.weightClass) this.lobby.pickCustom(last.code); else this.lobby.pickFighter(pro >= 0 ? pro : fightersIn(v.weightClass)[v.you]); }
        this.meet(v); /* a first picture waits the moment until everybody in the room has somebody: anyone else in it would have to be replaced at once */ if (v.players.every((p) => !p || p.fighter >= 0)) void this.cage.open(); if (cur?.kind === 'select') { this.wait(false); cur.s.update(this.selectModel(v)); return; }
        const s = this.lobbyScreen(); this.online = { kind: 'select', s }; this.show(s); return;
      }
      // Both have said that they are ready. The server asks once more, because it may be talking to older pages; there is nothing left to ask the player.
      case 'confirm': if (!v.players[v.you]?.ready) this.lobby.setReady(true); return;
      case 'fighting': return; // on('match') brings the session
      case 'results': if (cur?.kind === 'results') cur.s.update(this.resultsModel(v)); return;
    }
  }
  /** Whom a player has chosen, by the number he has here. */
  private pickOf(v: LobbyView, i: 0 | 1): number | null { const q = v.players[i], f = q?.fighter ?? -1, o = i === v.you ? this.stable?.byCode(q?.custom) : undefined; return o ? o.index : f >= 0 ? f : null; }
  /** Both stand on the mat as they are chosen, the friend's as soon as he has clicked. */
  private meet(v: LobbyView | null): void { if (!v) { this.cage.put(0, this.me >= 0 ? this.me : fightersIn(WeightClass.Lightweight)[0]); this.cage.put(1, null); return; } for (const i of [0, 1] as const) this.cage.put(i, v.players[i] ? this.pickOf(v, i) : null); }
  private copied = 0;
  private async copyLink(): Promise<void> {
    const url = this.view?.inviteUrl; if (!url) return; let ok = true;
    // Browsers allow it only on HTTPS and localhost, and only right after a click.
    try { await navigator.clipboard.writeText(url); } catch { const a = document.createElement('textarea'); a.value = url; a.style.cssText = 'position:fixed;left:-99rem'; document.body.append(a); a.select(); ok = document.execCommand('copy'); a.remove(); }
    if (!ok) { this.say(url); return; } this.copied = performance.now(); const show = (): void => { if (this.online?.kind === 'select' && this.view) this.online.s.update(this.selectModel(this.view)); }; show(); setTimeout(show, 2600);
  }
  private lobbyScreen(): SelectScreen {
    return selectScreen(this.selectModel(this.view), {
      weight: (weightClass) => this.lobby?.configure({ weightClass }), back: () => this.title(), code: (c) => this.openRoom(c), name: (n) => this.rename(n),
      choose: (_slot, i) => { if (!this.view || this.view.players[this.view.you]?.ready) return; const o = (this.tried = this.stable?.at(i)); if (o) this.lobby?.pickCustom(o.code); else this.lobby?.pickFighter(i); this.remember({ fighter: i }); },
      go: () => { const v = this.view; if (!v) return; if (!v.players[1 - v.you]) { void this.copyLink(); return; } const me = v.players[v.you]; if (me && me.fighter >= 0) this.lobby?.setReady(!me.ready); },
    });
  }
  private selectModel(v: LobbyView | null): SelectModel {
    const own = this.own, set = (p: Partial<Pick<Pairing, 'rounds' | 'roundSeconds' | 'striking'>>): void => this.lobby?.configure(p), name = this.settings.name;
    if (!v) { const me = this.me >= 0 ? this.me : fightersIn(WeightClass.Lightweight)[0]; return { weightClass: ROSTER[me].weightClass, weights: false, sides: [{ who: 'You', pick: me, mine: true }, null], own, settings: this.clock({ rounds: 3, roundSeconds: 300, striking: false }, set), fixed: true, go: { text: 'Copy invite link', colour: 'blue', off: true }, room: { code: '', url: '', busy: true }, name }; }
    const me = v.players[v.you], them = v.players[1 - v.you], ready = me?.ready ?? false, side = (i: 0 | 1): Side | null => (i === v.you ? { who: 'You', pick: this.pickOf(v, i), mine: true, ready } : them ? { who: this.called(v, i), pick: this.pickOf(v, i), mine: false, ready: them.ready } : null);
    return { weightClass: v.weightClass, weights: v.you === 0 && !ready, sides: [side(0), side(1)], own, settings: this.clock(v, set), fixed: v.you !== 0 || ready, room: { code: v.code, url: v.inviteUrl, busy: false }, name,
      go: !them ? { text: performance.now() - this.copied < 2500 && this.copied ? 'Copied' : 'Copy invite link', colour: 'blue' } : ready ? { text: 'Not ready', colour: 'ink' } : { text: 'Ready', colour: v.you ? 'red' : 'blue', off: !me || me.fighter < 0 } };
  }
  private called(v: LobbyView, i: 0 | 1): string { const n = this.names(v)[i]; return n === 'Blue corner' || n === 'Red corner' ? 'Friend' : n; }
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
        const s = resultsScreen(final, { rematch: () => this.lobby?.requestRematch(), select: () => this.lobby?.backToSelect(), leave: () => this.title() }, this.resultsModel(v), 'Leave room', this.stills);
        this.online = { kind: 'results', s }; this.show(this.after(s, final, session.localIndex), true);
        // The room may have moved on while the last seconds played out here.
        if (v.stage !== 'results' && v.stage !== 'fighting') this.onView(v);
      },
    });
  }
}
/** What practice needs from the shell. */
export interface PracticeHost {
  input: InputManager; title(): void; show(s: Screen): void;
  pick(back: () => void, done: (f: [number, number]) => void): void;
  fight(f: [number, number], make: () => MatchSession, overlay: NonNullable<FightExtras['overlay']>, hints?: HintLevel): Promise<void>;
}
