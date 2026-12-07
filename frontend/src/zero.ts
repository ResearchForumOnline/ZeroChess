import "./zero.css";
import reptileEnforcerArt from "./art/reptile-enforcer.svg";
import voidRunnerArt from "./art/void-runner.svg";

type GamePhase = "intro" | "running" | "down";
type EnemyKind = "enforcer" | "brute" | "warden";
type PickupKind = "ammo" | "med" | "coolant";
type WeaponMode = "precision" | "burst";

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  ttl: number;
  damage: number;
  hostile: boolean;
}

interface Enemy {
  id: string;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  moveSpeed: number;
  bulletDamage: number;
  shotSpeed: number;
  scoreValue: number;
  angle: number;
  shootCooldown: number;
  strafePhase: number;
  flash: number;
}

interface Pickup {
  id: string;
  kind: PickupKind;
  x: number;
  y: number;
  radius: number;
  ttl: number;
  bob: number;
  amount: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

interface FloatLabel {
  x: number;
  y: number;
  vy: number;
  life: number;
  text: string;
  color: string;
}

interface TrailGhost {
  x: number;
  y: number;
  angle: number;
  life: number;
  maxLife: number;
}

interface TouchActionMap {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  fire: boolean;
  dash: boolean;
}

interface LoadedAssets {
  runner: HTMLImageElement;
  reptile: HTMLImageElement;
}

class ZeroAudio {
  private context: AudioContext | null = null;
  private enabled = true;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled && this.context?.state === "running") {
      void this.context.suspend();
    }
  }

  prime(): void {
    const context = this.ensureContext();
    if (!context) {
      return;
    }
    if (context.state === "suspended" && this.enabled) {
      void context.resume();
    }
  }

  pulse(kind: "shot" | "enemy" | "hit" | "kill" | "dash" | "down" | "pulse" | "pickup"): void {
    if (!this.enabled) {
      return;
    }
    const context = this.ensureContext();
    if (!context || context.state !== "running") {
      return;
    }
    const now = context.currentTime + 0.01;
    switch (kind) {
      case "shot":
        this.tone(context, now, 420, 0.04, "square", 0.018);
        this.tone(context, now + 0.03, 620, 0.05, "triangle", 0.012);
        break;
      case "enemy":
        this.tone(context, now, 180, 0.06, "sawtooth", 0.018);
        break;
      case "hit":
        this.tone(context, now, 140, 0.08, "sawtooth", 0.026);
        this.tone(context, now + 0.05, 110, 0.08, "triangle", 0.018);
        break;
      case "kill":
        this.tone(context, now, 540, 0.05, "triangle", 0.02);
        this.tone(context, now + 0.06, 720, 0.07, "triangle", 0.018);
        break;
      case "dash":
        this.tone(context, now, 320, 0.06, "triangle", 0.02);
        this.tone(context, now + 0.05, 520, 0.08, "square", 0.016);
        break;
      case "down":
        this.tone(context, now, 220, 0.12, "sawtooth", 0.026);
        this.tone(context, now + 0.14, 164, 0.18, "triangle", 0.018);
        break;
      case "pulse":
        this.tone(context, now, 160, 0.16, "sawtooth", 0.024);
        this.tone(context, now + 0.08, 280, 0.18, "triangle", 0.022);
        this.tone(context, now + 0.18, 520, 0.2, "square", 0.016);
        break;
      case "pickup":
        this.tone(context, now, 520, 0.04, "triangle", 0.014);
        this.tone(context, now + 0.05, 760, 0.06, "triangle", 0.012);
        break;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.context) {
      return this.context;
    }
    const contextCtor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!contextCtor) {
      return null;
    }
    this.context = new contextCtor();
    return this.context;
  }

  private tone(
    context: AudioContext,
    startAt: number,
    frequency: number,
    duration: number,
    type: OscillatorType,
    peakGain: number
  ): void {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(peakGain, startAt + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.03);
  }
}

export class ZeroApp {
  private readonly root: HTMLElement;
  private readonly worldWidth = 2800;
  private readonly worldHeight = 2800;
  private readonly cityBlocks: Rect[] = [];
  private readonly bullets: Bullet[] = [];
  private readonly enemies: Enemy[] = [];
  private readonly pickups: Pickup[] = [];
  private readonly sparks: Spark[] = [];
  private readonly labels: FloatLabel[] = [];
  private readonly trailGhosts: TrailGhost[] = [];
  private readonly keys = new Set<string>();
  private readonly touch: TouchActionMap = {
    up: false,
    down: false,
    left: false,
    right: false,
    fire: false,
    dash: false
  };
  private readonly audio = new ZeroAudio();
  private readonly feed: string[] = [];
  private readonly player = {
    x: 1400,
    y: 1400,
    radius: 26,
    angle: 0,
    hp: 100,
    maxHp: 100,
    clip: 18,
    clipSize: 18,
    reserve: 180,
    fireCooldown: 0,
    reloadTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    invulnerableTimer: 0
  };

  private phase: GamePhase = "intro";
  private canvas!: HTMLCanvasElement;
  private context!: CanvasRenderingContext2D;
  private overlay!: HTMLElement;
  private overlayTitle!: HTMLElement;
  private overlayCopy!: HTMLElement;
  private statusLine!: HTMLElement;
  private objectiveLine!: HTMLElement;
  private heatValue!: HTMLElement;
  private healthValue!: HTMLElement;
  private ammoValue!: HTMLElement;
  private modeValue!: HTMLElement;
  private pulseValue!: HTMLElement;
  private scoreValue!: HTMLElement;
  private waveValue!: HTMLElement;
  private killValue!: HTMLElement;
  private streakValue!: HTMLElement;
  private highScoreValue!: HTMLElement;
  private feedList!: HTMLUListElement;
  private soundToggle!: HTMLButtonElement;
  private fullscreenButton!: HTMLButtonElement;
  private captureButton!: HTMLButtonElement;
  private modeButton!: HTMLButtonElement;
  private pulseButton!: HTMLButtonElement;
  private healthBar!: HTMLElement;
  private heatBar!: HTMLElement;
  private pulseBar!: HTMLElement;
  private startButton!: HTMLButtonElement;
  private restartButton!: HTMLButtonElement;
  private shareButton!: HTMLButtonElement;

  private assets: LoadedAssets | null = null;
  private pointerActive = false;
  private pointerDown = false;
  private pointerWorldX = this.player.x;
  private pointerWorldY = this.player.y - 200;
  private lastFrame = performance.now();
  private heat = 18;
  private score = 0;
  private kills = 0;
  private streak = 0;
  private wave = 1;
  private nextWaveKills = 6;
  private spawnClock = 0;
  private highScore = 0;
  private weaponMode: WeaponMode = "precision";
  private pulseCharge = 0;
  private pulseCooldown = 0;
  private lastBossWave = 0;
  private cameraShake = 0;
  private pickupPulse = "";

  constructor(root: HTMLElement) {
    this.root = root;
  }

  async init(): Promise<void> {
    document.title = "Zero // Neon Pursuit";
    this.updateDescription(
      "Zero is a neon city shooter inside The Void. Run the hooded operator, survive reptile response units, and push your heat meter higher."
    );
    this.highScore = Number(localStorage.getItem("zero-run-high-score") ?? "0") || 0;
    this.render();
    this.cacheElements();
    this.bindEvents();
    this.assets = await this.loadAssets();
    this.buildCity();
    this.updateOverlay();
    this.resizeCanvas();
    this.pushFeed("Mission live. Hold the avenue and stay moving.");
    this.loop(performance.now());
  }

  private render(): void {
    this.root.innerHTML = `
      <div class="zero-shell">
        <div class="zero-backdrop" aria-hidden="true">
          <div class="zero-grid"></div>
          <div class="zero-orb zero-orb-a"></div>
          <div class="zero-orb zero-orb-b"></div>
          <div class="zero-rain"></div>
        </div>
        <header class="zero-topbar zero-panel">
          <div class="zero-brand">
            <p class="zero-kicker">The Void // Zero</p>
            <h1>Neon Pursuit</h1>
            <p class="zero-copy">A faceless runner, a hostile city grid, and reptile units trying to box you in.</p>
          </div>
          <div class="zero-top-actions">
            <a class="zero-button zero-button-ghost" href="/">Back To ZeroChess</a>
            <button id="zero-fullscreen" class="zero-button zero-button-ghost" type="button">Immersive</button>
            <button id="zero-sound-toggle" class="zero-button zero-button-ghost" data-active="true" type="button">Sound On</button>
            <button id="zero-capture" class="zero-button zero-button-ghost" type="button">Capture Poster</button>
            <button id="zero-share" class="zero-button" type="button">Share Run</button>
            <button id="zero-restart" class="zero-button zero-button-warm" type="button">Restart Run</button>
          </div>
        </header>
        <main class="zero-layout">
          <aside class="zero-panel zero-panel-left">
            <section class="zero-card">
              <p class="zero-kicker">Controls</p>
              <h2>Move Fast</h2>
              <ul class="zero-control-list">
                <li><strong>WASD / Arrows</strong><span>Move through the city grid.</span></li>
                <li><strong>Mouse</strong><span>Aim anywhere on the screen.</span></li>
                <li><strong>Hold Click</strong><span>Fire continuously.</span></li>
                <li><strong>Q</strong><span>Switch between precision and burst fire.</span></li>
                <li><strong>E</strong><span>Release a Void Pulse when the core is charged.</span></li>
                <li><strong>Shift / Space</strong><span>Dash out of kill lanes.</span></li>
                <li><strong>R</strong><span>Reload before the heat spikes.</span></li>
              </ul>
            </section>
            <section class="zero-card">
              <p class="zero-kicker">Operation</p>
              <h2>Break The Scan</h2>
              <p id="zero-objective" class="zero-copy">Clear the first reptile response wave, keep your health above zero, and build your pulse core.</p>
            </section>
            <section class="zero-card">
              <p class="zero-kicker">Systems</p>
              <h2>Stay Elusive</h2>
              <ul class="zero-control-list">
                <li><strong>Precision</strong><span>Steadier shots, lower heat, better for open lanes.</span></li>
                <li><strong>Burst</strong><span>Three-round spread that hits harder when the streets fill up.</span></li>
                <li><strong>Void Pulse</strong><span>EMP shockwave that clears bullets, hurts units, and cools the run.</span></li>
              </ul>
            </section>
            <section class="zero-card">
              <p class="zero-kicker">Touch</p>
              <h2>Phone Ready</h2>
              <p class="zero-copy">Use the on-screen arrows and fire button on smaller screens. Burst fire and pulse are also available in the live HUD.</p>
            </section>
          </aside>
          <section class="zero-stage zero-panel">
            <div class="zero-stage-hud">
              <div class="zero-pill-stack">
                <span class="zero-pill">Wave <strong id="zero-wave">1</strong></span>
                <span class="zero-pill">Kills <strong id="zero-kills">0</strong></span>
                <span class="zero-pill">Streak <strong id="zero-streak">0</strong></span>
                <span class="zero-pill">Score <strong id="zero-score">0</strong></span>
                <span class="zero-pill">High <strong id="zero-high-score">${this.highScore}</strong></span>
              </div>
              <div class="zero-pill-stack zero-pill-stack-right">
                <span class="zero-pill">Mode <strong id="zero-mode">Precision</strong></span>
                <span class="zero-pill">Pulse <strong id="zero-pulse">0%</strong></span>
                <span class="zero-pill">Health <strong id="zero-health">100</strong></span>
                <span class="zero-pill">Heat <strong id="zero-heat">18%</strong></span>
                <span class="zero-pill">Ammo <strong id="zero-ammo">18 / 180</strong></span>
              </div>
            </div>
            <div class="zero-meter-row">
              <div class="zero-meter-card">
                <span>Vital</span>
                <div class="zero-meter-track"><i id="zero-health-bar"></i></div>
              </div>
              <div class="zero-meter-card">
                <span>Heat</span>
                <div class="zero-meter-track zero-meter-track-warm"><i id="zero-heat-bar"></i></div>
              </div>
              <div class="zero-meter-card">
                <span>Void Pulse</span>
                <div class="zero-meter-track zero-meter-track-pulse"><i id="zero-pulse-bar"></i></div>
              </div>
            </div>
            <div class="zero-status-row">
              <p id="zero-status" class="zero-copy">Click start, move immediately, and avoid standing still when the response units fire.</p>
              <div class="zero-status-actions">
                <button id="zero-mode-toggle" class="zero-button zero-button-ghost zero-button-compact" type="button">Switch To Burst</button>
                <button id="zero-pulse-trigger" class="zero-button zero-button-ghost zero-button-compact" type="button">Pulse Offline</button>
              </div>
            </div>
            <div class="zero-canvas-shell">
              <div class="zero-stage-runner" aria-hidden="true">
                <img src="${voidRunnerArt}" alt="" />
              </div>
              <canvas id="zero-canvas" aria-label="Zero shooter arena"></canvas>
              <div id="zero-overlay" class="zero-overlay" data-open="true">
                <p class="zero-kicker">Zero Protocol</p>
                <h2 id="zero-overlay-title">Enter The City</h2>
                <p id="zero-overlay-copy" class="zero-copy">
                  Start the run, aim with the mouse, fire on the move, and survive the reptile response units sweeping the district.
                </p>
                <div class="zero-overlay-actions">
                  <button id="zero-start" class="zero-button zero-button-warm" type="button">Start Run</button>
                  <a class="zero-button zero-button-ghost" href="/">Return To Chess</a>
                </div>
              </div>
            </div>
            <div class="zero-touch-dock">
              <div class="zero-touch-pad">
                <button data-touch="up" class="zero-touch-button" type="button">Up</button>
                <div class="zero-touch-row">
                  <button data-touch="left" class="zero-touch-button" type="button">Left</button>
                  <button data-touch="down" class="zero-touch-button" type="button">Down</button>
                  <button data-touch="right" class="zero-touch-button" type="button">Right</button>
                </div>
              </div>
              <div class="zero-touch-actions">
                <button data-touch="fire" class="zero-touch-button zero-touch-button-fire" type="button">Fire</button>
                <button data-touch="dash" class="zero-touch-button zero-touch-button-dash" type="button">Dash</button>
              </div>
            </div>
          </section>
          <aside class="zero-panel zero-panel-right">
            <section class="zero-character-card zero-card">
              <p class="zero-kicker">Runner</p>
              <div class="zero-character-art"><img src="${voidRunnerArt}" alt="Void Runner hooded operator" /></div>
              <h2>Zero</h2>
              <p class="zero-copy">Faceless operator. Fast dash, compact weapon, impossible to scan cleanly.</p>
              <p class="zero-copy zero-copy-strong">Your runner portrait drives the live sprite, the city billboards, the intro panel, and the streak effects.</p>
            </section>
            <section class="zero-character-card zero-card">
              <p class="zero-kicker">Response</p>
              <div class="zero-character-art zero-character-art-enforcer">
                <img src="${reptileEnforcerArt}" alt="Reptile enforcer enemy" />
              </div>
              <h2>Reptile Enforcers</h2>
              <p class="zero-copy">They flood the avenues, strafe at mid-range, and escalate into brutes and wardens if you stay alive too long.</p>
            </section>
            <section class="zero-card">
              <p class="zero-kicker">Dispatch Feed</p>
              <ul id="zero-feed" class="zero-feed-list"></ul>
            </section>
          </aside>
        </main>
      </div>
    `;
  }

  private cacheElements(): void {
    this.canvas = this.query("#zero-canvas");
    const context = this.canvas.getContext("2d");
    if (!context) {
      throw new Error("Zero canvas failed to initialize.");
    }
    this.context = context;
    this.overlay = this.query("#zero-overlay");
    this.overlayTitle = this.query("#zero-overlay-title");
    this.overlayCopy = this.query("#zero-overlay-copy");
    this.statusLine = this.query("#zero-status");
    this.objectiveLine = this.query("#zero-objective");
    this.heatValue = this.query("#zero-heat");
    this.healthValue = this.query("#zero-health");
    this.ammoValue = this.query("#zero-ammo");
    this.modeValue = this.query("#zero-mode");
    this.pulseValue = this.query("#zero-pulse");
    this.scoreValue = this.query("#zero-score");
    this.waveValue = this.query("#zero-wave");
    this.killValue = this.query("#zero-kills");
    this.streakValue = this.query("#zero-streak");
    this.highScoreValue = this.query("#zero-high-score");
    this.feedList = this.query("#zero-feed");
    this.soundToggle = this.query("#zero-sound-toggle");
    this.fullscreenButton = this.query("#zero-fullscreen");
    this.captureButton = this.query("#zero-capture");
    this.modeButton = this.query("#zero-mode-toggle");
    this.pulseButton = this.query("#zero-pulse-trigger");
    this.restartButton = this.query("#zero-restart");
    this.startButton = this.query("#zero-start");
    this.shareButton = this.query("#zero-share");
    this.healthBar = this.query("#zero-health-bar");
    this.heatBar = this.query("#zero-heat-bar");
    this.pulseBar = this.query("#zero-pulse-bar");
  }

  private bindEvents(): void {
    this.startButton.addEventListener("click", () => this.startRun(true));
    this.restartButton.addEventListener("click", () => this.startRun(true));
    this.shareButton.addEventListener("click", () => void this.shareRun());
    this.soundToggle.addEventListener("click", () => this.toggleSound());
    this.fullscreenButton.addEventListener("click", () => void this.toggleFullscreen());
    this.captureButton.addEventListener("click", () => void this.capturePoster());
    this.modeButton.addEventListener("click", () => this.toggleWeaponMode());
    this.pulseButton.addEventListener("click", () => this.activatePulse());
    window.addEventListener("resize", () => this.resizeCanvas());
    document.addEventListener("fullscreenchange", () => {
      this.fullscreenButton.textContent = document.fullscreenElement ? "Exit Fullscreen" : "Immersive";
      this.resizeCanvas();
    });
    window.addEventListener("keydown", (event) => this.handleKeyChange(event, true));
    window.addEventListener("keyup", (event) => this.handleKeyChange(event, false));

    this.canvas.addEventListener("pointermove", (event) => this.handlePointerMove(event));
    this.canvas.addEventListener("pointerdown", (event) => {
      this.audio.prime();
      if (this.phase !== "running") {
        this.startRun(false);
      }
      this.pointerDown = true;
      this.handlePointerMove(event);
    });
    window.addEventListener("pointerup", () => {
      this.pointerDown = false;
    });
    this.canvas.addEventListener("pointerleave", () => {
      this.pointerActive = false;
    });
    this.canvas.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      if (this.phase === "running") {
        this.toggleWeaponMode();
      }
    });

    for (const button of Array.from(this.root.querySelectorAll<HTMLButtonElement>("[data-touch]"))) {
      const action = button.dataset.touch as keyof TouchActionMap;
      const setState = (active: boolean) => {
        this.touch[action] = active;
        button.dataset.active = String(active);
        if (active) {
          this.audio.prime();
          if (action === "dash") {
            this.tryDash();
          }
        }
      };
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        setState(true);
      });
      button.addEventListener("pointerup", () => setState(false));
      button.addEventListener("pointercancel", () => setState(false));
      button.addEventListener("pointerleave", () => {
        if (action !== "fire") {
          setState(false);
        }
      });
      button.addEventListener("contextmenu", (event) => event.preventDefault());
    }
  }

  private async loadAssets(): Promise<LoadedAssets> {
    const [runner, reptile] = await Promise.all([this.loadImage(voidRunnerArt), this.loadImage(reptileEnforcerArt)]);
    return { runner, reptile };
  }

  private loadImage(url: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Failed to load art asset: ${url}`));
      image.decoding = "async";
      image.src = url;
    });
  }

  private buildCity(): void {
    this.cityBlocks.length = 0;
    const padding = 170;
    const road = 190;
    const block = 360;
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column < 4; column += 1) {
        const x = padding + column * (block + road);
        const y = padding + row * (block + road);
        this.cityBlocks.push({ x, y, width: block, height: block });
      }
    }
  }

  private startRun(resetFeed: boolean): void {
    this.audio.prime();
    this.audio.pulse("dash");
    this.phase = "running";
    this.player.x = this.worldWidth / 2;
    this.player.y = this.worldHeight / 2;
    this.player.angle = -Math.PI / 2;
    this.player.hp = this.player.maxHp;
    this.player.clip = this.player.clipSize;
    this.player.reserve = 180;
    this.player.fireCooldown = 0;
    this.player.reloadTimer = 0;
    this.player.dashTimer = 0;
    this.player.dashCooldown = 0;
    this.player.invulnerableTimer = 0;
    this.pointerWorldX = this.player.x;
    this.pointerWorldY = this.player.y - 220;
    this.heat = 18;
    this.score = 0;
    this.kills = 0;
    this.streak = 0;
    this.wave = 1;
    this.nextWaveKills = 6;
    this.spawnClock = 0;
    this.weaponMode = "precision";
    this.pulseCharge = 0;
    this.pulseCooldown = 0;
    this.lastBossWave = 0;
    this.cameraShake = 0;
    this.bullets.length = 0;
    this.enemies.length = 0;
    this.pickups.length = 0;
    this.sparks.length = 0;
    this.labels.length = 0;
    this.trailGhosts.length = 0;
    this.pickupPulse = "";
    if (resetFeed) {
      this.feed.length = 0;
    }
    this.pushFeed("Run started. Reptile scanners are sweeping the district.");
    this.pushFeed("Tip: dash through open road, not into building corners.");
    this.pushFeed("Tip: press Q to switch fire mode and E to detonate your pulse when ready.");
    for (let index = 0; index < 4; index += 1) {
      this.spawnEnemy(true);
    }
    this.updateOverlay();
    this.renderHud();
  }

  private loop = (now: number): void => {
    const dt = Math.min((now - this.lastFrame) / 1000, 0.033);
    this.lastFrame = now;
    if (this.phase === "running") {
      this.update(dt);
    }
    this.renderFrame(now / 1000);
    requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    this.player.fireCooldown = Math.max(0, this.player.fireCooldown - dt);
    this.player.reloadTimer = Math.max(0, this.player.reloadTimer - dt);
    this.player.dashCooldown = Math.max(0, this.player.dashCooldown - dt);
    this.player.dashTimer = Math.max(0, this.player.dashTimer - dt);
    this.player.invulnerableTimer = Math.max(0, this.player.invulnerableTimer - dt);
    this.pulseCooldown = Math.max(0, this.pulseCooldown - dt);
    this.cameraShake = Math.max(0, this.cameraShake - dt * 1.8);
    if (this.player.reloadTimer === 0 && this.player.clip === 0 && this.player.reserve > 0) {
      this.finishReload();
    }

    const input = this.resolveMovementInput();
    this.updateAim();
    this.movePlayer(input.x, input.y, dt);
    this.tryFire();

    if (this.player.dashTimer > 0 || Math.abs(input.x) + Math.abs(input.y) > 0.8) {
      this.trailGhosts.push({
        x: this.player.x,
        y: this.player.y,
        angle: this.player.angle,
        life: this.player.dashTimer > 0 ? 0.24 : 0.12,
        maxLife: this.player.dashTimer > 0 ? 0.24 : 0.12
      });
    }

    this.spawnClock += dt;
    const targetEnemies = Math.min(5 + this.wave * 2, 18);
    const spawnInterval = Math.max(0.48, 1.9 - this.wave * 0.1 - this.heat * 0.005);
    if (this.enemies.length < targetEnemies && this.spawnClock >= spawnInterval) {
      this.spawnClock = 0;
      this.spawnEnemy(false);
    }

    for (let index = this.bullets.length - 1; index >= 0; index -= 1) {
      const bullet = this.bullets[index];
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.ttl -= dt;
      if (bullet.ttl <= 0 || bullet.x < 0 || bullet.x > this.worldWidth || bullet.y < 0 || bullet.y > this.worldHeight) {
        this.bullets.splice(index, 1);
        continue;
      }
      if (this.bulletHitsCity(bullet)) {
        this.spawnImpact(bullet.x, bullet.y, bullet.hostile ? "#ff9061" : "#7ff8ff", 8);
        this.bullets.splice(index, 1);
        continue;
      }
      if (bullet.hostile) {
        if (this.distance(bullet.x, bullet.y, this.player.x, this.player.y) <= bullet.radius + this.player.radius) {
          this.damagePlayer(bullet.damage);
          this.spawnImpact(bullet.x, bullet.y, "#ffb28a", 12);
          this.bullets.splice(index, 1);
        }
        continue;
      }
      let hitEnemy = false;
      for (const enemy of this.enemies) {
        if (this.distance(bullet.x, bullet.y, enemy.x, enemy.y) > bullet.radius + 30) {
          continue;
        }
        enemy.hp -= bullet.damage;
        enemy.flash = 0.12;
        this.spawnImpact(bullet.x, bullet.y, "#8cf7cc", 9);
        if (enemy.hp <= 0) {
          this.killEnemy(enemy);
        }
        this.bullets.splice(index, 1);
        hitEnemy = true;
        break;
      }
      if (hitEnemy) {
        continue;
      }
    }

    for (let index = this.enemies.length - 1; index >= 0; index -= 1) {
      const enemy = this.enemies[index];
      enemy.flash = Math.max(0, enemy.flash - dt);
      this.updateEnemy(enemy, dt);
    }

    for (let index = this.sparks.length - 1; index >= 0; index -= 1) {
      const spark = this.sparks[index];
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vx *= 0.985;
      spark.vy *= 0.985;
      spark.life -= dt;
      if (spark.life <= 0) {
        this.sparks.splice(index, 1);
      }
    }

    for (let index = this.pickups.length - 1; index >= 0; index -= 1) {
      const pickup = this.pickups[index];
      pickup.ttl -= dt;
      pickup.bob += dt * 3.2;
      if (pickup.ttl <= 0) {
        this.pickups.splice(index, 1);
        continue;
      }
      if (this.distance(pickup.x, pickup.y, this.player.x, this.player.y) <= pickup.radius + this.player.radius + 8) {
        this.collectPickup(pickup);
        this.pickups.splice(index, 1);
      }
    }

    for (let index = this.labels.length - 1; index >= 0; index -= 1) {
      const label = this.labels[index];
      label.y += label.vy * dt;
      label.life -= dt;
      if (label.life <= 0) {
        this.labels.splice(index, 1);
      }
    }

    for (let index = this.trailGhosts.length - 1; index >= 0; index -= 1) {
      const ghost = this.trailGhosts[index];
      ghost.life -= dt;
      if (ghost.life <= 0) {
        this.trailGhosts.splice(index, 1);
      }
    }

    this.heat = Math.max(8, Math.min(100, this.heat - dt * 1.25 + this.enemies.length * 0.02));
    if (this.kills >= this.nextWaveKills) {
      this.wave += 1;
      this.nextWaveKills += 5 + this.wave;
      this.heat = Math.min(100, this.heat + 14);
      this.pushFeed(`Wave ${this.wave} is in. Response teams are hotter now.`);
      this.statusLine.textContent = `Wave ${this.wave}. Reptile pressure is climbing.`;
      if (this.wave % 5 === 0 && this.lastBossWave !== this.wave) {
        this.spawnBoss();
      }
    }
    const wardenLive = this.enemies.some((enemy) => enemy.kind === "warden");
    this.objectiveLine.textContent = wardenLive
      ? `Reptile warden on site. Break the command unit, clear the avenue, and keep your pulse core alive.`
      : `Survive wave ${this.wave}, keep your heat under control, and clear ${Math.max(0, this.nextWaveKills - this.kills)} more kills for the next surge.`;
    this.renderHud();
  }

  private resolveMovementInput(): { x: number; y: number } {
    const left = Number(this.keys.has("a") || this.keys.has("arrowleft") || this.touch.left);
    const right = Number(this.keys.has("d") || this.keys.has("arrowright") || this.touch.right);
    const up = Number(this.keys.has("w") || this.keys.has("arrowup") || this.touch.up);
    const down = Number(this.keys.has("s") || this.keys.has("arrowdown") || this.touch.down);
    let x = right - left;
    let y = down - up;
    if (x !== 0 || y !== 0) {
      const length = Math.hypot(x, y) || 1;
      x /= length;
      y /= length;
    }
    return { x, y };
  }

  private movePlayer(x: number, y: number, dt: number): void {
    const dashBoost = this.player.dashTimer > 0 ? 2.6 : 1;
    const speed = 310 * dashBoost;
    const nextX = this.player.x + x * speed * dt;
    const nextY = this.player.y + y * speed * dt;
    this.player.x = this.resolveAxisCollision(nextX, this.player.y, this.player.radius, "x");
    this.player.y = this.resolveAxisCollision(this.player.x, nextY, this.player.radius, "y");
    this.player.x = this.clamp(this.player.x, this.player.radius, this.worldWidth - this.player.radius);
    this.player.y = this.clamp(this.player.y, this.player.radius, this.worldHeight - this.player.radius);
    if (!this.pointerActive && (x !== 0 || y !== 0)) {
      this.player.angle = Math.atan2(y, x);
    }
  }

  private tryFire(): void {
    const firing = this.pointerDown || this.touch.fire;
    if (!firing || this.player.fireCooldown > 0 || this.player.reloadTimer > 0) {
      return;
    }
    const ammoCost = this.weaponMode === "burst" ? 3 : 1;
    if (this.player.clip < ammoCost) {
      this.beginReload();
      return;
    }
    const dx = this.pointerWorldX - this.player.x;
    const dy = this.pointerWorldY - this.player.y;
    const angle = Math.atan2(dy, dx);
    this.player.angle = angle;
    if (this.weaponMode === "burst") {
      for (const spread of [-0.09, 0, 0.09]) {
        this.spawnPlayerBullet(angle + spread, 860, 22, 5);
      }
      this.player.clip -= 3;
      this.player.fireCooldown = 0.2;
      this.heat = Math.min(100, this.heat + 2.2);
      this.cameraShake = Math.max(this.cameraShake, 0.05);
    } else {
      this.spawnPlayerBullet(angle, 920, 34, 6);
      this.player.clip -= 1;
      this.player.fireCooldown = 0.11;
      this.heat = Math.min(100, this.heat + 0.9);
    }
    this.spawnImpact(this.player.x + Math.cos(angle) * 24, this.player.y + Math.sin(angle) * 24, "#8cf7ff", 6);
    this.audio.pulse("shot");
    if (this.player.clip === 0 && this.player.reserve > 0) {
      this.beginReload();
    }
  }

  private spawnPlayerBullet(angle: number, speed: number, damage: number, radius: number): void {
    this.bullets.push({
      x: this.player.x + Math.cos(angle) * 38,
      y: this.player.y + Math.sin(angle) * 38,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius,
      ttl: 1.3,
      damage,
      hostile: false
    });
  }

  private beginReload(): void {
    if (this.player.reloadTimer > 0 || this.player.reserve <= 0 || this.player.clip === this.player.clipSize) {
      return;
    }
    this.player.reloadTimer = 1.15;
    this.statusLine.textContent = "Reloading. Keep moving until the mag locks in.";
  }

  private finishReload(): void {
    const needed = this.player.clipSize - this.player.clip;
    const pulled = Math.min(needed, this.player.reserve);
    this.player.clip += pulled;
    this.player.reserve -= pulled;
    this.statusLine.textContent = "Magazine locked. Re-engage.";
  }

  private spawnEnemy(initial: boolean): void {
    const lane = Math.floor(Math.random() * 4);
    const roadCenters = [85, 625, 1175, 1725, 2490];
    const margin = 180;
    const roll = Math.random();
    const kind: EnemyKind = this.wave >= 4 && roll > 0.72 ? "brute" : "enforcer";
    const template =
      kind === "brute"
        ? {
            hp: 176 + this.wave * 14,
            radius: 34,
            moveSpeed: 104 + Math.min(this.wave * 5, 32),
            bulletDamage: 22 + Math.min(this.wave, 8),
            shotSpeed: 380,
            scoreValue: 260
          }
        : {
            hp: 78 + this.wave * 8,
            radius: 26,
            moveSpeed: 132 + Math.min(this.wave * 7, 42),
            bulletDamage: 12 + Math.min(this.wave, 8),
            shotSpeed: 420,
            scoreValue: 100 + this.wave * 20
          };
    let x = margin;
    let y = margin;
    switch (lane) {
      case 0:
        x = margin;
        y = roadCenters[Math.floor(Math.random() * roadCenters.length)];
        break;
      case 1:
        x = this.worldWidth - margin;
        y = roadCenters[Math.floor(Math.random() * roadCenters.length)];
        break;
      case 2:
        x = roadCenters[Math.floor(Math.random() * roadCenters.length)];
        y = margin;
        break;
      default:
        x = roadCenters[Math.floor(Math.random() * roadCenters.length)];
        y = this.worldHeight - margin;
        break;
    }
    this.enemies.push({
      id: crypto.randomUUID(),
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      hp: template.hp,
      maxHp: template.hp,
      radius: template.radius,
      moveSpeed: template.moveSpeed,
      bulletDamage: template.bulletDamage,
      shotSpeed: template.shotSpeed,
      scoreValue: template.scoreValue,
      angle: 0,
      shootCooldown: initial ? 1 + Math.random() * 0.5 : kind === "brute" ? 0.9 + Math.random() * 0.9 : 0.5 + Math.random() * 0.8,
      strafePhase: Math.random() * Math.PI * 2,
      flash: 0
    });
  }

  private spawnBoss(): void {
    const margin = 200;
    const edge = Math.floor(Math.random() * 4);
    let x = this.worldWidth / 2;
    let y = margin;
    if (edge === 1) {
      x = this.worldWidth - margin;
      y = this.worldHeight / 2;
    } else if (edge === 2) {
      x = this.worldWidth / 2;
      y = this.worldHeight - margin;
    } else if (edge === 3) {
      x = margin;
      y = this.worldHeight / 2;
    }
    this.enemies.push({
      id: crypto.randomUUID(),
      kind: "warden",
      x,
      y,
      vx: 0,
      vy: 0,
      hp: 420 + this.wave * 30,
      maxHp: 420 + this.wave * 30,
      radius: 46,
      moveSpeed: 108 + Math.min(this.wave * 4, 28),
      bulletDamage: 18 + Math.min(this.wave, 10),
      shotSpeed: 460,
      scoreValue: 620 + this.wave * 55,
      angle: 0,
      shootCooldown: 1.1,
      strafePhase: Math.random() * Math.PI * 2,
      flash: 0
    });
    this.lastBossWave = this.wave;
    this.cameraShake = Math.max(this.cameraShake, 0.3);
    this.pushFeed(`Warden breach on wave ${this.wave}. Break the command unit.`);
    this.statusLine.textContent = "Warden on the avenue. Use burst fire and pulse for control.";
  }

  private updateEnemy(enemy: Enemy, dt: number): void {
    const dx = this.player.x - enemy.x;
    const dy = this.player.y - enemy.y;
    const distance = Math.hypot(dx, dy) || 1;
    const angle = Math.atan2(dy, dx);
    enemy.angle = angle;
    const preferredDistance = enemy.kind === "warden" ? 420 : 310;
    const retreatDistance = enemy.kind === "warden" ? 280 : 180;
    const toward = distance > preferredDistance ? 1 : distance < retreatDistance ? -1 : 0;
    const strafe = Math.sin(performance.now() * (enemy.kind === "warden" ? 0.0022 : 0.0015) + enemy.strafePhase);
    const strafeMagnitude = enemy.kind === "warden" ? 88 : 48;
    const speed = enemy.moveSpeed;
    enemy.vx = (dx / distance) * toward * speed + Math.cos(angle + Math.PI / 2) * strafe * strafeMagnitude;
    enemy.vy = (dy / distance) * toward * speed + Math.sin(angle + Math.PI / 2) * strafe * strafeMagnitude;
    enemy.x = this.resolveAxisCollision(enemy.x + enemy.vx * dt, enemy.y, enemy.radius, "x");
    enemy.y = this.resolveAxisCollision(enemy.x, enemy.y + enemy.vy * dt, enemy.radius, "y");
    enemy.x = this.clamp(enemy.x, enemy.radius, this.worldWidth - enemy.radius);
    enemy.y = this.clamp(enemy.y, enemy.radius, this.worldHeight - enemy.radius);
    enemy.shootCooldown -= dt;
    if (distance < (enemy.kind === "warden" ? 920 : enemy.kind === "brute" ? 760 : 660) && enemy.shootCooldown <= 0) {
      const spreads =
        enemy.kind === "warden"
          ? [-0.22, 0, 0.22]
          : [((Math.random() - 0.5) * (enemy.kind === "brute" ? 0.1 : 0.16))];
      for (const spread of spreads) {
        const shotAngle = angle + spread;
        this.bullets.push({
          x: enemy.x + Math.cos(shotAngle) * (enemy.radius + 2),
          y: enemy.y + Math.sin(shotAngle) * (enemy.radius + 2),
          vx: Math.cos(shotAngle) * enemy.shotSpeed,
          vy: Math.sin(shotAngle) * enemy.shotSpeed,
          radius: enemy.kind === "warden" ? 10 : enemy.kind === "brute" ? 9 : 7,
          ttl: enemy.kind === "warden" ? 2.5 : enemy.kind === "brute" ? 2.2 : 1.8,
          damage: enemy.kind === "warden" ? Math.round(enemy.bulletDamage * 0.8) : enemy.bulletDamage,
          hostile: true
        });
        this.spawnImpact(enemy.x + Math.cos(shotAngle) * 18, enemy.y + Math.sin(shotAngle) * 18, "#ff9f66", enemy.kind === "warden" ? 7 : 5);
      }
      enemy.shootCooldown =
        enemy.kind === "warden"
          ? Math.max(1.1, 2.3 - this.wave * 0.04) + Math.random() * 0.8
          : enemy.kind === "brute"
            ? Math.max(0.9, 2.1 - this.wave * 0.05) + Math.random() * 0.7
            : Math.max(0.45, 1.5 - this.wave * 0.05) + Math.random() * 0.5;
      this.audio.pulse("enemy");
      if (enemy.kind === "warden") {
        this.cameraShake = Math.max(this.cameraShake, 0.08);
      }
    }
  }

  private killEnemy(enemy: Enemy): void {
    const index = this.enemies.findIndex((entry) => entry.id === enemy.id);
    if (index >= 0) {
      this.enemies.splice(index, 1);
    }
    this.score += enemy.scoreValue;
    this.kills += 1;
    this.streak += 1;
    this.heat = Math.min(100, this.heat + 6);
    this.pulseCharge = this.clamp(
      this.pulseCharge + (enemy.kind === "warden" ? 58 : enemy.kind === "brute" ? 28 : 18),
      0,
      100
    );
    this.cameraShake = Math.max(this.cameraShake, enemy.kind === "warden" ? 0.26 : 0.12);
    this.pushFeed(
      `${enemy.kind === "warden" ? "Warden" : enemy.kind === "brute" ? "Brute" : "Enforcer"} dropped. Heat now ${Math.round(this.heat)}%.`
    );
    this.spawnImpact(enemy.x, enemy.y, "#9afbd9", 18);
    this.labels.push({ x: enemy.x, y: enemy.y - 10, vy: -32, life: 0.8, text: `+${enemy.scoreValue}`, color: "#9afbd9" });
    if (enemy.kind === "warden") {
      this.spawnPickup(enemy.x - 22, enemy.y, "med");
      this.spawnPickup(enemy.x + 18, enemy.y + 10, "ammo");
      this.spawnPickup(enemy.x, enemy.y - 24, "coolant");
      this.statusLine.textContent = "Warden broken. Sweep the remaining lane and push forward.";
    } else if (Math.random() > 0.68) {
      this.spawnPickup(enemy.x, enemy.y, enemy.kind === "brute" ? "med" : Math.random() > 0.5 ? "ammo" : "coolant");
    }
    this.audio.pulse("kill");
  }

  private damagePlayer(amount: number): void {
    if (this.player.invulnerableTimer > 0 || this.phase !== "running") {
      return;
    }
    this.player.hp = Math.max(0, this.player.hp - amount);
    this.player.invulnerableTimer = 0.18;
    this.streak = 0;
    this.cameraShake = Math.max(this.cameraShake, 0.22);
    this.labels.push({ x: this.player.x, y: this.player.y - 32, vy: -36, life: 0.8, text: `-${amount}`, color: "#ffb48c" });
    this.statusLine.textContent = "You are taking fire. Break line of sight or dash out.";
    this.audio.pulse("hit");
    if (this.player.hp <= 0) {
      this.phase = "down";
      this.highScore = Math.max(this.highScore, this.score);
      localStorage.setItem("zero-run-high-score", String(this.highScore));
      this.pushFeed(`Run ended. Final score ${this.score}.`);
      this.audio.pulse("down");
      this.updateOverlay();
    }
  }

  private tryDash(): void {
    if (this.phase !== "running" || this.player.dashCooldown > 0) {
      return;
    }
    const input = this.resolveMovementInput();
    const fallbackAngle = this.player.angle;
    const x = input.x !== 0 || input.y !== 0 ? input.x : Math.cos(fallbackAngle);
    const y = input.x !== 0 || input.y !== 0 ? input.y : Math.sin(fallbackAngle);
    const distance = 112;
    const nextX = this.player.x + x * distance;
    const nextY = this.player.y + y * distance;
    this.player.x = this.resolveAxisCollision(nextX, this.player.y, this.player.radius, "x");
    this.player.y = this.resolveAxisCollision(this.player.x, nextY, this.player.radius, "y");
    this.player.dashTimer = 0.18;
    this.player.dashCooldown = 1.9;
    this.spawnImpact(this.player.x, this.player.y, "#76fff1", 16);
    this.audio.pulse("dash");
    this.statusLine.textContent = "Dash burned. Keep sliding through open lanes.";
  }

  private toggleWeaponMode(): void {
    this.weaponMode = this.weaponMode === "precision" ? "burst" : "precision";
    this.statusLine.textContent =
      this.weaponMode === "precision"
        ? "Precision mode live. Lower heat, tighter shots."
        : "Burst mode live. Wider spread, faster pressure.";
    this.renderHud();
  }

  private activatePulse(): void {
    if (this.phase !== "running") {
      return;
    }
    if (this.pulseCharge < 100 || this.pulseCooldown > 0) {
      this.statusLine.textContent =
        this.pulseCharge < 100
          ? `Pulse core at ${Math.round(this.pulseCharge)}%. Drop more units to charge it.`
          : `Pulse cooling. ${Math.ceil(this.pulseCooldown)}s until ready.`;
      return;
    }
    this.pulseCharge = 0;
    this.pulseCooldown = 14;
    this.heat = Math.max(0, this.heat - 24);
    const radius = 340;
    let deletedBullets = 0;
    for (let index = this.bullets.length - 1; index >= 0; index -= 1) {
      const bullet = this.bullets[index];
      if (!bullet.hostile) {
        continue;
      }
      if (this.distance(bullet.x, bullet.y, this.player.x, this.player.y) <= radius) {
        this.spawnImpact(bullet.x, bullet.y, "#7dfff5", 8);
        this.bullets.splice(index, 1);
        deletedBullets += 1;
      }
    }
    for (const enemy of [...this.enemies]) {
      const distance = this.distance(enemy.x, enemy.y, this.player.x, this.player.y);
      if (distance > radius) {
        continue;
      }
      const falloff = 1 - distance / radius;
      const damage = Math.round((enemy.kind === "warden" ? 90 : enemy.kind === "brute" ? 74 : 58) * Math.max(0.32, falloff));
      enemy.hp -= damage;
      enemy.flash = 0.2;
      enemy.vx += ((enemy.x - this.player.x) / Math.max(distance, 1)) * 120;
      enemy.vy += ((enemy.y - this.player.y) / Math.max(distance, 1)) * 120;
      this.labels.push({
        x: enemy.x,
        y: enemy.y - 12,
        vy: -26,
        life: 0.7,
        text: `EMP ${damage}`,
        color: "#7dfff5"
      });
      if (enemy.hp <= 0) {
        this.killEnemy(enemy);
      }
    }
    this.spawnImpact(this.player.x, this.player.y, "#7dfff5", 26);
    this.cameraShake = Math.max(this.cameraShake, 0.32);
    this.audio.pulse("pulse");
    this.pushFeed(`Void pulse detonated. ${deletedBullets} hostile rounds wiped from the lane.`);
    this.statusLine.textContent = "Void Pulse live. The avenue is open for a few seconds.";
    this.renderHud();
  }

  private handleKeyChange(event: KeyboardEvent, active: boolean): void {
    const key = event.key.toLowerCase();
    if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", " ", "shift", "r", "q", "e", "f"].includes(key)) {
      event.preventDefault();
    }
    if (active) {
      this.keys.add(key);
    } else {
      this.keys.delete(key);
    }
    if (!active) {
      return;
    }
    this.audio.prime();
    if ((key === "shift" || key === " ") && this.phase === "running") {
      this.tryDash();
    }
    if (key === "q" && this.phase === "running") {
      this.toggleWeaponMode();
    }
    if (key === "e" && this.phase === "running") {
      this.activatePulse();
    }
    if (key === "f") {
      void this.toggleFullscreen();
    }
    if (key === "r" && this.phase === "running") {
      this.beginReload();
    }
    if (key === "enter" && this.phase !== "running") {
      this.startRun(false);
    }
  }

  private handlePointerMove(event: PointerEvent): void {
    this.pointerActive = true;
    const rect = this.canvas.getBoundingClientRect();
    const canvasX = event.clientX - rect.left;
    const canvasY = event.clientY - rect.top;
    const camera = this.getCamera();
    this.pointerWorldX = camera.x + canvasX;
    this.pointerWorldY = camera.y + canvasY;
  }

  private updateAim(): void {
    const dx = this.pointerWorldX - this.player.x;
    const dy = this.pointerWorldY - this.player.y;
    if (dx !== 0 || dy !== 0) {
      this.player.angle = Math.atan2(dy, dx);
    }
  }

  private getCamera(): { x: number; y: number; width: number; height: number } {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const x = this.clamp(this.player.x - width / 2, 0, this.worldWidth - width);
    const y = this.clamp(this.player.y - height / 2, 0, this.worldHeight - height);
    return { x, y, width, height };
  }

  private renderFrame(time: number): void {
    const ctx = this.context;
    const baseCamera = this.getCamera();
    const shakeAmount = this.cameraShake > 0 ? this.cameraShake * 18 : 0;
    const camera = {
      ...baseCamera,
      x: baseCamera.x + (Math.random() - 0.5) * shakeAmount,
      y: baseCamera.y + (Math.random() - 0.5) * shakeAmount
    };
    ctx.clearRect(0, 0, camera.width, camera.height);

    const gradient = ctx.createLinearGradient(0, 0, 0, camera.height);
    gradient.addColorStop(0, "#05111a");
    gradient.addColorStop(0.55, "#061923");
    gradient.addColorStop(1, "#03080d");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, camera.width, camera.height);

    this.drawCity(camera, time);
    this.drawPickups(camera, time);
    this.drawProjectiles(camera);
    this.drawEnemies(camera);
    this.drawPlayer(camera);
    this.drawEffects(camera);
    this.drawMinimap(camera);
    this.drawCrosshair(camera, time);
  }

  private drawCity(camera: { x: number; y: number; width: number; height: number }, time: number): void {
    const ctx = this.context;
    ctx.save();
    ctx.translate(-camera.x, -camera.y);

    ctx.fillStyle = "#0a1218";
    ctx.fillRect(0, 0, this.worldWidth, this.worldHeight);

    ctx.strokeStyle = "rgba(84, 236, 255, 0.1)";
    ctx.lineWidth = 3;
    for (let x = 0; x <= this.worldWidth; x += 190) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.worldHeight);
      ctx.stroke();
    }
    for (let y = 0; y <= this.worldHeight; y += 190) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.worldWidth, y);
      ctx.stroke();
    }

    for (const block of this.cityBlocks) {
      const blockGradient = ctx.createLinearGradient(block.x, block.y, block.x + block.width, block.y + block.height);
      blockGradient.addColorStop(0, "#0d1720");
      blockGradient.addColorStop(1, "#05090d");
      ctx.fillStyle = blockGradient;
      ctx.fillRect(block.x, block.y, block.width, block.height);
      ctx.strokeStyle = "rgba(77, 234, 255, 0.22)";
      ctx.lineWidth = 4;
      ctx.strokeRect(block.x + 2, block.y + 2, block.width - 4, block.height - 4);
      ctx.fillStyle = "rgba(255, 177, 97, 0.09)";
      for (let row = 0; row < 5; row += 1) {
        for (let column = 0; column < 5; column += 1) {
          const wx = block.x + 34 + column * 60;
          const wy = block.y + 30 + row * 60;
          ctx.fillRect(wx, wy, 26, 18);
        }
      }
    }

    if (this.assets) {
      const billboards = [
        { x: 244, y: 224, width: 118, height: 164, tint: "rgba(116, 255, 240, 0.08)" },
        { x: 1968, y: 280, width: 124, height: 170, tint: "rgba(255, 181, 108, 0.1)" },
        { x: 1210, y: 1960, width: 132, height: 176, tint: "rgba(116, 255, 240, 0.08)" }
      ];
      for (const billboard of billboards) {
        ctx.fillStyle = billboard.tint;
        ctx.fillRect(billboard.x - 14, billboard.y - 18, billboard.width + 28, billboard.height + 36);
        ctx.strokeStyle = "rgba(116, 255, 240, 0.18)";
        ctx.lineWidth = 2;
        ctx.strokeRect(billboard.x - 14, billboard.y - 18, billboard.width + 28, billboard.height + 36);
        ctx.globalAlpha = 0.42;
        ctx.drawImage(this.assets.runner, billboard.x, billboard.y, billboard.width, billboard.height);
        ctx.globalAlpha = 1;
      }
    }

    ctx.strokeStyle = "rgba(111, 255, 234, 0.26)";
    ctx.lineWidth = 2;
    ctx.setLineDash([20, 20]);
    for (let x = 95; x <= this.worldWidth; x += 190) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.worldHeight);
      ctx.stroke();
    }
    for (let y = 95; y <= this.worldHeight; y += 190) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.worldWidth, y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    const pulse = 0.5 + Math.sin(time * 1.6) * 0.12;
    ctx.strokeStyle = `rgba(255, 181, 108, ${0.12 + pulse * 0.12})`;
    ctx.lineWidth = 6;
    ctx.strokeRect(48, 48, this.worldWidth - 96, this.worldHeight - 96);
    ctx.restore();
  }

  private drawProjectiles(camera: { x: number; y: number }): void {
    const ctx = this.context;
    ctx.save();
    ctx.translate(-camera.x, -camera.y);
    for (const bullet of this.bullets) {
      ctx.strokeStyle = bullet.hostile ? "rgba(255, 154, 103, 0.4)" : "rgba(134, 248, 255, 0.4)";
      ctx.lineWidth = bullet.hostile ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(bullet.x, bullet.y);
      ctx.lineTo(bullet.x - bullet.vx * 0.032, bullet.y - bullet.vy * 0.032);
      ctx.stroke();
      ctx.beginPath();
      ctx.fillStyle = bullet.hostile ? "#ff9a67" : "#86f8ff";
      ctx.shadowBlur = 18;
      ctx.shadowColor = ctx.fillStyle;
      ctx.arc(bullet.x, bullet.y, bullet.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  private drawPickups(camera: { x: number; y: number }, time: number): void {
    const ctx = this.context;
    ctx.save();
    ctx.translate(-camera.x, -camera.y);
    for (const pickup of this.pickups) {
      const bob = Math.sin(time * 4 + pickup.bob) * 6;
      const color =
        pickup.kind === "ammo" ? "#8df7ff" : pickup.kind === "med" ? "#98ffbe" : "#ffcf87";
      ctx.shadowColor = color;
      ctx.shadowBlur = 18;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(pickup.x, pickup.y + bob, pickup.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(7, 15, 23, 0.82)";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#041017";
      ctx.font = "700 14px Bahnschrift";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(pickup.kind === "ammo" ? "A" : pickup.kind === "med" ? "+" : "C", pickup.x, pickup.y + bob + 1);
    }
    ctx.restore();
  }

  private drawPlayer(camera: { x: number; y: number }): void {
    const ctx = this.context;
    const screenX = this.player.x - camera.x;
    const screenY = this.player.y - camera.y;
    const pulseGlow = 0.4 + Math.sin(performance.now() * 0.006) * 0.15;
    ctx.save();
    ctx.translate(screenX, screenY + 30);
    ctx.fillStyle = "rgba(3, 12, 18, 0.5)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 38, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(screenX, screenY);
    ctx.globalAlpha = this.player.invulnerableTimer > 0 ? 0.72 : 1;
    ctx.strokeStyle = `rgba(116, 255, 240, ${this.pulseCharge >= 100 ? 0.7 : 0.26 + pulseGlow * 0.18})`;
    ctx.lineWidth = this.pulseCharge >= 100 ? 4 : 2;
    ctx.beginPath();
    ctx.arc(0, 4, this.pulseCharge >= 100 ? 40 : 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowColor = "#6af4ef";
    ctx.shadowBlur = 24;
    if (this.assets) {
      ctx.drawImage(this.assets.runner, -50, -74, 100, 148);
    }
    ctx.shadowBlur = 0;
    ctx.strokeStyle = this.weaponMode === "burst" ? "rgba(255, 190, 114, 0.9)" : "rgba(124, 246, 255, 0.9)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(Math.cos(this.player.angle) * 28, Math.sin(this.player.angle) * 28);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(Math.cos(this.player.angle) * 28, Math.sin(this.player.angle) * 28, 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = this.weaponMode === "burst" ? "#ffbe72" : "#7cf6ff";
    ctx.fillRect(-4, -48, 8, -22);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-15, -8, 30, 18);
    ctx.restore();
  }

  private drawEnemies(camera: { x: number; y: number }): void {
    const ctx = this.context;
    for (const enemy of this.enemies) {
      const screenX = enemy.x - camera.x;
      const screenY = enemy.y - camera.y;
      const drawWidth = enemy.kind === "warden" ? 116 : enemy.kind === "brute" ? 92 : 68;
      const drawHeight = enemy.kind === "warden" ? 156 : enemy.kind === "brute" ? 124 : 92;
      ctx.save();
      ctx.translate(screenX, screenY);
      ctx.globalAlpha = enemy.flash > 0 ? 0.65 : 1;
      ctx.shadowColor =
        enemy.flash > 0 ? "#fff3b8" : enemy.kind === "warden" ? "#ff8b77" : enemy.kind === "brute" ? "#ffb56c" : "#96ff89";
      ctx.shadowBlur = enemy.flash > 0 ? 26 : enemy.kind === "warden" ? 30 : enemy.kind === "brute" ? 24 : 18;
      if (this.assets) {
        ctx.drawImage(this.assets.reptile, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
      }
      if (enemy.kind !== "enforcer") {
        ctx.strokeStyle = enemy.kind === "warden" ? "rgba(255, 122, 92, 0.82)" : "rgba(255, 181, 108, 0.8)";
        ctx.lineWidth = enemy.kind === "warden" ? 5 : 4;
        ctx.beginPath();
        ctx.arc(0, 0, enemy.kind === "warden" ? 48 : 38, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.shadowBlur = 0;
      ctx.strokeStyle = enemy.kind === "warden" ? "rgba(255, 139, 119, 0.9)" : "rgba(190, 255, 154, 0.82)";
      ctx.lineWidth = enemy.kind === "warden" ? 4 : 3;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(Math.cos(enemy.angle) * 24, Math.sin(enemy.angle) * 24);
      ctx.stroke();
      ctx.restore();

      const ratio = enemy.hp / enemy.maxHp;
      ctx.fillStyle = "rgba(5, 12, 17, 0.76)";
      const barWidth = enemy.kind === "warden" ? 86 : 60;
      const barY = enemy.kind === "warden" ? screenY - 94 : screenY - 64;
      ctx.fillRect(screenX - barWidth / 2, barY, barWidth, 6);
      ctx.fillStyle = enemy.flash > 0 ? "#ffd27f" : enemy.kind === "warden" ? "#ff8b77" : enemy.kind === "brute" ? "#ffb56c" : "#95ff95";
      ctx.fillRect(screenX - barWidth / 2, barY, barWidth * ratio, 6);
      ctx.fillStyle = enemy.kind === "warden" ? "#ffccb8" : "#d9f8f2";
      ctx.font = "700 11px Consolas";
      ctx.textAlign = "center";
      ctx.fillText(enemy.kind === "warden" ? "WARDEN" : enemy.kind === "brute" ? "BRUTE" : "UNIT", screenX, barY - 8);
    }
  }

  private drawEffects(camera: { x: number; y: number }): void {
    const ctx = this.context;
    for (const ghost of this.trailGhosts) {
      const screenX = ghost.x - camera.x;
      const screenY = ghost.y - camera.y;
      ctx.save();
      ctx.translate(screenX, screenY);
      ctx.globalAlpha = Math.max(0, ghost.life / ghost.maxLife) * 0.28;
      ctx.shadowColor = "#6af4ef";
      ctx.shadowBlur = 18;
      if (this.assets) {
        ctx.drawImage(this.assets.runner, -42, -66, 84, 126);
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(-camera.x, -camera.y);
    for (const spark of this.sparks) {
      const alpha = spark.life / spark.maxLife;
      ctx.fillStyle = this.hexToRgba(spark.color, alpha);
      ctx.beginPath();
      ctx.arc(spark.x, spark.y, spark.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    for (const label of this.labels) {
      const screenX = label.x - camera.x;
      const screenY = label.y - camera.y;
      ctx.save();
      ctx.globalAlpha = Math.max(0, label.life / 0.8);
      ctx.fillStyle = label.color;
      ctx.font = "700 18px Bahnschrift";
      ctx.textAlign = "center";
      ctx.fillText(label.text, screenX, screenY);
      ctx.restore();
    }
  }

  private drawMinimap(camera: { x: number; y: number; width: number; height: number }): void {
    const ctx = this.context;
    const mapWidth = 160;
    const mapHeight = 160;
    const x = camera.width - mapWidth - 18;
    const y = camera.height - mapHeight - 18;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "rgba(3, 8, 12, 0.82)";
    ctx.fillRect(0, 0, mapWidth, mapHeight);
    ctx.strokeStyle = "rgba(116, 255, 240, 0.28)";
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, mapWidth, mapHeight);

    const scaleX = mapWidth / this.worldWidth;
    const scaleY = mapHeight / this.worldHeight;
    ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
    for (const block of this.cityBlocks) {
      ctx.fillRect(block.x * scaleX, block.y * scaleY, block.width * scaleX, block.height * scaleY);
    }

    for (const pickup of this.pickups) {
      ctx.fillStyle = pickup.kind === "ammo" ? "#8df7ff" : pickup.kind === "med" ? "#98ffbe" : "#ffcf87";
      ctx.fillRect(pickup.x * scaleX - 2, pickup.y * scaleY - 2, 4, 4);
    }

    for (const enemy of this.enemies) {
      ctx.fillStyle = enemy.kind === "warden" ? "#ff8b77" : enemy.kind === "brute" ? "#ffb56c" : "#8dff98";
      const size = enemy.kind === "warden" ? 7 : enemy.kind === "brute" ? 5 : 4;
      ctx.fillRect(enemy.x * scaleX - size / 2, enemy.y * scaleY - size / 2, size, size);
    }

    ctx.fillStyle = "#8df7ff";
    ctx.beginPath();
    ctx.arc(this.player.x * scaleX, this.player.y * scaleY, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.strokeRect(camera.x * scaleX, camera.y * scaleY, camera.width * scaleX, camera.height * scaleY);
    ctx.restore();
  }

  private drawCrosshair(camera: { x: number; y: number }, time: number): void {
    const ctx = this.context;
    const screenX = this.pointerWorldX - camera.x;
    const screenY = this.pointerWorldY - camera.y;
    const pulse = 1 + Math.sin(time * 6) * 0.08;
    ctx.save();
    ctx.translate(screenX, screenY);
    ctx.strokeStyle = "rgba(217, 255, 245, 0.94)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 14 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(-7, 0);
    ctx.moveTo(18, 0);
    ctx.lineTo(7, 0);
    ctx.moveTo(0, -18);
    ctx.lineTo(0, -7);
    ctx.moveTo(0, 18);
    ctx.lineTo(0, 7);
    ctx.stroke();
    ctx.restore();
  }

  private spawnPickup(x: number, y: number, kind: PickupKind): void {
    const amount = kind === "ammo" ? 24 : kind === "med" ? 28 : 18;
    this.pickups.push({
      id: crypto.randomUUID(),
      kind,
      x,
      y,
      radius: kind === "med" ? 16 : 14,
      ttl: 12,
      bob: Math.random() * Math.PI * 2,
      amount
    });
  }

  private collectPickup(pickup: Pickup): void {
    if (pickup.kind === "ammo") {
      this.player.reserve = Math.min(360, this.player.reserve + pickup.amount);
      this.pickupPulse = `Ammo +${pickup.amount}`;
      this.pushFeed(`Ammo cache secured. Reserve now ${this.player.reserve}.`);
    } else if (pickup.kind === "med") {
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + pickup.amount);
      this.pickupPulse = `Vital +${pickup.amount}`;
      this.pushFeed(`Med packet injected. Health back to ${Math.round(this.player.hp)}.`);
    } else {
      this.heat = Math.max(0, this.heat - pickup.amount);
      this.pickupPulse = `Heat -${pickup.amount}`;
      this.pushFeed(`Coolant siphoned. Heat down to ${Math.round(this.heat)}%.`);
    }
    this.labels.push({
      x: pickup.x,
      y: pickup.y - 10,
      vy: -28,
      life: 0.8,
      text: this.pickupPulse,
      color: pickup.kind === "ammo" ? "#8df7ff" : pickup.kind === "med" ? "#98ffbe" : "#ffcf87"
    });
    this.spawnImpact(pickup.x, pickup.y, pickup.kind === "ammo" ? "#8df7ff" : pickup.kind === "med" ? "#98ffbe" : "#ffcf87", 14);
    this.audio.pulse("pickup");
  }

  private renderHud(): void {
    this.healthValue.textContent = `${Math.round(this.player.hp)}`;
    this.heatValue.textContent = `${Math.round(this.heat)}%`;
    this.ammoValue.textContent = `${this.player.clip} / ${this.player.reserve}`;
    this.modeValue.textContent = this.weaponMode === "precision" ? "Precision" : "Burst";
    this.pulseValue.textContent =
      this.pulseCharge >= 100 ? (this.pulseCooldown > 0 ? `Cooldown ${Math.ceil(this.pulseCooldown)}s` : "Ready") : `${Math.round(this.pulseCharge)}%`;
    this.scoreValue.textContent = `${this.score}`;
    this.waveValue.textContent = `${this.wave}`;
    this.killValue.textContent = `${this.kills}`;
    this.streakValue.textContent = `${this.streak}`;
    this.highScoreValue.textContent = `${Math.max(this.highScore, this.score)}`;
    this.healthBar.style.width = `${(this.player.hp / this.player.maxHp) * 100}%`;
    this.heatBar.style.width = `${this.heat}%`;
    this.pulseBar.style.width = `${this.pulseCharge}%`;
    this.modeButton.textContent = this.weaponMode === "precision" ? "Switch To Burst" : "Switch To Precision";
    this.pulseButton.textContent =
      this.pulseCharge >= 100
        ? this.pulseCooldown > 0
          ? `Pulse Cooldown ${Math.ceil(this.pulseCooldown)}s`
          : "Detonate Void Pulse"
        : `Charge Pulse ${Math.round(this.pulseCharge)}%`;
    this.pulseButton.disabled = this.pulseCharge < 100 || this.pulseCooldown > 0 || this.phase !== "running";
    this.modeButton.disabled = this.phase !== "running";
    this.feedList.innerHTML = this.feed.map((entry) => `<li>${entry}</li>`).join("");
  }

  private updateOverlay(): void {
    const open = this.phase !== "running";
    this.overlay.dataset.open = String(open);
    if (this.phase === "intro") {
      this.overlayTitle.textContent = "Enter The City";
      this.overlayCopy.textContent =
        "Start the run, aim with the mouse, fire on the move, switch between precision and burst, and unleash your Void Pulse when the city hands you enough charge.";
      return;
    }
    if (this.phase === "down") {
      this.overlayTitle.textContent = "Run Burned";
      this.overlayCopy.textContent = `Score ${this.score}. High score ${Math.max(this.highScore, this.score)}. Restart and push deeper into the city.`;
    }
  }

  private shareRun(): Promise<void> {
    const text =
      this.phase === "running"
        ? `I am running Zero // Neon Pursuit in The Void with ${this.score} points and heat at ${Math.round(this.heat)}%.`
        : `Play Zero // Neon Pursuit at ${window.location.origin}/zero`;
    const url = new URL("/zero", location.origin).href;
    const canShare = typeof navigator.share === "function";
    if (canShare) {
      return navigator.share({ title: "Zero // Neon Pursuit", text, url }).catch(() => undefined);
    }
    return navigator.clipboard.writeText(url).then(() => {
      this.statusLine.textContent = "Zero link copied.";
    });
  }

  private async toggleFullscreen(): Promise<void> {
    const target = this.root.querySelector<HTMLElement>(".zero-shell");
    if (!target || typeof target.requestFullscreen !== "function") {
      this.statusLine.textContent = "Fullscreen is not available in this browser.";
      return;
    }
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      this.fullscreenButton.textContent = "Immersive";
      return;
    }
    await target.requestFullscreen();
    this.fullscreenButton.textContent = "Exit Fullscreen";
  }

  private async capturePoster(): Promise<void> {
    const poster = document.createElement("canvas");
    poster.width = 1600;
    poster.height = 900;
    const ctx = poster.getContext("2d");
    if (!ctx) {
      this.statusLine.textContent = "Poster capture failed.";
      return;
    }
    const background = ctx.createLinearGradient(0, 0, 0, poster.height);
    background.addColorStop(0, "#07111a");
    background.addColorStop(0.55, "#051017");
    background.addColorStop(1, "#02060a");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, poster.width, poster.height);

    ctx.fillStyle = "rgba(116, 255, 240, 0.08)";
    for (let x = 0; x < poster.width; x += 54) {
      ctx.fillRect(x, 0, 1, poster.height);
    }
    for (let y = 0; y < poster.height; y += 54) {
      ctx.fillRect(0, y, poster.width, 1);
    }

    ctx.fillStyle = "rgba(4, 11, 17, 0.88)";
    ctx.fillRect(82, 126, 1020, 640);
    ctx.strokeStyle = "rgba(116, 255, 240, 0.18)";
    ctx.lineWidth = 4;
    ctx.strokeRect(82, 126, 1020, 640);
    ctx.drawImage(this.canvas, 96, 140, 992, 612);

    if (this.assets) {
      ctx.globalAlpha = 0.92;
      ctx.drawImage(this.assets.runner, 1175, 180, 260, 410);
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = "#74fff0";
    ctx.font = "700 26px Consolas";
    ctx.fillText("THE VOID // ZERO", 96, 72);
    ctx.fillStyle = "#f4f0e7";
    ctx.font = "700 86px Agency FB, Bahnschrift Condensed, sans-serif";
    ctx.fillText("Neon Pursuit", 96, 128);
    ctx.font = "700 34px Agency FB, Bahnschrift Condensed, sans-serif";
    ctx.fillText(`Score ${this.score}   Wave ${this.wave}   Kills ${this.kills}   Heat ${Math.round(this.heat)}%`, 1180, 650);
    ctx.font = "600 24px Bahnschrift, sans-serif";
    ctx.fillStyle = "#d2e4e3";
    ctx.fillText(this.weaponMode === "precision" ? "Precision Protocol Active" : "Burst Protocol Active", 1180, 698);
    ctx.fillText(this.pulseCharge >= 100 ? "Void Pulse Ready" : `Pulse Core ${Math.round(this.pulseCharge)}%`, 1180, 736);
    ctx.fillStyle = "#9db4bc";
    ctx.font = "500 20px Bahnschrift, sans-serif";
    ctx.fillText(location.host + "/zero", 1180, 792);

    const blob = await new Promise<Blob | null>((resolve) => poster.toBlob(resolve, "image/png"));
    if (!blob) {
      this.statusLine.textContent = "Poster capture failed.";
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `zero-run-${Date.now()}.png`;
    link.click();
    URL.revokeObjectURL(url);
    this.statusLine.textContent = "Zero poster saved.";
  }

  private toggleSound(): void {
    const enabled = this.soundToggle.dataset.active !== "true";
    this.soundToggle.dataset.active = String(enabled);
    this.soundToggle.textContent = enabled ? "Sound On" : "Sound Off";
    this.audio.setEnabled(enabled);
    if (enabled) {
      this.audio.prime();
      this.audio.pulse("dash");
    }
  }

  private resizeCanvas(): void {
    const shell = this.canvas.parentElement;
    if (!shell) {
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(320, Math.floor(shell.clientWidth));
    const height = Math.max(420, Math.floor(shell.clientHeight));
    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.context.scale(dpr, dpr);
  }

  private bulletHitsCity(bullet: Bullet): boolean {
    return this.cityBlocks.some((block) =>
      bullet.x + bullet.radius > block.x &&
      bullet.x - bullet.radius < block.x + block.width &&
      bullet.y + bullet.radius > block.y &&
      bullet.y - bullet.radius < block.y + block.height
    );
  }

  private resolveAxisCollision(x: number, y: number, radius: number, axis: "x" | "y"): number {
    let resolved = axis === "x" ? x : y;
    for (const block of this.cityBlocks) {
      const nearestX = this.clamp(x, block.x, block.x + block.width);
      const nearestY = this.clamp(y, block.y, block.y + block.height);
      const dx = x - nearestX;
      const dy = y - nearestY;
      if (dx * dx + dy * dy > radius * radius) {
        continue;
      }
      if (axis === "x") {
        resolved = x < block.x + block.width / 2 ? block.x - radius : block.x + block.width + radius;
      } else {
        resolved = y < block.y + block.height / 2 ? block.y - radius : block.y + block.height + radius;
      }
    }
    return resolved;
  }

  private spawnImpact(x: number, y: number, color: string, count: number): void {
    for (let index = 0; index < count; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 180;
      const life = 0.22 + Math.random() * 0.45;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life,
        maxLife: life,
        size: 2 + Math.random() * 4,
        color
      });
    }
  }

  private pushFeed(message: string): void {
    this.feed.unshift(message);
    this.feed.splice(6);
    this.renderHud();
  }

  private updateDescription(content: string): void {
    const description = document.querySelector<HTMLMetaElement>("meta[name='description']");
    if (description) {
      description.content = content;
    }
    const ogTitle = document.querySelector<HTMLMetaElement>("meta[property='og:title']");
    if (ogTitle) {
      ogTitle.content = "Zero // Neon Pursuit";
    }
    const ogDescription = document.querySelector<HTMLMetaElement>("meta[property='og:description']");
    if (ogDescription) {
      ogDescription.content = content;
    }
  }

  private query<T extends Element>(selector: string): T {
    const node = this.root.querySelector<T>(selector);
    if (!node) {
      throw new Error(`Missing Zero UI element: ${selector}`);
    }
    return node;
  }

  private distance(ax: number, ay: number, bx: number, by: number): number {
    return Math.hypot(ax - bx, ay - by);
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
  }

  private hexToRgba(hex: string, alpha: number): string {
    const cleaned = hex.replace("#", "");
    const normalized = cleaned.length === 3 ? cleaned.split("").map((part) => part + part).join("") : cleaned;
    const numeric = Number.parseInt(normalized, 16);
    const red = (numeric >> 16) & 255;
    const green = (numeric >> 8) & 255;
    const blue = numeric & 255;
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }
}
