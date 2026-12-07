import type { GameState, MoveOption, QualityPreset } from "../api";

export interface BoardRenderer {
  setInteractionCallback(callback: (square: string) => void): void;
  setQuality(quality: QualityPreset): void;
  setGameState(state: GameState): void;
  setSelection(square: string | null, legalMoves: MoveOption[]): void;
  setCursorSquare(square: string | null): void;
  destroy(): void;
}
