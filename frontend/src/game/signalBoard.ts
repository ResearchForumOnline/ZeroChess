import type { ColorName, GameState, MoveOption, PieceView, QualityPreset } from "../api";
import type { BoardRenderer } from "./boardRenderer";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const WHITE_RANKS = [8, 7, 6, 5, 4, 3, 2, 1] as const;
const BLACK_RANKS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

const PIECE_SYMBOLS: Record<ColorName, Record<string, string>> = {
  white: {
    pawn: "♙",
    knight: "♘",
    bishop: "♗",
    rook: "♖",
    queen: "♕",
    king: "♔"
  },
  black: {
    pawn: "♟",
    knight: "♞",
    bishop: "♝",
    rook: "♜",
    queen: "♛",
    king: "♚"
  }
};

export class SignalBoard implements BoardRenderer {
  private readonly container: HTMLElement;
  private readonly root: HTMLDivElement;

  private state: GameState | null = null;
  private selection: string | null = null;
  private cursorSquare: string | null = null;
  private legalTargets = new Set<string>();
  private onSquarePressed?: (square: string) => void;

  constructor(container: HTMLElement) {
    this.container = container;
    this.root = document.createElement("div");
    this.root.className = "signal-board";
    this.container.appendChild(this.root);
    this.renderBoard();
  }

  setInteractionCallback(callback: (square: string) => void): void {
    this.onSquarePressed = callback;
  }

  setQuality(quality: QualityPreset): void {
    this.root.dataset.quality = quality;
  }

  setGameState(state: GameState): void {
    this.state = state;
    this.renderBoard();
  }

  setSelection(square: string | null, legalMoves: MoveOption[]): void {
    this.selection = square;
    this.legalTargets = new Set(legalMoves.map((move) => move.to_square));
    this.renderBoard();
  }

  setCursorSquare(square: string | null): void {
    this.cursorSquare = square;
    this.renderBoard();
  }

  destroy(): void {
    this.root.remove();
  }

  private renderBoard(): void {
    this.root.innerHTML = "";
    const orientation = this.state?.you_are === "black" ? "black" : "white";
    const files = orientation === "white" ? FILES : [...FILES].reverse();
    const ranks = orientation === "white" ? WHITE_RANKS : BLACK_RANKS;
    const enemyAttacks = this.resolveAttacks("enemy");
    const friendlyAttacks = this.resolveAttacks("friendly");
    const lastFrom = this.state?.last_move?.from_square ?? null;
    const lastTo = this.state?.last_move?.to_square ?? null;
    const checkedKing = this.resolveCheckedKingSquare();

    for (const rank of ranks) {
      for (const file of files) {
        const square = `${file}${rank}`;
        const piece = this.state?.pieces.find((entry) => entry.square === square) ?? null;
        const button = document.createElement("button");
        const isLight = (FILES.indexOf(file) + rank) % 2 === 1;
        button.type = "button";
        button.className = "signal-square";
        button.dataset.color = isLight ? "light" : "dark";
        button.dataset.square = square;
        button.dataset.file = file.toUpperCase();
        button.dataset.rank = String(rank);
        button.dataset.piece = piece?.kind ?? "empty";
        button.dataset.occupied = piece?.color ?? "empty";
        button.innerHTML = `
          <span class="signal-surface"></span>
          <span class="signal-target-dot" aria-hidden="true"></span>
          <span class="signal-coordinate">${square.toUpperCase()}</span>
          <span class="signal-piece ${piece ? `is-${piece.color}` : "is-empty"}">
            <span class="signal-piece-glyph">${piece ? this.symbolFor(piece) : ""}</span>
            <span class="signal-piece-kind">${piece ? piece.kind : ""}</span>
          </span>
        `;
        if (square === this.selection) {
          button.classList.add("is-selection");
        }
        if (square === this.selection && piece && this.legalTargets.size === 0) {
          button.classList.add("is-blocked-selection");
        }
        if (square === this.cursorSquare) {
          button.classList.add("is-cursor");
        }
        if (this.legalTargets.has(square)) {
          button.classList.add("is-target");
        }
        if (enemyAttacks.has(square)) {
          button.classList.add("is-danger");
        }
        if (friendlyAttacks.has(square)) {
          button.classList.add("is-guarded");
        }
        if (square === lastFrom) {
          button.classList.add("is-last-from");
        }
        if (square === lastTo) {
          button.classList.add("is-last-to");
        }
        if (square === checkedKing) {
          button.classList.add("is-check");
        }
        button.addEventListener("click", () => {
          this.onSquarePressed?.(square);
        });
        this.root.appendChild(button);
      }
    }
  }

  private resolveAttacks(side: "friendly" | "enemy"): Set<string> {
    if (!this.state || !this.state.you_are) {
      return new Set<string>();
    }
    if (side === "friendly") {
      return new Set(this.state.you_are === "white" ? this.state.attacked_by_white : this.state.attacked_by_black);
    }
    return new Set(this.state.you_are === "white" ? this.state.attacked_by_black : this.state.attacked_by_white);
  }

  private symbolFor(piece: PieceView): string {
    return PIECE_SYMBOLS[piece.color][piece.kind] ?? piece.kind[0]?.toUpperCase() ?? "?";
  }

  private resolveCheckedKingSquare(): string | null {
    if (!this.state?.in_check) {
      return null;
    }
    return (
      this.state.pieces.find((piece) => piece.kind === "king" && piece.color === this.state?.turn)?.square ?? null
    );
  }
}
