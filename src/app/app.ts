/** The shell: which screen is showing, who owns the GPU and the sound, and how a fight starts and ends. */
import { InputManager, learnKeyboardLayout, type NavIntent } from '../input';
import { ROSTER, fightersIn } from '../data/roster';
import { DEFAULT_ROUNDS } from '../shared/constants';
import { WeightClass } from '../shared/ids';
import type { LobbyClient, LobbyError, LobbyView } from '../shared/lobby';
import type { MatchRenderer } from '../shared/renderer';
import type { MatchSession } from '../shared/session';
import type { MatchState, SimEvent } from '../shared/state';
import { createCpu } from '../sim/ai';
import { availableMoves } from '../sim/grapple';
import type { MatchConfig } from '../sim';
import { h, button } from '../ui/dom';
import { adjust, focusFirst, moveFocus } from '../ui/focus';
import type { Photograph } from '../ui/condition';
import { Hud } from '../ui/hud';
import { PreviewHost } from '../ui/previewHost';
import { controlsScreen } from '../ui/screens/controls';
import { joinScreen, lobbyScreen, type JoinScreen, type LobbyScreen } from '../ui/screens/online';
import { resultsScreen, type ResultsModel, type ResultsScreen } from '../ui/screens/results';
import { selectScreen, type SelectModel, type SelectScreen } from '../ui/screens/select';
import { cpuScreen, loadingScreen, settingsScreen, touchScreen, type CpuSetup } from '../ui/screens/simple';
import { tapeScreen, type TapeScreen } from '../ui/screens/tape';
import { titleScreen } from '../ui/screens/title';
import { makeAudio, makeLobby, warmLobby, makeRenderer, type GameAudio } from './deps';
import { FightRunner } from './fight';
import { readDebug, roomInAddress, type LocalFight } from './debug';
import { LocalSession } from './localSession';
import type { Screen } from './screen';
import { bloodAmount, loadSettings, reducedMotion, saveSettings, type HintLevel, type Settings } from './settings';

const LOBBY_TEXT: Record<LobbyError, string> = {
  'room-not-found': 'That room does not exist any more. Check the code, or ask your friend for a new link.',
  'room-full': 'That room already has two people in it.',
  'server-unreachable': 'The game server did not answer. Check your connection and try again.',
  'version-mismatch': 'A newer version of the game is out. Reload the page to get it.',
  'kicked-idle': 'The room closed because nothing happened for a while.',
  'opponent-left': 'Your opponent left the room.',
  'server-full': 'Every room is taken right now. Try again in a few minutes.',
  replaced: 'You opened this room in another tab, so this one was closed.',
  'server-restarted': 'The game server was restarted, and the room is gone with it. Open a new one and send your friend the new link.',
};
const TIPS = [
  'Straight punches start faster than round ones. Lead with the jab and finish with the hook.',
  'A kick thrown at someone who has already stepped in is a takedown waiting to happen.',
  'Low kicks do nothing for the highlight reel and everything for round three.',
  'On your back, make space before you try to stand. Hold guard and push away first.',
  'A missed power shot costs more breath than two that land.',
  'In a submission, squeezing into a covered grip loosens it. Move first, then squeeze.',
];
const pickOne = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
const newSeed = (): number => (Math.random() * 0xffffffff) >>> 0;

interface FightExtras { tags?: [string, string]; onOver(final: MatchState): void; quit(): void; overlay?: (el: HTMLElement) => { frame?(s: MatchState, events: SimEvent[], dt: number): void; dispose?(): void; menu?: [string, () => void][]; settings?: () => HTMLElement }; practice?: boolean; /** Overrides the player's setting: a lesson shows its own keys. */ hints?: HintLevel }

const FOUGHT = 'cagework.fought.v1';
/** One drawn arena and the two men in it. */
interface Stage { canvas: HTMLCanvasElement; renderer: MatchRenderer; fighters: string }

export class App {
  private readonly input = new InputManager();
  private settings: Settings = loadSettings();
  private screen: Screen | null = null;
  private pauseEl: HTMLElement | null = null;
  private audio: GameAudio | null = null;
  private readonly layer = h('div');
  private readonly toast = h('p', { class: 'toast', role: 'alert', hidden: true });
  private toastTimer = 0;
  private readonly preview = new PreviewHost(() => this.settings.quality, () => this.dpr(), (e) => console.warn('fighter preview unavailable', e), () => this.debug.drawGap);
  private last = 0;
  /** Kept between a fight and its rematch, so running it back does not reload anything. */
  private stage: Stage | null = null;
  /** Bumped on every navigation. Async work checks it before touching the screen. */
  private trip = 0;

  private cpu: CpuSetup = { level: 1, rounds: DEFAULT_ROUNDS as 3, roundSeconds: 300 };
  private readonly debug = readDebug(location.search, location.hostname, ROSTER.length);

  // --- online
  private lobby: LobbyClient | null = null;
  private lobbyOff: (() => void)[] = [];
  private view: LobbyView | null = null;
  private online: { kind: 'lobby'; s: LobbyScreen } | { kind: 'select'; s: SelectScreen } | { kind: 'tape'; s: TapeScreen; key: string } | { kind: 'fight' } | { kind: 'results'; s: ResultsScreen } | null = null;
  private locked = false;

  constructor(private readonly root: HTMLElement) {}

  async start(): Promise<void> {
    this.root.append(this.layer, this.toast);
    this.applyMotion();
    void learnKeyboardLayout();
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
    warmLobby();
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
  private show(s: Screen, keepStage = false): void {
    this.trip++;
    this.pauseEl = null; this.input.capture = null; this.input.setFighting(false);
    this.screen?.dispose?.();
    if (!keepStage) this.dropStage();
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
  private applyMotion(): void { document.documentElement.classList.toggle('calm', reducedMotion(this.settings)); }
  private applyVolume(): void { this.audio?.setVolume('master', document.hidden ? 0 : this.settings.master); this.audio?.setVolume('crowd', this.settings.crowd); }
  private change(p: Partial<Settings>): void {
    this.settings = { ...this.settings, ...p }; saveSettings(this.settings);
    this.applyMotion(); this.applyVolume();
    if (p.blood) this.stage?.renderer.setBlood?.(bloodAmount(this.settings));
    if (p.quality) this.stage?.renderer.setQuality(p.quality);
  }
  private say(text: string): void { this.toast.textContent = text; this.toast.hidden = false; clearTimeout(this.toastTimer); this.toastTimer = window.setTimeout(() => { this.toast.hidden = true; }, 6000); }

  private nav(n: NavIntent, repeat: boolean): boolean {
    const root = this.pauseEl ?? this.screen?.el;
    if (!root) return false;
    if (n === 'pause' && !this.pauseEl) return this.screen?.nav?.(n, repeat) ?? false;
    if (n === 'pause' || n === 'back') {
      if (repeat) return true;
      const b = root.querySelector<HTMLElement>('[data-back]');
      if (!b) return false;
      this.audio?.ui('back'); b.click(); return true;
    }
    if (this.input.fighting) return false;
    if (!this.pauseEl && this.screen?.nav?.(n, repeat)) return true;
    if (n === 'confirm') {
      const e = document.activeElement;
      if (repeat || !(e instanceof HTMLElement) || !root.contains(e)) return false;
      // Text fields handle their own Enter key.
      if (e.matches('input:not([type=range])')) return false;
      this.audio?.ui('confirm'); e.click(); return true;
    }
    if (n === 'tabPrev' || n === 'tabNext') return false;
    if (adjust(n)) return true;
    if (moveFocus(root, n)) { if (!repeat) this.audio?.ui('move'); return true; }
    // Nothing further that way: long pages scroll instead.
    if (n === 'up' || n === 'down') { root.scrollBy({ top: (n === 'down' ? 1 : -1) * innerHeight * 0.25 }); return true; }
    return false;
  }

  // ------------------------------------------------------------------------------------ menus
  /** Who stands beside the plain screens: whoever was on the poster last. */
  private face = 0;
  private title(notice?: string): void {
    this.closeRoom();
    const pool = fightersIn(pickOne([WeightClass.Lightweight, WeightClass.Heavyweight])), a = pickOne(pool), b = pickOne(pool.filter((i) => i !== a)); this.face = a;
    this.show(titleScreen({
      friend: () => this.join(''), cpu: () => this.cpuSetup(), lessons: () => void this.lessons(), practice: () => void this.gym(),
      controls: () => this.show(controlsScreen(this.input, () => this.title())),
      settings: () => this.show(this.preview.beside(settingsScreen(this.settings, (p) => this.change(p), () => this.title()), this.face)),
    }, this.preview, [a, b], notice, this.newcomer()));
  }
  /** Has never finished a lesson or a fight here. */
  private newcomer(): boolean { try { return !localStorage.getItem('cagework.lessons.v1') && !localStorage.getItem(FOUGHT); } catch { return false; } }
  private cpuSetup(): void { this.show(this.preview.beside(cpuScreen(this.cpu, (s) => { this.cpu = s; }, () => this.pickBoth(() => this.cpuSetup(), 'The CPU', (f) => this.cpuTape(f)), () => this.title()), this.face)); }

  /** Choose your own fighter, then the other one. */
  private pickBoth(back: () => void, other: string, done: (f: [number, number]) => void): void {
    const m: SelectModel = { weightClass: WeightClass.Lightweight, picks: [fightersIn(WeightClass.Lightweight)[0], null], active: 0, who: ['You', other], empty: ['', 'Their fighter comes next'], heading: 'Choose your fighter', canChangeWeight: true, confirm: 'Lock in', back: 'Back' };
    const act = {
      weight: (w: WeightClass): void => { m.weightClass = w; m.picks = [fightersIn(w)[0], null]; m.active = 0; m.heading = 'Choose your fighter'; m.canChangeWeight = true; s.update(m); },
      choose: (i: number): void => { m.picks[m.active!] = i; s.update(m); },
      confirm: (): void => {
        if (m.active === 0) { m.active = 1; m.heading = 'Choose the opponent'; m.canChangeWeight = false; m.picks[1] = fightersIn(m.weightClass).find((i) => i !== m.picks[0])!; s.update(m); return; }
        done([m.picks[0]!, m.picks[1]!]);
      },
      back: (): void => { if (m.active === 1) { m.active = 0; m.picks[1] = null; m.heading = 'Choose your fighter'; m.canChangeWeight = true; s.update(m); } else back(); },
    };
    const s = selectScreen(m, act, this.preview);
    this.show(s);
  }
  private cpuTape(f: [number, number]): void {
    const go = (): void => void this.cpuFight(f, newSeed());
    this.show(tapeScreen({ fighters: f, rounds: this.cpu.rounds, roundSeconds: this.cpu.roundSeconds, units: this.settings.units, confirm: 'Start the fight', status: '', back: 'Change fighters', tags: ['you', 'CPU'] }, { confirm: go, back: () => this.pickBoth(() => this.cpuSetup(), 'The CPU', (x) => this.cpuTape(x)) }, this.preview));
  }

  // ------------------------------------------------------------------------------------ fights
  /** Loads if needed, then runs `session` until it is over. */
  private async fight(f: [number, number], make: () => MatchSession, x: FightExtras): Promise<void> {
    const key = f.join();
    // A picture lost on the results screen, where nothing is watching it, is no good for the rematch.
    if (this.stage?.canvas.getContext('webgl2')?.isContextLost()) this.dropStage();
    if (this.stage?.fighters !== key) {
      const load = loadingScreen(`${ROSTER[f[0]].last} against ${ROSTER[f[1]].last}`, pickOne(TIPS));
      this.show(load);
      const trip = this.trip, stale = (): boolean => trip !== this.trip;
      try {
        await this.preview.release();
        if (stale()) return;
        const stage = await this.build(f, load.el, load.progress, stale);
        if (!stage) return;
        this.stage = stage;
      } catch (e) {
        console.error(e);
        const gl = document.createElement('canvas').getContext('webgl2'); gl?.getExtension('WEBGL_lose_context')?.loseContext();
        if (!stale()) load.fail(gl ? 'Some of the game files did not arrive. Check your connection and try again.' : 'The 3D view needs WebGL 2. Update your browser, or turn hardware acceleration on in its settings.', () => void this.fight(f, make, x), () => x.quit());
        return;
      }
    }
    this.runFight(make(), x);
  }
  /** A canvas with both fighters loaded, or null when nobody wants it any more. Leaves nothing behind when it fails. */
  private async build(f: [number, number], host: HTMLElement, progress: (p: number) => void, stale: () => boolean): Promise<Stage | null> {
    const canvas = h('canvas', { 'aria-label': 'The fight' }); let renderer: MatchRenderer | null = null;
    // The renderer measures its canvas, so it has to be in the page from the start.
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;visibility:hidden'; host.append(canvas);
    try {
      renderer = await makeRenderer(canvas, { quality: this.settings.quality, reducedMotion: reducedMotion(this.settings), blood: bloodAmount(this.settings) });
      if (!stale()) { renderer.resize(innerWidth, innerHeight, this.dpr()); await renderer.load(f, (p) => { if (!stale()) progress(p); }); }
      if (stale()) { renderer.dispose(); canvas.remove(); return null; }
      canvas.style.cssText = ''; return { canvas, renderer, fighters: f.join() };
    } catch (e) { renderer?.dispose(); canvas.remove(); throw e; }
  }
  private runFight(session: MatchSession, x: FightExtras): void {
    const el = h('main', { class: 'fight' }, this.stage!.canvas);
    if (this.debug.probe && session instanceof LocalSession) Object.assign(window, { cagework: session });
    if (this.debug.probe) Object.assign(window, { cageworkStage: () => this.stage?.renderer });
    const hud = new Hud(session, { input: this.input, units: this.settings.units, hints: () => x.hints ?? this.settings.hints, moves: availableMoves, tags: x.tags, online: session.status.online, practice: x.practice, photograph: (...a) => this.stage?.renderer.portrait?.(...a) });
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
    const watch = (): void => { const c = this.stage!.canvas, f = (e: Event): void => { e.preventDefault(); void rebuild(); }; c.addEventListener('webglcontextlost', f); off = () => c.removeEventListener('webglcontextlost', f); };
    const rebuild = async (): Promise<void> => {
      if (gone) return; const local = session instanceof LocalSession && !session.paused ? session : null, stale = (): boolean => gone;
      off(); run.renderer = null; if (local) local.paused = true; note('The picture was lost', 'Your graphics driver stopped it. Bringing it back.'); this.dropStage();
      // The browser refuses a new context for a moment after a driver has gone down.
      for (const ms of [300, 1500, 4000]) {
        await new Promise((ok) => setTimeout(ok, ms)); if (gone) return;
        try { const s = await this.build(session.config.fighters, el, () => {}, stale); if (!s) return; el.prepend(s.canvas); this.stage = s; run.renderer = s.renderer; watch(); lost.hidden = true; if (local) local.paused = false; return; } catch (e) { console.warn('no picture yet', e); }
      }
      note('The picture will not come back', session.status.online ? 'Reload the page. The fight goes on and you will walk straight back into it.' : 'Reload the page to start again.'); // no button: the fight owns the keyboard, and F5 always works
    };
    watch();
    const pause = (): void => {
      if (this.pauseEl) return;
      if (session instanceof LocalSession) session.paused = true;
      this.input.setFighting(false);
      const resume = (): void => { this.pauseEl?.remove(); this.pauseEl = null; if (session instanceof LocalSession) session.paused = false; this.input.setFighting(true); };
      const inner = (title: string, kids: HTMLElement[]): void => { box.replaceChildren(h('h1', {}, title), h('div', { class: 'stack' }, kids)); box.querySelector<HTMLElement>('button')?.focus(); };
      const box = h('div', { class: 'box' }), online = session.status.online;
      const sub = (make: (back: () => void) => Screen): void => {
        const s = make(() => { s.dispose?.(); s.el.remove(); this.pauseEl = over; menu(); });
        el.append(s.el); this.pauseEl = s.el; focusFirst(s.el);
      };
      const menu = (): void => inner(online ? 'The fight is still on' : 'Paused', [
        button(online ? 'Back to the fight' : 'Resume', resume, { class: 'main', data: { back: 1 } }),
        ...(extra?.menu ?? []).map(([t, f]) => button(t, () => { resume(); f(); })),
        ...(extra?.settings ? [extra.settings()] : []),
        button('Controls', () => sub((b) => controlsScreen(this.input, b))),
        button('Settings', () => sub((b) => settingsScreen(this.settings, (p) => this.change(p), b))),
        button(online ? 'Forfeit the fight' : x.practice ? 'Leave the gym' : 'Leave the fight', () => { if (!online) { x.quit(); return; } inner('Forfeit?', [h('p', {}, 'Your opponent gets the win.'), button('Keep fighting', resume, { class: 'main', data: { back: 1 } }), button('Forfeit', () => { resume(); this.lobby?.forfeit(); })]); }),
      ]);
      const over = h('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Paused' }, box);
      el.append(over); this.pauseEl = over; menu();
    };
    const screen: Screen = {
      el,
      frame: (now, dt) => run.frame(now, dt),
      nav: (n) => { if (n === 'pause') { pause(); return true; } return true; },
      resize: (w, hh, d) => this.stage?.renderer.resize(w, hh, d),
      // Walking away from a fight nobody else is in stops it. Online it would only hide what is happening.
      away: () => { if (session instanceof LocalSession && !this.debug.fight?.auto && !gone) pause(); },
      dispose: () => { gone = true; off(); extra?.dispose?.(); run.dispose(); },
    };
    this.show(screen, true);
    this.input.setFighting(true);
  }

  /** Pictures of both men after the fight. Nothing draws the cage behind the results, so each is taken with a frame of its own. */
  private stills(final: MatchState, me: 0 | 1): Photograph { return (...a) => { const r = this.stage?.renderer; r?.portrait?.(...a); r?.frame({ prev: final, curr: final, alpha: 1 }, [], 1 / 600, me); }; }
  private async cpuFight(f: [number, number], seed: number, o: { auto?: boolean; intro?: boolean; speed?: number } = {}): Promise<void> {
    const config: MatchConfig = { seed, weightClass: ROSTER[f[0]].weightClass, fighters: f, rounds: this.cpu.rounds, roundSeconds: this.cpu.roundSeconds, intro: o.intro ?? true };
    const make = (): MatchSession => {
      const red = createCpu(1, this.cpu.level, seed ^ 0x5bd1e995);
      const blue = o.auto ? createCpu(0, this.cpu.level, seed) : null;
      const session = new LocalSession(config, { opponent: (s) => red.think(s), speed: o.speed, self: blue ? (s) => blue.think(s) : undefined });
      return session;
    };
    const back = (): void => this.pickBoth(() => this.cpuSetup(), 'The CPU', (x) => this.cpuTape(x));
    await this.fight(f, make, {
      quit: () => this.title(),
      onOver: (final) => {
        const m: ResultsModel = { rematch: 'Rematch', status: '' };
        this.show(resultsScreen(final, { rematch: () => void this.cpuFight(f, newSeed(), o), select: back, leave: () => this.title() }, m, 'Main menu', this.stills(final, 0)), true);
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
  private debugFight(d: LocalFight): void { this.cpu = { level: d.level, rounds: d.rounds, roundSeconds: d.roundSeconds }; void this.cpuFight(d.fighters, d.seed, d); }

  // ------------------------------------------------------------------------------------ online
  private join(code: string, problem?: string): void {
    this.closeRoom();
    const s: JoinScreen = joinScreen(this.settings.name, code, {
      create: (name) => { this.change({ name }); s.busy('Opening a room'); void this.connect(s, (l) => l.create(name)); },
      join: (c, name) => { this.change({ name }); s.busy(`Joining ${c}`); this.setUrl(c); void this.connect(s, (l) => l.join(c, name)); },
      back: () => this.title(),
    });
    this.show(this.preview.beside(s, this.face));
    if (problem) s.error(problem);
  }
  /** Following an invite link. With a name already saved there is nothing to ask. */
  private async openRoom(code: string): Promise<void> {
    this.join(code);
    if (!this.settings.name) return;
    const s = this.screen as JoinScreen; s.busy(`Joining ${code}`); this.setUrl(code);
    await this.connect(s, (l) => l.join(code, this.settings.name));
  }
  private async connect(s: JoinScreen, how: (l: LobbyClient) => Promise<LobbyView>): Promise<void> {
    const trip = this.trip;
    let lobby: LobbyClient | null = null;
    try {
      lobby = await makeLobby();
      this.lobby = lobby;
      this.lobbyOff = [lobby.on('view', (v) => this.onView(v)), lobby.on('match', (m) => this.onMatch(m)), lobby.on('error', (e) => this.onLobbyError(e)),
        lobby.on('waking', () => { if (trip === this.trip) s.busy('Waking the server up. It sleeps while nobody is playing and needs up to a minute.'); })];
      const v = await how(lobby);
      if (trip !== this.trip && this.lobby !== lobby) { lobby.leave(); return; }
      this.onView(v);
      // Tests ask for very short rounds. The server refuses unless it was started for development.
      if (this.debug.ask && v.you === 0) lobby.configure(this.debug.ask);
    } catch (e) {
      if (this.lobby === lobby) { this.lobbyOff.forEach((f) => f()); this.lobbyOff = []; this.lobby = null; }
      if (trip !== this.trip) return;
      const code = (e as { code?: LobbyError }).code;
      if (!code) console.error(e);
      if (code === 'version-mismatch' || (!code && !lobby && await this.served())) { if (this.renew()) return; s.error(LOBBY_TEXT['version-mismatch']); return; }
      s.error(LOBBY_TEXT[code ?? 'server-unreachable']);
    }
  }
  /** Is the page itself still being served? Then a missing part of the game means that it has been updated since. */
  private served(): Promise<boolean> { return fetch('/', { cache: 'no-store' }).then((r) => r.ok, () => false); }
  /** Load the new version, once: if that did not help, the player should read why instead of watching a page reload for ever. */
  private renew(): boolean {
    try { const at = Number(sessionStorage.getItem('cagework.renewed')); if (Date.now() - at < 60000) return false; sessionStorage.setItem('cagework.renewed', String(Date.now())); } catch { return false; }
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
    if (e === 'opponent-left') { this.say(LOBBY_TEXT[e]); return; }
    if (e === 'version-mismatch' && this.renew()) return;
    if (e === 'server-restarted') { this.join('', LOBBY_TEXT[e]); return; }
    const code = this.view?.code ?? '';
    if (e === 'replaced' || e === 'kicked-idle' || !this.view) { this.title(LOBBY_TEXT[e]); return; }
    this.join(code, LOBBY_TEXT[e]);
  }
  private names(v: LobbyView): [string, string] { return [v.players[0]?.name ?? 'Blue corner', v.players[1]?.name ?? 'Red corner']; }

  private onView(v: LobbyView): void {
    if (!this.lobby) return;
    this.view = v; this.setUrl(v.code);
    const cur = this.online;
    switch (v.stage) {
      case 'waiting': {
        if (cur?.kind === 'lobby') { cur.s.update(v); return; }
        const s = lobbyScreen(v, { leave: () => this.title(), rounds: (rounds) => this.lobby?.configure({ rounds }), length: (roundSeconds) => this.lobby?.configure({ roundSeconds }) });
        this.online = { kind: 'lobby', s }; this.show(this.preview.beside(s, this.face)); return;
      }
      case 'select': {
        const m = this.selectModel(v);
        if (cur?.kind === 'select') { cur.s.update(m); return; }
        this.locked = false;
        const s = selectScreen(m, {
          weight: (weightClass) => this.lobby?.configure({ weightClass }),
          choose: (i) => { if (this.view && !this.view.players[this.view.you]?.ready) this.lobby?.pickFighter(i); },
          confirm: () => { const me = this.view?.players[this.view.you]; if (me && me.fighter >= 0) this.lobby?.setReady(!me.ready); },
          back: () => this.title(),
        }, this.preview);
        this.online = { kind: 'select', s }; this.show(s);
        // Arrive with someone selected, so the screen is never empty.
        if (v.players[v.you]?.fighter === -1) this.lobby.pickFighter(fightersIn(v.weightClass)[v.you]);
        return;
      }
      case 'confirm': {
        const f = v.players.map((p) => p?.fighter ?? 0) as [number, number], key = `${f.join()}|${v.rounds}|${v.roundSeconds}`;
        const mine = v.players[v.you]?.ready ?? false, theirs = v.players[1 - v.you]?.ready ?? false, them = this.names(v)[1 - v.you];
        const part = { confirm: mine ? null : 'Accept the fight', status: mine ? `Waiting for ${them}` : theirs ? `${them} has accepted` : '' };
        if (cur?.kind === 'tape' && cur.key === key) { cur.s.update(part); return; }
        const s = tapeScreen({ fighters: f, rounds: v.rounds, roundSeconds: v.roundSeconds, units: this.settings.units, back: 'Change fighters', tags: this.names(v), ...part }, { confirm: () => this.lobby?.setReady(true), back: () => this.lobby?.setReady(false) }, this.preview);
        this.online = { kind: 'tape', s, key }; this.show(s); return;
      }
      case 'fighting': return; // on('match') brings the session
      case 'results': if (cur?.kind === 'results') cur.s.update(this.resultsModel(v)); return;
    }
  }
  private selectModel(v: LobbyView): SelectModel {
    const names = this.names(v), me = v.players[v.you], them = v.players[1 - v.you], pickOf = (i: 0 | 1): number | null => { const f = v.players[i]?.fighter ?? -1; return f >= 0 ? f : null; };
    const ready = me?.ready ?? false;
    return {
      weightClass: v.weightClass, picks: [pickOf(0), pickOf(1)], active: ready ? null : v.you, who: names, empty: [`${names[0]} is choosing`, `${names[1]} is choosing`], heading: 'Choose your fighter', canChangeWeight: v.you === 0 && !ready,
      confirm: ready ? 'Change my mind' : me && me.fighter >= 0 ? 'Lock in' : null, back: 'Leave room',
      status: ready ? `Waiting for ${names[1 - v.you]} to lock in` : them?.ready ? `${names[1 - v.you]} is locked in` : v.you === 1 ? `${names[0]} sets the weight class` : '',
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
        const v = this.view; if (!v) { this.title(); return; }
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
