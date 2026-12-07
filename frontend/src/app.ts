import cosmicEquilibriumArt from "./art/cosmic-equilibrium.svg";
import oracleGuideArt from "./art/oracle-guide.svg";
import zeroMonolithArt from "./art/zero-monolith.svg";
import {
  ApiClient,
  type ClockState,
  type ColorName,
  type DifficultyPreset,
  type GameMode,
  type GameState,
  type GameVariant,
  type MoveOption,
  type OracleOverlayResponse,
  type PieceView,
  type PublicConfig,
  type QualityPreset,
  type ReplayPayload,
  type SideChoice
} from "./api";
import type { BoardRenderer } from "./game/boardRenderer";
import { BoardScene } from "./game/boardScene";
import { advantageWidths, buildMatchTelemetry, type MatchTelemetry } from "./game/matchTelemetry";
import { SignalBoard } from "./game/signalBoard";
import { Soundboard } from "./game/soundboard";

type ScreenMode = "solo" | "room";
type BoardRendererMode = "3d" | "signal";
type SiteView = "play" | "faq";
type PerformanceProfile = "low" | "balanced" | "high";
type BoardCameraMode = "arena" | "tactical";
type CursorDirection = "up" | "down" | "left" | "right";
type ViewNudgeDirection = "up" | "down" | "left" | "right";

const CLOCK_PRESET_OPTIONS = [
  { value: "off", label: "Untimed" },
  { value: "countdown_3", label: "Countdown 3:00" },
  { value: "countdown_5", label: "Countdown 5:00" },
  { value: "countdown_10", label: "Countdown 10:00" },
  { value: "clock_3_2", label: "On The Clock 3+2" },
  { value: "clock_5_3", label: "On The Clock 5+3" },
  { value: "clock_10_5", label: "On The Clock 10+5" }
] as const;

export class TheGameApp {
  private readonly root: HTMLElement;
  private readonly api = new ApiClient();
  private readonly soundboard = new Soundboard();
  private readonly sessionId = crypto.randomUUID();

  private boardRenderer: BoardRenderer | null = null;
  private config: PublicConfig | null = null;
  private state: GameState | null = null;
  private mode: ScreenMode = "solo";
  private rendererMode: BoardRendererMode = "3d";
  private cameraMode: BoardCameraMode = "arena";
  private siteView: SiteView = "play";
  private rendererBootError: string | null = null;
  private performanceProfile: PerformanceProfile = "balanced";
  private coarsePointer = false;
  private prefersReducedMotion = false;
  private selectedSquare: string | null = null;
  private cursorSquare: string | null = null;
  private roomSocket: WebSocket | null = null;
  private roomSeat: ColorName | null = null;
  private connectionLabel = "Solo board ready";
  private oracleRequestId = 0;
  private oracleSignature = "";
  private movePending = false;
  private moveRecoveryHandle: number | null = null;
  private pendingMoveUci: string | null = null;
  private pendingMoveFromSquare: string | null = null;
  private pendingMoveHistoryLength = 0;
  private boardFocusFallback = false;
  private assistPending = false;
  private soundEnabled = true;
  private clockTickHandle: number | null = null;
  private lastClockSyncAt = 0;
  private readonly oracleOverlayCache = new Map<string, OracleOverlayResponse>();
  private touchGestureStart: { x: number; y: number; at: number } | null = null;

  private elements!: {
    mainStage: HTMLElement;
    voidStage: HTMLElement;
    boardMount: HTMLDivElement;
    navPlay: HTMLButtonElement;
    navFaq: HTMLButtonElement;
    heroPlay: HTMLButtonElement;
    heroFaq: HTMLButtonElement;
    playerName: HTMLInputElement;
    difficulty: HTMLSelectElement;
    soloSide: HTMLSelectElement;
    variant: HTMLSelectElement;
    clockPreset: HTMLSelectElement;
    quality: HTMLSelectElement;
    roomMode: HTMLSelectElement;
    roomSide: HTMLSelectElement;
    roomCode: HTMLInputElement;
    newSolo: HTMLButtonElement;
    refresh: HTMLButtonElement;
    createRoom: HTMLButtonElement;
    joinRoom: HTMLButtonElement;
    assistMove: HTMLButtonElement;
    render3d: HTMLButtonElement;
    renderSignal: HTMLButtonElement;
    cameraToggle: HTMLButtonElement;
    boardFocus: HTMLButtonElement;
    boardFocusInline: HTMLButtonElement;
    viewUp: HTMLButtonElement;
    viewDown: HTMLButtonElement;
    viewLeft: HTMLButtonElement;
    viewRight: HTMLButtonElement;
    viewReset: HTMLButtonElement;
    mobileBoardFocus: HTMLButtonElement;
    soundToggle: HTMLButtonElement;
    shareMatch: HTMLButtonElement;
    saveReplay: HTMLButtonElement;
    whiteCard: HTMLElement;
    blackCard: HTMLElement;
    statusHeadline: HTMLElement;
    statusCopy: HTMLElement;
    phaseChip: HTMLElement;
    turnBadge: HTMLElement;
    modeBadge: HTMLElement;
    eventChip: HTMLElement;
    sideBadge: HTMLElement;
    scoreBadge: HTMLElement;
    whiteAdvantageFill: HTMLElement;
    blackAdvantageFill: HTMLElement;
    advantageLabel: HTMLElement;
    whiteName: HTMLElement;
    blackName: HTMLElement;
    whiteMaterial: HTMLElement;
    blackMaterial: HTMLElement;
    whiteClock: HTMLElement;
    blackClock: HTMLElement;
    whitePressure: HTMLElement;
    blackPressure: HTMLElement;
    whiteCaptures: HTMLDivElement;
    blackCaptures: HTMLDivElement;
    whitePresence: HTMLElement;
    blackPresence: HTMLElement;
    connectionChip: HTMLElement;
    inviteUrl: HTMLElement;
    rendererNote: HTMLElement;
    boardScoreInline: HTMLElement;
    mobileYou: HTMLElement;
    mobileTurn: HTMLElement;
    mobileLead: HTMLElement;
    mobileClock: HTMLElement;
    oracleSource: HTMLElement;
    oracleModel: HTMLElement;
    timerBadge: HTMLElement;
    coachHeadline: HTMLElement;
    coachSummary: HTMLElement;
    tips: HTMLUListElement;
    warnings: HTMLUListElement;
    safeMoves: HTMLDivElement;
    moveFeed: HTMLOListElement;
    players: HTMLUListElement;
    siteOverlay: HTMLElement;
    overlayClose: HTMLButtonElement;
    faqSection: HTMLElement;
    siteSheetTitle: HTMLElement;
    quickSelect: HTMLDivElement;
    boardRouteTargets: HTMLDivElement;
    mobileMovesJump: HTMLButtonElement;
    mobileCoachJump: HTMLButtonElement;
    mobileAssist: HTMLButtonElement;
    routerPieces: HTMLDivElement;
    routerTargets: HTMLDivElement;
    routerHint: HTMLElement;
    touchUp: HTMLButtonElement;
    touchDown: HTMLButtonElement;
    touchLeft: HTMLButtonElement;
    touchRight: HTMLButtonElement;
    touchActivate: HTMLButtonElement;
    touchClear: HTMLButtonElement;
    touchFullscreen: HTMLButtonElement;
    touchAssist: HTMLButtonElement;
    boardTools: HTMLElement;
    launchConsole: HTMLElement;
    oracleConsole: HTMLElement;
  };

  constructor(root: HTMLElement) {
    this.root = root;
  }

  async init(): Promise<void> {
    this.siteView = this.resolveSiteViewFromPath();
    this.render();
    this.root.dataset.movePending = "false";
    this.root.dataset.boardFocus = "false";
    this.cacheElements();
    this.bindEvents();
    try {
      this.applyRuntimeProfile();
      this.restorePreferences();
      this.mountBoard(this.resolveInitialRendererMode());
      const config = await this.api.getPublicConfig();
      this.config = config;
      this.renderSiteView();
      this.track("app_loaded", { location: window.location.pathname, renderer: this.rendererMode });
      const roomFromHash = this.getRoomCodeFromHash();
      if (roomFromHash) {
        this.elements.roomCode.value = roomFromHash;
        await this.joinRoom(roomFromHash);
      } else {
        await this.startSoloGame();
      }
    } catch (error) {
      this.renderError(error instanceof Error ? error.message : "Failed to boot TheGame.");
    }
  }

  private render(): void {
    const matrixColumns = this.buildMatrixColumns();
    const voxelHorizon = this.buildVoxelHorizon();
    const guideSteps = this.buildGuideSteps();
    const faqEntries = this.buildFaqEntries();
    this.root.innerHTML = `
      <div class="world-shell">
        <div class="world-backdrop" aria-hidden="true">
          <div class="matrix-rain">${matrixColumns}</div>
          <div class="void-grid"></div>
          <div class="void-orb orb-a"></div>
          <div class="void-orb orb-b"></div>
          <div class="void-orb orb-c"></div>
          <div class="voxel-horizon">${voxelHorizon}</div>
          <div class="scan-veil scan-a"></div>
          <div class="scan-veil scan-b"></div>
        </div>
        <header class="topbar panel-skin">
          <div class="brand-stack">
            <p class="eyebrow">ZeroChess</p>
            <div class="brand-title-row">
              <h1>The Void</h1>
              <span class="brand-badge">LIVE</span>
            </div>
            <p class="brand-sub">Modern matrix chess with live duels and AI backup.</p>
          </div>
          <nav class="topbar-nav" aria-label="Primary">
            <button id="nav-play" class="chip-toggle topbar-nav-button" type="button">Play</button>
            <button id="nav-faq" class="chip-toggle topbar-nav-button" type="button">FAQ</button>
          </nav>
          <div class="topbar-status">
            <span class="topbar-chip">Live rooms</span>
            <span class="topbar-chip">AI opponent</span>
            <span class="topbar-chip">AI can play for you</span>
            <div id="connection-chip" class="connection-chip">Solo board ready</div>
          </div>
        </header>
        <section class="hero-strip panel-skin">
          <div class="hero-copy">
            <p class="eyebrow">Enter The Void</p>
            <h2>Play chess in a living matrix world.</h2>
            <p class="hero-sub">Start solo, bring a friend into a live room, or let the AI take a turn for your side.</p>
          </div>
          <div class="hero-actions">
            <button id="hero-play" class="primary" type="button">Play Now</button>
            <button id="hero-faq" type="button">How To Play</button>
          </div>
          <div class="hero-signal-grid" aria-hidden="true">
            <div class="hero-signal-card">
              <span>Solo</span>
              <strong>AI is playing against you.</strong>
            </div>
            <div class="hero-signal-card">
              <span>Assist</span>
              <strong>AI can play your turn too.</strong>
            </div>
            <div class="hero-signal-card">
              <span>Duel</span>
              <strong>Invite someone into the room.</strong>
            </div>
          </div>
        </section>
        <main class="arena-layout">
          <aside class="launch-console panel-skin">
            <div class="dock-heading">
              <div>
                <p class="eyebrow">Quick Start</p>
                <h2>Play</h2>
              </div>
              <div class="dock-mode-grid">
                <div class="dock-mode-card">
                  <span>Zero Solo</span>
                  <strong>AI vs you</strong>
                </div>
                <div class="dock-mode-card">
                  <span>Classic Duel</span>
                  <strong>Live room</strong>
                </div>
              </div>
            </div>
            <div class="launch-poster">
              <img src="${zeroMonolithArt}" alt="" />
              <div class="launch-poster-copy">
                <span>The Void</span>
                <strong>Pick a side and drop in.</strong>
              </div>
            </div>
            <label class="field">
              <span>Name</span>
              <input id="player-name" maxlength="24" value="Zero Player" />
            </label>
            <div class="field-grid">
              <label class="field">
                <span>AI</span>
                <select id="difficulty">
                  <option value="learner">Learner</option>
                  <option value="casual">Casual</option>
                  <option value="tricky">Tricky</option>
                  <option value="strong">Strong</option>
                  <option value="monster">Monster</option>
                </select>
              </label>
              <label class="field">
                <span>Side</span>
                <select id="solo-side">
                  <option value="white">White</option>
                  <option value="black">Black</option>
                  <option value="random">Random</option>
                </select>
              </label>
            </div>
            <div class="field-grid">
              <label class="field">
                <span>Variant</span>
                <select id="variant">
                  <option value="zero_classic">Zero Classic</option>
                  <option value="zero_shift">Zero Shift</option>
                  <option value="classic">Classic</option>
                </select>
              </label>
              <label class="field">
                <span>Render</span>
                <select id="quality">
                  <option value="lite">Lite</option>
                  <option value="balanced" selected>Balanced</option>
                  <option value="ultra">Ultra</option>
                </select>
              </label>
            </div>
            <div class="field-grid">
              <label class="field">
                <span>Clock</span>
                <select id="clock-preset">
                  ${CLOCK_PRESET_OPTIONS.map(
                    (option) =>
                      `<option value="${option.value}"${option.value === "clock_5_3" ? " selected" : ""}>${option.label}</option>`
                  ).join("")}
                </select>
              </label>
              <div class="dock-mode-card telemetry-card launch-callout">
                <span>Play Feel</span>
                <strong>Move router, touch pad, and clear check warnings are live.</strong>
              </div>
            </div>
            <div class="button-row">
              <button id="new-solo" class="primary">Start solo</button>
              <button id="refresh-game">Refresh</button>
            </div>
            <div class="dock-divider"></div>
            <div class="mini-strip">
              <span>VOID</span>
              <span>SHIFT</span>
              <span>DUEL</span>
            </div>
            <div class="field-grid">
              <label class="field">
                <span>Mode</span>
                <select id="room-mode">
                  <option value="classic_duel">Classic Duel</option>
                  <option value="zero_duel">Zero Duel</option>
                </select>
              </label>
              <label class="field">
                <span>Seat</span>
                <select id="room-side">
                  <option value="white">White</option>
                  <option value="black">Black</option>
                  <option value="random">Random</option>
                </select>
              </label>
            </div>
            <label class="field">
              <span>Code</span>
              <input id="room-code" maxlength="6" placeholder="ABC123" />
            </label>
            <div class="button-row">
              <button id="create-room" class="primary secondary">Create room</button>
              <button id="join-room">Join room</button>
            </div>
            <div class="invite-block dock-terminal">
              <p class="eyebrow">Portal</p>
              <p class="microcopy">Create a room, share the code, and battle live.</p>
            </div>
          </aside>
          <section id="main-stage" class="main-stage panel-skin">
            <div class="battle-hud">
              <article id="white-card" class="duelist-card duelist-card-white">
                <div class="duelist-top">
                  <span class="duelist-seat">White</span>
                  <span id="white-presence" class="presence-chip">Online</span>
                </div>
                <h3 id="white-name">White seat</h3>
                <div class="duelist-core">
                  <div class="power-stack">
                    <span>Material</span>
                    <strong id="white-material">39.0</strong>
                  </div>
                  <div class="power-stack">
                    <span>Clock</span>
                    <strong id="white-clock">--:--</strong>
                  </div>
                  <div class="power-stack">
                    <span>Pressure</span>
                    <strong id="white-pressure">0</strong>
                  </div>
                </div>
                <div id="white-captures" class="capture-row"></div>
              </article>
              <div class="arena-core-hud">
                <p class="eyebrow">Live Match</p>
                <h2 id="status-headline">Loading board...</h2>
                <p id="status-copy">Syncing the first position.</p>
                <div class="phase-row">
                  <span id="phase-chip" class="phase-chip">Opening</span>
                  <span id="turn-badge" class="status-badge">Turn</span>
                  <span id="timer-badge" class="status-badge muted">Untimed</span>
                  <span id="mode-badge" class="status-badge muted">Mode</span>
                </div>
                <div class="advantage-shell">
                  <div class="advantage-track" aria-hidden="true">
                    <span id="white-advantage-fill" class="advantage-fill advantage-fill-white"></span>
                    <span id="black-advantage-fill" class="advantage-fill advantage-fill-black"></span>
                    <span class="advantage-centerline"></span>
                  </div>
                  <p id="advantage-label" class="advantage-label">Board level</p>
                </div>
              </div>
              <article id="black-card" class="duelist-card duelist-card-black">
                <div class="duelist-top">
                  <span class="duelist-seat">Black</span>
                  <span id="black-presence" class="presence-chip">Online</span>
                </div>
                <h3 id="black-name">Black seat</h3>
                <div class="duelist-core">
                  <div class="power-stack">
                    <span>Material</span>
                    <strong id="black-material">39.0</strong>
                  </div>
                  <div class="power-stack">
                    <span>Clock</span>
                    <strong id="black-clock">--:--</strong>
                  </div>
                  <div class="power-stack">
                    <span>Pressure</span>
                    <strong id="black-pressure">0</strong>
                  </div>
                </div>
                <div id="black-captures" class="capture-row"></div>
              </article>
            </div>
            <div class="mobile-battle-bar panel-skin">
              <div class="mobile-battle-chip">
                <span>You</span>
                <strong id="mobile-you">Seat syncing</strong>
              </div>
              <div class="mobile-battle-chip">
                <span>Turn</span>
                <strong id="mobile-turn">Loading</strong>
              </div>
              <div class="mobile-battle-chip">
                <span>Lead</span>
                <strong id="mobile-lead">Board level</strong>
              </div>
              <div class="mobile-battle-chip">
                <span>Clock</span>
                <strong id="mobile-clock">Untimed</strong>
              </div>
            </div>
            <div class="stage-toolbar">
              <div class="render-toggle">
                <button id="render-3d" class="chip-toggle" type="button">Void 3D</button>
                <button id="render-signal" class="chip-toggle" type="button">War Room</button>
                <button id="camera-toggle" class="chip-toggle" type="button">Scout Cam</button>
                <button id="board-focus" class="chip-toggle chip-toggle-warm" type="button">Fullscreen Board</button>
              </div>
              <div class="session-actions">
                <button id="sound-toggle" class="chip-toggle" type="button">Sound On</button>
                <button id="share-match" class="chip-toggle" type="button">Share Match</button>
                <button id="save-replay" class="chip-toggle" type="button">Save Replay</button>
              </div>
              <div class="pilot-controls">
                <span id="side-badge" class="status-badge role-badge">Seat syncing</span>
                <span id="score-badge" class="status-badge score-badge">Scoreboard loading</span>
                <button id="assist-move" class="chip-toggle assist-toggle" type="button">AI Play This Turn</button>
              </div>
              <div class="arena-notes">
                <p id="renderer-note" class="microcopy renderer-note">Preparing board renderer...</p>
                <p id="invite-url" class="microcopy invite-inline">Create or join a room to open a portal.</p>
              </div>
            </div>
            <div class="void-stage">
              <div class="arena-atmosphere" aria-hidden="true">
                <div class="arena-grid"></div>
                <div class="arena-column arena-column-left"></div>
                <div class="arena-column arena-column-right"></div>
                <img class="arena-art arena-art-balance" src="${cosmicEquilibriumArt}" alt="" />
                <img class="arena-art arena-art-monolith" src="${zeroMonolithArt}" alt="" />
                <img class="arena-art arena-art-guide" src="${oracleGuideArt}" alt="" />
                <div class="arena-scanline"></div>
              </div>
              <div class="board-status-ribbon">
                <span class="board-ribbon-tag">Void Arena</span>
                <span id="event-chip" class="event-chip">Awaiting first move</span>
                <span id="board-score-inline" class="event-chip event-chip-score">Board level</span>
                <button id="board-focus-inline" class="chip-toggle chip-toggle-warm chip-toggle-compact" type="button">
                  Fullscreen
                </button>
              </div>
              <div class="board-view-dock panel-skin">
                <span class="board-view-label">View</span>
                <div class="board-view-grid">
                  <button id="view-up" class="chip-toggle chip-toggle-compact" type="button">Up</button>
                  <button id="view-left" class="chip-toggle chip-toggle-compact" type="button">Left</button>
                  <button id="view-reset" class="chip-toggle chip-toggle-compact chip-toggle-warm" type="button">Reset</button>
                  <button id="view-right" class="chip-toggle chip-toggle-compact" type="button">Right</button>
                  <button id="view-down" class="chip-toggle chip-toggle-compact" type="button">Down</button>
                </div>
              </div>
              <div class="board-quick-strip">
                <span class="board-quick-label">Command Deck</span>
                <div id="quick-select" class="board-quick-actions"></div>
              </div>
              <div class="board-route-strip">
                <span class="board-quick-label">Move Paths</span>
                <div id="board-route-targets" class="board-quick-actions board-route-actions"></div>
              </div>
              <div class="mobile-stage-dock">
                <button id="mobile-moves-jump" class="chip-toggle mobile-stage-button" type="button">Moves</button>
                <button id="mobile-coach-jump" class="chip-toggle mobile-stage-button" type="button">Coach</button>
                <button id="mobile-assist" class="chip-toggle mobile-stage-button chip-toggle-warm" type="button">AI Turn</button>
                <button id="mobile-board-focus" class="chip-toggle mobile-stage-button" type="button">Focus</button>
              </div>
              <div class="stage-wordmark stage-wordmark-left">VOID</div>
              <div class="stage-wordmark stage-wordmark-right">REALITY</div>
              <div class="board-chassis">
                <div class="board-stage-frame">
                  <div id="board-mount" class="board-mount"></div>
                </div>
              </div>
            </div>
            <div class="board-tools panel-skin">
              <section class="router-panel">
                <div class="router-heading">
                  <div>
                    <p class="eyebrow">Command Deck</p>
                    <h3>Select hard-to-reach pieces and open move paths directly.</h3>
                  </div>
                  <span class="router-legend">White dots = moves · Warm rings = captures · Red glow = check</span>
                </div>
                <div id="router-pieces" class="router-grid"></div>
                <div id="router-targets" class="router-grid router-grid-targets"></div>
                <p id="router-hint" class="microcopy">Pick a piece to open its routes.</p>
              </section>
              <section class="touch-panel">
                <div class="router-heading">
                  <div>
                    <p class="eyebrow">Touch / Keys</p>
                    <h3>Route the cursor when tapping pieces is awkward.</h3>
                  </div>
                  <span class="router-legend">Arrows or WASD to move · Enter to act · F for fullscreen</span>
                </div>
                <div class="touch-grid">
                  <button id="touch-up" class="touch-key" type="button">Up</button>
                  <button id="touch-fullscreen" class="touch-key touch-key-wide" type="button">Fullscreen</button>
                  <button id="touch-left" class="touch-key" type="button">Left</button>
                  <button id="touch-activate" class="touch-key touch-key-primary" type="button">Select / Move</button>
                  <button id="touch-right" class="touch-key" type="button">Right</button>
                  <button id="touch-down" class="touch-key" type="button">Down</button>
                  <button id="touch-clear" class="touch-key" type="button">Clear</button>
                  <button id="touch-assist" class="touch-key touch-key-warm" type="button">AI Turn</button>
                </div>
              </section>
            </div>
          </section>
          <aside class="oracle-console panel-skin">
            <div class="oracle-banner">
              <img src="${oracleGuideArt}" alt="Oracle guide motif." />
              <div>
                <p class="eyebrow">AI Help</p>
                <h2>Oracle</h2>
                <p class="microcopy">Reads the board, warns about danger, and can take your move when you want help.</p>
              </div>
            </div>
            <div class="oracle-strip" aria-hidden="true">
              <img src="${cosmicEquilibriumArt}" alt="" class="oracle-strip-art" />
              <img src="${zeroMonolithArt}" alt="" class="oracle-strip-art oracle-strip-art-secondary" />
            </div>
            <div class="oracle-meta">
              <span id="oracle-source" class="oracle-chip oracle-chip-heuristic">In-House Coach</span>
              <span id="oracle-model" class="oracle-model">Rules, engine pressure, and safe moves are live.</span>
            </div>
            <p id="coach-headline" class="coach-headline">Loading coaching overlay...</p>
            <p id="coach-summary" class="coach-summary"></p>
            <div class="coach-columns">
              <section>
                <h3>Tips</h3>
                <ul id="tips" class="coach-list"></ul>
              </section>
              <section>
                <h3>Warnings</h3>
                <ul id="warnings" class="coach-list"></ul>
              </section>
            </div>
            <section>
              <h3>Safe Moves</h3>
              <div id="safe-moves" class="safe-moves"></div>
            </section>
            <section>
              <h3>Move Feed</h3>
              <ol id="move-feed" class="move-feed"></ol>
            </section>
            <section>
              <h3>Lobby</h3>
              <ul id="players" class="players"></ul>
            </section>
          </aside>
        </main>
        <div id="site-overlay" class="site-overlay">
          <section class="site-sheet panel-skin">
            <div class="site-sheet-header">
              <div>
                <p class="eyebrow">ZeroChess</p>
                <h2 id="site-sheet-title">Guide</h2>
              </div>
              <button id="overlay-close" class="chip-toggle" type="button">Close</button>
            </div>
            <section id="faq-section" class="site-sheet-section">
              <div class="sheet-intro">
                <p class="eyebrow">How To Play</p>
                <h3>Start here, even if you know zero chess.</h3>
                <p>Open a solo game, stay on White if you want the easiest first match, click a piece, then click one of the glowing squares. The AI plays against you, explains the position, and can even play a turn for you if you get stuck.</p>
              </div>
              <div class="guide-grid">${guideSteps}</div>
              <div class="sheet-intro">
                <p class="eyebrow">FAQ</p>
                <h3>Only the stuff players actually need.</h3>
              </div>
              <div class="faq-grid">${faqEntries}</div>
            </section>
          </section>
        </div>
      </div>
    `;
  }

  private buildMatrixColumns(): string {
    const streams = [
      "VOID-0110-REALITY",
      "ZERO-SIGNAL-CHECK",
      "SHIFT-MOVE-0101",
      "PORTAL-OPEN-1110",
      "ORACLE-LINK-VOID",
      "REALITY-CAST-0011",
      "MATRIX-DUEL-READY",
      "BLOCK-WORLD-ZERO"
    ];
    return Array.from({ length: 22 }, (_, index) => {
      const stream = streams[index % streams.length];
      const left = 2 + index * 4.35;
      const duration = 10 + (index % 5) * 1.6;
      const delay = -(index % 6) * 1.15;
      const opacity = 0.09 + (index % 4) * 0.03;
      return `<span class="matrix-column" style="left:${left}%;animation-duration:${duration}s;animation-delay:${delay}s;opacity:${opacity}">${stream}</span>`;
    }).join("");
  }

  private buildVoxelHorizon(): string {
    return Array.from({ length: 18 }, (_, index) => {
      const height = 18 + (index % 5) * 8 + (index % 2 === 0 ? 6 : 0);
      const width = 24 + (index % 3) * 16;
      const left = index * 5.5;
      const depth = (index % 4) * 0.12 + 0.16;
      return `<span class="voxel-column" style="left:${left}%;width:${width}px;height:${height}%;opacity:${depth}"></span>`;
    }).join("");
  }

  private buildGuideSteps(): string {
    const steps = [
      {
        tag: "Start",
        title: "Use White for your first game",
        text: "White moves first, so it is the easiest way to learn the flow before trying Black or live rooms."
      },
      {
        tag: "Move",
        title: "Click piece, then target",
        text: "Select your piece first, then hit a glowing destination square to play the move."
      },
      {
        tag: "Goal",
        title: "Trap the enemy king",
        text: "Chess is won by checkmate: the enemy king is under attack and cannot escape."
      },
      {
        tag: "Read",
        title: "Watch your side and the score",
        text: "The side badge tells you who you are, the turn badge tells you who moves next, and the score line shows who is ahead."
      },
      {
        tag: "Help",
        title: "Use the AI whenever needed",
        text: "The AI coaches you live, shows safe moves, warns about danger, and can play the current turn for you."
      },
      {
        tag: "Room",
        title: "Bring someone in later",
        text: "Once solo feels good, create a room, share the code, and play another person live."
      }
    ];
    return steps
      .map(
        (step) => `
          <article class="guide-card">
            <span>${step.tag}</span>
            <strong>${step.title}</strong>
            <p>${step.text}</p>
          </article>
        `
      )
      .join("");
  }

  private buildFaqEntries(): string {
    const entries = [
      {
        question: "I do not know chess. Can I still use this?",
        answer: "Yes. Start a solo match as White, follow the glowing moves, watch the Safe Moves list, and use AI Play This Turn whenever you freeze."
      },
      {
        question: "What is the goal of the game?",
        answer: "Your goal is to trap the enemy king. If the king is attacked and has no legal escape, that is checkmate and the game ends."
      },
      {
        question: "How do the pieces move?",
        answer: "King: one square. Queen: any distance in any direction. Rook: straight lines. Bishop: diagonals. Knight: an L-shape. Pawn: forward one square, but captures diagonally."
      },
      {
        question: "How do I know which side is mine?",
        answer: "The side badge says White or Black, your player card is marked as You, and the turn badge shows when it is your move."
      },
      {
        question: "What does the AI do here?",
        answer: "In solo, the AI plays against you. During the game it also gives tips, warnings, safe moves, and can take your turn for you when you press AI Play This Turn."
      },
      {
        question: "What should I do if I get stuck?",
        answer: "Look at Safe Moves first. If you still do not know what to do, press AI Play This Turn and the game will make one move for your side."
      },
      {
        question: "Can two people play together?",
        answer: "Yes. Create a room, share the code, and the second player joins live. The AI coach can still help during the match."
      },
      {
        question: "What if my device is weak or mobile is acting up?",
        answer: "Switch to War Room for the most reliable board. It is the easiest mode for phones, weak laptops, and browsers that do not like full 3D."
      },
      {
        question: "Can I host ZeroChess myself?",
        answer: "Yes. Follow the setup steps in the public source repository."
      },
    ];
    return entries
      .map(
        (entry) => `
          <article class="faq-card">
            <h4>${entry.question}</h4>
            <p>${entry.answer}</p>
          </article>
        `
      )
      .join("");
  }

  private cacheElements(): void {
    this.elements = {
      mainStage: this.query<HTMLElement>("#main-stage"),
      voidStage: this.query<HTMLElement>(".void-stage"),
      boardMount: this.query<HTMLDivElement>("#board-mount"),
      navPlay: this.query<HTMLButtonElement>("#nav-play"),
      navFaq: this.query<HTMLButtonElement>("#nav-faq"),
      heroPlay: this.query<HTMLButtonElement>("#hero-play"),
      heroFaq: this.query<HTMLButtonElement>("#hero-faq"),
      playerName: this.query<HTMLInputElement>("#player-name"),
      difficulty: this.query<HTMLSelectElement>("#difficulty"),
      soloSide: this.query<HTMLSelectElement>("#solo-side"),
      variant: this.query<HTMLSelectElement>("#variant"),
      clockPreset: this.query<HTMLSelectElement>("#clock-preset"),
      quality: this.query<HTMLSelectElement>("#quality"),
      roomMode: this.query<HTMLSelectElement>("#room-mode"),
      roomSide: this.query<HTMLSelectElement>("#room-side"),
      roomCode: this.query<HTMLInputElement>("#room-code"),
      newSolo: this.query<HTMLButtonElement>("#new-solo"),
      refresh: this.query<HTMLButtonElement>("#refresh-game"),
      createRoom: this.query<HTMLButtonElement>("#create-room"),
      joinRoom: this.query<HTMLButtonElement>("#join-room"),
      assistMove: this.query<HTMLButtonElement>("#assist-move"),
      render3d: this.query<HTMLButtonElement>("#render-3d"),
      renderSignal: this.query<HTMLButtonElement>("#render-signal"),
      cameraToggle: this.query<HTMLButtonElement>("#camera-toggle"),
      boardFocus: this.query<HTMLButtonElement>("#board-focus"),
      boardFocusInline: this.query<HTMLButtonElement>("#board-focus-inline"),
      viewUp: this.query<HTMLButtonElement>("#view-up"),
      viewDown: this.query<HTMLButtonElement>("#view-down"),
      viewLeft: this.query<HTMLButtonElement>("#view-left"),
      viewRight: this.query<HTMLButtonElement>("#view-right"),
      viewReset: this.query<HTMLButtonElement>("#view-reset"),
      mobileBoardFocus: this.query<HTMLButtonElement>("#mobile-board-focus"),
      soundToggle: this.query<HTMLButtonElement>("#sound-toggle"),
      shareMatch: this.query<HTMLButtonElement>("#share-match"),
      saveReplay: this.query<HTMLButtonElement>("#save-replay"),
      whiteCard: this.query<HTMLElement>("#white-card"),
      blackCard: this.query<HTMLElement>("#black-card"),
      statusHeadline: this.query<HTMLElement>("#status-headline"),
      statusCopy: this.query<HTMLElement>("#status-copy"),
      phaseChip: this.query<HTMLElement>("#phase-chip"),
      turnBadge: this.query<HTMLElement>("#turn-badge"),
      modeBadge: this.query<HTMLElement>("#mode-badge"),
      eventChip: this.query<HTMLElement>("#event-chip"),
      sideBadge: this.query<HTMLElement>("#side-badge"),
      scoreBadge: this.query<HTMLElement>("#score-badge"),
      whiteAdvantageFill: this.query<HTMLElement>("#white-advantage-fill"),
      blackAdvantageFill: this.query<HTMLElement>("#black-advantage-fill"),
      advantageLabel: this.query<HTMLElement>("#advantage-label"),
      whiteName: this.query<HTMLElement>("#white-name"),
      blackName: this.query<HTMLElement>("#black-name"),
      whiteMaterial: this.query<HTMLElement>("#white-material"),
      blackMaterial: this.query<HTMLElement>("#black-material"),
      whiteClock: this.query<HTMLElement>("#white-clock"),
      blackClock: this.query<HTMLElement>("#black-clock"),
      whitePressure: this.query<HTMLElement>("#white-pressure"),
      blackPressure: this.query<HTMLElement>("#black-pressure"),
      whiteCaptures: this.query<HTMLDivElement>("#white-captures"),
      blackCaptures: this.query<HTMLDivElement>("#black-captures"),
      whitePresence: this.query<HTMLElement>("#white-presence"),
      blackPresence: this.query<HTMLElement>("#black-presence"),
      connectionChip: this.query<HTMLElement>("#connection-chip"),
      inviteUrl: this.query<HTMLElement>("#invite-url"),
      rendererNote: this.query<HTMLElement>("#renderer-note"),
      boardScoreInline: this.query<HTMLElement>("#board-score-inline"),
      mobileYou: this.query<HTMLElement>("#mobile-you"),
      mobileTurn: this.query<HTMLElement>("#mobile-turn"),
      mobileLead: this.query<HTMLElement>("#mobile-lead"),
      mobileClock: this.query<HTMLElement>("#mobile-clock"),
      oracleSource: this.query<HTMLElement>("#oracle-source"),
      oracleModel: this.query<HTMLElement>("#oracle-model"),
      timerBadge: this.query<HTMLElement>("#timer-badge"),
      coachHeadline: this.query<HTMLElement>("#coach-headline"),
      coachSummary: this.query<HTMLElement>("#coach-summary"),
      tips: this.query<HTMLUListElement>("#tips"),
      warnings: this.query<HTMLUListElement>("#warnings"),
      safeMoves: this.query<HTMLDivElement>("#safe-moves"),
      moveFeed: this.query<HTMLOListElement>("#move-feed"),
      players: this.query<HTMLUListElement>("#players"),
      siteOverlay: this.query<HTMLElement>("#site-overlay"),
      overlayClose: this.query<HTMLButtonElement>("#overlay-close"),
      faqSection: this.query<HTMLElement>("#faq-section"),
      siteSheetTitle: this.query<HTMLElement>("#site-sheet-title"),
      quickSelect: this.query<HTMLDivElement>("#quick-select"),
      boardRouteTargets: this.query<HTMLDivElement>("#board-route-targets"),
      mobileMovesJump: this.query<HTMLButtonElement>("#mobile-moves-jump"),
      mobileCoachJump: this.query<HTMLButtonElement>("#mobile-coach-jump"),
      mobileAssist: this.query<HTMLButtonElement>("#mobile-assist"),
      routerPieces: this.query<HTMLDivElement>("#router-pieces"),
      routerTargets: this.query<HTMLDivElement>("#router-targets"),
      routerHint: this.query<HTMLElement>("#router-hint"),
      touchUp: this.query<HTMLButtonElement>("#touch-up"),
      touchDown: this.query<HTMLButtonElement>("#touch-down"),
      touchLeft: this.query<HTMLButtonElement>("#touch-left"),
      touchRight: this.query<HTMLButtonElement>("#touch-right"),
      touchActivate: this.query<HTMLButtonElement>("#touch-activate"),
      touchClear: this.query<HTMLButtonElement>("#touch-clear"),
      touchFullscreen: this.query<HTMLButtonElement>("#touch-fullscreen"),
      touchAssist: this.query<HTMLButtonElement>("#touch-assist"),
      boardTools: this.query<HTMLElement>(".board-tools"),
      launchConsole: this.query<HTMLElement>(".launch-console"),
      oracleConsole: this.query<HTMLElement>(".oracle-console")
    };
  }

  private bindEvents(): void {
    this.elements.navPlay.addEventListener("click", () => this.navigateTo("play"));
    this.elements.navFaq.addEventListener("click", () => this.navigateTo("faq"));
    this.elements.heroPlay.addEventListener("click", () => this.navigateTo("play"));
    this.elements.heroFaq.addEventListener("click", () => this.navigateTo("faq"));
    this.elements.overlayClose.addEventListener("click", () => this.navigateTo("play"));
    this.elements.boardMount.addEventListener("zerochess:renderer-fallback", (event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      this.handleRendererFallback(detail?.message ?? "3D paused on this browser. War Room is active.");
    });
    this.elements.newSolo.addEventListener("click", () => void this.startSoloGame());
    this.elements.refresh.addEventListener("click", () => void this.refreshState());
    this.elements.createRoom.addEventListener("click", () => void this.createRoom());
    this.elements.joinRoom.addEventListener("click", () => void this.joinRoom(this.elements.roomCode.value));
    this.elements.assistMove.addEventListener("click", () => void this.requestAssistMove());
    this.elements.render3d.addEventListener("click", () => this.switchRenderer("3d"));
    this.elements.renderSignal.addEventListener("click", () => this.switchRenderer("signal"));
    this.elements.cameraToggle.addEventListener("click", () => this.toggleCameraMode());
    this.elements.boardFocus.addEventListener("click", () => void this.toggleBoardFocus());
    this.elements.boardFocusInline.addEventListener("click", () => void this.toggleBoardFocus());
    this.elements.viewUp.addEventListener("click", () => this.nudgeBoardView("up"));
    this.elements.viewDown.addEventListener("click", () => this.nudgeBoardView("down"));
    this.elements.viewLeft.addEventListener("click", () => this.nudgeBoardView("left"));
    this.elements.viewRight.addEventListener("click", () => this.nudgeBoardView("right"));
    this.elements.viewReset.addEventListener("click", () => this.resetBoardView());
    this.elements.mobileBoardFocus.addEventListener("click", () => void this.toggleBoardFocus());
    this.elements.soundToggle.addEventListener("click", () => this.toggleSound());
    this.elements.shareMatch.addEventListener("click", () => void this.shareMatch());
    this.elements.saveReplay.addEventListener("click", () => void this.saveReplay());
    this.elements.mobileMovesJump.addEventListener("click", () => this.scrollPanelIntoView(this.elements.boardTools));
    this.elements.mobileCoachJump.addEventListener("click", () => this.scrollPanelIntoView(this.elements.oracleConsole));
    this.elements.mobileAssist.addEventListener("click", () => void this.requestAssistMove());
    this.elements.touchUp.addEventListener("click", () => this.moveCursor("up"));
    this.elements.touchDown.addEventListener("click", () => this.moveCursor("down"));
    this.elements.touchLeft.addEventListener("click", () => this.moveCursor("left"));
    this.elements.touchRight.addEventListener("click", () => this.moveCursor("right"));
    this.elements.touchActivate.addEventListener("click", () => void this.activateCursorSquare());
    this.elements.touchClear.addEventListener("click", () => this.clearSelectionFromRouter());
    this.elements.touchFullscreen.addEventListener("click", () => void this.toggleBoardFocus());
    this.elements.touchAssist.addEventListener("click", () => void this.requestAssistMove());
    this.elements.boardMount.addEventListener("touchstart", this.handleBoardTouchStart, { passive: true });
    this.elements.boardMount.addEventListener("touchend", this.handleBoardTouchEnd, { passive: true });
    this.elements.quality.addEventListener("change", () => {
      const quality = this.elements.quality.value as QualityPreset;
      this.boardRenderer?.setQuality(quality);
      localStorage.setItem("thegame-quality", quality);
      this.renderRendererControls();
    });
    this.elements.clockPreset.addEventListener("change", () => {
      localStorage.setItem("thegame-clock-preset", this.elements.clockPreset.value);
    });
    this.elements.playerName.addEventListener("change", () => {
      localStorage.setItem("thegame-player-name", this.elements.playerName.value.trim());
    });
    window.addEventListener("hashchange", () => void this.handleHashChange());
    window.addEventListener("resize", () => {
      this.applyRuntimeProfile();
      this.renderRendererControls();
    });
    document.addEventListener("fullscreenchange", () => this.syncBoardFocusState());
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.boardFocusFallback) {
        this.boardFocusFallback = false;
        this.syncBoardFocusState();
        return;
      }
      if (this.siteView !== "play") {
        return;
      }
      if (event.key === "ArrowUp" || event.key.toLowerCase() === "w") {
        event.preventDefault();
        this.moveCursor("up");
        return;
      }
      if (event.key === "ArrowDown" || event.key.toLowerCase() === "s") {
        event.preventDefault();
        this.moveCursor("down");
        return;
      }
      if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") {
        if ((event.target as HTMLElement | null)?.closest("input, select, textarea")) {
          return;
        }
        event.preventDefault();
        this.moveCursor("left");
        return;
      }
      if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") {
        event.preventDefault();
        this.moveCursor("right");
        return;
      }
      if (event.key.toLowerCase() === "i") {
        if ((event.target as HTMLElement | null)?.closest("input, select, textarea")) {
          return;
        }
        event.preventDefault();
        this.nudgeBoardView("up");
        return;
      }
      if (event.key.toLowerCase() === "k") {
        if ((event.target as HTMLElement | null)?.closest("input, select, textarea")) {
          return;
        }
        event.preventDefault();
        this.nudgeBoardView("down");
        return;
      }
      if (event.key.toLowerCase() === "j") {
        if ((event.target as HTMLElement | null)?.closest("input, select, textarea")) {
          return;
        }
        event.preventDefault();
        this.nudgeBoardView("left");
        return;
      }
      if (event.key.toLowerCase() === "l") {
        if ((event.target as HTMLElement | null)?.closest("input, select, textarea")) {
          return;
        }
        event.preventDefault();
        this.nudgeBoardView("right");
        return;
      }
      if (event.key === "0") {
        if ((event.target as HTMLElement | null)?.closest("input, select, textarea")) {
          return;
        }
        event.preventDefault();
        this.resetBoardView();
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        if ((event.target as HTMLElement | null)?.closest("input, select, textarea, button")) {
          return;
        }
        event.preventDefault();
        void this.activateCursorSquare();
        return;
      }
      if (event.key.toLowerCase() === "f") {
        if ((event.target as HTMLElement | null)?.closest("input, select, textarea")) {
          return;
        }
        event.preventDefault();
        void this.toggleBoardFocus();
        return;
      }
      if (event.key.toLowerCase() === "r") {
        if ((event.target as HTMLElement | null)?.closest("input, select, textarea")) {
          return;
        }
        event.preventDefault();
        void this.refreshState();
        return;
      }
      if (event.key === "Backspace" || event.key === "Delete" || event.key.toLowerCase() === "c") {
        if ((event.target as HTMLElement | null)?.closest("input, select, textarea")) {
          return;
        }
        event.preventDefault();
        this.clearSelectionFromRouter();
      }
    });
    window.addEventListener("popstate", () => {
      this.siteView = this.resolveSiteViewFromPath();
      this.renderSiteView();
    });
  }

  private applyRuntimeProfile(): void {
    const navigatorWithHints = navigator as Navigator & { deviceMemory?: number };
    const deviceMemory = navigatorWithHints.deviceMemory ?? 8;
    const hardwareConcurrency = navigator.hardwareConcurrency || 4;
    const smallestEdge = Math.min(window.innerWidth, window.innerHeight);

    this.prefersReducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    this.coarsePointer =
      (window.matchMedia?.("(pointer: coarse)").matches ?? false) || navigator.maxTouchPoints > 0;

    if (
      !BoardScene.canBoot() ||
      this.prefersReducedMotion ||
      this.coarsePointer ||
      smallestEdge <= 900 ||
      hardwareConcurrency <= 4 ||
      deviceMemory <= 4
    ) {
      this.performanceProfile = "low";
    } else if (smallestEdge <= 1280 || hardwareConcurrency <= 8 || deviceMemory <= 8) {
      this.performanceProfile = "balanced";
    } else {
      this.performanceProfile = "high";
    }

    this.root.dataset.performance = this.performanceProfile;
    this.root.dataset.input = this.coarsePointer ? "touch" : "pointer";
  }

  private restorePreferences(): void {
    const storedName = localStorage.getItem("thegame-player-name");
    if (storedName) {
      this.elements.playerName.value = storedName;
    }
    const storedClockPreset = localStorage.getItem("thegame-clock-preset");
    if (storedClockPreset && CLOCK_PRESET_OPTIONS.some((option) => option.value === storedClockPreset)) {
      this.elements.clockPreset.value = storedClockPreset;
    }
    const storedCameraMode = localStorage.getItem("thegame-camera-mode");
    this.cameraMode =
      storedCameraMode === "arena" || storedCameraMode === "tactical"
        ? storedCameraMode
        : this.coarsePointer || this.performanceProfile === "low"
          ? "tactical"
          : "arena";
    this.root.dataset.camera = this.cameraMode;
    const storedQuality = localStorage.getItem("thegame-quality") as QualityPreset | null;
    let quality: QualityPreset = storedQuality ?? (this.performanceProfile === "low" ? "lite" : "balanced");
    if ((this.performanceProfile === "low" || this.coarsePointer) && quality !== "lite") {
      quality = "lite";
    } else if (this.performanceProfile === "balanced" && quality === "ultra" && this.coarsePointer) {
      quality = "balanced";
    }
    this.elements.quality.value = quality;
    localStorage.setItem("thegame-quality", quality);
    const storedSound = localStorage.getItem("thegame-sound-enabled");
    this.soundEnabled = storedSound !== "false";
    this.soundboard.setEnabled(this.soundEnabled);
  }

  private resolveInitialRendererMode(): BoardRendererMode {
    const storedRenderer = localStorage.getItem("thegame-board-renderer");
    const explicitRendererChoice = localStorage.getItem("thegame-board-renderer-explicit") === "true";
    const canBoot3d = BoardScene.canBoot();
    if (this.coarsePointer || this.performanceProfile === "low") {
      return "signal";
    }
    if (storedRenderer === "signal") {
      return "signal";
    }
    if (storedRenderer === "3d" && explicitRendererChoice) {
      return canBoot3d ? "3d" : "signal";
    }
    return "signal";
  }

  private mountBoard(mode: BoardRendererMode): void {
    this.boardRenderer?.destroy();
    this.boardRenderer = null;
    this.elements.boardMount.innerHTML = "";
    this.rendererBootError = null;

    try {
      this.boardRenderer = mode === "3d" ? new BoardScene(this.elements.boardMount) : new SignalBoard(this.elements.boardMount);
      this.rendererMode = mode;
    } catch (error) {
      if (mode !== "3d") {
        throw error;
      }
      this.rendererBootError =
        error instanceof Error ? error.message : "The cinematic renderer could not initialize on this browser.";
      this.boardRenderer = new SignalBoard(this.elements.boardMount);
      this.rendererMode = "signal";
    }

    this.boardRenderer.setInteractionCallback((square) => void this.handleSquarePress(square));
    this.boardRenderer.setQuality(this.elements.quality.value as QualityPreset);
    this.applyBoardSceneTuning();
    if (this.state) {
      this.boardRenderer.setGameState(this.state);
    }
    this.syncSelection();
    this.syncCursor();
    localStorage.setItem("thegame-board-renderer", this.rendererMode);
    this.renderRendererControls();
  }

  private switchRenderer(mode: BoardRendererMode): void {
    if (mode === this.rendererMode && !this.rendererBootError) {
      return;
    }
    this.mountBoard(mode);
    localStorage.setItem("thegame-board-renderer-explicit", "true");
    this.track("renderer_switched", { renderer: this.rendererMode });
  }

  private renderRendererControls(): void {
    const isCinematic = this.rendererMode === "3d";
    const tacticalActive = this.cameraMode === "tactical";
    const boardFocusActive = this.boardFocusActive();
    const viewButtons = [
      this.elements.viewUp,
      this.elements.viewDown,
      this.elements.viewLeft,
      this.elements.viewRight,
      this.elements.viewReset
    ];
    this.root.dataset.renderer = this.rendererMode;
    this.root.dataset.camera = this.cameraMode;
    this.elements.render3d.dataset.active = String(isCinematic);
    this.elements.renderSignal.dataset.active = String(!isCinematic);
    this.elements.cameraToggle.dataset.active = String(tacticalActive && isCinematic);
    this.elements.cameraToggle.setAttribute("aria-pressed", String(tacticalActive && isCinematic));
    this.elements.cameraToggle.disabled = !isCinematic;
    this.elements.boardFocus.dataset.active = String(boardFocusActive);
    this.elements.boardFocus.setAttribute("aria-pressed", String(boardFocusActive));
    this.elements.boardFocus.textContent = boardFocusActive ? "Exit Fullscreen" : "Fullscreen Board";
    this.elements.boardFocusInline.dataset.active = String(boardFocusActive);
    this.elements.boardFocusInline.setAttribute("aria-pressed", String(boardFocusActive));
    this.elements.boardFocusInline.textContent = boardFocusActive ? "Exit" : "Fullscreen";
    this.elements.mobileBoardFocus.dataset.active = String(boardFocusActive);
    this.elements.mobileBoardFocus.setAttribute("aria-pressed", String(boardFocusActive));
    this.elements.mobileBoardFocus.textContent = boardFocusActive ? "Exit Focus" : "Board Focus";
    for (const button of viewButtons) {
      button.disabled = !isCinematic;
      button.dataset.active = String(isCinematic);
    }
    this.elements.viewReset.textContent = isCinematic ? "Reset" : "3D Only";
    this.elements.render3d.setAttribute("aria-pressed", String(isCinematic));
    this.elements.renderSignal.setAttribute("aria-pressed", String(!isCinematic));
    this.renderSessionActions();

    const cameraLabel = tacticalActive ? "Scout cam" : "Arena cam";
    if (isCinematic) {
      this.elements.cameraToggle.textContent = tacticalActive ? "Arena Cam" : "Scout Cam";
      this.elements.cameraToggle.title = tacticalActive
        ? "Switch back to the cinematic arena angle."
        : "Switch to the readable top-down scout angle.";
      this.elements.rendererNote.textContent =
        this.performanceProfile === "low"
          ? `Void 3D live · ${this.elements.quality.value} · ${cameraLabel} · atmosphere mode on weaker devices`
          : `Void 3D live · ${this.elements.quality.value} · ${cameraLabel}`;
      return;
    }
    this.elements.cameraToggle.textContent = "Scout Cam";
    this.elements.cameraToggle.title = "Scout camera is available in Void 3D mode.";
    if (this.rendererBootError) {
      this.elements.rendererNote.textContent = "3D paused · War Room active";
      return;
    }
    this.elements.rendererNote.textContent =
      this.performanceProfile === "low"
        ? "War Room live · recommended on this device"
        : "War Room live · primary play surface";
  }

  private handleRendererFallback(message: string): void {
    if (this.rendererMode !== "signal") {
      this.mountBoard("signal");
    }
    this.rendererBootError = message;
    this.renderRendererControls();
    this.showInteractionHint("3D paused on this browser. War Room is active.");
  }

  private applyBoardSceneTuning(): void {
    if (this.boardRenderer instanceof BoardScene) {
      this.boardRenderer.setCameraMode(this.cameraMode);
    }
  }

  private toggleCameraMode(): void {
    if (!(this.boardRenderer instanceof BoardScene) || this.rendererMode !== "3d") {
      this.showInteractionHint("Scout camera is available in Void 3D mode.");
      return;
    }
    this.cameraMode = this.cameraMode === "arena" ? "tactical" : "arena";
    this.root.dataset.camera = this.cameraMode;
    localStorage.setItem("thegame-camera-mode", this.cameraMode);
    this.applyBoardSceneTuning();
    this.renderRendererControls();
    this.showInteractionHint(
      this.cameraMode === "tactical"
        ? "Scout camera on. The back line is clearer from here."
        : "Arena camera on. The cinematic view is back."
    );
  }

  private nudgeBoardView(direction: ViewNudgeDirection): void {
    if (!(this.boardRenderer instanceof BoardScene) || this.rendererMode !== "3d") {
    this.showInteractionHint("View nudges are available in Void 3D mode.");
      return;
    }
    this.boardRenderer.nudgeView(direction);
    this.showInteractionHint(`View nudged ${direction}.`);
  }

  private resetBoardView(): void {
    if (!(this.boardRenderer instanceof BoardScene) || this.rendererMode !== "3d") {
    this.showInteractionHint("Reset view is available in Void 3D mode.");
      return;
    }
    this.boardRenderer.resetView();
    this.showInteractionHint("Board view reset.");
  }

  private boardFocusActive(): boolean {
    return document.fullscreenElement === this.elements.voidStage || this.boardFocusFallback;
  }

  private syncBoardFocusState(): void {
    const active = this.boardFocusActive();
    this.root.dataset.boardFocus = String(active);
    document.body.style.overflow = active ? "hidden" : "";
    this.renderRendererControls();
  }

  private async toggleBoardFocus(): Promise<void> {
    if (this.boardFocusActive()) {
      await this.disableBoardFocus();
      return;
    }
    if (this.coarsePointer) {
      this.boardFocusFallback = true;
      this.syncBoardFocusState();
      return;
    }
    if (typeof this.elements.voidStage.requestFullscreen === "function") {
      try {
        this.boardFocusFallback = false;
        await this.elements.voidStage.requestFullscreen();
        this.syncBoardFocusState();
        return;
      } catch {
        // Fall back to a CSS-powered focus mode when native fullscreen is blocked.
      }
    }
    this.boardFocusFallback = !this.boardFocusFallback;
    this.syncBoardFocusState();
  }

  private async disableBoardFocus(): Promise<void> {
    this.boardFocusFallback = false;
    if (document.fullscreenElement === this.elements.voidStage && typeof document.exitFullscreen === "function") {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore exit issues and still clear the fallback state.
      }
    }
    this.syncBoardFocusState();
  }

  private renderSessionActions(): void {
    this.elements.soundToggle.dataset.active = String(this.soundEnabled);
    this.elements.soundToggle.setAttribute("aria-pressed", String(this.soundEnabled));
    this.elements.soundToggle.textContent = this.soundEnabled ? "Sound On" : "Sound Off";

    const canShare = Boolean(this.state);
    const replayLabel = this.state?.replay_ready ? "Save Replay" : "Save Match Log";
    this.elements.shareMatch.disabled = !canShare;
    this.elements.saveReplay.disabled = !canShare;
    this.elements.shareMatch.textContent =
      this.mode === "room" && this.state?.room_code
        ? "Share Room"
        : this.state?.replay_ready
          ? "Share Result"
          : "Share Match";
    this.elements.saveReplay.textContent = replayLabel;
  }

  private toggleSound(): void {
    this.soundEnabled = !this.soundEnabled;
    localStorage.setItem("thegame-sound-enabled", String(this.soundEnabled));
    this.soundboard.setEnabled(this.soundEnabled);
    if (this.soundEnabled) {
      this.soundboard.prime();
      this.soundboard.play("select");
    }
    this.renderSessionActions();
    this.showInteractionHint(this.soundEnabled ? "Game sound is on." : "Game sound is off.");
  }

  private async shareMatch(): Promise<void> {
    if (!this.state) {
      return;
    }
    const roomCode = this.state.room_code;
    const url =
      this.mode === "room" && roomCode
        ? `${window.location.origin}/#${roomCode}`
        : `${window.location.origin}/`;
    const title =
      this.mode === "room" && roomCode
        ? `Join my ZeroChess room ${roomCode}`
        : this.state.replay_ready
          ? "ZeroChess result"
          : "Play ZeroChess";
    const text =
      this.mode === "room" && roomCode
        ? `Jump into my ZeroChess room ${roomCode}.`
        : this.state.replay_ready
          ? this.describeResultShareText(this.state)
          : "Play ZeroChess against the AI or in a live room.";

    try {
      const canNativeShare = typeof navigator.share === "function";
      if (canNativeShare) {
        await navigator.share({ title, text, url });
      } else {
        await navigator.clipboard.writeText(url);
      }
      this.track("match_shared", { mode: this.mode, has_room: Boolean(roomCode) });
      this.showInteractionHint(
        canNativeShare ? "Share panel opened." : this.mode === "room" && roomCode ? "Room link copied." : "Game link copied."
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      this.showInteractionHint("Share was blocked. You can still copy the page URL.");
    }
  }

  private async saveReplay(): Promise<void> {
    if (!this.state) {
      return;
    }
    try {
      let filename = `zerochess-${this.state.game_id}.txt`;
      let body = this.buildLiveReplayText(this.state);
      if (this.state.replay_ready) {
        const replay = await this.api.getReplay(this.state.game_id);
        filename = `zerochess-${replay.game_id}.pgn`;
        body = this.buildReplayFile(replay);
      }
      this.downloadText(filename, body);
      this.track("replay_saved", { mode: this.mode, finished: this.state.replay_ready });
      this.showInteractionHint(this.state.replay_ready ? "Replay saved." : "Match log saved.");
    } catch (error) {
      this.showInteractionHint(error instanceof Error ? error.message : "Replay could not be saved.");
    }
  }

  private buildReplayFile(replay: ReplayPayload): string {
    if (replay.pgn.trim()) {
      return replay.pgn;
    }
    return this.buildLiveReplayText({
      ...this.state!,
      game_id: replay.game_id,
      mode: replay.mode,
      variant: replay.variant,
      move_history: replay.move_history
    });
  }

  private buildLiveReplayText(state: GameState): string {
    const lines = [
      "ZeroChess Match Log",
      `Game: ${state.game_id}`,
      `Mode: ${this.labelMode(state.mode)}`,
      `Variant: ${this.labelVariant(state.variant)}`,
      `Status: ${state.status}`,
      `Seat: ${state.you_are ? this.labelColor(state.you_are) : "Spectator"}`,
      `FEN: ${state.fen}`,
      "",
      "Moves:"
    ];
    for (const move of state.move_history) {
      lines.push(`${move.ply}. ${this.actorLabel(move.player)} - ${move.san} (${move.uci})`);
    }
    if (state.move_history.length === 0) {
      lines.push("No moves recorded yet.");
    }
    return lines.join("\n");
  }

  private downloadText(filename: string, body: string): void {
    const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  private describeResultShareText(state: GameState): string {
    if (state.is_checkmate) {
      const winner = state.winner === "white" || state.winner === "black" ? this.actorLabel(state.winner) : "Draw";
      return `${winner} won a ZeroChess match in The Void.`;
    }
    if (state.is_stalemate) {
      return "A ZeroChess match ended in a draw.";
    }
    return "Playing ZeroChess in The Void.";
  }

  private resolveSiteViewFromPath(): SiteView {
    const path = window.location.pathname.replace(/\/+$/, "") || "/";
    if (path === "/faq") {
      return "faq";
    }
    return "play";
  }

  private navigateTo(view: SiteView): void {
    if (view !== "play" && this.boardFocusActive()) {
      void this.disableBoardFocus();
    }
    this.siteView = view;
    const targetPath = view === "play" ? "/" : `/${view}`;
    const targetUrl = `${targetPath}${window.location.hash}`;
    if (`${window.location.pathname}${window.location.hash}` !== targetUrl) {
      history.pushState(null, "", targetUrl);
    }
    this.renderSiteView();
  }

  private renderSiteView(): void {
    this.root.dataset.view = this.siteView;
    this.elements.navPlay.dataset.active = String(this.siteView === "play");
    this.elements.navFaq.dataset.active = String(this.siteView === "faq");
    this.elements.siteOverlay.dataset.open = String(this.siteView !== "play");
    this.elements.faqSection.hidden = this.siteView !== "faq";
    this.elements.siteSheetTitle.textContent = "How To Play";
  }

  private async handleHashChange(): Promise<void> {
    const roomCode = this.getRoomCodeFromHash();
    if (roomCode && roomCode !== this.state?.room_code) {
      this.elements.roomCode.value = roomCode;
      await this.joinRoom(roomCode);
      return;
    }
    if (!roomCode && this.mode === "room") {
      await this.startSoloGame();
    }
  }

  private getRoomCodeFromHash(): string | null {
    const match = window.location.hash.match(/^#room\/([A-Z0-9]{6})$/i);
    return match ? match[1].toUpperCase() : null;
  }

  private setRoomHash(roomCode: string): void {
    window.location.hash = `room/${roomCode}`;
  }

  private clearRoomHash(): void {
    history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
  }

  private async startSoloGame(): Promise<void> {
    this.soundboard.prime();
    this.closeRoomSocket();
    this.mode = "solo";
    this.roomSeat = null;
    this.clearRoomHash();
    this.connectionLabel = "Solo board ready";
    this.renderConnection();
    const state = await this.api.createSoloGame({
      side: this.elements.soloSide.value as SideChoice,
      difficulty: this.elements.difficulty.value as DifficultyPreset,
      variant: this.elements.variant.value as GameVariant,
      clock_preset: this.elements.clockPreset.value
    });
    this.track("solo_started", {
      difficulty: this.elements.difficulty.value,
      variant: this.elements.variant.value
    });
    this.applyState(state);
    this.elements.inviteUrl.textContent = "Create a room to generate an invite link.";
  }

  private async refreshState(): Promise<void> {
    if (!this.state) {
      return;
    }
    if (this.mode === "solo") {
      this.applyState(await this.api.getGame(this.state.game_id));
      return;
    }
    if (this.state.room_code) {
      this.applyState(await this.api.getRoom(this.state.room_code));
    }
  }

  private async createRoom(): Promise<void> {
    this.soundboard.prime();
    this.closeRoomSocket();
    const ticket = await this.api.createRoom({
      host_name: this.elements.playerName.value.trim() || "Host",
      mode: this.elements.roomMode.value as GameMode,
      variant: this.elements.variant.value as GameVariant,
      host_side: this.elements.roomSide.value as SideChoice,
      clock_preset: this.elements.clockPreset.value
    });
    this.mode = "room";
    this.roomSeat = null;
    this.elements.roomCode.value = ticket.room_code;
    this.elements.inviteUrl.textContent = ticket.invite_url;
    this.setRoomHash(ticket.room_code);
    this.track("room_created", { room_code: ticket.room_code, mode: ticket.state.mode });
    await this.openRoomSocket(ticket.room_code, ticket.host_token, this.elements.roomSide.value as SideChoice);
  }

  private async joinRoom(rawRoomCode: string): Promise<void> {
    this.soundboard.prime();
    const roomCode = rawRoomCode.trim().toUpperCase();
    if (!roomCode) {
      this.renderError("Enter a six-character invite code first.");
      return;
    }
    this.closeRoomSocket();
    this.mode = "room";
    this.roomSeat = null;
    this.setRoomHash(roomCode);
    await this.openRoomSocket(roomCode, null, "random");
    this.track("room_joined", { room_code: roomCode });
  }

  private async openRoomSocket(roomCode: string, token: string | null, seat: SideChoice): Promise<void> {
    const preflight = await this.api.getRoom(roomCode);
    this.applyState(preflight);
    const wsBase = this.resolveWebSocketBase();
    const params = new URLSearchParams({
      name: this.elements.playerName.value.trim() || "Player",
      seat
    });
    if (token) {
      params.set("token", token);
    }
    const socket = new WebSocket(`${wsBase}/ws/rooms/${roomCode}?${params.toString()}`);
    this.roomSocket = socket;
    this.connectionLabel = "Connecting to duel room...";
    this.renderConnection();
    socket.addEventListener("open", () => {
      this.connectionLabel = "Live room connected";
      this.renderConnection();
    });
    socket.addEventListener("message", (event) => {
      const payload = JSON.parse(event.data) as {
        type: string;
        seat?: ColorName | null;
        state?: GameState;
        detail?: string;
      };
      if (payload.type === "seat") {
        this.roomSeat = payload.seat ?? null;
        if (this.state) {
          this.applyState({ ...this.state, you_are: this.roomSeat });
        }
        return;
      }
      if (payload.type === "error") {
        this.assistPending = false;
        this.resetMovePending(true);
        this.syncSelection();
        this.elements.eventChip.textContent = "Action blocked";
        this.elements.rendererNote.textContent = payload.detail ?? "That action could not be completed.";
        this.renderAssistControls(this.state ? buildMatchTelemetry(this.state) : null);
        return;
      }
      if (payload.type === "state" && payload.state) {
        this.applyState({
          ...payload.state,
          you_are: this.roomSeat
        });
      }
    });
    socket.addEventListener("close", () => {
      this.assistPending = false;
      this.resetMovePending(true);
      this.syncSelection();
      if (this.mode === "room") {
        this.connectionLabel = "Room disconnected";
        this.renderConnection();
      }
    });
  }

  private resolveWebSocketBase(): string {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    if (window.location.port === "5173") {
      return `${protocol}//${window.location.host}`;
    }
    return this.config?.websocket_base ?? `${protocol}//${window.location.host}`;
  }

  private closeRoomSocket(): void {
    if (this.roomSocket) {
      this.roomSocket.close();
      this.roomSocket = null;
    }
    this.assistPending = false;
    this.resetMovePending(true);
  }

  private async handleSquarePress(square: string): Promise<void> {
    this.soundboard.prime();
    this.cursorSquare = square;
    this.syncCursor();
    if (!this.state) {
      return;
    }
    if (this.movePending) {
      this.showInteractionHint("Move syncing. Wait for the board to confirm the last action.");
      return;
    }
    const yourColor = this.currentPlayableColor();
    if (!yourColor || this.state.turn !== yourColor || this.state.status === "waiting") {
      this.showInteractionHint(
        !yourColor
          ? "Spectator view. Claim a seat to move."
          : this.state.status === "waiting"
            ? "Room is waiting for both seats."
            : `You are ${this.labelColor(yourColor)}. Wait for your turn.`
      );
      return;
    }
    const moveFromSelection = this.findMove(this.selectedSquare, square);
    if (moveFromSelection) {
      await this.submitMove(moveFromSelection);
      return;
    }
    const clickedPiece = this.state.pieces.find((piece) => piece.square === square && piece.color === yourColor);
    if (clickedPiece) {
      this.selectedSquare = this.selectedSquare === square ? null : square;
      if (this.selectedSquare) {
        this.soundboard.play("select");
      }
      const routesFromPiece = this.state.legal_moves.filter((move) => move.from_square === square);
      this.showInteractionHint(
        this.selectedSquare
          ? routesFromPiece.length > 0
            ? `${this.labelPiece(clickedPiece.kind)} selected on ${square.toUpperCase()}. ${routesFromPiece.length} route${routesFromPiece.length === 1 ? "" : "s"} ready.`
            : `${this.labelPiece(clickedPiece.kind)} selected on ${square.toUpperCase()}. No routes yet; this piece is blocked right now.`
          : "Selection cleared."
      );
      this.syncSelection();
      this.renderQuickSelect();
      this.renderMoveRouter();
      return;
    }
    if (this.selectedSquare) {
      this.showInteractionHint("Pick a glowing target or choose another piece.");
      this.syncSelection();
      this.renderQuickSelect();
      this.renderMoveRouter();
      return;
    }
    this.syncSelection();
    this.renderQuickSelect();
    this.renderMoveRouter();
  }

  private currentPlayableColor(): ColorName | null {
    if (this.mode === "room") {
      return this.roomSeat;
    }
    return this.state?.you_are ?? null;
  }

  private findMove(fromSquare: string | null, toSquare: string): MoveOption | null {
    if (!fromSquare || !this.state) {
      return null;
    }
    const exact = this.state.legal_moves.find(
      (move) => move.from_square === fromSquare && move.to_square === toSquare && move.promotion === "queen"
    );
    if (exact) {
      return exact;
    }
    return (
      this.state.legal_moves.find((move) => move.from_square === fromSquare && move.to_square === toSquare) ?? null
    );
  }

  private async submitMove(move: MoveOption): Promise<void> {
    this.soundboard.prime();
    if (!this.state || this.movePending) {
      return;
    }
    this.track("move_played", { uci: move.uci, mode: this.mode });
    this.beginMovePending(move);
    try {
      if (this.mode === "room") {
        if (!this.roomSocket || this.roomSocket.readyState !== WebSocket.OPEN) {
          throw new Error("Room link went idle. Press Refresh or rejoin the room.");
        }
        this.roomSocket.send(JSON.stringify({ type: "move", uci: move.uci }));
        this.scheduleRoomMoveRecovery();
        return;
      }
      const nextState = await this.api.playSoloMove(this.state.game_id, move.uci);
      this.applyState(nextState);
    } catch (error) {
      this.resetMovePending(true);
      this.syncSelection();
      this.renderAssistControls(this.state ? buildMatchTelemetry(this.state) : null);
      this.showInteractionHint(error instanceof Error ? error.message : "Move could not be completed.");
    }
  }

  private async requestAssistMove(): Promise<void> {
    this.soundboard.prime();
    if (!this.state || this.assistPending) {
      return;
    }
    const yourColor = this.currentPlayableColor();
    if (!yourColor) {
      this.showInteractionHint("Spectators cannot hand a move to the AI.");
      return;
    }
    if (this.state.status !== "active") {
      this.showInteractionHint("The duel needs to be active before AI assist can move.");
      return;
    }
    if (this.state.turn !== yourColor) {
      this.showInteractionHint(`You are ${this.labelColor(yourColor)}. Wait for your turn.`);
      return;
    }

    this.assistPending = true;
    this.renderAssistControls(buildMatchTelemetry(this.state));
    this.elements.eventChip.textContent = "Oracle assist";
    this.elements.rendererNote.textContent = "Local AI is choosing a move for your side...";
    this.track("ai_assist_requested", { mode: this.mode, seat: yourColor });

    try {
      if (this.mode === "room") {
        this.roomSocket?.send(JSON.stringify({ type: "auto_move" }));
        return;
      }
      const nextState = await this.api.requestSoloAssist(this.state.game_id);
      this.applyState(nextState);
    } catch (error) {
      this.assistPending = false;
      this.renderAssistControls(buildMatchTelemetry(this.state));
      this.showInteractionHint(error instanceof Error ? error.message : "AI assist could not move.");
    }
  }

  private applyState(state: GameState): void {
    const previousState = this.state;
    this.assistPending = false;
    this.state = {
      ...state,
      you_are: this.mode === "room" ? this.roomSeat : state.you_are
    };
    this.resetMovePending(false);
    this.boardRenderer?.setGameState(this.state);
    if (this.selectedSquare) {
      const canKeep = this.state.legal_moves.some((move) => move.from_square === this.selectedSquare);
      if (!canKeep) {
        this.selectedSquare = null;
      }
    }
    this.cursorSquare = this.resolveCursorSquare(this.cursorSquare);
    this.syncSelection();
    this.syncCursor();
    this.renderState();
    this.renderQuickSelect();
    this.renderMoveRouter();
    this.syncClockTicker();
    this.playStateAudio(previousState, this.state);
  }

  private syncSelection(): void {
    const legalMoves =
      this.selectedSquare && this.state
        ? this.state.legal_moves.filter((move) => move.from_square === this.selectedSquare)
        : [];
    this.boardRenderer?.setSelection(this.selectedSquare, legalMoves);
  }

  private syncCursor(): void {
    this.boardRenderer?.setCursorSquare(this.cursorSquare);
  }

  private resolveCursorSquare(preferred: string | null): string | null {
    if (preferred && this.state && this.squareExists(preferred)) {
      return preferred;
    }
    if (this.selectedSquare && this.squareExists(this.selectedSquare)) {
      return this.selectedSquare;
    }
    const lastTo = this.state?.last_move?.to_square;
    if (lastTo && this.squareExists(lastTo)) {
      return lastTo;
    }
    const activeMoves = this.currentLegalRoutes();
    if (activeMoves.length > 0) {
      return activeMoves[0].from_square;
    }
    const playable = this.currentPlayableColor();
    if (playable && this.state) {
      const king = this.state.pieces.find((piece) => piece.color === playable && piece.kind === "king");
      if (king) {
        return king.square;
      }
      return this.state.pieces.find((piece) => piece.color === playable)?.square ?? null;
    }
    return this.state?.pieces[0]?.square ?? "e2";
  }

  private moveCursor(direction: CursorDirection): void {
    if (!this.state) {
      return;
    }
    const current = this.resolveCursorSquare(this.cursorSquare);
    if (!current) {
      return;
    }
    const next = this.nextSquareFromView(current, direction);
    if (!next) {
      return;
    }
    this.cursorSquare = next;
    this.syncCursor();
    this.showInteractionHint(`Cursor on ${next.toUpperCase()}.`);
  }

  private scrollPanelIntoView(panel: HTMLElement): void {
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  private handleBoardTouchStart = (event: TouchEvent): void => {
    if (!this.coarsePointer || event.touches.length !== 1) {
      this.touchGestureStart = null;
      return;
    }
    const touch = event.touches[0];
    this.touchGestureStart = { x: touch.clientX, y: touch.clientY, at: Date.now() };
  };

  private handleBoardTouchEnd = (event: TouchEvent): void => {
    if (!this.coarsePointer || !this.touchGestureStart || event.changedTouches.length !== 1) {
      this.touchGestureStart = null;
      return;
    }
    const touch = event.changedTouches[0];
    const dx = touch.clientX - this.touchGestureStart.x;
    const dy = touch.clientY - this.touchGestureStart.y;
    const elapsed = Date.now() - this.touchGestureStart.at;
    this.touchGestureStart = null;
    if (elapsed > 520) {
      return;
    }
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < 44) {
      return;
    }
    if (absX >= absY) {
      this.moveCursor(dx > 0 ? "right" : "left");
      return;
    }
    this.moveCursor(dy > 0 ? "down" : "up");
  };

  private nextSquareFromView(square: string, direction: CursorDirection): string | null {
    const files = "abcdefgh";
    const fileIndex = files.indexOf(square[0]);
    const rankIndex = Number(square[1]) - 1;
    if (fileIndex < 0 || rankIndex < 0) {
      return null;
    }
    const orientation = this.state?.you_are === "black" ? "black" : "white";
    const fileDelta =
      direction === "left"
        ? orientation === "white"
          ? -1
          : 1
        : direction === "right"
          ? orientation === "white"
            ? 1
            : -1
          : 0;
    const rankDelta =
      direction === "up"
        ? orientation === "white"
          ? 1
          : -1
        : direction === "down"
          ? orientation === "white"
            ? -1
            : 1
          : 0;
    const nextFile = fileIndex + fileDelta;
    const nextRank = rankIndex + rankDelta;
    if (nextFile < 0 || nextFile > 7 || nextRank < 0 || nextRank > 7) {
      return square;
    }
    return `${files[nextFile]}${nextRank + 1}`;
  }

  private async activateCursorSquare(): Promise<void> {
    const square = this.resolveCursorSquare(this.cursorSquare);
    if (!square) {
      return;
    }
    await this.handleSquarePress(square);
  }

  private clearSelectionFromRouter(): void {
    this.selectedSquare = null;
    this.cursorSquare = this.resolveCursorSquare(this.cursorSquare);
    this.syncSelection();
    this.syncCursor();
    this.renderQuickSelect();
    this.renderMoveRouter();
    this.showInteractionHint("Selection cleared.");
  }

  private currentLegalRoutes(): MoveOption[] {
    if (!this.state) {
      return [];
    }
    const playable = this.currentPlayableColor();
    return this.state.legal_moves.filter((move) => {
      if (!playable) {
        return true;
      }
      const piece = this.state?.pieces.find((entry) => entry.square === move.from_square);
      return piece?.color === playable;
    });
  }

  private movesFromSquare(square: string | null): MoveOption[] {
    if (!square || !this.state) {
      return [];
    }
    return this.state.legal_moves.filter((move) => move.from_square === square);
  }

  private isHomeCommander(piece: PieceView): boolean {
    const homeRank = piece.color === "white" ? "1" : "8";
    return piece.kind !== "pawn" && piece.square.endsWith(homeRank);
  }

  private interactivePieceBucket(piece: PieceView, moveSources: Set<string>): number {
    if (this.selectedSquare === piece.square) {
      return 0;
    }
    if (this.isHomeCommander(piece)) {
      return moveSources.has(piece.square) ? 1 : 2;
    }
    if (moveSources.has(piece.square) && piece.kind !== "pawn") {
      return 3;
    }
    if (moveSources.has(piece.square)) {
      return 4;
    }
    return piece.kind === "pawn" ? 6 : 5;
  }

  private currentInteractivePieces(): PieceView[] {
    if (!this.state) {
      return [];
    }
    const playable = this.currentPlayableColor();
    if (!playable) {
      return [];
    }
    const moveSources = new Set(this.currentLegalRoutes().map((move) => move.from_square));
    return this.state.pieces
      .filter((piece) => piece.color === playable)
      .slice()
      .sort((left, right) => {
        const leftBucket = this.interactivePieceBucket(left, moveSources);
        const rightBucket = this.interactivePieceBucket(right, moveSources);
        if (leftBucket !== rightBucket) {
          return leftBucket - rightBucket;
        }
        const leftCommander = this.isHomeCommander(left);
        const rightCommander = this.isHomeCommander(right);
        if (leftCommander || rightCommander) {
          const leftKey = leftCommander ? this.commanderSortKey(left.kind) : 99;
          const rightKey = rightCommander ? this.commanderSortKey(right.kind) : 99;
          if (leftKey !== rightKey) {
            return leftKey - rightKey;
          }
        }
        if (left.kind !== right.kind) {
          return this.commanderSortKey(left.kind) - this.commanderSortKey(right.kind);
        }
        return this.compareSquares(left.square, right.square);
      });
  }

  private renderMoveRouter(): void {
    this.elements.routerPieces.innerHTML = "";
    this.elements.routerTargets.innerHTML = "";
    this.elements.boardRouteTargets.innerHTML = "";
    if (!this.coarsePointer) {
      this.elements.routerHint.textContent =
        "Board-first mode is live on desktop. Use the board directly, or switch to keyboard routing if you want precision.";
      return;
    }
    if (!this.state) {
      this.elements.routerHint.textContent = "Board is loading.";
      return;
    }

    const playable = this.currentPlayableColor();
    const pieceRoutes = new Map<string, MoveOption[]>();
    for (const move of this.currentLegalRoutes()) {
      const bucket = pieceRoutes.get(move.from_square) ?? [];
      bucket.push(move);
      pieceRoutes.set(move.from_square, bucket);
    }

    const interactivePieces = this.currentInteractivePieces();
    const pieceSquares = interactivePieces.map((piece) => piece.square);
    for (const piece of interactivePieces) {
      const routes = this.movesFromSquare(piece.square);
      const button = document.createElement("button");
      button.type = "button";
      button.className = `route-chip${routes.length === 0 ? " route-chip-blocked" : ""}`;
      button.dataset.active = String(this.selectedSquare === piece.square);
      button.dataset.blocked = String(routes.length === 0);
      button.innerHTML = `<strong>${this.routeGlyph(piece.kind)} ${piece.square.toUpperCase()}</strong><span>${routes.length > 0 ? `${routes.length} route${routes.length === 1 ? "" : "s"} ready` : "Blocked right now"}</span>`;
      button.addEventListener("click", () => {
        this.cursorSquare = piece.square;
        void this.handleSquarePress(piece.square);
      });
      this.elements.routerPieces.appendChild(button);
    }

    const selectedMoves = this.movesFromSquare(this.selectedSquare);
    for (const move of selectedMoves) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `route-chip route-chip-target${move.capture ? " route-chip-target-capture" : ""}`;
      button.innerHTML = `<strong>${move.san}</strong><span>${move.to_square.toUpperCase()}${move.note ? ` · ${move.note}` : ""}</span>`;
      button.addEventListener("click", () => {
        this.cursorSquare = move.to_square;
        void this.submitMove(move);
      });
      this.elements.routerTargets.appendChild(button);
    }
    this.renderBoardRouteStrip(selectedMoves, playable);

    if (!playable) {
      this.elements.routerHint.textContent = "Spectator view. Claim a seat to unlock move routes.";
      return;
    }
    if (this.state.status === "waiting") {
      this.elements.routerHint.textContent = "Room is waiting for both seats before the clock and routes go live.";
      return;
    }
    if (pieceSquares.length === 0) {
      this.elements.routerHint.textContent = "No legal routes available from this position.";
      return;
    }
    if (!this.selectedSquare) {
      this.elements.routerHint.textContent =
        "Tap the command deck or a board square to reveal legal move paths. Back-rank commanders stay available here even when blocked.";
      return;
    }
    if (selectedMoves.length === 0) {
      this.elements.routerHint.textContent = `${this.selectedSquare.toUpperCase()} is blocked right now. Open a lane or pick another piece.`;
      return;
    }
    this.elements.routerHint.textContent = `${selectedMoves.length} routes open from ${this.selectedSquare.toUpperCase()}.`;
  }

  private renderBoardRouteStrip(selectedMoves: MoveOption[], playable: ColorName | null): void {
    this.elements.boardRouteTargets.innerHTML = "";
    if (!this.coarsePointer) {
      return;
    }
    const status = document.createElement("span");
    status.className = "quick-chip quick-chip-muted";

    if (!this.state) {
      return;
    }
    if (!playable) {
      status.textContent = "Spectator";
      this.elements.boardRouteTargets.appendChild(status);
      return;
    }
    if (this.state.status !== "active") {
      status.textContent = "Waiting";
      this.elements.boardRouteTargets.appendChild(status);
      return;
    }
    if (this.state.turn !== playable) {
      status.textContent = "Opponent turn";
      this.elements.boardRouteTargets.appendChild(status);
      return;
    }
    if (this.movePending) {
      status.textContent = "Syncing";
      this.elements.boardRouteTargets.appendChild(status);
      return;
    }
    if (!this.selectedSquare) {
      status.textContent = "Select from deck";
      this.elements.boardRouteTargets.appendChild(status);
      return;
    }
    if (selectedMoves.length === 0) {
      status.textContent = `${this.selectedSquare.toUpperCase()} blocked`;
      this.elements.boardRouteTargets.appendChild(status);
      return;
    }

    for (const move of selectedMoves) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `route-chip route-chip-target route-chip-inline${move.capture ? " route-chip-target-capture" : ""}`;
      button.innerHTML = `<strong>${move.san}</strong><span>${move.to_square.toUpperCase()}${move.note ? ` · ${move.note}` : ""}</span>`;
      button.addEventListener("click", () => {
        this.cursorSquare = move.to_square;
        void this.submitMove(move);
      });
      this.elements.boardRouteTargets.appendChild(button);
    }
  }

  private renderQuickSelect(): void {
    this.elements.quickSelect.innerHTML = "";
    const compact3dDeck = !this.coarsePointer && this.rendererMode === "3d";
    if (!this.coarsePointer && !compact3dDeck) {
      return;
    }
    if (!this.state) {
      return;
    }
    const playable = this.currentPlayableColor();
    if (!playable || this.state.status !== "active" || this.state.turn !== playable || this.movePending) {
      const status = document.createElement("span");
      status.className = `quick-chip quick-chip-muted${compact3dDeck ? " quick-chip-rail quick-chip-rail-muted" : ""}`;
      status.textContent =
        !playable ? "Spectator" : this.state.status !== "active" ? "Waiting" : this.state.turn !== playable ? "Opponent turn" : "Syncing";
      this.elements.quickSelect.appendChild(status);
      return;
    }

    const interactivePieces = this.currentInteractivePieces();
    const moveSources = new Set(this.currentLegalRoutes().map((move) => move.from_square));
    const selectedPiece = interactivePieces.find((piece) => piece.square === this.selectedSquare) ?? null;
    const commanders = interactivePieces.filter((piece) => this.isHomeCommander(piece));
    const mobilePieces = interactivePieces.filter(
      (piece) => moveSources.has(piece.square) && !this.isHomeCommander(piece)
    );
    const blockedOfficers = interactivePieces.filter(
      (piece) => !moveSources.has(piece.square) && piece.kind !== "pawn" && !this.isHomeCommander(piece)
    );
    const compactDeckPieces = interactivePieces.filter(
      (piece) => this.isHomeCommander(piece) || piece.square === this.selectedSquare
    );
    const maxChips = this.coarsePointer ? 8 : compact3dDeck ? 6 : 12;
    const shown: PieceView[] = [];
    const seenSquares = new Set<string>();
    const candidates = compact3dDeck
      ? [...(selectedPiece ? [selectedPiece] : []), ...compactDeckPieces]
      : [...(selectedPiece ? [selectedPiece] : []), ...commanders, ...mobilePieces, ...blockedOfficers];
    for (const candidate of candidates) {
      if (seenSquares.has(candidate.square)) {
        continue;
      }
      shown.push(candidate);
      seenSquares.add(candidate.square);
      if (shown.length >= maxChips) {
        break;
      }
    }
    for (const piece of shown) {
      const routes = this.movesFromSquare(piece.square);
      const button = document.createElement("button");
      button.type = "button";
      button.className = `quick-chip${compact3dDeck ? " quick-chip-rail" : ""}`;
      button.dataset.active = String(this.selectedSquare === piece.square);
      button.dataset.blocked = String(routes.length === 0);
      button.innerHTML = compact3dDeck
        ? `<strong>${this.routeGlyph(piece.kind)}</strong><span>${piece.square.toUpperCase()}${routes.length === 0 ? " · hold" : ""}</span>`
        : `<strong>${this.routeGlyph(piece.kind)} ${piece.square.toUpperCase()}</strong><span>${routes.length > 0 ? `${routes.length} move${routes.length === 1 ? "" : "s"}` : "blocked"}</span>`;
      button.addEventListener("click", () => {
        this.cursorSquare = piece.square;
        void this.handleSquarePress(piece.square);
      });
      this.elements.quickSelect.appendChild(button);
    }
    if (shown.length === 0) {
      const empty = document.createElement("span");
      empty.className = "quick-chip quick-chip-muted";
      empty.textContent = "No routes";
      this.elements.quickSelect.appendChild(empty);
    }
  }

  private commanderSortKey(kind: string): number {
    switch (kind) {
      case "king":
        return 0;
      case "queen":
        return 1;
      case "rook":
        return 2;
      case "bishop":
        return 3;
      case "knight":
        return 4;
      default:
        return 9;
    }
  }

  private routeGlyph(kind: string): string {
    switch (kind) {
      case "pawn":
        return "P";
      case "knight":
        return "N";
      case "bishop":
        return "B";
      case "rook":
        return "R";
      case "queen":
        return "Q";
      case "king":
        return "K";
      default:
        return "?";
    }
  }

  private compareSquares(left: string, right: string): number {
    const orientation = this.state?.you_are === "black" ? "black" : "white";
    const rankScore = (value: string) =>
      orientation === "white" ? Number(value[1]) : 9 - Number(value[1]);
    if (rankScore(left) !== rankScore(right)) {
      return rankScore(left) - rankScore(right);
    }
    return left.localeCompare(right);
  }

  private squareExists(square: string): boolean {
    return /^[a-h][1-8]$/i.test(square);
  }

  private syncClockTicker(): void {
    if (this.clockTickHandle !== null) {
      window.clearInterval(this.clockTickHandle);
      this.clockTickHandle = null;
    }
    this.lastClockSyncAt = Date.now();
    this.renderClockTelemetry(this.state?.clock ?? null);
    if (!this.state?.clock || this.state.clock.mode === "off" || !this.state.clock.running || this.state.status !== "active") {
      return;
    }
    this.clockTickHandle = window.setInterval(() => {
      this.renderClockTelemetry(this.state?.clock ?? null);
    }, 250);
  }

  private renderClockTelemetry(clock: ClockState | null): void {
    if (!clock) {
      this.elements.whiteClock.textContent = "--:--";
      this.elements.blackClock.textContent = "--:--";
      this.elements.timerBadge.textContent = "Untimed";
      return;
    }
    const { whiteMs, blackMs } = this.projectClockState(clock);
    this.elements.whiteClock.textContent = this.formatClock(whiteMs);
    this.elements.blackClock.textContent = this.formatClock(blackMs);
    const activeLabel = clock.mode === "countdown" ? "Countdown" : clock.mode === "on_the_clock" ? "On The Clock" : "Untimed";
    const lowTimeColor =
      whiteMs <= clock.warning_ms ? "white" : blackMs <= clock.warning_ms ? "black" : null;
    const runningText = clock.running ? `${this.scoreboardName(clock.running)} live` : "Paused";
    this.elements.timerBadge.textContent =
      clock.flagged
        ? `${this.scoreboardName(clock.flagged)} flagged`
        : `${activeLabel} • ${runningText}${lowTimeColor ? ` • ${this.scoreboardName(lowTimeColor as ColorName)} low` : ""}`;
    this.elements.whiteCard.dataset.lowtime = String(whiteMs <= clock.warning_ms && clock.warning_ms > 0);
    this.elements.blackCard.dataset.lowtime = String(blackMs <= clock.warning_ms && clock.warning_ms > 0);
  }

  private renderMobileBattleBar(telemetry: MatchTelemetry | null): void {
    if (!this.state || !telemetry) {
      this.elements.mobileYou.textContent = "Seat syncing";
      this.elements.mobileTurn.textContent = "Loading";
      this.elements.mobileLead.textContent = "Board level";
      this.elements.mobileClock.textContent = "Untimed";
      return;
    }
    const yourColor = this.currentPlayableColor();
    this.elements.mobileYou.textContent = yourColor
      ? `${this.displaySeatName(yourColor)} • ${this.labelColor(yourColor)}`
      : this.mode === "room"
        ? "Spectator"
        : "Human";
    this.elements.mobileTurn.textContent =
      this.state.status === "waiting" ? "Waiting for duel" : `${this.actorLabel(this.state.turn)} to move`;
    this.elements.mobileLead.textContent = this.describeAdvantage(telemetry);
    if (!this.state.clock) {
      this.elements.mobileClock.textContent = "Untimed";
      return;
    }
    const projected = this.projectClockState(this.state.clock);
    const focusColor = yourColor ?? this.state.turn;
    const focusMs = focusColor === "white" ? projected.whiteMs : projected.blackMs;
    this.elements.mobileClock.textContent = this.state.clock.flagged
      ? `${this.scoreboardName(this.state.clock.flagged)} flagged`
      : `${this.state.clock.label} · ${this.formatClock(focusMs)}`;
  }

  private projectClockState(clock: ClockState): { whiteMs: number; blackMs: number } {
    let whiteMs = clock.white_ms;
    let blackMs = clock.black_ms;
    if (clock.running && this.state?.status === "active" && !clock.flagged) {
      const delta = Math.max(0, Date.now() - this.lastClockSyncAt);
      if (clock.running === "white") {
        whiteMs = Math.max(0, whiteMs - delta);
      } else {
        blackMs = Math.max(0, blackMs - delta);
      }
    }
    return { whiteMs, blackMs };
  }

  private formatClock(ms: number): string {
    const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const hours = Math.floor(minutes / 60);
    if (hours > 0) {
      const minuteRemainder = minutes % 60;
      return `${hours}:${String(minuteRemainder).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    }
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  }

  private renderState(): void {
    if (!this.state) {
      return;
    }
    const telemetry = buildMatchTelemetry(this.state);
    const meterWidths = advantageWidths(telemetry.materialDelta);
    this.elements.statusHeadline.textContent = this.buildStatusHeadline(this.state);
    this.elements.statusCopy.textContent = this.buildStatusCopy(this.state, telemetry.situationLabel);
    this.elements.phaseChip.textContent = telemetry.phaseLabel;
    this.elements.turnBadge.textContent = `${this.actorLabel(this.state.turn)} to move`;
    this.elements.modeBadge.textContent = `${this.labelMode(this.state.mode)} • ${this.labelVariant(this.state.variant)}`;
    this.elements.eventChip.textContent = this.buildEventChip(this.state);
    this.elements.advantageLabel.textContent = this.describeAdvantage(telemetry);
    this.elements.boardScoreInline.textContent = this.describeAdvantage(telemetry);
    this.elements.whiteAdvantageFill.style.width = `${meterWidths.white}%`;
    this.elements.blackAdvantageFill.style.width = `${meterWidths.black}%`;
    this.renderDuelistTelemetry(telemetry);
    this.renderAssistControls(telemetry);
    this.renderConnection();
    this.renderRendererControls();
    this.renderOracleStatus("heuristic", null, false);
    this.renderCoaching(this.state.coaching);
    this.renderClockTelemetry(this.state.clock);
    this.renderMobileBattleBar(telemetry);
    this.renderQuickSelect();
    this.renderMoveRouter();
    void this.refreshOracleOverlay();
  }

  private renderAssistControls(telemetry: MatchTelemetry | null): void {
    const yourColor = this.currentPlayableColor();
    if (!telemetry || !this.state) {
      this.elements.sideBadge.textContent = "Seat syncing";
      this.elements.scoreBadge.textContent = "Scoreboard loading";
      this.elements.assistMove.disabled = true;
      this.elements.assistMove.textContent = "AI Play This Turn";
      this.elements.mobileAssist.disabled = true;
      this.elements.mobileAssist.textContent = "AI Turn";
      return;
    }

    this.elements.sideBadge.textContent = yourColor
      ? this.mode === "solo"
        ? `${this.displaySeatName(yourColor)} • ${this.labelColor(yourColor)}`
        : `You are ${this.labelColor(yourColor)}`
      : this.mode === "room"
        ? "Spectating"
        : "Seat syncing";
    const whiteName = this.scoreboardName("white");
    const blackName = this.scoreboardName("black");
    const lead = this.describeAdvantage(telemetry);
    this.elements.scoreBadge.textContent = `${whiteName} ${telemetry.white.material.toFixed(1)} • ${blackName} ${telemetry.black.material.toFixed(1)} • ${lead}`;

    const canAskAssist = Boolean(
      this.state.status === "active" && yourColor && this.state.turn === yourColor && !this.movePending
    );
    this.elements.assistMove.disabled = !canAskAssist || this.assistPending;
    if (this.movePending) {
      this.elements.assistMove.textContent = "Move syncing...";
    } else if (this.assistPending) {
      this.elements.assistMove.textContent = "AI moving...";
    } else if (canAskAssist) {
      this.elements.assistMove.textContent = this.mode === "room" ? "AI Move For Me" : "AI Play This Turn";
    } else if (!yourColor) {
      this.elements.assistMove.textContent = "AI Needs A Seat";
    } else if (this.state.status === "waiting") {
      this.elements.assistMove.textContent = "Waiting For Duel";
    } else {
      this.elements.assistMove.textContent = `Waiting For ${this.actorLabel(this.state.turn)}`;
    }
    this.elements.mobileAssist.disabled = this.elements.assistMove.disabled;
    this.elements.mobileAssist.textContent = this.assistPending
      ? "AI..."
      : canAskAssist
        ? "AI Turn"
        : !yourColor
          ? "Spectate"
          : "Wait";

    this.elements.whiteCard.dataset.focus = yourColor === "white" ? "you" : "other";
    this.elements.blackCard.dataset.focus = yourColor === "black" ? "you" : "other";
    this.elements.whiteCard.dataset.turn = this.state.status === "active" && this.state.turn === "white" ? "active" : "idle";
    this.elements.blackCard.dataset.turn = this.state.status === "active" && this.state.turn === "black" ? "active" : "idle";
    this.elements.whiteCard.dataset.leading = telemetry.leader === "white" ? "true" : "false";
    this.elements.blackCard.dataset.leading = telemetry.leader === "black" ? "true" : "false";
  }

  private renderCoaching(coaching: GameState["coaching"]): void {
    const state = this.state;
    if (!state) {
      return;
    }
    const playableColor = this.currentPlayableColor();
    const canUseSafeMoves = Boolean(
      state.status === "active" && playableColor && state.turn === playableColor && !this.movePending && !this.assistPending
    );
    this.elements.coachHeadline.textContent = coaching.headline;
    this.elements.coachSummary.textContent = coaching.summary;
    this.populateList(this.elements.tips, coaching.tips, "Stay flexible and look for simple improving moves.");
    this.populateList(
      this.elements.warnings,
      coaching.warnings,
      "No immediate tactical alarm bells from the coach."
    );

    this.elements.safeMoves.innerHTML = "";
    for (const move of coaching.safe_moves) {
      const button = document.createElement("button");
      button.className = "safe-move";
      button.type = "button";
      button.disabled = !canUseSafeMoves;
      button.innerHTML = `<strong>${move.san}</strong><span>${move.note ?? "Calm and playable."}</span>`;
      button.addEventListener("click", () => void this.submitMove(move));
      this.elements.safeMoves.appendChild(button);
    }
    if (coaching.safe_moves.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "Safe move suggestions appear when it is your turn.";
      this.elements.safeMoves.appendChild(empty);
    }

    this.elements.moveFeed.innerHTML = "";
    for (const move of state.move_history.slice(-16)) {
      const item = document.createElement("li");
      const mover = this.mode === "solo" ? this.actorLabel(move.player) : this.displaySeatName(move.player);
      item.textContent = `${mover}: ${move.san}`;
      this.elements.moveFeed.appendChild(item);
    }
    if (state.move_history.length === 0) {
      const item = document.createElement("li");
      item.className = "empty-state";
      item.textContent = "No moves yet. Claim the center and get your king safe.";
      this.elements.moveFeed.appendChild(item);
    }

    this.elements.players.innerHTML = "";
    if (this.mode === "solo") {
      for (const seat of ["white", "black"] as const) {
        const item = document.createElement("li");
        item.textContent = `${this.displaySeatName(seat)} • ${this.labelColor(seat)}`;
        this.elements.players.appendChild(item);
      }
    } else {
      for (const player of state.players) {
        const item = document.createElement("li");
        const seat = player.seat ? ` • ${player.seat}` : "";
        const host = player.is_host ? " • host" : "";
        item.textContent = `${player.name}${seat}${host}`;
        this.elements.players.appendChild(item);
      }
    }
    if (this.mode !== "solo" && state.players.length === 0) {
      const waiting = document.createElement("li");
      waiting.className = "empty-state";
      waiting.textContent = "Waiting for players to connect.";
      this.elements.players.appendChild(waiting);
    }
  }

  private async refreshOracleOverlay(): Promise<void> {
    if (!this.state) {
      return;
    }
    const signature = this.mode === "room" ? `room:${this.state.room_code}:${this.state.fen}:${this.roomSeat ?? "spectator"}` : `solo:${this.state.game_id}:${this.state.fen}`;
    if (signature === this.oracleSignature) {
      return;
    }
    this.oracleSignature = signature;
    const requestId = ++this.oracleRequestId;
    const cached = this.oracleOverlayCache.get(signature);
    if (cached) {
      this.applyOracleOverlay(cached, requestId, signature);
      return;
    }
    if (!this.shouldRequestOracleOverlay()) {
      return;
    }
    try {
      const overlay =
        this.mode === "room" && this.state.room_code
          ? await this.api.getRoomOracle(this.state.room_code, this.roomSeat)
          : await this.api.getGameOracle(this.state.game_id);
      this.oracleOverlayCache.set(signature, overlay);
      while (this.oracleOverlayCache.size > 48) {
        this.oracleOverlayCache.delete(this.oracleOverlayCache.keys().next().value as string);
      }
      this.applyOracleOverlay(overlay, requestId, signature);
    } catch {
      if (requestId === this.oracleRequestId && signature === this.oracleSignature) {
        this.elements.rendererNote.textContent =
          this.rendererMode === "3d" ? `Void 3D live · ${this.elements.quality.value}` : "War Room live";
      }
    }
  }

  private applyOracleOverlay(overlay: OracleOverlayResponse, requestId: number, signature: string): void {
    if (!this.state || requestId !== this.oracleRequestId || signature !== this.oracleSignature) {
      return;
    }
    this.renderOracleStatus(overlay.source, overlay.model, overlay.cached);
    this.renderCoaching({
      ...overlay.coaching,
      safe_moves: this.state.coaching.safe_moves
    });
    const sourceTag = overlay.source === "tiny-llm" ? "Hybrid Coach" : "In-House Coach";
    this.elements.rendererNote.textContent =
      this.rendererMode === "3d"
        ? `Void 3D live · ${this.elements.quality.value} · ${sourceTag}`
        : `War Room live · ${sourceTag}`;
  }

  private renderOracleStatus(source: OracleOverlayResponse["source"] | "offline", model: string | null, cached: boolean): void {
    const chip = this.elements.oracleSource;
    if (source === "tiny-llm") {
      chip.className = "oracle-chip oracle-chip-tiny";
      chip.textContent = cached ? "Hybrid Coach Cache" : "Hybrid Coach Live";
      this.elements.oracleModel.textContent = model
        ? `${this.prettyOracleModel(model)} refining the in-house coach locally`
        : "Local refinement online";
      return;
    }
    if (source === "offline") {
      chip.className = "oracle-chip oracle-chip-offline";
      chip.textContent = "Coach Fallback";
      this.elements.oracleModel.textContent = "Tiny model paused. In-house coaching is still active.";
      return;
    }
    chip.className = "oracle-chip oracle-chip-heuristic";
    chip.textContent = "In-House Coach";
    this.elements.oracleModel.textContent = "Rules, engine pressure, and safe moves are live.";
  }

  private shouldRequestOracleOverlay(): boolean {
    if (!this.state) {
      return false;
    }
    if (this.state.status !== "active" || this.movePending || this.assistPending) {
      return false;
    }
    const moveCount = this.state.move_history.length;
    const playable = this.currentPlayableColor();
    const yourTurn = Boolean(playable && this.state.turn === playable);
    if (this.state.in_check || this.state.is_checkmate || this.state.is_stalemate) {
      return true;
    }
    if (yourTurn && this.state.coaching.safe_moves.length > 0) {
      return true;
    }
    if (moveCount < 6) {
      return true;
    }
    if (this.performanceProfile === "low") {
      return moveCount % 8 === 0;
    }
    return moveCount % 6 === 0;
  }

  private prettyOracleModel(model: string): string {
    return model
      .replace(/-Q4_K_M\.gguf$/i, "")
      .replace(/\.gguf$/i, "")
      .replace(/[-_]+/g, " ");
  }

  private buildStatusHeadline(state: GameState): string {
    if (state.clock?.flagged) {
      return `${this.scoreboardName(state.clock.flagged)} flagged on time`;
    }
    if (state.is_checkmate) {
      if (state.winner === "white" || state.winner === "black") {
        return `${this.displaySeatName(state.winner)} wins`;
      }
      return "Draw";
    }
    if (state.status === "waiting") {
      return `Room ${state.room_code ?? ""} is open`;
    }
    if (state.in_check) {
      return `${this.actorLabel(state.turn)} king in check`;
    }
    const playable = this.currentPlayableColor();
    if (playable && playable === state.turn) {
      return "Your move";
    }
    return `${this.actorLabel(state.turn)} to move`;
  }

  private buildStatusCopy(state: GameState, situationLabel: string): string {
    const playable = this.currentPlayableColor();
    const roleCopy =
      playable && this.mode === "solo"
        ? `You are ${this.displaySeatName(playable)} on ${this.labelColor(playable)}.`
        : playable
          ? `You are ${this.labelColor(playable)}.`
          : this.mode === "room"
            ? "Spectator view."
            : "";
    if (state.status === "waiting") {
      return `${roleCopy} Share the portal. Two seats wake the board.`.trim();
    }
    if (state.clock?.flagged) {
      return `${roleCopy} ${this.scoreboardName(state.clock.flagged)} ran out of time.`.trim();
    }
    if (state.is_checkmate) {
      return `${roleCopy} Finish locked. Reset or run it back.`.trim();
    }
    if (state.is_stalemate) {
      return `${roleCopy} No legal move remains.`.trim();
    }
    if (state.in_check) {
      if (playable === state.turn) {
        return `${roleCopy} Escape lines only.`;
      }
      return `${roleCopy} ${this.actorLabel(state.turn)} is in check.`;
    }
    if (playable === state.turn) {
      return `${roleCopy} Select a piece, hit a glowing target, or let the AI move for you.`.trim();
    }
    if (playable) {
      return `${roleCopy} ${this.actorLabel(state.turn)} is moving.`.trim();
    }
    return situationLabel;
  }

  private renderConnection(): void {
    const stateText = this.state?.room_code ? ` • Room ${this.state.room_code}` : "";
    this.elements.connectionChip.textContent = `${this.connectionLabel}${stateText}`;
  }

  private renderError(message: string): void {
    this.elements.statusHeadline.textContent = "Something needs attention";
    this.elements.statusCopy.textContent = message;
    this.elements.phaseChip.textContent = "Offline";
    this.elements.advantageLabel.textContent = "No telemetry";
    this.elements.eventChip.textContent = "Boot issue";
    this.elements.boardScoreInline.textContent = "Renderer paused";
    this.assistPending = false;
    this.resetMovePending(false);
    this.renderAssistControls(null);
    this.renderOracleStatus("offline", null, false);
    this.elements.coachHeadline.textContent = "Boot issue.";
    this.elements.coachSummary.textContent = message;
    this.elements.rendererNote.textContent = "Render paused";
  }

  private renderDuelistTelemetry(telemetry: ReturnType<typeof buildMatchTelemetry>): void {
    this.elements.whiteName.textContent = this.displaySeatName("white");
    this.elements.blackName.textContent = this.displaySeatName("black");
    this.elements.whiteMaterial.textContent = telemetry.white.material.toFixed(1);
    this.elements.blackMaterial.textContent = telemetry.black.material.toFixed(1);
    this.elements.whitePressure.textContent = String(telemetry.white.pressure);
    this.elements.blackPressure.textContent = String(telemetry.black.pressure);
    this.renderCaptureRow(this.elements.whiteCaptures, telemetry.white.captures);
    this.renderCaptureRow(this.elements.blackCaptures, telemetry.black.captures);
    this.renderPresence(this.elements.whitePresence, telemetry.white.connected, this.state?.status === "waiting");
    this.renderPresence(this.elements.blackPresence, telemetry.black.connected, this.state?.status === "waiting");
  }

  private renderCaptureRow(container: HTMLDivElement, tokens: string[]): void {
    container.innerHTML = "";
    if (tokens.length === 0) {
      const empty = document.createElement("span");
      empty.className = "capture-empty";
      empty.textContent = "No captures";
      container.appendChild(empty);
      return;
    }
    for (const token of tokens) {
      const pill = document.createElement("span");
      pill.className = "capture-token";
      pill.textContent = token;
      container.appendChild(pill);
    }
  }

  private renderPresence(target: HTMLElement, connected: boolean, waiting: boolean): void {
    if (connected) {
      target.textContent = "Online";
      target.dataset.state = "online";
      return;
    }
    if (waiting) {
      target.textContent = "Open";
      target.dataset.state = "open";
      return;
    }
    target.textContent = "Offline";
    target.dataset.state = "offline";
  }

  private buildEventChip(state: GameState): string {
    if (state.clock?.flagged) {
      return "Flag";
    }
    if (state.is_checkmate) {
      return "Checkmate";
    }
    if (state.is_stalemate) {
      return "Draw";
    }
    if (state.status === "waiting") {
      return state.room_code ? `Room ${state.room_code}` : "Room open";
    }
    if (state.in_check) {
      return "Check";
    }
    const playable = this.currentPlayableColor();
    if (playable && playable === state.turn) {
      return "Your turn";
    }
    return `${this.actorLabel(state.turn)} turn`;
  }

  private displaySeatName(color: ColorName): string {
    const playable = this.currentPlayableColor();
    if (this.mode === "solo") {
      return playable === color ? "Human (You)" : "AI";
    }
    const player = this.state?.players.find((entry) => entry.seat === color);
    if (!player) {
      return this.labelColor(color);
    }
    return playable === color ? `${player.name} (You)` : player.name;
  }

  private actorLabel(color: ColorName): string {
    const playable = this.currentPlayableColor();
    if (this.mode === "solo") {
      return playable === color ? "You" : "AI";
    }
    const player = this.state?.players.find((entry) => entry.seat === color);
    if (playable === color) {
      return "You";
    }
    return player?.name ?? this.labelColor(color);
  }

  private scoreboardName(color: ColorName): string {
    if (this.mode === "solo") {
      return this.currentPlayableColor() === color ? "Human" : "AI";
    }
    return this.actorLabel(color);
  }

  private describeAdvantage(telemetry: MatchTelemetry): string {
    if (!this.state) {
      return telemetry.advantageLabel;
    }
    if (this.state.clock?.flagged) {
      return `${this.scoreboardName(this.state.clock.flagged)} flagged`;
    }
    if (this.state.is_checkmate) {
      if (this.state.winner === "white" || this.state.winner === "black") {
        return `${this.scoreboardName(this.state.winner)} win`;
      }
      return "Draw";
    }
    if (this.state.is_stalemate) {
      return "Drawn board";
    }
    if (!telemetry.leader || Math.abs(telemetry.materialDelta) < 0.35) {
      return "Board level";
    }
    return `${this.scoreboardName(telemetry.leader)} lead by +${Math.abs(telemetry.materialDelta).toFixed(1)}`;
  }

  private playStateAudio(previousState: GameState | null, nextState: GameState): void {
    if (!this.soundEnabled || !previousState) {
      return;
    }
    if (nextState.clock?.flagged && previousState.clock?.flagged !== nextState.clock.flagged) {
      const playable = this.currentPlayableColor();
      if (!playable || nextState.clock.flagged === playable) {
        this.soundboard.play("defeat");
      } else {
        this.soundboard.play("victory");
      }
      return;
    }
    const previousMoves = previousState.move_history.length;
    const nextMoves = nextState.move_history.length;
    if (nextMoves < previousMoves) {
      return;
    }
    if (nextState.is_checkmate && !previousState.is_checkmate) {
      const playable = this.currentPlayableColor();
      if (!nextState.winner || nextState.winner === "draw") {
        this.soundboard.play("draw");
        return;
      }
      this.soundboard.play(playable && nextState.winner === playable ? "victory" : "defeat");
      return;
    }
    if (nextState.is_stalemate && !previousState.is_stalemate) {
      this.soundboard.play("draw");
      return;
    }
    if (nextMoves === previousMoves) {
      return;
    }
    if (nextState.in_check) {
      this.soundboard.play("check");
      return;
    }
    if (nextState.last_move?.capture) {
      this.soundboard.play("capture");
      return;
    }
    this.soundboard.play("move");
  }

  private populateList(container: HTMLUListElement, values: string[], fallback: string): void {
    container.innerHTML = "";
    const items = values.length > 0 ? values : [fallback];
    for (const value of items) {
      const item = document.createElement("li");
      item.textContent = value;
      container.appendChild(item);
    }
  }

  private labelMode(mode: GameMode): string {
    if (mode === "zero_solo") {
      return "Zero Solo";
    }
    if (mode === "zero_duel") {
      return "Zero Duel";
    }
    return "Classic Duel";
  }

  private labelVariant(variant: GameVariant): string {
    if (variant === "zero_classic") {
      return "Zero Classic";
    }
    if (variant === "zero_shift") {
      return "Zero Shift";
    }
    return "Classic";
  }

  private labelColor(color: ColorName): string {
    return color === "white" ? "White" : "Black";
  }

  private labelPiece(kind: string): string {
    return `${kind[0]?.toUpperCase() ?? ""}${kind.slice(1)}`;
  }

  private showInteractionHint(message: string): void {
    this.elements.rendererNote.textContent = message;
    this.elements.eventChip.textContent = "Input";
  }

  private beginMovePending(move: MoveOption): void {
    this.clearMoveRecoveryTimer();
    this.movePending = true;
    this.pendingMoveUci = move.uci;
    this.pendingMoveFromSquare = move.from_square;
    this.pendingMoveHistoryLength = this.state?.move_history.length ?? 0;
    this.root.dataset.movePending = "true";
    this.cursorSquare = move.to_square;
    this.syncCursor();
    this.selectedSquare = null;
    this.syncSelection();
    this.renderQuickSelect();
    this.renderMoveRouter();
    this.renderAssistControls(this.state ? buildMatchTelemetry(this.state) : null);
    this.elements.eventChip.textContent = "Move syncing";
    this.elements.rendererNote.textContent = `${move.san} sent. The board is syncing now...`;
  }

  private resetMovePending(restoreSelection: boolean): void {
    const restoreSquare = restoreSelection ? this.pendingMoveFromSquare : null;
    this.clearMoveRecoveryTimer();
    this.movePending = false;
    this.pendingMoveUci = null;
    this.pendingMoveHistoryLength = 0;
    this.pendingMoveFromSquare = null;
    this.root.dataset.movePending = "false";
    if (restoreSquare && this.state?.legal_moves.some((move) => move.from_square === restoreSquare)) {
      this.selectedSquare = restoreSquare;
      this.cursorSquare = restoreSquare;
    }
    this.syncCursor();
    this.renderQuickSelect();
    this.renderMoveRouter();
  }

  private clearMoveRecoveryTimer(): void {
    if (this.moveRecoveryHandle !== null) {
      window.clearTimeout(this.moveRecoveryHandle);
      this.moveRecoveryHandle = null;
    }
  }

  private scheduleRoomMoveRecovery(attempt = 0): void {
    this.clearMoveRecoveryTimer();
    if (!this.movePending || this.mode !== "room" || !this.state?.room_code) {
      return;
    }
    this.moveRecoveryHandle = window.setTimeout(async () => {
      if (!this.movePending || this.mode !== "room" || !this.state?.room_code) {
        return;
      }
      try {
        const snapshot = await this.api.getRoom(this.state.room_code);
        if (this.hasPendingMoveLanded(snapshot)) {
          this.applyState(snapshot);
          return;
        }
      } catch {
        // Keep retrying briefly before surfacing a warning to the player.
      }

      if (attempt < 4) {
        this.scheduleRoomMoveRecovery(attempt + 1);
        return;
      }

      this.resetMovePending(true);
      this.syncSelection();
      this.renderAssistControls(this.state ? buildMatchTelemetry(this.state) : null);
      this.showInteractionHint("Move sync took too long. Press Refresh if the board still looks stale.");
      void this.refreshState().catch(() => undefined);
    }, 950 + attempt * 420);
  }

  private hasPendingMoveLanded(state: GameState): boolean {
    if (!this.movePending) {
      return true;
    }
    const historyAdvanced = state.move_history.length > this.pendingMoveHistoryLength;
    if (!historyAdvanced) {
      return false;
    }
    if (this.pendingMoveUci && state.move_history.some((move) => move.uci === this.pendingMoveUci)) {
      return true;
    }
    if (state.status === "finished") {
      return true;
    }
    const yourColor = this.currentPlayableColor();
    return yourColor ? state.turn !== yourColor : historyAdvanced;
  }

  private track(event: string, metadata: Record<string, string | number | boolean | null>): void {
    const gameId = this.state?.game_id;
    const roomCode = this.state?.room_code ?? undefined;
    void this.api.sendAnalytics({
      event,
      session_id: this.sessionId,
      game_id: gameId,
      room_code: roomCode,
      metadata
    });
  }

  private query<T extends HTMLElement>(selector: string): T {
    const element = this.root.querySelector(selector);
    if (!element) {
      throw new Error(`Missing element ${selector}`);
    }
    return element as T;
  }
}
