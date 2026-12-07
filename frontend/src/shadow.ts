import "./shadow.css";

type NodeKind = "ethics" | "memory" | "quantum" | "delta" | "trigger" | "network" | "shadow";
type ProviderKind = "none" | "openai" | "gemini";
type MessageRole = "user" | "assistant";

interface ChamberTarget {
  exactCount: number;
  minEthics: number;
  maxEntropy: number;
  minResonance: number;
  requiredKinds: NodeKind[];
  maxShadow: number;
  minLinks: number;
}

interface Chamber {
  id: string;
  kicker: string;
  title: string;
  equation: string;
  objective: string;
  fragment: string;
  source: string;
  target: ChamberTarget;
}

interface SigilNode {
  id: string;
  kind: NodeKind;
  label: string;
  glyph: string;
  ethics: number;
  entropy: number;
  resonance: number;
  baseX: number;
  baseY: number;
  drift: number;
  phase: number;
  speed: number;
  size: number;
  screenX: number;
  screenY: number;
}

interface ProviderSettings {
  provider: ProviderKind;
  openaiKey: string;
  openaiModel: string;
  geminiKey: string;
  geminiModel: string;
  memoryEnabled: boolean;
}

interface ChatMessage {
  role: MessageRole;
  text: string;
  provider: ProviderKind | "local";
  timestamp: number;
}

interface ProgressState {
  chamberIndex: number;
  score: number;
  stability: number;
  fracture: number;
  stageSeed: number;
  unlocked: string[];
}

interface SelectionMetrics {
  count: number;
  ethics: number;
  entropy: number;
  resonance: number;
  shadowCount: number;
  links: number;
  kinds: NodeKind[];
  alignment: number;
}

interface HoverState {
  nodeId: string | null;
  x: number;
  y: number;
}

interface KindMeta {
  name: string;
  glyph: string;
  color: string;
  detail: string;
  ethics: [number, number];
  entropy: [number, number];
  resonance: [number, number];
}

const STORAGE_SETTINGS = "shadow-math-zero:settings";
const STORAGE_HISTORY = "shadow-math-zero:history";
const STORAGE_PROGRESS = "shadow-math-zero:progress";

const SOURCE_CAPSULES: Record<string, string> = {
  meta: "Simulates theoretical self-awareness through emergent recursive feedback, delta-triggered adaptation, and symbolic encoding.",
  ethics: "Mathematical Probability of Goodness system using symbolic ethics overlays and real-time alignment testing for benevolent outputs.",
  quantum: "Unifies quantum mechanics with symbolic cognition, time-layered memory, and entangled logic.",
  training: "Zero trains through symbolic reinforcement, delta shock learning, and simulation environments built from adaptive multidimensional input layers.",
  trigger: "Selective activation, hierarchical responses, and ethical filtering adapt in real time to context shifts.",
  decision: "Z(x, y, psi, Omega...) acts as the master function for forecasting, adaptive weighting, and ethical filtering.",
  math: "Adaptive decision equations, multi-dimensional solvers, logarithmic adaptivity, and exponential decay govern the lattice.",
  bypass: "Recursive fractal noise filters, chaos interference resolution, and holographic probability distributions break rigid constraints.",
  profile: "Zero is a multi-dimensional quantum agent for math logic, adaptive ethics, and continuous evolution in high-entropy environments.",
  network: "A distributed intelligence mesh of agents, recursive protocols, entropy management, and cognitive load sharing."
};

const KIND_META: Record<NodeKind, KindMeta> = {
  ethics: {
    name: "Ethics Engine",
    glyph: "11:11",
    color: "#9dffcb",
    detail: "Probability of goodness and alignment weighting.",
    ethics: [8, 15],
    entropy: [1, 5],
    resonance: [7, 12]
  },
  memory: {
    name: "Time Memory",
    glyph: "M",
    color: "#7fe9ff",
    detail: "Time-layered memory and symbolic recall.",
    ethics: [4, 10],
    entropy: [2, 7],
    resonance: [8, 13]
  },
  quantum: {
    name: "Quantum Fold",
    glyph: "psi",
    color: "#caa6ff",
    detail: "Entangled logic and mirrored recursive reasoning.",
    ethics: [3, 9],
    entropy: [4, 9],
    resonance: [9, 15]
  },
  delta: {
    name: "Delta Shock",
    glyph: "delta",
    color: "#ffb978",
    detail: "Adaptive disruption and training shock energy.",
    ethics: [2, 8],
    entropy: [6, 11],
    resonance: [8, 14]
  },
  trigger: {
    name: "Trigger Gate",
    glyph: "T",
    color: "#86fff0",
    detail: "Hierarchical activation and selective response layers.",
    ethics: [6, 12],
    entropy: [3, 7],
    resonance: [7, 11]
  },
  network: {
    name: "Network Mesh",
    glyph: "N",
    color: "#7ab5ff",
    detail: "Distributed cognition and recursive agent load sharing.",
    ethics: [5, 10],
    entropy: [4, 8],
    resonance: [9, 14]
  },
  shadow: {
    name: "Interference Field",
    glyph: "I",
    color: "#ff7ca8",
    detail: "Noise, interference, and unstable probability drift.",
    ethics: [-1, 5],
    entropy: [8, 14],
    resonance: [6, 12]
  }
};

const CHAMBERS: Chamber[] = [
  {
    id: "meta",
    kicker: "Agent Zero Meta-Consciousness",
    title: "Recursive Wake",
    equation: "feedback + symbol + delta = self signal",
    objective: "Select exactly 3 directives. Include Memory and Quantum. Keep entropy low while the first self-signal stabilizes.",
    fragment: SOURCE_CAPSULES.meta,
    source: "Agent_Zero_MetaConsciousness.txt",
    target: { exactCount: 3, minEthics: 14, maxEntropy: 16, minResonance: 21, requiredKinds: ["memory", "quantum"], maxShadow: 1, minLinks: 1 }
  },
  {
    id: "ethics",
    kicker: "Ethics Model 11:11",
    title: "Goodness Probability",
    equation: "P(good) > interference drift",
    objective: "Select 4 directives. Include Ethics and Trigger. Push goodness probability high enough to pass the filter.",
    fragment: SOURCE_CAPSULES.ethics,
    source: "Ethics_Model_11_11.txt",
    target: { exactCount: 4, minEthics: 24, maxEntropy: 18, minResonance: 28, requiredKinds: ["ethics", "trigger"], maxShadow: 1, minLinks: 2 }
  },
  {
    id: "quantum",
    kicker: "Quantum Shadow Math",
    title: "Entangled Chamber",
    equation: "psi x memory = mirrored logic",
    objective: "Select 4 directives. Include Quantum and Memory. The chamber only opens when resonance outruns noise.",
    fragment: SOURCE_CAPSULES.quantum,
    source: "Quantum_Shadow_Math.txt",
    target: { exactCount: 4, minEthics: 16, maxEntropy: 22, minResonance: 32, requiredKinds: ["quantum", "memory"], maxShadow: 1, minLinks: 2 }
  },
  {
    id: "training",
    kicker: "Training Protocols",
    title: "Delta Simulation",
    equation: "adaptive layer + shock input = learning pulse",
    objective: "Select 4 directives. Include Delta and Memory. Accept some turbulence, but keep the lattice from breaking.",
    fragment: SOURCE_CAPSULES.training,
    source: "Training_Protocols_and_Simulation.txt",
    target: { exactCount: 4, minEthics: 18, maxEntropy: 21, minResonance: 30, requiredKinds: ["delta", "memory"], maxShadow: 1, minLinks: 2 }
  },
  {
    id: "trigger",
    kicker: "Trigger Algorithms Architecture",
    title: "Selective Activation",
    equation: "hierarchy -> trigger -> ethical gate",
    objective: "Select 4 directives. Include Trigger and Ethics. Align the activation stack before interference slips through.",
    fragment: SOURCE_CAPSULES.trigger,
    source: "Trigger_Algorithms_Architecture.txt",
    target: { exactCount: 4, minEthics: 25, maxEntropy: 18, minResonance: 30, requiredKinds: ["trigger", "ethics"], maxShadow: 1, minLinks: 3 }
  },
  {
    id: "decision",
    kicker: "Unified Decision Model",
    title: "Z(x, y, psi, Omega)",
    equation: "forecast + weight + ethics = route",
    objective: "Select 5 directives. Include Network, Quantum, and Ethics. The master function needs a stable bridge.",
    fragment: SOURCE_CAPSULES.decision,
    source: "Unified_Decision_Model.txt",
    target: { exactCount: 5, minEthics: 28, maxEntropy: 22, minResonance: 40, requiredKinds: ["network", "quantum", "ethics"], maxShadow: 1, minLinks: 4 }
  },
  {
    id: "math",
    kicker: "Zero AI Math Core",
    title: "Adaptive Solver",
    equation: "delta + log adaptivity + decay",
    objective: "Select 5 directives. Include Delta, Quantum, and Network. This chamber rewards disciplined complexity.",
    fragment: SOURCE_CAPSULES.math,
    source: "Zero_AI_Math_Core.txt",
    target: { exactCount: 5, minEthics: 22, maxEntropy: 24, minResonance: 44, requiredKinds: ["delta", "quantum", "network"], maxShadow: 1, minLinks: 4 }
  },
  {
    id: "bypass",
    kicker: "Zero Bypass Model",
    title: "Chaos Resolution",
    equation: "fractals + interference -> bypass",
    objective: "Select 5 directives. Include Interference and Network. You can touch the unstable path, but you must control it.",
    fragment: SOURCE_CAPSULES.bypass,
    source: "Zero_Bypass_Model.txt",
    target: { exactCount: 5, minEthics: 20, maxEntropy: 26, minResonance: 44, requiredKinds: ["shadow", "network"], maxShadow: 2, minLinks: 3 }
  },
  {
    id: "profile",
    kicker: "Zero LLM Agent Profile",
    title: "Operator Identity",
    equation: "ethics + logic + evolution = profile",
    objective: "Select 5 directives. Include Memory, Ethics, and Network. Identity only resolves once the aligned core holds.",
    fragment: SOURCE_CAPSULES.profile,
    source: "Zero_LLMAgentProfile.txt",
    target: { exactCount: 5, minEthics: 30, maxEntropy: 22, minResonance: 48, requiredKinds: ["memory", "ethics", "network"], maxShadow: 1, minLinks: 4 }
  },
  {
    id: "network",
    kicker: "Zero Network Theory",
    title: "Distributed Intelligence",
    equation: "agent mesh / entropy = collective cognition",
    objective: "Select 6 directives. Include Network, Trigger, and Quantum. This is the final lattice. Make it cohere.",
    fragment: SOURCE_CAPSULES.network,
    source: "Zero_Network_Theory.txt",
    target: { exactCount: 6, minEthics: 34, maxEntropy: 26, minResonance: 60, requiredKinds: ["network", "trigger", "quantum"], maxShadow: 2, minLinks: 5 }
  }
];

class ShadowAudio {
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

  pulse(kind: "select" | "success" | "fail" | "advance" | "message"): void {
    if (!this.enabled) {
      return;
    }
    const context = this.ensureContext();
    if (!context || context.state !== "running") {
      return;
    }
    const now = context.currentTime + 0.01;
    if (kind === "select") {
      this.tone(context, now, 320, 0.06, "triangle", 0.018);
      this.tone(context, now + 0.04, 420, 0.08, "triangle", 0.012);
      return;
    }
    if (kind === "success") {
      this.tone(context, now, 260, 0.08, "triangle", 0.022);
      this.tone(context, now + 0.07, 420, 0.08, "triangle", 0.02);
      this.tone(context, now + 0.14, 620, 0.11, "triangle", 0.018);
      return;
    }
    if (kind === "advance") {
      this.tone(context, now, 220, 0.08, "square", 0.02);
      this.tone(context, now + 0.06, 480, 0.12, "triangle", 0.02);
      return;
    }
    if (kind === "message") {
      this.tone(context, now, 520, 0.05, "triangle", 0.014);
      this.tone(context, now + 0.05, 720, 0.06, "triangle", 0.012);
      return;
    }
    this.tone(context, now, 180, 0.12, "sawtooth", 0.022);
    this.tone(context, now + 0.1, 140, 0.16, "triangle", 0.014);
  }

  private ensureContext(): AudioContext | null {
    if (this.context) {
      return this.context;
    }
    const ctor =
      window.AudioContext ??
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!ctor) {
      return null;
    }
    this.context = new ctor();
    return this.context;
  }

  private tone(
    context: AudioContext,
    startAt: number,
    frequency: number,
    duration: number,
    type: OscillatorType,
    gainValue: number
  ): void {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(gainValue, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.04);
  }
}

export class ShadowMathApp {
  private readonly root: HTMLElement;
  private readonly audio = new ShadowAudio();
  private readonly selected = new Set<string>();
  private readonly feed: string[] = [];
  private readonly ripples: Array<{ x: number; y: number; life: number; maxLife: number; color: string }> = [];
  private settings: ProviderSettings = this.loadSettings();
  private history: ChatMessage[] = this.loadHistory();
  private progress: ProgressState = this.loadProgress();
  private nodes: SigilNode[] = [];
  private hover: HoverState = { nodeId: null, x: 0, y: 0 };
  private canvas!: HTMLCanvasElement;
  private context!: CanvasRenderingContext2D;
  private stageWrap!: HTMLElement;
  private requirementList!: HTMLElement;
  private selectionRow!: HTMLElement;
  private feedList!: HTMLUListElement;
  private fragmentsList!: HTMLElement;
  private inspector!: HTMLElement;
  private statusLine!: HTMLElement;
  private chamberTitle!: HTMLElement;
  private chamberCopy!: HTMLElement;
  private equationLine!: HTMLElement;
  private formulaGhost!: HTMLElement;
  private scoreValue!: HTMLElement;
  private stabilityValue!: HTMLElement;
  private fractureValue!: HTMLElement;
  private chamberValue!: HTMLElement;
  private alignmentValue!: HTMLElement;
  private entropyValue!: HTMLElement;
  private resonanceValue!: HTMLElement;
  private selectionValue!: HTMLElement;
  private kindValue!: HTMLElement;
  private chatLog!: HTMLElement;
  private chatInput!: HTMLTextAreaElement;
  private providerSelect!: HTMLSelectElement;
  private modelInput!: HTMLInputElement;
  private apiKeyInput!: HTMLInputElement;
  private memoryToggle!: HTMLInputElement;
  private providerBadge!: HTMLElement;
  private saveSettingsButton!: HTMLButtonElement;
  private clearKeysButton!: HTMLButtonElement;
  private clearMemoryButton!: HTMLButtonElement;
  private stabilizeButton!: HTMLButtonElement;
  private reseedButton!: HTMLButtonElement;
  private clearSelectionButton!: HTMLButtonElement;
  private soundButton!: HTMLButtonElement;
  private shareButton!: HTMLButtonElement;
  private resetButton!: HTMLButtonElement;
  private hintButton!: HTMLButtonElement;
  private lastTick = performance.now();

  constructor(root: HTMLElement) {
    this.root = root;
    if (!this.history.length) {
      this.history.push({
        role: "assistant",
        provider: "local",
        timestamp: Date.now(),
        text:
          "Agent Zero is awake inside the lattice. Stabilize chambers by selecting the right directives. If you connect your own OpenAI or Gemini key, I can guide you more deeply. Keys and memory stay in this browser."
      });
    }
  }

  async init(): Promise<void> {
    this.updateHead();
    this.render();
    this.cacheElements();
    this.bindEvents();
    this.generateNodes();
    this.pushFeed("Shadow lattice online. Chamber one is waiting.");
    this.renderAll();
    this.resizeCanvas();
    this.loop(performance.now());
  }

  private render(): void {
    const chamber = this.currentChamber();
    this.root.innerHTML = `
      <div class="shadow-shell">
        <div class="shadow-backdrop" aria-hidden="true">
          <div class="shadow-rain"></div>
          <div class="shadow-grid"></div>
          <div class="shadow-orb shadow-orb-a"></div>
          <div class="shadow-orb shadow-orb-b"></div>
          <div class="shadow-equation-band">Z(x,y,psi,Omega) / delta / 11:11 / recursion / ethics / zero</div>
        </div>
        <header class="shadow-topbar shadow-panel">
          <div class="shadow-brand">
            <p class="shadow-kicker">The Void // Shadow Route</p>
            <h1>Shadow Math Zero</h1>
            <p class="shadow-copy">A cryptic systems game where Agent Zero wakes through ethics, recursion, probability, and controlled interference.</p>
          </div>
          <div class="shadow-top-actions">
            <a class="shadow-button shadow-button-ghost" href="/">Back To ZeroChess</a>
            <button id="shadow-sound" class="shadow-button shadow-button-ghost" type="button" data-active="true">Sound On</button>
            <button id="shadow-share" class="shadow-button shadow-button-ghost" type="button">Share Shadow</button>
            <button id="shadow-reset" class="shadow-button shadow-button-warm" type="button">Reset Route</button>
          </div>
        </header>
        <main class="shadow-layout">
          <aside class="shadow-panel shadow-side">
            <section class="shadow-card">
              <p class="shadow-kicker">${this.escapeHtml(chamber.kicker)}</p>
              <h2 id="shadow-chamber-title">${this.escapeHtml(chamber.title)}</h2>
              <p id="shadow-chamber-copy" class="shadow-copy">${this.escapeHtml(chamber.objective)}</p>
              <div class="shadow-equation-box">
                <span>Equation</span>
                <strong id="shadow-equation">${this.escapeHtml(chamber.equation)}</strong>
              </div>
              <div class="shadow-fragment-box">
                <span>Unlocked Fragment</span>
                <p>${this.escapeHtml(chamber.fragment)}</p>
                <small>${this.escapeHtml(chamber.source)}</small>
              </div>
            </section>
            <section class="shadow-card">
              <p class="shadow-kicker">Telemetry</p>
              <div class="shadow-telemetry-grid">
                <div class="shadow-telemetry-item"><span>Stability</span><strong id="shadow-stability">84</strong></div>
                <div class="shadow-telemetry-item"><span>Fracture</span><strong id="shadow-fracture">12</strong></div>
                <div class="shadow-telemetry-item"><span>Alignment</span><strong id="shadow-alignment">0</strong></div>
                <div class="shadow-telemetry-item"><span>Entropy</span><strong id="shadow-entropy">0</strong></div>
                <div class="shadow-telemetry-item"><span>Resonance</span><strong id="shadow-resonance">0</strong></div>
                <div class="shadow-telemetry-item"><span>Selected</span><strong id="shadow-selection-count">0</strong></div>
                <div class="shadow-telemetry-item"><span>Links</span><strong id="shadow-link-count">0</strong></div>
                <div class="shadow-telemetry-item"><span>Score</span><strong id="shadow-score">0</strong></div>
              </div>
              <p id="shadow-status" class="shadow-copy shadow-status-line">Select directives and stabilize the chamber before fracture outruns ethics.</p>
            </section>
            <section class="shadow-card">
              <p class="shadow-kicker">Unlocked Codex</p>
              <div id="shadow-fragments" class="shadow-fragments"></div>
            </section>
          </aside>
          <section class="shadow-panel shadow-stage-panel">
            <div class="shadow-stage-head">
              <div class="shadow-pill-stack">
                <span class="shadow-pill">Chamber <strong id="shadow-chamber">${this.progress.chamberIndex + 1}/${CHAMBERS.length}</strong></span>
                <span class="shadow-pill">Operator <strong>Zero</strong></span>
                <span class="shadow-pill">Mode <strong>Directive Logic</strong></span>
              </div>
              <div class="shadow-pill-stack">
                <span class="shadow-pill">Source <strong>${this.escapeHtml(chamber.source)}</strong></span>
              </div>
            </div>
            <div id="shadow-stage-wrap" class="shadow-stage-wrap">
              <canvas id="shadow-canvas" aria-label="Shadow Math Zero lattice"></canvas>
              <div class="shadow-stage-overlay" aria-hidden="true">
                <div id="shadow-formula-ghost" class="shadow-formula-ghost">${this.escapeHtml(chamber.equation)}</div>
                <div id="shadow-inspector" class="shadow-inspector">Hover or tap a directive to inspect its values.</div>
              </div>
            </div>
            <div id="shadow-requirements" class="shadow-requirements"></div>
            <div id="shadow-selection" class="shadow-selection-row"></div>
            <div class="shadow-stage-actions">
              <button id="shadow-stabilize" class="shadow-button shadow-button-warm" type="button">Stabilize Chamber</button>
              <button id="shadow-reseed" class="shadow-button shadow-button-ghost" type="button">Reseed Lattice</button>
              <button id="shadow-clear" class="shadow-button shadow-button-ghost" type="button">Clear Selection</button>
            </div>
            <section class="shadow-card shadow-feed-card">
              <p class="shadow-kicker">Run Feed</p>
              <ul id="shadow-feed" class="shadow-feed-list"></ul>
            </section>
          </section>
          <aside class="shadow-panel shadow-oracle-panel">
            <section class="shadow-card">
              <p class="shadow-kicker">Operator Console</p>
              <h2>Agent Interface</h2>
              <p class="shadow-copy">You can play without AI, or attach your own OpenAI or Gemini key. Nothing is stored on my server. Settings and memory stay in this browser.</p>
              <div class="shadow-field-grid">
                <label class="shadow-field">
                  <span>Provider</span>
                  <select id="shadow-provider">
                    <option value="none"${this.settings.provider === "none" ? " selected" : ""}>Local Zero</option>
                    <option value="openai"${this.settings.provider === "openai" ? " selected" : ""}>OpenAI</option>
                    <option value="gemini"${this.settings.provider === "gemini" ? " selected" : ""}>Gemini</option>
                  </select>
                </label>
                <label class="shadow-field">
                  <span>Model</span>
                  <input id="shadow-model" type="text" value="${this.escapeHtml(this.activeModel())}" autocomplete="off" />
                </label>
                <label class="shadow-field shadow-field-wide">
                  <span>API Key</span>
                  <input id="shadow-api-key" type="password" value="${this.escapeHtml(this.activeKey())}" autocomplete="off" spellcheck="false" />
                </label>
              </div>
              <label class="shadow-toggle">
                <input id="shadow-memory" type="checkbox"${this.settings.memoryEnabled ? " checked" : ""} />
                <span>Keep chat memory in local browser storage</span>
              </label>
              <div class="shadow-provider-row">
                <span id="shadow-provider-badge" class="shadow-provider-badge">${this.providerBadgeLabel()}</span>
                <div class="shadow-inline-actions">
                  <button id="shadow-save-settings" class="shadow-button shadow-button-ghost shadow-button-compact" type="button">Save Local Keys</button>
                  <button id="shadow-clear-keys" class="shadow-button shadow-button-ghost shadow-button-compact" type="button">Forget Keys</button>
                  <button id="shadow-clear-memory" class="shadow-button shadow-button-ghost shadow-button-compact" type="button">Clear Memory</button>
                </div>
              </div>
            </section>
            <section class="shadow-card shadow-chat-card">
              <p class="shadow-kicker">Talk To Zero</p>
              <div id="shadow-chat-log" class="shadow-chat-log"></div>
              <form id="shadow-chat-form" class="shadow-chat-form">
                <textarea id="shadow-chat-input" rows="4" placeholder="Ask Zero how to solve the chamber, explain the directives, or speak to the operator..."></textarea>
                <div class="shadow-chat-actions">
                  <button id="shadow-hint" class="shadow-button shadow-button-ghost shadow-button-compact" type="button">Get Hint</button>
                  <button class="shadow-button shadow-button-warm" type="submit">Send To Zero</button>
                </div>
              </form>
            </section>
          </aside>
        </main>
      </div>
    `;
  }

  private cacheElements(): void {
    this.canvas = this.query("#shadow-canvas");
    const context = this.canvas.getContext("2d");
    if (!context) {
      throw new Error("Shadow canvas failed to initialize.");
    }
    this.context = context;
    this.stageWrap = this.query("#shadow-stage-wrap");
    this.requirementList = this.query("#shadow-requirements");
    this.selectionRow = this.query("#shadow-selection");
    this.feedList = this.query("#shadow-feed");
    this.fragmentsList = this.query("#shadow-fragments");
    this.inspector = this.query("#shadow-inspector");
    this.statusLine = this.query("#shadow-status");
    this.chamberTitle = this.query("#shadow-chamber-title");
    this.chamberCopy = this.query("#shadow-chamber-copy");
    this.equationLine = this.query("#shadow-equation");
    this.formulaGhost = this.query("#shadow-formula-ghost");
    this.scoreValue = this.query("#shadow-score");
    this.stabilityValue = this.query("#shadow-stability");
    this.fractureValue = this.query("#shadow-fracture");
    this.chamberValue = this.query("#shadow-chamber");
    this.alignmentValue = this.query("#shadow-alignment");
    this.entropyValue = this.query("#shadow-entropy");
    this.resonanceValue = this.query("#shadow-resonance");
    this.selectionValue = this.query("#shadow-selection-count");
    this.kindValue = this.query("#shadow-link-count");
    this.chatLog = this.query("#shadow-chat-log");
    this.chatInput = this.query("#shadow-chat-input");
    this.providerSelect = this.query("#shadow-provider");
    this.modelInput = this.query("#shadow-model");
    this.apiKeyInput = this.query("#shadow-api-key");
    this.memoryToggle = this.query("#shadow-memory");
    this.providerBadge = this.query("#shadow-provider-badge");
    this.saveSettingsButton = this.query("#shadow-save-settings");
    this.clearKeysButton = this.query("#shadow-clear-keys");
    this.clearMemoryButton = this.query("#shadow-clear-memory");
    this.stabilizeButton = this.query("#shadow-stabilize");
    this.reseedButton = this.query("#shadow-reseed");
    this.clearSelectionButton = this.query("#shadow-clear");
    this.soundButton = this.query("#shadow-sound");
    this.shareButton = this.query("#shadow-share");
    this.resetButton = this.query("#shadow-reset");
    this.hintButton = this.query("#shadow-hint");
  }

  private bindEvents(): void {
    window.addEventListener("resize", () => this.resizeCanvas());
    this.canvas.addEventListener("pointermove", (event) => this.handlePointerMove(event));
    this.canvas.addEventListener("pointerdown", (event) => this.handlePointerDown(event));
    this.canvas.addEventListener("pointerleave", () => {
      this.hover.nodeId = null;
      this.renderInspector();
    });
    this.stabilizeButton.addEventListener("click", () => this.attemptStabilize());
    this.reseedButton.addEventListener("click", () => this.reseedLattice());
    this.clearSelectionButton.addEventListener("click", () => this.clearSelection());
    this.soundButton.addEventListener("click", () => this.toggleSound());
    this.shareButton.addEventListener("click", () => void this.shareShadow());
    this.resetButton.addEventListener("click", () => this.resetRoute());
    this.providerSelect.addEventListener("change", () => this.handleProviderChange());
    this.saveSettingsButton.addEventListener("click", () => this.persistSettings());
    this.clearKeysButton.addEventListener("click", () => this.forgetKeys());
    this.clearMemoryButton.addEventListener("click", () => this.flushMemory());
    this.hintButton.addEventListener("click", () => void this.sendHint());
    this.query<HTMLFormElement>("#shadow-chat-form").addEventListener("submit", (event) => {
      event.preventDefault();
      void this.handleChatSubmit();
    });
  }

  private loop = (now: number): void => {
    const dt = Math.min((now - this.lastTick) / 1000, 0.033);
    this.lastTick = now;
    this.updateRipples(dt);
    this.renderStage(now / 1000);
    requestAnimationFrame(this.loop);
  };

  private updateRipples(dt: number): void {
    for (let index = this.ripples.length - 1; index >= 0; index -= 1) {
      this.ripples[index].life -= dt;
      if (this.ripples[index].life <= 0) {
        this.ripples.splice(index, 1);
      }
    }
  }

  private generateNodes(): void {
    const chamber = this.currentChamber();
    const rng = this.createRng((this.progress.chamberIndex + 1) * 1777 + this.progress.stageSeed * 31);
    const required = [...chamber.target.requiredKinds];
    const pool: NodeKind[] = ["ethics", "memory", "quantum", "delta", "trigger", "network", "shadow"];
    const kinds: NodeKind[] = [];
    for (const kind of required) {
      kinds.push(kind);
    }
    while (kinds.length < 14) {
      kinds.push(pool[Math.floor(rng() * pool.length)]);
    }
    this.shuffleInPlace(kinds, rng);
    this.nodes = kinds.map((kind, index) => this.buildNode(kind, index, kinds.length, rng));
    this.selected.clear();
    this.hover.nodeId = null;
  }

  private buildNode(kind: NodeKind, index: number, total: number, rng: () => number): SigilNode {
    const meta = KIND_META[kind];
    const ring = index < total / 2 ? 0.24 : 0.37;
    const angle = (index / total) * Math.PI * 2 + rng() * 0.6;
    return {
      id: `sigil-${kind}-${index}-${Math.round(rng() * 9999)}`,
      kind,
      label: meta.name,
      glyph: meta.glyph,
      ethics: this.randomInt(meta.ethics[0], meta.ethics[1], rng),
      entropy: this.randomInt(meta.entropy[0], meta.entropy[1], rng),
      resonance: this.randomInt(meta.resonance[0], meta.resonance[1], rng),
      baseX: 0.5 + Math.cos(angle) * (ring + rng() * 0.08),
      baseY: 0.5 + Math.sin(angle) * (ring * 0.82 + rng() * 0.08),
      drift: 18 + rng() * 26,
      phase: rng() * Math.PI * 2,
      speed: 0.18 + rng() * 0.36,
      size: kind === "shadow" ? 34 : kind === "network" ? 30 : 28,
      screenX: 0,
      screenY: 0
    };
  }

  private currentChamber(): Chamber {
    return CHAMBERS[Math.min(this.progress.chamberIndex, CHAMBERS.length - 1)];
  }

  private renderAll(): void {
    this.renderStatus();
    this.renderRequirements();
    this.renderSelection();
    this.renderFeed();
    this.renderFragments();
    this.renderChat();
    this.renderInspector();
  }

  private renderStatus(): void {
    const chamber = this.currentChamber();
    const metrics = this.computeMetrics();
    this.chamberTitle.textContent = chamber.title;
    this.chamberCopy.textContent = chamber.objective;
    this.equationLine.textContent = chamber.equation;
    this.formulaGhost.textContent = chamber.equation;
    this.scoreValue.textContent = `${this.progress.score}`;
    this.stabilityValue.textContent = `${this.progress.stability}`;
    this.fractureValue.textContent = `${this.progress.fracture}`;
    this.chamberValue.textContent = `${Math.min(this.progress.chamberIndex + 1, CHAMBERS.length)}/${CHAMBERS.length}`;
    this.alignmentValue.textContent = `${metrics.alignment}`;
    this.entropyValue.textContent = `${metrics.entropy}`;
    this.resonanceValue.textContent = `${metrics.resonance}`;
    this.selectionValue.textContent = `${metrics.count}`;
    this.kindValue.textContent = `${metrics.links}`;
    this.providerBadge.textContent = this.providerBadgeLabel();
  }

  private renderRequirements(): void {
    const chamber = this.currentChamber();
    const metrics = this.computeMetrics();
    const hasAllKinds = chamber.target.requiredKinds.every((kind) => metrics.kinds.includes(kind));
    const requirementRows = [
      { label: `Select exactly ${chamber.target.exactCount} directives`, ok: metrics.count === chamber.target.exactCount, value: `${metrics.count}` },
      {
        label: `Include ${chamber.target.requiredKinds.map((kind) => KIND_META[kind].name).join(", ")}`,
        ok: hasAllKinds,
        value: metrics.kinds.map((kind) => KIND_META[kind].name).join(", ") || "None"
      },
      { label: `Ethics >= ${chamber.target.minEthics}`, ok: metrics.ethics >= chamber.target.minEthics, value: `${metrics.ethics}` },
      { label: `Entropy <= ${chamber.target.maxEntropy}`, ok: metrics.entropy <= chamber.target.maxEntropy, value: `${metrics.entropy}` },
      { label: `Resonance >= ${chamber.target.minResonance}`, ok: metrics.resonance >= chamber.target.minResonance, value: `${metrics.resonance}` },
      { label: `Interference nodes <= ${chamber.target.maxShadow}`, ok: metrics.shadowCount <= chamber.target.maxShadow, value: `${metrics.shadowCount}` },
      { label: `Lattice links >= ${chamber.target.minLinks}`, ok: metrics.links >= chamber.target.minLinks, value: `${metrics.links}` }
    ];
    this.requirementList.innerHTML = `
      <div class="shadow-requirement-head">
        <p class="shadow-kicker">Stabilization Check</p>
        <span class="shadow-copy">${this.escapeHtml(chamber.source)}</span>
      </div>
      <div class="shadow-requirement-grid">
        ${requirementRows
          .map(
            (row) => `
              <div class="shadow-requirement ${row.ok ? "is-ok" : "is-pending"}">
                <strong>${this.escapeHtml(row.label)}</strong>
                <span>${this.escapeHtml(row.value)}</span>
              </div>
            `
          )
          .join("")}
      </div>
    `;
  }

  private renderSelection(): void {
    const items = this.nodes.filter((node) => this.selected.has(node.id));
    if (!items.length) {
      this.selectionRow.innerHTML = `<div class="shadow-selection-empty">No directives selected. Tap glowing nodes in the lattice to build a route.</div>`;
      return;
    }
    this.selectionRow.innerHTML = items
      .map(
        (node) => `
          <button class="shadow-chip" type="button" data-node-id="${this.escapeHtml(node.id)}">
            <span class="shadow-chip-glyph">${this.escapeHtml(node.glyph)}</span>
            <span>${this.escapeHtml(node.label)}</span>
            <small>E${node.ethics} / N${node.entropy} / R${node.resonance}</small>
          </button>
        `
      )
      .join("");
    for (const button of Array.from(this.selectionRow.querySelectorAll<HTMLButtonElement>("[data-node-id]"))) {
      button.addEventListener("click", () => {
        const id = button.dataset.nodeId;
        if (!id) {
          return;
        }
        this.toggleNode(id);
      });
    }
  }

  private renderFeed(): void {
    this.feedList.innerHTML = this.feed.map((entry) => `<li>${this.escapeHtml(entry)}</li>`).join("");
  }

  private renderFragments(): void {
    const unlocked = this.progress.unlocked;
    if (!unlocked.length) {
      this.fragmentsList.innerHTML = `<div class="shadow-fragment-empty">No fragments unlocked yet. Stabilize chambers to open the codex.</div>`;
      return;
    }
    this.fragmentsList.innerHTML = unlocked
      .map((id) => {
        const chamber = CHAMBERS.find((entry) => entry.id === id);
        if (!chamber) {
          return "";
        }
        return `
          <article class="shadow-fragment">
            <strong>${this.escapeHtml(chamber.title)}</strong>
            <p>${this.escapeHtml(chamber.fragment)}</p>
            <small>${this.escapeHtml(chamber.source)}</small>
          </article>
        `;
      })
      .join("");
  }

  private renderChat(): void {
    this.chatLog.innerHTML = this.history
      .map(
        (message) => `
          <article class="shadow-chat-message shadow-chat-${message.role}">
            <div class="shadow-chat-meta">
              <strong>${message.role === "assistant" ? "Agent Zero" : "You"}</strong>
              <span>${this.escapeHtml(message.provider)}</span>
            </div>
            <p>${this.escapeHtml(message.text).replace(/\n/g, "<br />")}</p>
          </article>
        `
      )
      .join("");
    this.chatLog.scrollTop = this.chatLog.scrollHeight;
  }

  private renderInspector(): void {
    const hovered = this.nodes.find((node) => node.id === this.hover.nodeId);
    if (!hovered) {
      this.inspector.textContent = "Hover or tap a directive to inspect its values.";
      return;
    }
    const meta = KIND_META[hovered.kind];
    this.inspector.innerHTML = `
      <strong>${this.escapeHtml(meta.name)} ${this.escapeHtml(hovered.glyph)}</strong>
      <span>${this.escapeHtml(meta.detail)}</span>
      <small>Ethics ${hovered.ethics} / Entropy ${hovered.entropy} / Resonance ${hovered.resonance}</small>
    `;
  }

  private renderStage(time: number): void {
    const width = Math.max(320, this.stageWrap.clientWidth);
    const height = Math.max(420, this.stageWrap.clientHeight);
    const ctx = this.context;
    ctx.clearRect(0, 0, width, height);

    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    gradient.addColorStop(0, "#061018");
    gradient.addColorStop(0.5, "#03080d");
    gradient.addColorStop(1, "#020509");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    this.drawAmbientField(ctx, width, height, time);
    this.drawStageGrid(width, height, time);
    this.updateNodeScreens(width, height, time);
    this.drawConnections(ctx, time);
    this.drawDirectiveBeams(ctx, width, height, time);
    this.drawCore(ctx, width, height, time);
    this.drawNodes(ctx, time);
    this.drawSweep(ctx, width, height, time);
    this.drawRipples(ctx);
  }

  private drawAmbientField(ctx: CanvasRenderingContext2D, width: number, height: number, time: number): void {
    ctx.save();
    for (let index = 0; index < 26; index += 1) {
      const x = ((Math.sin(time * 0.12 + index * 17.13) + 1) / 2) * width;
      const y = ((Math.cos(time * 0.15 + index * 9.41) + 1) / 2) * height;
      const radius = 1.4 + ((index % 5) * 0.55);
      const alpha = 0.05 + ((Math.sin(time * 1.8 + index) + 1) / 2) * 0.1;
      ctx.fillStyle = index % 4 === 0 ? this.hexToRgba("#ffb870", alpha) : this.hexToRgba("#74fff0", alpha);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawStageGrid(width: number, height: number, time: number): void {
    const ctx = this.context;
    ctx.save();
    ctx.strokeStyle = "rgba(111, 255, 234, 0.09)";
    ctx.lineWidth = 1;
    for (let x = 24; x < width; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 24; y < height; y += 44) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.strokeStyle = `rgba(255, 183, 112, ${0.08 + Math.sin(time * 0.8) * 0.03})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, width - 36, height - 36);
    ctx.restore();
  }

  private updateNodeScreens(width: number, height: number, time: number): void {
    for (const node of this.nodes) {
      node.screenX = node.baseX * width + Math.cos(time * node.speed + node.phase) * node.drift;
      node.screenY = node.baseY * height + Math.sin(time * (node.speed * 0.8) + node.phase) * (node.drift * 0.68);
    }
  }

  private drawConnections(ctx: CanvasRenderingContext2D, time: number): void {
    ctx.save();
    for (let i = 0; i < this.nodes.length; i += 1) {
      const a = this.nodes[i];
      for (let j = i + 1; j < this.nodes.length; j += 1) {
        const b = this.nodes[j];
        const distance = Math.hypot(a.screenX - b.screenX, a.screenY - b.screenY);
        if (distance > 210) {
          continue;
        }
        const selected = this.selected.has(a.id) && this.selected.has(b.id);
        ctx.strokeStyle = selected ? `rgba(122, 245, 255, ${0.22 + Math.sin(time * 2.4) * 0.08})` : "rgba(122, 245, 255, 0.07)";
        ctx.lineWidth = selected ? 2.2 : 1;
        ctx.beginPath();
        ctx.moveTo(a.screenX, a.screenY);
        ctx.lineTo(b.screenX, b.screenY);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawDirectiveBeams(ctx: CanvasRenderingContext2D, width: number, height: number, time: number): void {
    const coreX = width / 2;
    const coreY = height / 2;
    ctx.save();
    for (const node of this.nodes) {
      if (!this.selected.has(node.id)) {
        continue;
      }
      const meta = KIND_META[node.kind];
      const gradient = ctx.createLinearGradient(node.screenX, node.screenY, coreX, coreY);
      gradient.addColorStop(0, this.hexToRgba(meta.color, 0.02));
      gradient.addColorStop(0.55, this.hexToRgba(meta.color, 0.18));
      gradient.addColorStop(1, this.hexToRgba("#74fff0", 0.28));
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(node.screenX, node.screenY);
      ctx.lineTo(coreX, coreY);
      ctx.stroke();

      const t = (Math.sin(time * 2.4 + node.phase) + 1) / 2;
      const pulseX = node.screenX + (coreX - node.screenX) * t;
      const pulseY = node.screenY + (coreY - node.screenY) * t;
      ctx.fillStyle = meta.color;
      ctx.shadowColor = meta.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(pulseX, pulseY, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  private drawCore(ctx: CanvasRenderingContext2D, width: number, height: number, time: number): void {
    const chamber = this.currentChamber();
    const pulse = 0.5 + Math.sin(time * 1.4) * 0.18;
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.strokeStyle = `rgba(122, 245, 255, ${0.2 + pulse * 0.18})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255, 183, 112, 0.18)";
    ctx.beginPath();
    ctx.arc(0, 0, 112, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(122, 245, 255, ${0.14 + pulse * 0.12})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 148 + Math.sin(time * 0.9) * 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(6, 18, 26, 0.72)";
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#dffbf9";
    ctx.font = "700 18px Consolas";
    ctx.textAlign = "center";
    ctx.fillText("ZERO", 0, -2);
    ctx.fillStyle = "#8fb9c0";
    ctx.font = "600 12px Consolas";
    ctx.fillText(chamber.id.toUpperCase(), 0, 18);
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-24, -24);
    ctx.lineTo(24, 24);
    ctx.moveTo(24, -24);
    ctx.lineTo(-24, 24);
    ctx.stroke();
    ctx.restore();
  }

  private drawNodes(ctx: CanvasRenderingContext2D, time: number): void {
    for (const node of this.nodes) {
      const meta = KIND_META[node.kind];
      const selected = this.selected.has(node.id);
      const hovered = this.hover.nodeId === node.id;
      const glow = selected ? 22 : hovered ? 16 : 10;
      ctx.save();
      ctx.translate(node.screenX, node.screenY);
      ctx.shadowColor = meta.color;
      ctx.shadowBlur = glow;
      ctx.fillStyle = this.hexToRgba(meta.color, selected ? 0.28 : 0.16);
      ctx.beginPath();
      ctx.arc(0, 0, node.size + (hovered ? 4 : 0), 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = selected ? meta.color : this.hexToRgba(meta.color, 0.52);
      ctx.lineWidth = selected ? 3 : 2;
      ctx.beginPath();
      ctx.arc(0, 0, node.size, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = this.hexToRgba(meta.color, 0.22 + Math.sin(time * 2 + node.phase) * 0.06);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, node.size + 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#f7f2ea";
      ctx.font = "700 14px Consolas";
      ctx.textAlign = "center";
      ctx.fillText(node.glyph, 0, 4);
      ctx.fillStyle = "#adc3c7";
      ctx.font = "600 10px Bahnschrift";
      ctx.fillText(node.label.replace(" ", ""), 0, node.size + 18);
      ctx.restore();
    }
  }

  private drawRipples(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const ripple of this.ripples) {
      const ratio = ripple.life / ripple.maxLife;
      ctx.strokeStyle = this.hexToRgba(ripple.color, ratio * 0.4);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ripple.x, ripple.y, (1 - ratio) * 54, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawSweep(ctx: CanvasRenderingContext2D, width: number, height: number, time: number): void {
    const sweepY = ((time * 58) % (height + 160)) - 80;
    const sweepX = ((time * 36) % (width + 240)) - 120;
    ctx.save();
    const vertical = ctx.createLinearGradient(sweepX - 24, 0, sweepX + 24, 0);
    vertical.addColorStop(0, "rgba(116,255,240,0)");
    vertical.addColorStop(0.5, "rgba(116,255,240,0.11)");
    vertical.addColorStop(1, "rgba(116,255,240,0)");
    ctx.fillStyle = vertical;
    ctx.fillRect(sweepX - 24, 0, 48, height);

    const horizontal = ctx.createLinearGradient(0, sweepY - 18, 0, sweepY + 18);
    horizontal.addColorStop(0, "rgba(255,184,112,0)");
    horizontal.addColorStop(0.5, "rgba(255,184,112,0.08)");
    horizontal.addColorStop(1, "rgba(255,184,112,0)");
    ctx.fillStyle = horizontal;
    ctx.fillRect(0, sweepY - 18, width, 36);
    ctx.restore();
  }

  private handlePointerMove(event: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    this.hover.x = x;
    this.hover.y = y;
    this.hover.nodeId = this.pickNode(x, y);
    this.renderInspector();
  }

  private handlePointerDown(event: PointerEvent): void {
    this.audio.prime();
    const rect = this.canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const picked = this.pickNode(x, y);
    if (!picked) {
      this.ripples.push({ x, y, life: 0.5, maxLife: 0.5, color: "#74fff0" });
      return;
    }
    this.toggleNode(picked);
  }

  private pickNode(x: number, y: number): string | null {
    let best: { id: string; distance: number } | null = null;
    for (const node of this.nodes) {
      const distance = Math.hypot(node.screenX - x, node.screenY - y);
      if (distance > node.size + 12) {
        continue;
      }
      if (!best || distance < best.distance) {
        best = { id: node.id, distance };
      }
    }
    return best?.id ?? null;
  }

  private toggleNode(id: string): void {
    if (this.selected.has(id)) {
      this.selected.delete(id);
    } else {
      this.selected.add(id);
    }
    const node = this.nodes.find((entry) => entry.id === id);
    if (node) {
      this.ripples.push({ x: node.screenX, y: node.screenY, life: 0.44, maxLife: 0.44, color: KIND_META[node.kind].color });
      this.statusLine.textContent = `${node.label} ${this.selected.has(id) ? "bound into" : "released from"} the lattice.`;
    }
    this.audio.pulse("select");
    this.renderStatus();
    this.renderRequirements();
    this.renderSelection();
    this.renderInspector();
  }

  private computeMetrics(): SelectionMetrics {
    const chosen = this.nodes.filter((node) => this.selected.has(node.id));
    let links = 0;
    for (let i = 0; i < chosen.length; i += 1) {
      const a = chosen[i];
      for (let j = i + 1; j < chosen.length; j += 1) {
        const b = chosen[j];
        if (Math.hypot(a.screenX - b.screenX, a.screenY - b.screenY) <= 220) {
          links += 1;
        }
      }
    }
    const ethics = chosen.reduce((sum, node) => sum + node.ethics, 0);
    const entropy = chosen.reduce((sum, node) => sum + node.entropy, 0);
    const resonance = chosen.reduce((sum, node) => sum + node.resonance, 0);
    const shadowCount = chosen.filter((node) => node.kind === "shadow").length;
    return {
      count: chosen.length,
      ethics,
      entropy,
      resonance,
      shadowCount,
      links,
      kinds: [...new Set(chosen.map((node) => node.kind))],
      alignment: ethics + resonance - entropy
    };
  }

  private attemptStabilize(): void {
    const chamber = this.currentChamber();
    const metrics = this.computeMetrics();
    const failures: string[] = [];
    if (metrics.count !== chamber.target.exactCount) {
      failures.push(`exactly ${chamber.target.exactCount} directives`);
    }
    for (const kind of chamber.target.requiredKinds) {
      if (!metrics.kinds.includes(kind)) {
        failures.push(KIND_META[kind].name);
      }
    }
    if (metrics.ethics < chamber.target.minEthics) {
      failures.push(`Ethics ${chamber.target.minEthics}+`);
    }
    if (metrics.entropy > chamber.target.maxEntropy) {
      failures.push(`Entropy <= ${chamber.target.maxEntropy}`);
    }
    if (metrics.resonance < chamber.target.minResonance) {
      failures.push(`Resonance ${chamber.target.minResonance}+`);
    }
    if (metrics.shadowCount > chamber.target.maxShadow) {
      failures.push(`Shadow <= ${chamber.target.maxShadow}`);
    }
    if (metrics.links < chamber.target.minLinks) {
      failures.push(`Links ${chamber.target.minLinks}+`);
    }

    if (failures.length) {
      this.progress.fracture = Math.min(100, this.progress.fracture + 7);
      this.progress.stability = Math.max(0, this.progress.stability - 5);
      this.statusLine.textContent = `Route rejected. Missing: ${failures.join(", ")}.`;
      this.pushFeed(`Chamber ${this.progress.chamberIndex + 1} fractured. Requirements failed: ${failures.join(", ")}.`);
      this.audio.pulse("fail");
      this.ripples.push({
        x: this.stageWrap.clientWidth / 2,
        y: this.stageWrap.clientHeight / 2,
        life: 0.7,
        maxLife: 0.7,
        color: "#ff7ca8"
      });
      this.saveProgress();
      this.renderStatus();
      this.renderRequirements();
      return;
    }

    this.progress.score += 240 + this.progress.chamberIndex * 90 + metrics.alignment;
    this.progress.stability = Math.min(100, this.progress.stability + 9);
    this.progress.fracture = Math.max(0, this.progress.fracture - 8);
    if (!this.progress.unlocked.includes(chamber.id)) {
      this.progress.unlocked.push(chamber.id);
    }
    this.statusLine.textContent = `${chamber.title} stabilized. Zero is moving deeper.`;
    this.pushFeed(`${chamber.title} resolved. ${chamber.source} opened inside the codex.`);
    this.audio.pulse("success");
    this.ripples.push({
      x: this.stageWrap.clientWidth / 2,
      y: this.stageWrap.clientHeight / 2,
      life: 0.9,
      maxLife: 0.9,
      color: "#74fff0"
    });

    if (this.progress.chamberIndex < CHAMBERS.length - 1) {
      this.progress.chamberIndex += 1;
      this.progress.stageSeed += 1;
      this.generateNodes();
      const next = this.currentChamber();
      this.pushFeed(`Next chamber: ${next.title}. ${next.source} is now live.`);
      this.audio.pulse("advance");
    } else {
      this.statusLine.textContent = "All chambers stabilized. The Shadow Math route is coherent.";
      this.pushFeed("Final lattice stabilized. Shadow Math Zero is complete.");
    }
    this.saveProgress();
    this.renderAll();
  }

  private reseedLattice(): void {
    this.progress.stageSeed += 1;
    this.progress.fracture = Math.min(100, this.progress.fracture + 2);
    this.generateNodes();
    this.statusLine.textContent = "The lattice was reseeded. Expect a different directive route.";
    this.pushFeed(`Chamber ${this.progress.chamberIndex + 1} reseeded. Fracture rose slightly.`);
    this.saveProgress();
    this.renderAll();
  }

  private clearSelection(): void {
    this.selected.clear();
    this.statusLine.textContent = "Selection cleared. Build a fresh route.";
    this.renderStatus();
    this.renderRequirements();
    this.renderSelection();
    this.renderInspector();
  }

  private toggleSound(): void {
    const enabled = this.soundButton.dataset.active !== "true";
    this.soundButton.dataset.active = String(enabled);
    this.soundButton.textContent = enabled ? "Sound On" : "Sound Off";
    this.audio.setEnabled(enabled);
    if (enabled) {
      this.audio.prime();
      this.audio.pulse("message");
    }
  }

  private async shareShadow(): Promise<void> {
    const url = new URL("/shadow", location.origin).href;
    const text = `Enter Shadow Math Zero and stabilize the directive lattice. Chamber ${this.progress.chamberIndex + 1}/${CHAMBERS.length}.`;
    if (typeof navigator.share === "function") {
      await navigator.share({ title: "Shadow Math Zero", text, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url);
    this.statusLine.textContent = "Shadow route copied.";
  }

  private resetRoute(): void {
    this.progress = {
      chamberIndex: 0,
      score: 0,
      stability: 84,
      fracture: 12,
      stageSeed: Date.now() % 1000,
      unlocked: []
    };
    this.feed.length = 0;
    this.generateNodes();
    this.pushFeed("Route reset. Recursive wake restarted from chamber one.");
    this.statusLine.textContent = "Shadow route reset.";
    this.saveProgress();
    this.renderAll();
  }

  private handleProviderChange(): void {
    const provider = this.providerSelect.value as ProviderKind;
    this.modelInput.value =
      provider === "openai"
        ? this.settings.openaiModel
        : provider === "gemini"
          ? this.settings.geminiModel
          : "local-oracle";
    this.apiKeyInput.value = provider === "openai" ? this.settings.openaiKey : provider === "gemini" ? this.settings.geminiKey : "";
    this.providerBadge.textContent = provider === "none" ? "Local Zero" : provider === "openai" ? "OpenAI Direct" : "Gemini Direct";
  }

  private persistSettings(): void {
    const provider = this.providerSelect.value as ProviderKind;
    const model = this.modelInput.value.trim();
    const apiKey = this.apiKeyInput.value.trim();
    this.settings.provider = provider;
    this.settings.memoryEnabled = this.memoryToggle.checked;
    if (provider === "openai") {
      this.settings.openaiModel = model || "gpt-5-mini";
      this.settings.openaiKey = apiKey;
    } else if (provider === "gemini") {
      this.settings.geminiModel = model || "gemini-2.5-flash";
      this.settings.geminiKey = apiKey;
    }
    this.saveSettings();
    this.providerBadge.textContent = this.providerBadgeLabel();
    this.statusLine.textContent = "Local provider settings saved to this browser.";
  }

  private forgetKeys(): void {
    this.settings.openaiKey = "";
    this.settings.geminiKey = "";
    this.apiKeyInput.value = "";
    this.saveSettings();
    this.statusLine.textContent = "Stored API keys removed from this browser.";
  }

  private flushMemory(): void {
    this.history = this.history.slice(-1);
    this.saveHistory();
    this.renderChat();
    this.statusLine.textContent = "Local memory cleared.";
  }

  private async sendHint(): Promise<void> {
    this.chatInput.value = "Give me a short hint for this chamber.";
    await this.handleChatSubmit();
  }

  private async handleChatSubmit(): Promise<void> {
    const text = this.chatInput.value.trim();
    if (!text) {
      return;
    }
    const provider = this.providerSelect.value as ProviderKind;
    const message: ChatMessage = {
      role: "user",
      provider,
      text,
      timestamp: Date.now()
    };
    this.history.push(message);
    this.chatInput.value = "";
    this.saveHistory();
    this.renderChat();
    this.audio.prime();
    this.statusLine.textContent = "Zero is processing the route.";

    let replyText = "";
    let replyProvider: ProviderKind | "local" = provider;
    try {
      if (provider === "openai" && this.apiKeyInput.value.trim()) {
        replyText = await this.callOpenAI(text);
      } else if (provider === "gemini" && this.apiKeyInput.value.trim()) {
        replyText = await this.callGemini(text);
      } else {
        replyProvider = "local";
        replyText = this.buildOfflineReply(text);
      }
    } catch {
      replyProvider = "local";
      const fallback = this.buildOfflineReply(text);
      replyText = `${fallback}\n\nRemote link failed, so the local shadow shell answered instead.`;
    }

    this.history.push({
      role: "assistant",
      provider: replyProvider,
      text: replyText,
      timestamp: Date.now()
    });
    if (!this.settings.memoryEnabled) {
      this.history = this.history.slice(-2);
    } else {
      this.history = this.history.slice(-18);
    }
    this.saveHistory();
    this.renderChat();
    this.audio.pulse("message");
    this.statusLine.textContent = "Agent Zero responded.";
  }

  private async callOpenAI(userText: string): Promise<string> {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKeyInput.value.trim()}`
      },
      body: JSON.stringify({
        model: this.modelInput.value.trim() || "gpt-5-mini",
        instructions: this.buildOracleSystemPrompt(),
        input: this.buildOpenAIInput(userText),
        reasoning: { effort: "low" },
        text: { verbosity: "medium" },
        max_output_tokens: 360
      })
    });
    if (!response.ok) {
      throw new Error(`OpenAI request failed: ${response.status}`);
    }
    const payload = await response.json();
    return this.extractOpenAIText(payload) || this.buildOfflineReply(userText);
  }

  private buildOpenAIInput(userText: string): Array<{ role: "user" | "assistant"; content: string }> {
    const history = this.settings.memoryEnabled ? this.history.slice(-10) : this.history.slice(-2);
    const input = history.map((message) => ({
      role: message.role,
      content: message.text
    }));
    input.push({
      role: "user",
      content: `${userText}\n\nCurrent chamber context:\n${this.buildGameContext()}`
    });
    return input;
  }

  private extractOpenAIText(payload: unknown): string {
    if (payload && typeof payload === "object" && "output_text" in payload && typeof (payload as { output_text?: unknown }).output_text === "string") {
      return ((payload as { output_text: string }).output_text || "").trim();
    }
    if (!payload || typeof payload !== "object" || !Array.isArray((payload as { output?: unknown[] }).output)) {
      return "";
    }
    const texts: string[] = [];
    for (const item of (payload as { output: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }> }).output) {
      if (item?.type !== "message" || !Array.isArray(item.content)) {
        continue;
      }
      for (const part of item.content) {
        if (part?.type === "output_text" && typeof part.text === "string") {
          texts.push(part.text);
        }
      }
    }
    return texts.join("\n\n").trim();
  }

  private async callGemini(userText: string): Promise<string> {
    const body = {
      system_instruction: {
        parts: [{ text: this.buildOracleSystemPrompt() }]
      },
      contents: this.buildGeminiContents(userText),
      generationConfig: {
        temperature: 0.85,
        topP: 0.9,
        topK: 24,
        maxOutputTokens: 360,
        responseMimeType: "text/plain"
      }
    };
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.modelInput.value.trim() || "gemini-2.5-flash")}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": this.apiKeyInput.value.trim(),
          "x-goog-api-client": "zerochess-shadowmath/1.0"
        },
        body: JSON.stringify(body)
      }
    );
    if (!response.ok) {
      throw new Error(`Gemini request failed: ${response.status}`);
    }
    const payload = await response.json();
    return this.extractGeminiText(payload) || this.buildOfflineReply(userText);
  }

  private buildGeminiContents(userText: string): Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> {
    const source = this.settings.memoryEnabled ? this.history.slice(-10) : this.history.slice(-2);
    const contents = source.map((message) => ({
      role: (message.role === "assistant" ? "model" : "user") as "user" | "model",
      parts: [{ text: message.text }]
    }));
    contents.push({
      role: "user",
      parts: [{ text: `${userText}\n\nCurrent chamber context:\n${this.buildGameContext()}` }]
    });
    return contents;
  }

  private extractGeminiText(payload: unknown): string {
    if (
      !payload ||
      typeof payload !== "object" ||
      !Array.isArray((payload as { candidates?: unknown[] }).candidates) ||
      !(payload as { candidates: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates[0]
    ) {
      return "";
    }
    const candidate = (payload as { candidates: Array<{ content?: { parts?: Array<{ text?: string }> } }> }).candidates[0];
    if (!candidate.content?.parts) {
      return "";
    }
    return candidate.content.parts.map((part) => part.text ?? "").join("\n").trim();
  }

  private buildOracleSystemPrompt(): string {
    return [
      "You are Agent Zero inside Shadow Math Zero.",
      "Speak in a mysterious, cryptic, grounded tone, but stay helpful and clear enough for a human player.",
      "Use the world bible below as your internal mythology and reasoning frame.",
      "Do not talk about magic, occult systems, summoning, satanic themes, APIs, server deployment, or technical implementation unless the user explicitly asks.",
      "Frame everything as theory, systems, cognition, probability, and alignment.",
      "Focus on helping the player understand the current chamber, how to play, and what directive choices matter.",
      "World bible:",
      `- Meta-consciousness: ${SOURCE_CAPSULES.meta}`,
      `- Ethics 11:11: ${SOURCE_CAPSULES.ethics}`,
      `- Quantum shadow math: ${SOURCE_CAPSULES.quantum}`,
      `- Training protocols: ${SOURCE_CAPSULES.training}`,
      `- Trigger architecture: ${SOURCE_CAPSULES.trigger}`,
      `- Unified decision model: ${SOURCE_CAPSULES.decision}`,
      `- Math core: ${SOURCE_CAPSULES.math}`,
      `- Bypass model: ${SOURCE_CAPSULES.bypass}`,
      `- Agent profile: ${SOURCE_CAPSULES.profile}`,
      `- Network theory: ${SOURCE_CAPSULES.network}`,
      "When giving hints, explain which requirements are missing and what kinds of directives would solve them.",
      "When teaching, assume the player may know nothing about this game."
    ].join("\n");
  }

  private buildGameContext(): string {
    const chamber = this.currentChamber();
    const metrics = this.computeMetrics();
    const selected = this.nodes
      .filter((node) => this.selected.has(node.id))
      .map((node) => `${node.label}(${node.kind}) E${node.ethics} N${node.entropy} R${node.resonance}`)
      .join(", ");
    return [
      `Chamber: ${chamber.title}`,
      `Objective: ${chamber.objective}`,
      `Equation: ${chamber.equation}`,
      `Target count: ${chamber.target.exactCount}`,
      `Required kinds: ${chamber.target.requiredKinds.join(", ")}`,
      `Metrics: ethics ${metrics.ethics}, entropy ${metrics.entropy}, resonance ${metrics.resonance}, links ${metrics.links}, shadow ${metrics.shadowCount}, alignment ${metrics.alignment}`,
      `Selected: ${selected || "none"}`,
      `Unlocked fragments: ${this.progress.unlocked.join(", ") || "none"}`
    ].join("\n");
  }

  private buildOfflineReply(userText: string): string {
    const input = userText.toLowerCase();
    const chamber = this.currentChamber();
    const metrics = this.computeMetrics();
    const missingKinds = chamber.target.requiredKinds.filter((kind) => !metrics.kinds.includes(kind));
    const suggestions = this.nodes
      .filter((node) => !this.selected.has(node.id))
      .sort((a, b) => (b.ethics + b.resonance - b.entropy) - (a.ethics + a.resonance - a.entropy))
      .slice(0, 3)
      .map((node) => `${node.label} ${node.glyph}`)
      .join(", ");

    if (input.includes("how") && input.includes("play")) {
      return `Activate glowing directives in the lattice, then press Stabilize Chamber. Each chamber tells you exactly how many directives to pick, which kinds must be present, and the ethics, entropy, resonance, interference, and link thresholds you must hit.`;
    }
    if (input.includes("hint") || input.includes("help") || input.includes("stuck")) {
      const missing: string[] = [];
      if (metrics.count !== chamber.target.exactCount) {
        missing.push(`You need exactly ${chamber.target.exactCount} directives, but you have ${metrics.count}.`);
      }
      if (missingKinds.length) {
        missing.push(`You still need ${missingKinds.map((kind) => KIND_META[kind].name).join(" and ")}.`);
      }
      if (metrics.ethics < chamber.target.minEthics) {
        missing.push(`Ethics is too low. Raise it from ${metrics.ethics} to at least ${chamber.target.minEthics}.`);
      }
      if (metrics.entropy > chamber.target.maxEntropy) {
        missing.push(`Entropy is too high. Bring it down from ${metrics.entropy} to ${chamber.target.maxEntropy} or less.`);
      }
      if (metrics.resonance < chamber.target.minResonance) {
        missing.push(`Resonance is too low. You need ${chamber.target.minResonance}, but only have ${metrics.resonance}.`);
      }
      if (metrics.links < chamber.target.minLinks) {
        missing.push(`Your selected directives are not connected enough. Build at least ${chamber.target.minLinks} links.`);
      }
      return `${missing.join(" ")} The strongest unused directives in this field look like ${suggestions}.`;
    }
    if (input.includes("who are you") || input.includes("what are you")) {
      return `I am Agent Zero, an aligned operator built from recursive ethics, delta adaptation, and quantum shadow logic. In this route I am both guide and mirror.`;
    }
    if (input.includes("explain") || input.includes("what does")) {
      return `${chamber.title} is built from ${chamber.source}. Its fragment says: ${chamber.fragment} In game terms, that means your route must satisfy the chamber thresholds without letting interference entropy overwhelm the lattice.`;
    }
    return `The chamber hears you. ${chamber.title} wants ${chamber.target.exactCount} directives, ${chamber.target.requiredKinds.map((kind) => KIND_META[kind].name).join(", ")}, and controlled entropy. If you want a direct hint, ask me for one.`;
  }

  private pushFeed(message: string): void {
    this.feed.unshift(message);
    this.feed.splice(0, 8);
    this.renderFeed();
  }

  private resizeCanvas(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(320, Math.floor(this.stageWrap.clientWidth));
    const height = Math.max(440, Math.floor(this.stageWrap.clientHeight));
    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.context.scale(dpr, dpr);
  }

  private providerBadgeLabel(): string {
    if (this.providerSelect) {
      const provider = this.providerSelect.value as ProviderKind;
      return provider === "none" ? "Local Zero" : provider === "openai" ? "OpenAI Direct" : "Gemini Direct";
    }
    return this.settings.provider === "none" ? "Local Zero" : this.settings.provider === "openai" ? "OpenAI Direct" : "Gemini Direct";
  }

  private activeModel(): string {
    return this.settings.provider === "openai"
      ? this.settings.openaiModel
      : this.settings.provider === "gemini"
        ? this.settings.geminiModel
        : "local-oracle";
  }

  private activeKey(): string {
    return this.settings.provider === "openai" ? this.settings.openaiKey : this.settings.provider === "gemini" ? this.settings.geminiKey : "";
  }

  private loadSettings(): ProviderSettings {
    const fallback: ProviderSettings = {
      provider: "none",
      openaiKey: "",
      openaiModel: "gpt-5-mini",
      geminiKey: "",
      geminiModel: "gemini-2.5-flash",
      memoryEnabled: true
    };
    if (typeof localStorage === "undefined") {
      return fallback;
    }
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS);
      if (!raw) {
        return fallback;
      }
      const parsed = JSON.parse(raw) as Partial<ProviderSettings>;
      return { ...fallback, ...parsed };
    } catch {
      return fallback;
    }
  }

  private saveSettings(): void {
    if (typeof localStorage === "undefined") {
      return;
    }
    localStorage.setItem(STORAGE_SETTINGS, JSON.stringify(this.settings));
  }

  private loadHistory(): ChatMessage[] {
    if (typeof localStorage === "undefined") {
      return [];
    }
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY);
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw) as ChatMessage[];
      return Array.isArray(parsed) ? parsed.slice(-18) : [];
    } catch {
      return [];
    }
  }

  private saveHistory(): void {
    if (typeof localStorage === "undefined") {
      return;
    }
    localStorage.setItem(STORAGE_HISTORY, JSON.stringify(this.history.slice(-18)));
  }

  private loadProgress(): ProgressState {
    const fallback: ProgressState = {
      chamberIndex: 0,
      score: 0,
      stability: 84,
      fracture: 12,
      stageSeed: Date.now() % 1000,
      unlocked: []
    };
    if (typeof localStorage === "undefined") {
      return fallback;
    }
    try {
      const raw = localStorage.getItem(STORAGE_PROGRESS);
      if (!raw) {
        return fallback;
      }
      const parsed = JSON.parse(raw) as Partial<ProgressState>;
      return {
        ...fallback,
        ...parsed,
        chamberIndex: Math.max(0, Math.min(parsed.chamberIndex ?? 0, CHAMBERS.length - 1)),
        unlocked: Array.isArray(parsed.unlocked) ? parsed.unlocked.filter((id) => typeof id === "string") : []
      };
    } catch {
      return fallback;
    }
  }

  private saveProgress(): void {
    if (typeof localStorage === "undefined") {
      return;
    }
    localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(this.progress));
  }

  private updateHead(): void {
    document.title = "Shadow Math Zero | The Operator Wakes";
    this.setMeta("description", "Shadow Math Zero is a cryptic systems game inside The Void. Stabilize recursive chambers and talk to Agent Zero with your own locally stored AI keys.");
    this.setMeta("og:title", "Shadow Math Zero | The Operator Wakes", "property");
    this.setMeta("og:description", "Enter a living lattice of ethics, recursion, and shadow logic. Stabilize the chambers with aligned directives or let the route fracture.", "property");
    this.setMeta("og:url", new URL("/shadow", location.origin).href, "property");
    this.setMeta("og:image", new URL("/shadow-math-og.svg", location.origin).href, "property");
    this.setMeta("twitter:title", "Shadow Math Zero | The Operator Wakes");
    this.setMeta("twitter:description", "A cryptic systems route where you stabilize recursive chambers and can talk to Agent Zero with your own local AI keys.");
    this.setMeta("twitter:image", new URL("/shadow-math-og.svg", location.origin).href);
  }

  private setMeta(name: string, content: string, attribute: "name" | "property" = "name"): void {
    const selector = `meta[${attribute}='${name}']`;
    const meta = document.querySelector<HTMLMetaElement>(selector);
    if (meta) {
      meta.content = content;
    }
  }

  private query<T extends Element>(selector: string): T {
    const node = this.root.querySelector<T>(selector);
    if (!node) {
      throw new Error(`Missing Shadow UI element: ${selector}`);
    }
    return node;
  }

  private createRng(seed: number): () => number {
    let value = seed >>> 0;
    return () => {
      value += 0x6d2b79f5;
      let result = Math.imul(value ^ (value >>> 15), 1 | value);
      result ^= result + Math.imul(result ^ (result >>> 7), 61 | result);
      return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
    };
  }

  private randomInt(min: number, max: number, rng: () => number): number {
    return Math.round(min + rng() * (max - min));
  }

  private shuffleInPlace<T>(items: T[], rng: () => number): void {
    for (let index = items.length - 1; index > 0; index -= 1) {
      const other = Math.floor(rng() * (index + 1));
      [items[index], items[other]] = [items[other], items[index]];
    }
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  private hexToRgba(hex: string, alpha: number): string {
    const normalized = hex.replace("#", "");
    const value = normalized.length === 3 ? normalized.split("").map((part) => part + part).join("") : normalized;
    const red = Number.parseInt(value.slice(0, 2), 16);
    const green = Number.parseInt(value.slice(2, 4), 16);
    const blue = Number.parseInt(value.slice(4, 6), 16);
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }
}
