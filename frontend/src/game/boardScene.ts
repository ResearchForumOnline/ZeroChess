import * as THREE from "three";

import cosmicEquilibriumArt from "../art/cosmic-equilibrium.svg";
import oracleGuideArt from "../art/oracle-guide.svg";
import zeroMonolithArt from "../art/zero-monolith.svg";
import type { ColorName, GameState, MoveOption, PieceView, QualityPreset } from "../api";

const FILES = "abcdefgh";
const BOARD_SIZE = 8;

interface SquareOverlay {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  dot: THREE.Mesh;
  dotMaterial: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMaterial: THREE.MeshBasicMaterial;
}

interface MoveAnimation {
  mesh: THREE.Group;
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
  duration: number;
}

interface ParticleBurst {
  points: THREE.Points;
  velocities: Float32Array;
  bornAt: number;
}

interface ScreenPieceToken {
  square: string;
  kind: string;
  blocked: boolean;
  selected: boolean;
}

interface ScreenTargetToken {
  square: string;
  capture: boolean;
  selected: boolean;
}

export type BoardSceneCameraMode = "arena" | "tactical";

export class BoardScene {
  static canBoot(): boolean {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return false;
    }
    try {
      const canvas = document.createElement("canvas");
      const contextAttributes = {
        alpha: true,
        antialias: false,
        failIfMajorPerformanceCaveat: true,
        powerPreference: "low-power" as WebGLPowerPreference
      };
      const context =
        canvas.getContext("webgl2", contextAttributes) ??
        canvas.getContext("webgl", contextAttributes) ??
        canvas.getContext("experimental-webgl", contextAttributes);
      return Boolean(context);
    } catch {
      return false;
    }
  }

  private readonly container: HTMLElement;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(46, 1, 0.1, 120);
  private readonly cameraLookTarget = new THREE.Vector3(0, 0.82, 0);
  private readonly renderer = new THREE.WebGLRenderer({
    antialias: false,
    alpha: true,
    powerPreference: "low-power",
    failIfMajorPerformanceCaveat: true
  });
  private readonly textureLoader = new THREE.TextureLoader();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly clock = new THREE.Clock();
  private readonly badgeScratch = new THREE.Vector3();
  private readonly projectScratch = new THREE.Vector3();
  private readonly projectSecondaryScratch = new THREE.Vector3();
  private readonly environmentRoot = new THREE.Group();
  private readonly boardRoot = new THREE.Group();
  private readonly pieceRoot = new THREE.Group();
  private readonly overlayRoot = new THREE.Group();
  private readonly interactionPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(8.25, 8.25),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  private readonly squareMeshes = new Map<string, THREE.Mesh>();
  private readonly overlays = new Map<string, SquareOverlay>();
  private readonly pieceMeshes = new Map<string, THREE.Group>();
  private readonly resizeObserver: ResizeObserver;
  private readonly ambient = new THREE.AmbientLight("#cde7ff", 1.95);
  private readonly keyLight = new THREE.DirectionalLight("#ffe1a2", 3.1);
  private readonly rimLight = new THREE.PointLight("#62d6d4", 18, 38, 2);
  private readonly floatingBlocks: THREE.Mesh[] = [];
  private readonly signalColumns: THREE.Mesh[] = [];
  private readonly portalRings: THREE.Mesh[] = [];
  private readonly artBillboards: THREE.Mesh[] = [];
  private readonly moveAnimations: MoveAnimation[] = [];
  private readonly particleBursts: ParticleBurst[] = [];
  private readonly glyphTextures = new Map<string, THREE.CanvasTexture>();
  private readonly screenUi = document.createElement("div");
  private readonly screenPieceLayer = document.createElement("div");
  private readonly screenTargetLayer = document.createElement("div");
  private readonly screenPieceButtons = new Map<string, HTMLButtonElement>();
  private readonly screenTargetButtons = new Map<string, HTMLButtonElement>();
  private animationFrameId: number | null = null;
  private destroyed = false;
  private fallbackRequested = false;
  private readonly lowMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  private state: GameState | null = null;
  private selection: string | null = null;
  private cursorSquare: string | null = null;
  private legalTargets = new Set<string>();
  private hoveredSquare: string | null = null;
  private boardFacing = 0;
  private cameraMode: BoardSceneCameraMode = "arena";
  private cameraPanX = 0;
  private cameraLift = 0;
  private cameraDepth = 0;
  private particleBudget = 24;
  private screenPieceSignature = "";
  private screenTargetSignature = "";
  private onSquarePressed?: (square: string) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.className = "board-canvas";
    this.renderer.domElement.style.touchAction = "none";
    this.container.appendChild(this.renderer.domElement);
    this.screenUi.className = "board-screen-ui";
    this.screenPieceLayer.className = "board-screen-layer board-screen-piece-layer";
    this.screenTargetLayer.className = "board-screen-layer board-screen-target-layer";
    this.screenUi.append(this.screenTargetLayer, this.screenPieceLayer);
    this.container.appendChild(this.screenUi);

    this.scene.fog = new THREE.Fog("#041018", 15, 42);
    this.updateCameraFrame(this.container.clientWidth || 1, this.container.clientHeight || 1);

    this.keyLight.position.set(4.8, 8.4, 5.6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.1;
    this.keyLight.shadow.camera.far = 28;
    this.keyLight.shadow.bias = -0.001;
    this.rimLight.position.set(-5.4, 5.8, -5.5);
    this.scene.add(this.ambient, this.keyLight, this.rimLight);

    this.boardRoot.position.y = 0.42;
    this.scene.add(this.environmentRoot, this.boardRoot, this.overlayRoot, this.pieceRoot);
    this.buildBackdrop();
    this.buildBoard();

    this.renderer.domElement.addEventListener("pointermove", this.handlePointerMove);
    this.renderer.domElement.addEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.addEventListener("pointerleave", this.handlePointerLeave);
    this.renderer.domElement.addEventListener("webglcontextlost", this.handleContextLost);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    this.setQuality("balanced");
    this.renderFrame();
    this.animate();
  }

  setInteractionCallback(callback: (square: string) => void): void {
    this.onSquarePressed = callback;
  }

  setQuality(quality: QualityPreset): void {
    const pixelRatio =
      quality === "lite" ? Math.min(window.devicePixelRatio, 1) : quality === "balanced" ? 1.5 : 2;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.shadowMap.enabled = quality !== "lite";
    this.keyLight.castShadow = quality !== "lite";
    this.particleBudget = quality === "lite" ? 14 : quality === "balanced" ? 24 : 40;
    this.resize();
  }

  setCameraMode(mode: BoardSceneCameraMode): void {
    this.cameraMode = mode;
    this.resize();
  }

  nudgeView(direction: "up" | "down" | "left" | "right"): void {
    if (direction === "left") {
      this.cameraPanX = THREE.MathUtils.clamp(this.cameraPanX - 0.45, -1.8, 1.8);
    } else if (direction === "right") {
      this.cameraPanX = THREE.MathUtils.clamp(this.cameraPanX + 0.45, -1.8, 1.8);
    } else if (direction === "up") {
      this.cameraLift = THREE.MathUtils.clamp(this.cameraLift + 0.22, -0.55, 1.1);
      this.cameraDepth = THREE.MathUtils.clamp(this.cameraDepth + 0.16, -0.75, 1.2);
    } else {
      this.cameraLift = THREE.MathUtils.clamp(this.cameraLift - 0.22, -0.55, 1.1);
      this.cameraDepth = THREE.MathUtils.clamp(this.cameraDepth - 0.16, -0.75, 1.2);
    }
    this.resize();
  }

  resetView(): void {
    this.cameraPanX = 0;
    this.cameraLift = 0;
    this.cameraDepth = 0;
    this.resize();
  }

  setGameState(state: GameState): void {
    const previous = this.state;
    this.state = state;
    this.boardFacing = state.you_are === "black" ? Math.PI : 0;
    this.syncPieces(previous, state);
    this.refreshOverlays();
    this.refreshPieceBadges();
    this.refreshScreenUi();
    this.renderFrame();
  }

  setSelection(square: string | null, legalMoves: MoveOption[]): void {
    this.selection = square;
    this.legalTargets = new Set(legalMoves.map((move) => move.to_square));
    this.refreshOverlays();
    this.refreshPieceBadges();
    this.refreshScreenUi();
    this.renderFrame();
  }

  setCursorSquare(square: string | null): void {
    this.cursorSquare = square;
    this.refreshOverlays();
    this.refreshPieceBadges();
    this.refreshScreenUi();
    this.renderFrame();
  }

  destroy(): void {
    this.destroyed = true;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener("pointermove", this.handlePointerMove);
    this.renderer.domElement.removeEventListener("pointerdown", this.handlePointerDown);
    this.renderer.domElement.removeEventListener("pointerleave", this.handlePointerLeave);
    this.renderer.domElement.removeEventListener("webglcontextlost", this.handleContextLost);
    this.disposeSceneResources();
    this.renderer.dispose();
    this.screenUi.remove();
    this.renderer.domElement.remove();
  }

  private buildBackdrop(): void {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(42, 24, 24),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color("#040d16"),
        side: THREE.BackSide
      })
    );
    this.environmentRoot.add(dome);

    const starGeometry = new THREE.BufferGeometry();
    const positions = new Float32Array(240 * 3);
    for (let index = 0; index < positions.length; index += 3) {
      positions[index] = (Math.random() - 0.5) * 48;
      positions[index + 1] = Math.random() * 20 + 6;
      positions[index + 2] = (Math.random() - 0.5) * 48;
    }
    starGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const stars = new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({
        color: "#7ff5e8",
        size: 0.08,
        transparent: true,
        opacity: 0.82
      })
    );
    this.environmentRoot.add(stars);

    const floorGrid = new THREE.GridHelper(34, 34, "#41e7ff", "#0e3641");
    floorGrid.position.y = -2.45;
    const floorMaterial = floorGrid.material as THREE.Material & { opacity?: number; transparent?: boolean };
    floorMaterial.transparent = true;
    floorMaterial.opacity = 0.34;
    this.environmentRoot.add(floorGrid);

    const floorGlow = new THREE.Mesh(
      new THREE.CircleGeometry(11.2, 48),
      new THREE.MeshBasicMaterial({
        color: "#42f1ff",
        transparent: true,
        opacity: 0.11
      })
    );
    floorGlow.rotation.x = -Math.PI / 2;
    floorGlow.position.set(0, -2.38, -1.8);
    this.environmentRoot.add(floorGlow);

    const portalSpecs = [
      { radius: 6.8, tube: 0.08, color: "#41e7ff", opacity: 0.28 },
      { radius: 5.3, tube: 0.08, color: "#ffb56d", opacity: 0.2 },
      { radius: 4.1, tube: 0.06, color: "#7ff5e8", opacity: 0.26 }
    ];
    for (const [index, spec] of portalSpecs.entries()) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(spec.radius, spec.tube, 12, 110),
        new THREE.MeshStandardMaterial({
          color: spec.color,
          emissive: spec.color,
          emissiveIntensity: 0.42,
          transparent: true,
          opacity: spec.opacity,
          metalness: 0.74,
          roughness: 0.22
        })
      );
      ring.position.set(0, 4.1, -7.8 - index * 0.6);
      this.environmentRoot.add(ring);
      this.portalRings.push(ring);
    }

    const monolithBody = new THREE.Mesh(
      new THREE.BoxGeometry(2.7, 4.7, 0.44),
      new THREE.MeshStandardMaterial({
        color: "#162331",
        emissive: "#4cefff",
        emissiveIntensity: 0.14,
        metalness: 0.78,
        roughness: 0.22
      })
    );
    monolithBody.position.set(0, 1.6, -9.9);
    this.environmentRoot.add(monolithBody);

    const monolithZero = new THREE.Mesh(
      new THREE.TorusGeometry(0.78, 0.12, 20, 64),
      new THREE.MeshStandardMaterial({
        color: "#ffcb83",
        emissive: "#ffcb83",
        emissiveIntensity: 0.6,
        metalness: 0.72,
        roughness: 0.18
      })
    );
    monolithZero.position.set(0, 1.72, -9.62);
    monolithZero.scale.set(1, 1.3, 1);
    this.environmentRoot.add(monolithZero);

    const waveGeometry = new THREE.BufferGeometry();
    const wavePoints = new Float32Array(56 * 3);
    for (let index = 0; index < 56; index += 1) {
      const step = index / 55;
      wavePoints[index * 3] = (step - 0.5) * 12.5;
      wavePoints[index * 3 + 1] = -0.4 + Math.sin(step * Math.PI * 4) * 0.28;
      wavePoints[index * 3 + 2] = -8.2 + Math.cos(step * Math.PI * 2) * 0.3;
    }
    waveGeometry.setAttribute("position", new THREE.BufferAttribute(wavePoints, 3));
    const waveLine = new THREE.Line(
      waveGeometry,
      new THREE.LineBasicMaterial({
        color: "#7befff",
        transparent: true,
        opacity: 0.54
      })
    );
    waveLine.position.y = -0.2;
    this.environmentRoot.add(waveLine);

    const columnMaterial = new THREE.MeshStandardMaterial({
      color: "#14313b",
      emissive: "#4cf0f3",
      emissiveIntensity: 0.2,
      transparent: true,
      opacity: 0.52,
      metalness: 0.82,
      roughness: 0.2
    });
    for (let index = 0; index < 14; index += 1) {
      const height = 3.2 + (index % 4) * 1.15;
      const column = new THREE.Mesh(new THREE.BoxGeometry(0.15, height, 0.15), columnMaterial.clone());
      const lane = index < 7 ? -1 : 1;
      const x = lane * (4.9 + (index % 7) * 0.65);
      const z = -5.8 - (index % 3) * 1.2;
      column.position.set(x, height / 2 + 0.2, z);
      column.userData.baseY = column.position.y;
      column.userData.phase = index * 0.6;
      this.environmentRoot.add(column);
      this.signalColumns.push(column);
    }

    const blockMaterial = new THREE.MeshStandardMaterial({
      color: "#0f1c2b",
      emissive: "#7ff5e8",
      emissiveIntensity: 0.16,
      metalness: 0.5,
      roughness: 0.36
    });
    for (let index = 0; index < 22; index += 1) {
      const size = 0.22 + (index % 3) * 0.08;
      const block = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), blockMaterial.clone());
      const x = (Math.random() - 0.5) * 16;
      const y = Math.random() * 7 + 1.8;
      const z = -9 - Math.random() * 8;
      block.position.set(x, y, z);
      block.rotation.set(Math.random(), Math.random(), Math.random());
      block.userData.baseY = y;
      block.userData.phase = Math.random() * Math.PI * 2;
      this.environmentRoot.add(block);
      this.floatingBlocks.push(block);
    }

    this.addArtBillboard(cosmicEquilibriumArt, 7.8, 7.8, new THREE.Vector3(-8.6, 4.8, -10.7), 0.28, 0.3);
    this.addArtBillboard(zeroMonolithArt, 4.4, 6.1, new THREE.Vector3(7.6, 3.4, -9.1), -0.4, 0.46);
    this.addArtBillboard(oracleGuideArt, 2.9, 4.8, new THREE.Vector3(8.4, 1.9, -4.8), -0.5, 0.62);
  }

  private buildBoard(): void {
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(9.9, 0.62, 9.9),
      new THREE.MeshStandardMaterial({
        color: "#091723",
        emissive: "#0f3640",
        emissiveIntensity: 0.2,
        metalness: 0.58,
        roughness: 0.34
      })
    );
    plinth.position.y = -0.2;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    this.boardRoot.add(plinth);

    const underGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(4.72, 4.72, 0.08, 48),
      new THREE.MeshStandardMaterial({
        color: "#0d2530",
        emissive: "#4ae6ff",
        emissiveIntensity: 0.5,
        transparent: true,
        opacity: 0.28,
        metalness: 0.62,
        roughness: 0.26
      })
    );
    underGlow.position.y = -0.33;
    this.boardRoot.add(underGlow);

    const trim = new THREE.Mesh(
      new THREE.TorusGeometry(5.32, 0.14, 16, 96),
      new THREE.MeshStandardMaterial({
        color: "#45edff",
        emissive: "#45edff",
        emissiveIntensity: 0.44,
        metalness: 0.72,
        roughness: 0.18
      })
    );
    trim.rotation.x = Math.PI / 2;
    trim.position.y = 0.03;
    this.boardRoot.add(trim);

    this.interactionPlane.rotation.x = -Math.PI / 2;
    this.interactionPlane.position.y = 0.3;
    this.interactionPlane.userData.pickPlane = true;
    this.boardRoot.add(this.interactionPlane);

    for (let rank = 0; rank < BOARD_SIZE; rank += 1) {
      for (let file = 0; file < BOARD_SIZE; file += 1) {
        const square = `${FILES[file]}${rank + 1}`;
        const light = (file + rank) % 2 === 0;
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(0.98, 0.18, 0.98),
          new THREE.MeshStandardMaterial({
            color: light ? "#dcb78f" : "#143843",
            emissive: light ? "#a06038" : "#24a8b5",
            emissiveIntensity: light ? 0.24 : 0.28,
            metalness: light ? 0.22 : 0.32,
            roughness: light ? 0.62 : 0.48
          })
        );
        mesh.position.copy(this.squareToVector(square));
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        mesh.userData.square = square;
        this.squareMeshes.set(square, mesh);
        this.boardRoot.add(mesh);

        const overlayMaterial = new THREE.MeshBasicMaterial({
          color: "#2cbec6",
          transparent: true,
          opacity: 0,
          depthWrite: false
        });
        const overlay = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86), overlayMaterial);
        overlay.rotation.x = -Math.PI / 2;
        overlay.position.set(mesh.position.x, mesh.position.y + 0.065, mesh.position.z);
        this.overlayRoot.add(overlay);

        const dotMaterial = new THREE.MeshBasicMaterial({
          color: "#f3fff9",
          transparent: true,
          opacity: 0,
          depthWrite: false,
          depthTest: false
        });
        const dot = new THREE.Mesh(new THREE.CircleGeometry(0.1, 28), dotMaterial);
        dot.rotation.x = -Math.PI / 2;
        dot.position.set(mesh.position.x, mesh.position.y + 0.078, mesh.position.z);
        dot.renderOrder = 10;
        dot.userData.baseScale = 1;
        this.overlayRoot.add(dot);

        const ringMaterial = new THREE.MeshBasicMaterial({
          color: "#dffef8",
          transparent: true,
          opacity: 0,
          depthWrite: false,
          depthTest: false,
          side: THREE.DoubleSide
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.3, 36), ringMaterial);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(mesh.position.x, mesh.position.y + 0.074, mesh.position.z);
        ring.renderOrder = 9;
        ring.userData.baseScale = 1;
        this.overlayRoot.add(ring);

        this.overlays.set(square, {
          mesh: overlay,
          material: overlayMaterial,
          dot,
          dotMaterial,
          ring,
          ringMaterial
        });
      }
    }

    const cornerMaterial = new THREE.MeshStandardMaterial({
      color: "#10222f",
      emissive: "#45edff",
      emissiveIntensity: 0.24,
      metalness: 0.58,
      roughness: 0.32
    });
    const cornerOffsets = [
      [-4.9, 0.45, -4.9],
      [4.9, 0.45, -4.9],
      [-4.9, 0.45, 4.9],
      [4.9, 0.45, 4.9]
    ];
    for (const [x, y, z] of cornerOffsets) {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.05, 0.28), cornerMaterial);
      tower.position.set(x, y, z);
      tower.castShadow = true;
      this.boardRoot.add(tower);
    }
  }

  private syncPieces(previous: GameState | null, next: GameState): void {
    const nextMap = new Map(next.pieces.map((piece) => [piece.square, piece]));
    const previousMap = new Map(previous?.pieces.map((piece) => [piece.square, piece]) ?? []);
    const lastMove = next.last_move;

    if (lastMove) {
      const fromMesh = this.pieceMeshes.get(lastMove.from_square);
      const toPiece = nextMap.get(lastMove.to_square);
      const fromPiece = previousMap.get(lastMove.from_square);
      if (
        fromMesh &&
        toPiece &&
        fromPiece &&
        fromPiece.kind === toPiece.kind &&
        fromPiece.color === toPiece.color
      ) {
        const captured = this.pieceMeshes.get(lastMove.to_square);
        if (captured && captured !== fromMesh) {
          this.spawnParticles(captured.getWorldPosition(new THREE.Vector3()));
          this.pieceRoot.remove(captured);
        }
        this.pieceMeshes.delete(lastMove.from_square);
        this.pieceMeshes.set(lastMove.to_square, fromMesh);
        fromMesh.userData.square = lastMove.to_square;
        fromMesh.position.copy(this.squareToVector(lastMove.from_square));
        this.moveAnimations.push({
          mesh: fromMesh,
          from: this.squareToVector(lastMove.from_square),
          to: this.squareToVector(lastMove.to_square),
          start: performance.now(),
          duration: 460
        });
      }
    }

    for (const [square, mesh] of this.pieceMeshes) {
      if (!nextMap.has(square)) {
        this.spawnParticles(mesh.getWorldPosition(new THREE.Vector3()));
        this.pieceRoot.remove(mesh);
        this.pieceMeshes.delete(square);
      }
    }

    for (const [square, piece] of nextMap) {
      const existing = this.pieceMeshes.get(square);
      if (existing) {
        existing.userData.square = square;
        const isAnimating = this.moveAnimations.some((animation) => animation.mesh === existing);
        if (!isAnimating) {
          existing.position.copy(this.squareToVector(square));
        }
        continue;
      }
      const group = this.createPieceMesh(piece);
      group.position.copy(this.squareToVector(square));
      this.pieceRoot.add(group);
      this.pieceMeshes.set(square, group);
    }
  }

  private createPieceMesh(piece: PieceView): THREE.Group {
    const group = new THREE.Group();
    const commanderHome =
      piece.kind !== "pawn" && piece.square.endsWith(piece.color === "white" ? "1" : "8");
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: piece.color === "white" ? "#fff4e0" : "#13253d",
      emissive: piece.color === "white" ? "#ffb56d" : "#45edff",
      emissiveIntensity: piece.color === "white" ? 0.22 : 0.18,
      metalness: 0.42,
      roughness: 0.34
    });
    const accentMaterial = new THREE.MeshStandardMaterial({
      color: piece.color === "white" ? "#f1bb68" : "#62fff4",
      emissive: piece.color === "white" ? "#f1bb68" : "#62fff4",
      emissiveIntensity: 0.36,
      metalness: 0.78,
      roughness: 0.18
    });

    const base = this.createVoxelBox(0.66, 0.14, 0.66, bodyMaterial);
    base.position.y = 0.09;
    group.add(base);

    const skirt = this.createVoxelBox(0.48, 0.12, 0.48, accentMaterial);
    skirt.position.y = 0.2;
    group.add(skirt);

    const mid = this.createVoxelBox(0.34, 0.18, 0.34, bodyMaterial);
    mid.position.y = 0.34;
    group.add(mid);

    const shaft = this.createVoxelBox(0.22, 0.2, 0.22, bodyMaterial);
    shaft.position.y = 0.53;
    group.add(shaft);

    const top = this.createPieceTop(piece.kind, bodyMaterial, accentMaterial);
    top.position.y = 0.72;
    group.add(top);

    const pickHelper = new THREE.Mesh(
      new THREE.CylinderGeometry(
        piece.kind === "pawn" ? 0.18 : commanderHome ? 0.58 : 0.5,
        piece.kind === "pawn" ? 0.26 : commanderHome ? 0.8 : 0.68,
        piece.kind === "pawn" ? 0.96 : commanderHome ? 2.38 : 2.12,
        12
      ),
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0.001,
        depthWrite: false,
        depthTest: false
      })
    );
    pickHelper.position.set(0, piece.kind === "pawn" ? 0.68 : commanderHome ? 1.3 : 1.22, 0);
    pickHelper.userData.square = piece.square;
    group.add(pickHelper);

    if (piece.kind !== "pawn") {
      const focusPick = new THREE.Mesh(
        new THREE.BoxGeometry(commanderHome ? 1.5 : 1.18, commanderHome ? 1.8 : 1.5, commanderHome ? 1.14 : 0.94),
        new THREE.MeshBasicMaterial({
          transparent: true,
          opacity: 0.001,
          depthWrite: false,
          depthTest: false
        })
      );
      focusPick.position.set(0, commanderHome ? 1.24 : 1.08, commanderHome ? -0.02 : 0);
      focusPick.userData.square = piece.square;
      group.add(focusPick);
      group.userData.focusPick = focusPick;
    }

    const rune = this.createGlyphSprite(piece.kind, piece.color);
    rune.position.set(0, 1.08, 0);
    rune.userData.square = piece.square;
    group.add(rune);

    const runePick = this.createGlyphPickSprite(piece.kind, commanderHome);
    runePick.position.copy(rune.position);
    runePick.userData.square = piece.square;
    group.add(runePick);

    group.userData.kind = piece.kind;
    group.userData.color = piece.color;
    group.userData.square = piece.square;
    group.userData.commanderHome = commanderHome;
    group.userData.badge = rune;
    group.userData.badgePick = runePick;
    return group;
  }

  private createVoxelBox(
    width: number,
    height: number,
    depth: number,
    material: THREE.Material
  ): THREE.Mesh<THREE.BoxGeometry, THREE.Material> {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private createPieceTop(
    kind: string,
    bodyMaterial: THREE.Material,
    accentMaterial: THREE.Material
  ): THREE.Object3D {
    const group = new THREE.Group();
    switch (kind) {
      case "pawn": {
        const core = this.createVoxelBox(0.18, 0.22, 0.18, accentMaterial);
        core.position.y = 0.04;
        const cap = this.createVoxelBox(0.24, 0.08, 0.24, accentMaterial);
        cap.position.y = 0.18;
        const spark = this.createVoxelBox(0.08, 0.12, 0.08, accentMaterial);
        spark.position.y = 0.3;
        group.add(core, cap, spark);
        break;
      }
      case "knight": {
        const torso = this.createVoxelBox(0.24, 0.22, 0.22, bodyMaterial);
        torso.position.y = 0.02;
        const neck = this.createVoxelBox(0.14, 0.26, 0.14, accentMaterial);
        neck.position.set(0.08, 0.18, -0.02);
        const head = this.createVoxelBox(0.22, 0.18, 0.12, accentMaterial);
        head.position.set(0.14, 0.34, -0.03);
        const snout = this.createVoxelBox(0.1, 0.1, 0.12, accentMaterial);
        snout.position.set(0.24, 0.34, -0.02);
        group.add(torso, neck, head, snout);
        break;
      }
      case "bishop": {
        const core = this.createVoxelBox(0.16, 0.34, 0.16, bodyMaterial);
        core.position.y = 0.08;
        const halo = this.createVoxelBox(0.26, 0.08, 0.26, accentMaterial);
        halo.position.y = 0.24;
        const fin = this.createVoxelBox(0.06, 0.24, 0.06, accentMaterial);
        fin.position.set(0.08, 0.18, 0);
        const point = this.createVoxelBox(0.08, 0.1, 0.08, accentMaterial);
        point.position.y = 0.38;
        group.add(core, halo, fin, point);
        break;
      }
      case "rook": {
        const tower = this.createVoxelBox(0.24, 0.34, 0.24, bodyMaterial);
        tower.position.y = 0.04;
        const cap = this.createVoxelBox(0.38, 0.08, 0.38, accentMaterial);
        cap.position.y = 0.24;
        const leftFront = this.createVoxelBox(0.08, 0.12, 0.08, accentMaterial);
        const centerFront = this.createVoxelBox(0.08, 0.12, 0.08, accentMaterial);
        const rightFront = this.createVoxelBox(0.08, 0.12, 0.08, accentMaterial);
        leftFront.position.set(-0.14, 0.36, 0.04);
        centerFront.position.set(0, 0.36, 0.04);
        rightFront.position.set(0.14, 0.36, 0.04);
        group.add(tower, cap, leftFront, centerFront, rightFront);
        break;
      }
      case "queen": {
        const crown = this.createVoxelBox(0.22, 0.22, 0.22, bodyMaterial);
        crown.position.y = 0.04;
        const halo = this.createVoxelBox(0.38, 0.05, 0.38, accentMaterial);
        halo.position.y = 0.1;
        const spikeCenter = this.createVoxelBox(0.08, 0.16, 0.08, accentMaterial);
        spikeCenter.position.y = 0.28;
        const spikeLeft = this.createVoxelBox(0.06, 0.12, 0.06, accentMaterial);
        spikeLeft.position.set(-0.12, 0.24, 0);
        const spikeRight = this.createVoxelBox(0.06, 0.12, 0.06, accentMaterial);
        spikeRight.position.set(0.12, 0.24, 0);
        group.add(crown, halo, spikeCenter, spikeLeft, spikeRight);
        break;
      }
      case "king": {
        const crown = this.createVoxelBox(0.22, 0.22, 0.22, bodyMaterial);
        crown.position.y = 0.02;
        const vertical = this.createVoxelBox(0.08, 0.3, 0.08, accentMaterial);
        vertical.position.y = 0.24;
        const horizontal = this.createVoxelBox(0.24, 0.06, 0.06, accentMaterial);
        horizontal.position.y = 0.32;
        group.add(crown, vertical, horizontal);
        break;
      }
      default: {
        group.add(this.createVoxelBox(0.18, 0.18, 0.18, accentMaterial));
      }
    }
    return group;
  }

  private createGlyphSprite(kind: string, color: ColorName): THREE.Sprite {
    const key = `${color}:${kind}`;
    let texture = this.glyphTextures.get(key);
    if (!texture) {
      const canvas = document.createElement("canvas");
      canvas.width = 192;
      canvas.height = 192;
      const context = canvas.getContext("2d");
      if (!context) {
        throw new Error("Unable to create 3D glyph texture.");
      }
      const center = 96;
      const ink = color === "white" ? "#ffe7bc" : "#7ef8ff";
      const shadow = color === "white" ? "rgba(255, 192, 102, 0.46)" : "rgba(96, 255, 238, 0.54)";
      const plate = color === "white" ? "rgba(28, 18, 6, 0.88)" : "rgba(2, 16, 24, 0.88)";
      const outline = color === "white" ? "rgba(255, 212, 146, 0.96)" : "rgba(126, 248, 255, 0.96)";
      const glow = context.createRadialGradient(center, center, 16, center, center, 84);
      glow.addColorStop(0, color === "white" ? "rgba(255, 194, 103, 0.54)" : "rgba(96, 255, 238, 0.54)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = glow;
      context.beginPath();
      context.arc(center, center, 84, 0, Math.PI * 2);
      context.fill();

      context.fillStyle = plate;
      context.beginPath();
      context.arc(center, center, 52, 0, Math.PI * 2);
      context.fill();

      context.strokeStyle = outline;
      context.lineWidth = 8;
      context.beginPath();
      context.arc(center, center, 52, 0, Math.PI * 2);
      context.stroke();

      context.strokeStyle = color === "white" ? "rgba(49, 29, 10, 0.82)" : "rgba(3, 21, 31, 0.88)";
      context.lineWidth = 3;
      context.beginPath();
      context.arc(center, center, 38, 0, Math.PI * 2);
      context.stroke();

      context.fillStyle = ink;
      context.strokeStyle = color === "white" ? "#2c1b08" : "#06283b";
      context.shadowColor = shadow;
      context.shadowBlur = 14;
      context.lineJoin = "round";
      context.lineWidth = 12;
      context.font = "900 92px Bahnschrift";
      context.textAlign = "center";
      context.textBaseline = "middle";
      const label = this.glyphLabel(kind);
      context.strokeText(label, center, 102);
      context.fillText(label, center, 102);
      texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      this.glyphTextures.set(key, texture);
    }

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        depthTest: false
      })
    );
    sprite.center.set(0.5, 0.25);
    sprite.renderOrder = 12;
    sprite.scale.set(0.62, 0.62, 1);
    return sprite;
  }

  private createGlyphPickSprite(kind: string, commanderHome: boolean): THREE.Sprite {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        transparent: true,
        opacity: 0.001,
        depthWrite: false,
        depthTest: false
      })
    );
    sprite.center.set(0.5, 0.25);
    sprite.renderOrder = 11;
    const scale = kind === "pawn" ? 0.72 : commanderHome ? 1.52 : 1.22;
    sprite.scale.set(scale, scale, 1);
    return sprite;
  }

  private glyphLabel(kind: string): string {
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

  private addArtBillboard(
    url: string,
    width: number,
    height: number,
    position: THREE.Vector3,
    rotationY: number,
    opacity: number
  ): void {
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    plane.position.copy(position);
    plane.rotation.y = rotationY;
    plane.userData.baseY = position.y;
    plane.userData.phase = this.artBillboards.length * 0.8;
    this.environmentRoot.add(plane);
    this.artBillboards.push(plane);
    this.textureLoader.load(url, (texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      material.map = texture;
      material.needsUpdate = true;
      this.renderFrame();
    });
  }

  private refreshScreenUi(): void {
    const bounds = this.container.getBoundingClientRect();
    if (!this.state || bounds.width < 40 || bounds.height < 40) {
      this.clearScreenUi();
      return;
    }

    const pieceTokens = this.buildScreenPieceTokens();
    const targetTokens = this.buildScreenTargetTokens();
    this.syncScreenPieceButtons(pieceTokens, bounds);
    this.syncScreenTargetButtons(targetTokens, bounds);
    this.screenUi.dataset.active = String(pieceTokens.length > 0 || targetTokens.length > 0);
  }

  private clearScreenUi(): void {
    this.screenPieceSignature = "";
    this.screenTargetSignature = "";
    for (const button of this.screenPieceButtons.values()) {
      button.remove();
    }
    this.screenPieceButtons.clear();
    for (const button of this.screenTargetButtons.values()) {
      button.remove();
    }
    this.screenTargetButtons.clear();
    this.screenUi.dataset.active = "false";
  }

  private buildScreenPieceTokens(): ScreenPieceToken[] {
    const state = this.state;
    const humanColor = state?.you_are ?? null;
    if (!state || state.status !== "active" || !humanColor || state.turn !== humanColor) {
      return [];
    }

    const homeRank = humanColor === "white" ? "1" : "8";
    const tokens = state.pieces
      .filter((piece) => piece.color === humanColor && piece.kind !== "pawn" && piece.square.endsWith(homeRank))
      .sort((left, right) => {
        const leftPriority = this.tokenPiecePriority(left.kind);
        const rightPriority = this.tokenPiecePriority(right.kind);
        if (leftPriority !== rightPriority) {
          return leftPriority - rightPriority;
        }
        return FILES.indexOf(left.square[0]) - FILES.indexOf(right.square[0]);
      })
      .map<ScreenPieceToken>((piece) => ({
        square: piece.square,
        kind: piece.kind,
        blocked: !state.legal_moves.some((move) => move.from_square === piece.square),
        selected: this.selection === piece.square
      }));

    if (
      this.selection &&
      !tokens.some((token) => token.square === this.selection) &&
      state.pieces.some((piece) => piece.square === this.selection && piece.color === humanColor)
    ) {
      const selectedPiece = state.pieces.find((piece) => piece.square === this.selection);
      if (selectedPiece) {
        tokens.push({
          square: selectedPiece.square,
          kind: selectedPiece.kind,
          blocked: !state.legal_moves.some((move) => move.from_square === selectedPiece.square),
          selected: true
        });
      }
    }

    return tokens;
  }

  private buildScreenTargetTokens(): ScreenTargetToken[] {
    if (!this.state || !this.selection || this.legalTargets.size === 0) {
      return [];
    }
    const occupiedSquares = new Set(this.state.pieces.map((piece) => piece.square));
    return [...this.legalTargets]
      .sort((left, right) => this.compareSquares(left, right))
      .map((square) => ({
        square,
        capture: occupiedSquares.has(square),
        selected: this.cursorSquare === square
      }));
  }

  private syncScreenPieceButtons(tokens: ScreenPieceToken[], bounds: DOMRect): void {
    const signature = tokens
      .map((token) => `${token.square}:${token.kind}:${token.blocked ? "1" : "0"}:${token.selected ? "1" : "0"}`)
      .join("|");
    if (signature !== this.screenPieceSignature) {
      const liveSquares = new Set(tokens.map((token) => token.square));
      for (const [square, button] of this.screenPieceButtons) {
        if (!liveSquares.has(square)) {
          button.remove();
          this.screenPieceButtons.delete(square);
        }
      }
      for (const token of tokens) {
        let button = this.screenPieceButtons.get(token.square);
        if (!button) {
          button = document.createElement("button");
          button.type = "button";
          button.className = "scene-piece-token";
          button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.onSquarePressed?.(token.square);
          });
          this.screenPieceLayer.appendChild(button);
          this.screenPieceButtons.set(token.square, button);
        }
        button.textContent = this.glyphLabel(token.kind);
        button.dataset.selected = String(token.selected);
        button.dataset.blocked = String(token.blocked);
        button.title = `${this.humanLabel(token.kind)} ${token.square.toUpperCase()}${token.blocked ? " blocked" : ""}`;
        button.setAttribute("aria-label", button.title);
      }
      this.screenPieceSignature = signature;
    } else {
      for (const token of tokens) {
        const button = this.screenPieceButtons.get(token.square);
        if (!button) {
          continue;
        }
        button.dataset.selected = String(token.selected);
        button.dataset.blocked = String(token.blocked);
      }
    }

    for (const token of tokens) {
      const button = this.screenPieceButtons.get(token.square);
      const piece = this.pieceMeshes.get(token.square);
      if (!button || !piece) {
        continue;
      }
      const badge = piece.userData.badge as THREE.Object3D | undefined;
      const anchor = badge ? badge.getWorldPosition(this.projectScratch) : piece.getWorldPosition(this.projectScratch);
      const point = this.projectToScreen(anchor, bounds, { y: token.selected ? -8 : -4 });
      if (!point) {
        button.hidden = true;
        continue;
      }
      button.hidden = false;
      button.style.left = `${point.x}px`;
      button.style.top = `${point.y}px`;
    }
  }

  private syncScreenTargetButtons(tokens: ScreenTargetToken[], bounds: DOMRect): void {
    const signature = tokens
      .map((token) => `${token.square}:${token.capture ? "1" : "0"}:${token.selected ? "1" : "0"}`)
      .join("|");
    if (signature !== this.screenTargetSignature) {
      const liveSquares = new Set(tokens.map((token) => token.square));
      for (const [square, button] of this.screenTargetButtons) {
        if (!liveSquares.has(square)) {
          button.remove();
          this.screenTargetButtons.delete(square);
        }
      }
      for (const token of tokens) {
        let button = this.screenTargetButtons.get(token.square);
        if (!button) {
          button = document.createElement("button");
          button.type = "button";
          button.className = "scene-target-token";
          button.innerHTML = `<span class="scene-target-core"></span>`;
          button.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.onSquarePressed?.(token.square);
          });
          this.screenTargetLayer.appendChild(button);
          this.screenTargetButtons.set(token.square, button);
        }
        button.dataset.capture = String(token.capture);
        button.dataset.selected = String(token.selected);
        button.title = `${token.capture ? "Capture" : "Move"} ${token.square.toUpperCase()}`;
        button.setAttribute("aria-label", button.title);
      }
      this.screenTargetSignature = signature;
    } else {
      for (const token of tokens) {
        const button = this.screenTargetButtons.get(token.square);
        if (!button) {
          continue;
        }
        button.dataset.capture = String(token.capture);
        button.dataset.selected = String(token.selected);
      }
    }

    for (const token of tokens) {
      const button = this.screenTargetButtons.get(token.square);
      if (!button) {
        continue;
      }
      const anchor = this.boardRoot.localToWorld(this.squareToVector(token.square).setY(0.16));
      const point = this.projectToScreen(anchor, bounds);
      if (!point) {
        button.hidden = true;
        continue;
      }
      button.hidden = false;
      button.style.left = `${point.x}px`;
      button.style.top = `${point.y}px`;
    }
  }

  private projectToScreen(
    worldPosition: THREE.Vector3,
    bounds: DOMRect,
    offsets: { x?: number; y?: number } = {}
  ): { x: number; y: number } | null {
    const projected = this.projectSecondaryScratch.copy(worldPosition).project(this.camera);
    if (projected.z < -1 || projected.z > 1) {
      return null;
    }
    const x = ((projected.x + 1) / 2) * bounds.width + (offsets.x ?? 0);
    const y = ((1 - projected.y) / 2) * bounds.height + (offsets.y ?? 0);
    if (x < -48 || y < -48 || x > bounds.width + 48 || y > bounds.height + 48) {
      return null;
    }
    return { x, y };
  }

  private tokenPiecePriority(kind: string): number {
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

  private compareSquares(left: string, right: string): number {
    const fileDelta = FILES.indexOf(left[0]) - FILES.indexOf(right[0]);
    if (fileDelta !== 0) {
      return fileDelta;
    }
    return Number(left[1]) - Number(right[1]);
  }

  private humanLabel(kind: string): string {
    switch (kind) {
      case "pawn":
        return "Pawn";
      case "knight":
        return "Knight";
      case "bishop":
        return "Bishop";
      case "rook":
        return "Rook";
      case "queen":
        return "Queen";
      case "king":
        return "King";
      default:
        return "Piece";
    }
  }

  private refreshOverlays(): void {
    const state = this.state;
    if (!state) {
      for (const overlay of this.overlays.values()) {
        overlay.material.opacity = 0;
        overlay.dotMaterial.opacity = 0;
        overlay.ringMaterial.opacity = 0;
      }
      return;
    }
    const occupiedSquares = new Set(state.pieces.map((piece) => piece.square));
    const enemyAttacks = new Set(
      state.you_are === "white" ? state.attacked_by_black : state.you_are === "black" ? state.attacked_by_white : []
    );
    const friendlyAttacks = new Set(
      state.you_are === "white" ? state.attacked_by_white : state.you_are === "black" ? state.attacked_by_black : []
    );
    const checkedKing = this.resolveCheckedKingSquare();
    for (const [square, overlay] of this.overlays) {
      overlay.material.opacity = 0;
      overlay.dotMaterial.opacity = 0;
      overlay.ringMaterial.opacity = 0;
      overlay.dotMaterial.color.set("#f3fff9");
      overlay.ringMaterial.color.set("#dffef8");
      overlay.dot.userData.baseScale = 1;
      overlay.ring.userData.baseScale = 1;
      overlay.material.color.set("#2cbec6");
      const squareMesh = this.squareMeshes.get(square);
      if (squareMesh) {
        const material = squareMesh.material as THREE.MeshStandardMaterial;
        material.emissiveIntensity = square === this.hoveredSquare ? 0.34 : 0.14;
      }
      if (enemyAttacks.has(square)) {
        overlay.material.color.set("#ff725c");
        overlay.material.opacity = 0.18;
      }
      if (friendlyAttacks.has(square)) {
        overlay.material.color.set("#4ad6d3");
        overlay.material.opacity = Math.max(overlay.material.opacity, 0.12);
      }
      if (this.legalTargets.has(square)) {
        overlay.material.color.set("#2cbec6");
        overlay.material.opacity = Math.max(overlay.material.opacity, 0.28);
        const occupied = occupiedSquares.has(square);
        overlay.dotMaterial.opacity = occupied ? 0.7 : 0.94;
        overlay.dotMaterial.color.set(occupied ? "#ffd8a0" : "#f6fffd");
        overlay.dot.userData.baseScale = occupied ? 1.44 : 1;
        if (occupied) {
          overlay.ringMaterial.opacity = 0.42;
          overlay.ringMaterial.color.set("#ffe4bd");
          overlay.ring.userData.baseScale = 1.08;
        }
      }
      if (square === this.cursorSquare) {
        overlay.material.color.set("#f4fff9");
        overlay.material.opacity = Math.max(overlay.material.opacity, 0.22);
        overlay.ringMaterial.opacity = Math.max(overlay.ringMaterial.opacity, 0.52);
        overlay.ringMaterial.color.set("#f4fff9");
        overlay.ring.userData.baseScale = Math.max((overlay.ring.userData.baseScale as number) ?? 1, 1.12);
      }
      if (square === checkedKing) {
        overlay.material.color.set("#ff6d62");
        overlay.material.opacity = Math.max(overlay.material.opacity, 0.42);
        overlay.ringMaterial.opacity = Math.max(overlay.ringMaterial.opacity, 0.92);
        overlay.ringMaterial.color.set("#ffb2aa");
        overlay.ring.userData.baseScale = Math.max((overlay.ring.userData.baseScale as number) ?? 1, 1.2);
      }
      if (square === this.selection) {
        overlay.material.color.set("#ffcb67");
        overlay.material.opacity = 0.58;
        overlay.ringMaterial.opacity = 0.96;
        overlay.ringMaterial.color.set("#ffcb67");
        overlay.ring.userData.baseScale = 1.18;
      }
      if (square === this.hoveredSquare && overlay.material.opacity < 0.2) {
        overlay.material.color.set("#ffe6b5");
        overlay.material.opacity = 0.24;
      }
      if (square === this.hoveredSquare) {
        overlay.ringMaterial.opacity = Math.max(overlay.ringMaterial.opacity, 0.34);
        overlay.ringMaterial.color.set(square === this.selection ? "#ffcb67" : "#dffef8");
        overlay.ring.userData.baseScale = Math.max((overlay.ring.userData.baseScale as number) ?? 1, 1.04);
      }
    }
  }

  private squareToVector(square: string): THREE.Vector3 {
    const file = FILES.indexOf(square[0]);
    const rank = Number(square[1]) - 1;
    return new THREE.Vector3(file - 3.5, 0.1, rank - 3.5);
  }

  private resolveCheckedKingSquare(): string | null {
    if (!this.state?.in_check) {
      return null;
    }
    return this.state.pieces.find((piece) => piece.kind === "king" && piece.color === this.state?.turn)?.square ?? null;
  }

  private refreshPieceBadges(): void {
    const checkedKing = this.resolveCheckedKingSquare();
    for (const piece of this.pieceMeshes.values()) {
      const badge = piece.userData.badge as THREE.Sprite | undefined;
      const badgePick = piece.userData.badgePick as THREE.Sprite | undefined;
      if (!badge) {
        continue;
      }
      const square = piece.userData.square as string | undefined;
      const kind = piece.userData.kind as string | undefined;
      const color = piece.userData.color as ColorName | undefined;
      const distance = piece.getWorldPosition(this.badgeScratch).distanceTo(this.camera.position);
      const backRank = color === "white" ? "1" : color === "black" ? "8" : "";
      const commander = Boolean(kind && kind !== "pawn" && square && backRank && square.endsWith(backRank));
      const strategicOfficer = kind === "king" || kind === "queen";
      const pawnTaper = kind === "pawn" ? 0.52 : commander ? 1.02 : 0.86;
      const baseScale = (this.cameraMode === "tactical" ? 0.84 : 0.7) * pawnTaper;
      const depthBoost = THREE.MathUtils.clamp((distance - 10) * 0.028, 0, 0.12);
      const emphasis = square === this.selection ? 0.16 : square === this.hoveredSquare ? 0.08 : 0;
      const scale = baseScale + depthBoost + emphasis;
      badge.position.y = this.cameraMode === "tactical" ? (commander ? 1.52 : 1.24) : commander ? 1.36 : kind === "pawn" ? 0.98 : 1.14;
      badge.scale.set(scale, scale, 1);
      if (badgePick) {
        const pickScale = scale + (commander ? 0.46 : 0.24);
        badgePick.position.copy(badge.position);
        badgePick.scale.set(pickScale, pickScale, 1);
      }
      const badgeMaterial = badge.material as THREE.SpriteMaterial;
      const alwaysVisible =
        square === this.selection ||
        square === this.hoveredSquare ||
        square === checkedKing ||
        (strategicOfficer && color === this.state?.turn);
      badge.visible = alwaysVisible;
      badgeMaterial.opacity =
        square === this.selection
          ? 1
          : square === this.hoveredSquare
            ? 0.92
            : square === checkedKing
              ? 0.9
              : strategicOfficer && color === this.state?.turn
                ? 0.54
                : 0;
      const pieceScale = square === this.selection ? 1.06 : square === this.hoveredSquare ? 1.03 : 1;
      piece.scale.setScalar(pieceScale);
      piece.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) {
          return;
        }
        const material = object.material;
        if (!(material instanceof THREE.MeshStandardMaterial)) {
          return;
        }
        const base = typeof material.userData.baseEmissiveIntensity === "number" ? material.userData.baseEmissiveIntensity : material.emissiveIntensity;
        material.userData.baseEmissiveIntensity = base;
        material.emissiveIntensity =
          base + (square === this.selection ? 0.16 : square === this.hoveredSquare ? 0.08 : 0);
      });
    }
  }

  private resolveHitSquare(object: THREE.Object3D | null): string | null {
    let current: THREE.Object3D | null = object;
    while (current) {
      const square = current.userData.square as string | undefined;
      if (square) {
        return square;
      }
      if (current.userData.pickPlane) {
        return null;
      }
      current = current.parent;
    }
    return null;
  }

  private resolvePieceGroup(object: THREE.Object3D | null): THREE.Group | null {
    let current: THREE.Object3D | null = object;
    while (current) {
      const square = current.userData.square as string | undefined;
      if (square) {
        const piece = this.pieceMeshes.get(square);
        if (piece) {
          return piece;
        }
      }
      current = current.parent;
    }
    return null;
  }

  private pickSquare(event: PointerEvent): string | null {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    if (this.selection) {
      const directSquare = this.pickSquareByRay(event, true);
      if (
        directSquare &&
        (this.legalTargets.has(directSquare) || directSquare === this.selection || this.pieceMeshes.has(directSquare))
      ) {
        return directSquare;
      }
    }
    const commanderPick = this.pickCommanderBadgeByScreenSpace(event, bounds);
    if (commanderPick) {
      return commanderPick;
    }
    const directPiece = this.pickPieceByRay(event, bounds);
    if (directPiece) {
      return directPiece;
    }
    const screenPick = this.pickPieceByScreenSpace(event, bounds);
    if (screenPick) {
      return screenPick;
    }
    const basePick = this.pickPieceBySquareProjection(event, bounds);
    if (basePick) {
      return basePick;
    }
    return this.pickSquareByRay(event, false);
  }

  private pickPieceByRay(event: PointerEvent, bounds: DOMRect): string | null {
    this.pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    this.pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersections = this.raycaster.intersectObjects([...this.pieceMeshes.values()], true);
    let bestSquare: string | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    const selectingPiece = !this.selection;
    const turnColor = this.state?.turn;
    const verticalBias = (event.clientY - bounds.top) / Math.max(bounds.height, 1);

    for (const entry of intersections) {
      const piece = this.resolvePieceGroup(entry.object);
      if (!piece) {
        continue;
      }
      const square = piece.userData.square as string | undefined;
      const kind = piece.userData.kind as string | undefined;
      const color = piece.userData.color as ColorName | undefined;
      if (!square || !kind) {
        continue;
      }
      const badge = piece.userData.badge as THREE.Object3D | undefined;
      const badgePick = piece.userData.badgePick as THREE.Object3D | undefined;
      const focusPick = piece.userData.focusPick as THREE.Object3D | undefined;
      const commanderHome = Boolean(piece.userData.commanderHome);
      let score = entry.distance;
      if (entry.object === badge || entry.object === badgePick) {
        score -= commanderHome ? 1.9 : 1.28;
      }
      if (entry.object === focusPick) {
        score -= commanderHome ? 1.24 : 0.76;
      }
      if (selectingPiece && color && color === turnColor) {
        score -= 0.32;
      }
      if (kind === "pawn") {
        score += 0.78;
      } else {
        score -= 0.42;
      }
      if (commanderHome) {
        score -= 0.84;
        if (verticalBias > 0.62) {
          score -= 0.32;
        }
      }
      if (this.selection && square === this.selection) {
        score -= 0.24;
      }
      if (score >= bestScore) {
        continue;
      }
      bestScore = score;
      bestSquare = square;
    }

    return bestSquare;
  }

  private pickCommanderBadgeByScreenSpace(event: PointerEvent, bounds: DOMRect): string | null {
    let bestSquare: string | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    const threshold = this.cameraMode === "tactical" ? 120 : 132;
    const turnColor = this.state?.turn;

    for (const piece of this.pieceMeshes.values()) {
      const square = piece.userData.square as string | undefined;
      const color = piece.userData.color as ColorName | undefined;
      const commanderHome = Boolean(piece.userData.commanderHome);
      const badge = piece.userData.badge as THREE.Sprite | undefined;
      if (!square || !color || !commanderHome || !badge) {
        continue;
      }
      if (!this.selection && turnColor && color !== turnColor) {
        continue;
      }
      const anchor = badge.getWorldPosition(this.projectScratch);
      anchor.project(this.camera);
      if (anchor.z < -1 || anchor.z > 1) {
        continue;
      }
      const distance = this.screenDistance(event, bounds, anchor);
      if (distance > threshold) {
        continue;
      }
      let score = distance;
      if (square === this.selection) {
        score -= 18;
      }
      if (color === turnColor) {
        score -= 12;
      }
      if (score >= bestScore) {
        continue;
      }
      bestScore = score;
      bestSquare = square;
    }

    return bestSquare;
  }

  private pickSquareByRay(event: PointerEvent, prioritizeBoard: boolean): string | null {
    const bounds = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    this.pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const pickTargets: THREE.Object3D[] = prioritizeBoard
      ? [...this.squareMeshes.values(), this.interactionPlane, ...this.pieceMeshes.values()]
      : [...this.pieceMeshes.values(), ...this.squareMeshes.values(), this.interactionPlane];
    const intersections = this.raycaster.intersectObjects(pickTargets, true);
    if (intersections.length === 0) {
      return null;
    }

    const directHit = intersections.find((entry) => this.resolveHitSquare(entry.object));
    if (directHit) {
      return this.resolveHitSquare(directHit.object);
    }

    const planeHit = intersections.find((entry) => entry.object === this.interactionPlane);
    if (!planeHit) {
      return null;
    }
    const local = this.boardRoot.worldToLocal(planeHit.point.clone());
    const file = Math.floor(local.x + 4);
    const rank = Math.floor(local.z + 4);
    if (file < 0 || file >= BOARD_SIZE || rank < 0 || rank >= BOARD_SIZE) {
      return null;
    }
    return `${FILES[file]}${rank + 1}`;
  }

  private pickPieceByScreenSpace(event: PointerEvent, bounds: DOMRect): string | null {
    let bestSquare: string | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    const selectingPiece = !this.selection;
    const threshold = this.cameraMode === "tactical" ? (selectingPiece ? 152 : 96) : selectingPiece ? 140 : 84;
    const turnColor = this.state?.turn;
    const verticalBias = (event.clientY - bounds.top) / bounds.height;

    for (const piece of this.pieceMeshes.values()) {
      const square = piece.userData.square as string | undefined;
      const kind = piece.userData.kind as string | undefined;
      const color = piece.userData.color as ColorName | undefined;
      if (!square) {
        continue;
      }
      const badge = piece.userData.badge as THREE.Sprite | undefined;
      const badgeAnchor = badge ? badge.getWorldPosition(this.projectScratch) : piece.getWorldPosition(this.projectScratch);
      const bodyAnchor = piece.getWorldPosition(this.projectSecondaryScratch);
      bodyAnchor.y += this.cameraMode === "tactical" ? (kind === "pawn" ? 0.96 : 1.18) : kind === "pawn" ? 0.82 : 1.08;
      badgeAnchor.project(this.camera);
      bodyAnchor.project(this.camera);
      if ((badgeAnchor.z < -1 || badgeAnchor.z > 1) && (bodyAnchor.z < -1 || bodyAnchor.z > 1)) {
        continue;
      }
      const distanceToBadge = this.screenDistance(event, bounds, badgeAnchor);
      const distanceToBody = this.screenDistance(event, bounds, bodyAnchor);
      const distance = Math.min(distanceToBadge, distanceToBody);
      if (distance > threshold) {
        continue;
      }
      let score = distance;
      if (selectingPiece) {
        if (color && turnColor === color) {
          score -= 18;
        } else {
          score += 20;
        }
        const homeRank = color === "white" ? "1" : color === "black" ? "8" : "";
        if (homeRank && square.endsWith(homeRank)) {
          score -= 52;
          if (verticalBias > 0.62) {
            score -= 24;
          }
        }
        if (kind === "pawn") {
          score += this.cameraMode === "tactical" ? 26 : 46;
        } else {
          score -= 30;
        }
        if (kind === "king" || kind === "queen" || kind === "rook" || kind === "bishop" || kind === "knight") {
          score -= 18;
        }
      }
      if (this.selection && square === this.selection) {
        score -= 14;
      }
      if (score >= bestScore) {
        continue;
      }
      bestScore = score;
      bestSquare = square;
    }

    return bestSquare;
  }

  private pickPieceBySquareProjection(event: PointerEvent, bounds: DOMRect): string | null {
    if (!this.state) {
      return null;
    }
    const selectingPiece = !this.selection;
    let bestSquare: string | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    const threshold = this.cameraMode === "tactical" ? (selectingPiece ? 118 : 84) : selectingPiece ? 132 : 94;
    const turnColor = this.state.turn;

    for (const piece of this.pieceMeshes.values()) {
      const square = piece.userData.square as string | undefined;
      const kind = piece.userData.kind as string | undefined;
      const color = piece.userData.color as ColorName | undefined;
      if (!square || !kind || !color) {
        continue;
      }
      const anchor = this.boardRoot.localToWorld(this.squareToVector(square).setY(kind === "pawn" ? 0.16 : 0.22));
      const point = this.projectToScreen(anchor, bounds);
      if (!point) {
        continue;
      }
      const distance = Math.hypot(event.clientX - (bounds.left + point.x), event.clientY - (bounds.top + point.y));
      if (distance > threshold) {
        continue;
      }
      let score = distance;
      if (selectingPiece) {
        if (color === turnColor) {
          score -= 22;
        } else {
          score += 28;
        }
        if (kind !== "pawn") {
          score -= 10;
        } else {
          score += 14;
        }
        if ((piece.userData.commanderHome as boolean | undefined) === true) {
          score -= 18;
        }
      } else if (this.legalTargets.has(square)) {
        score -= 8;
      }
      if (square === this.selection) {
        score -= 10;
      }
      if (score >= bestScore) {
        continue;
      }
      bestScore = score;
      bestSquare = square;
    }

    return bestSquare;
  }

  private screenDistance(event: PointerEvent, bounds: DOMRect, anchor: THREE.Vector3): number {
    const screenX = bounds.left + ((anchor.x + 1) / 2) * bounds.width;
    const screenY = bounds.top + ((1 - anchor.y) / 2) * bounds.height;
    return Math.hypot(event.clientX - screenX, event.clientY - screenY);
  }

  private updateCameraFrame(width: number, height: number): void {
    const aspect = width / height;
    if (this.cameraMode === "tactical") {
      this.camera.fov = aspect < 0.92 ? 38 : aspect < 1.18 ? 35 : aspect < 1.5 ? 33 : 31;
      this.camera.position.set(0, aspect < 0.92 ? 12.8 : aspect < 1.18 ? 12.2 : 11.8, aspect < 0.92 ? 7.3 : aspect < 1.18 ? 6.9 : 6.35);
      this.cameraLookTarget.set(0, 0.58, 0.12);
    } else {
      this.camera.fov = aspect < 0.92 ? 45 : aspect < 1.18 ? 42 : aspect < 1.5 ? 39 : 37;
      this.camera.position.set(0, aspect < 0.92 ? 10.8 : aspect < 1.18 ? 10.2 : 9.7, aspect < 0.92 ? 9.9 : aspect < 1.18 ? 9.3 : 8.7);
      this.cameraLookTarget.set(0, 0.78, -0.08);
    }
    this.camera.position.x += this.cameraPanX;
    this.camera.position.y += this.cameraLift;
    this.camera.position.z += this.cameraDepth;
    this.cameraLookTarget.x += this.cameraPanX * 0.3;
    this.cameraLookTarget.y += this.cameraLift * 0.4;
    this.cameraLookTarget.z -= this.cameraDepth * 0.08;
    this.camera.lookAt(this.cameraLookTarget);
  }

  private spawnParticles(position: THREE.Vector3): void {
    const count = this.particleBudget;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      const stride = index * 3;
      positions[stride] = position.x;
      positions[stride + 1] = position.y + 0.25;
      positions[stride + 2] = position.z;
      velocities[stride] = (Math.random() - 0.5) * 0.02;
      velocities[stride + 1] = Math.random() * 0.03 + 0.01;
      velocities[stride + 2] = (Math.random() - 0.5) * 0.02;
    }
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        color: "#ffd27d",
        size: 0.12,
        transparent: true,
        opacity: 0.85
      })
    );
    this.scene.add(points);
    this.particleBursts.push({ points, velocities, bornAt: performance.now() });
  }

  private resize(): void {
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;
    this.updateCameraFrame(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.refreshScreenUi();
    this.renderFrame();
  }

  private renderFrame(): void {
    if (this.destroyed) {
      return;
    }
    try {
      this.renderer.render(this.scene, this.camera);
    } catch {
      this.requestFallback("3D paused because the renderer hit a browser graphics error.");
    }
  }

  private animate = (): void => {
    if (this.destroyed) {
      return;
    }
    this.animationFrameId = requestAnimationFrame(this.animate);
    const elapsed = this.clock.getElapsedTime();
    const motionScale = this.lowMotion || this.container.clientWidth <= 760 ? 0.14 : 0.36;
    this.boardRoot.rotation.y = this.boardFacing;
    this.boardRoot.position.y = 0.42;
    this.pieceRoot.position.copy(this.boardRoot.position);
    this.overlayRoot.position.copy(this.boardRoot.position);
    this.pieceRoot.rotation.copy(this.boardRoot.rotation);
    this.overlayRoot.rotation.copy(this.boardRoot.rotation);
    this.refreshPieceBadges();
    this.refreshScreenUi();
    this.environmentRoot.rotation.y = Math.sin(elapsed * 0.08) * 0.006 * motionScale;

    for (const [index, ring] of this.portalRings.entries()) {
      ring.rotation.z += (0.00025 + index * 0.00015) * Math.max(motionScale, 0.08);
      ring.scale.setScalar(1 + Math.sin(elapsed * 0.9 + index) * 0.01 * motionScale);
    }

    for (const block of this.floatingBlocks) {
      block.rotation.x += 0.00035 * Math.max(motionScale, 0.08);
      block.rotation.y += 0.0005 * Math.max(motionScale, 0.08);
      block.position.y =
        (block.userData.baseY as number) +
        Math.sin(elapsed * 0.9 + (block.userData.phase as number)) * 0.04 * motionScale;
    }

    for (const column of this.signalColumns) {
      column.position.y =
        (column.userData.baseY as number) +
        Math.sin(elapsed * 1.35 + (column.userData.phase as number)) * 0.028 * motionScale;
      const material = column.material as THREE.MeshStandardMaterial;
      material.emissiveIntensity =
        0.16 +
        Math.abs(Math.sin(elapsed * 1.6 + (column.userData.phase as number))) *
          0.1 *
          Math.max(motionScale, 0.12);
    }

    for (const billboard of this.artBillboards) {
      billboard.position.y =
        (billboard.userData.baseY as number) +
        Math.sin(elapsed * 0.7 + (billboard.userData.phase as number)) * 0.025 * motionScale;
    }

    for (const overlay of this.overlays.values()) {
      const dotBaseScale = (overlay.dot.userData.baseScale as number | undefined) ?? 1;
      const ringBaseScale = (overlay.ring.userData.baseScale as number | undefined) ?? 1;
      const pulse = 1 + Math.sin(elapsed * 4.2 + overlay.dot.position.x * 0.7 + overlay.dot.position.z * 0.5) * 0.08 * motionScale;
      overlay.dot.scale.setScalar(dotBaseScale * pulse);
      overlay.ring.scale.setScalar(ringBaseScale * (1 + (pulse - 1) * 0.65));
    }

    const now = performance.now();
    for (let index = this.moveAnimations.length - 1; index >= 0; index -= 1) {
      const animation = this.moveAnimations[index];
      const progress = Math.min(1, (now - animation.start) / animation.duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      animation.mesh.position.lerpVectors(animation.from, animation.to, eased);
      animation.mesh.position.y += Math.sin(progress * Math.PI) * 0.52;
      if (progress >= 1) {
        animation.mesh.position.copy(animation.to);
        this.moveAnimations.splice(index, 1);
      }
    }

    for (let index = this.particleBursts.length - 1; index >= 0; index -= 1) {
      const burst = this.particleBursts[index];
      const age = now - burst.bornAt;
      const geometry = burst.points.geometry as THREE.BufferGeometry;
      const positions = geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let pointIndex = 0; pointIndex < positions.count; pointIndex += 1) {
        const stride = pointIndex * 3;
        positions.array[stride] += burst.velocities[stride];
        positions.array[stride + 1] += burst.velocities[stride + 1];
        positions.array[stride + 2] += burst.velocities[stride + 2];
        burst.velocities[stride + 1] -= 0.0014;
      }
      positions.needsUpdate = true;
      const material = burst.points.material as THREE.PointsMaterial;
      material.opacity = Math.max(0, 0.85 - age / 680);
      if (age > 680) {
        this.scene.remove(burst.points);
        geometry.dispose();
        material.dispose();
        this.particleBursts.splice(index, 1);
      }
    }

    this.renderFrame();
  };

  private handlePointerMove = (event: PointerEvent): void => {
    this.hoveredSquare = this.pickSquare(event);
    this.refreshPieceBadges();
    this.refreshOverlays();
    this.refreshScreenUi();
  };

  private handlePointerDown = (event: PointerEvent): void => {
    event.preventDefault();
    const square = this.pickSquare(event) ?? this.hoveredSquare;
    if (square && this.onSquarePressed) {
      this.onSquarePressed(square);
    }
  };

  private handlePointerLeave = (): void => {
    this.hoveredSquare = null;
    this.refreshPieceBadges();
    this.refreshOverlays();
    this.refreshScreenUi();
  };

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    this.requestFallback("3D paused because this browser lost the graphics context.");
  };

  private requestFallback(message: string): void {
    if (this.fallbackRequested || this.destroyed) {
      return;
    }
    this.fallbackRequested = true;
    this.container.dispatchEvent(new CustomEvent("zerochess:renderer-fallback", { detail: { message } }));
  }

  private disposeSceneResources(): void {
    for (const texture of this.glyphTextures.values()) {
      texture.dispose();
    }
    this.glyphTextures.clear();
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh & {
        geometry?: THREE.BufferGeometry;
        material?: THREE.Material | THREE.Material[];
      };
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) {
        for (const material of mesh.material) {
          this.disposeMaterial(material);
        }
      } else if (mesh.material) {
        this.disposeMaterial(mesh.material);
      }
    });
  }

  private disposeMaterial(material: THREE.Material): void {
    const typedMaterial = material as THREE.Material & Record<string, unknown>;
    for (const key of ["map", "alphaMap", "aoMap", "bumpMap", "emissiveMap", "metalnessMap", "normalMap", "roughnessMap"]) {
      const texture = typedMaterial[key];
      if (texture instanceof THREE.Texture) {
        texture.dispose();
      }
    }
    material.dispose();
  }
}
