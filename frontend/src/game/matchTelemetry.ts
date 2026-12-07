import type { ColorName, GameState, PlayerView } from "../api";

const PIECE_VALUES: Record<string, number> = {
  pawn: 1,
  knight: 3,
  bishop: 3,
  rook: 5,
  queen: 9,
  king: 0
};

const STARTING_COUNTS: Record<string, number> = {
  pawn: 8,
  knight: 2,
  bishop: 2,
  rook: 2,
  queen: 1,
  king: 1
};

const CAPTURE_ORDER = ["queen", "rook", "bishop", "knight", "pawn"] as const;

const PIECE_TOKENS: Record<string, string> = {
  pawn: "P",
  knight: "N",
  bishop: "B",
  rook: "R",
  queen: "Q",
  king: "K"
};

export interface SideTelemetry {
  seat: ColorName;
  name: string;
  material: number;
  pressure: number;
  captures: string[];
  connected: boolean;
}

export interface MatchTelemetry {
  white: SideTelemetry;
  black: SideTelemetry;
  phaseLabel: string;
  advantageLabel: string;
  situationLabel: string;
  leader: ColorName | null;
  materialDelta: number;
}

export function buildMatchTelemetry(state: GameState): MatchTelemetry {
  const whiteMaterial = sumMaterial(state, "white");
  const blackMaterial = sumMaterial(state, "black");
  const materialDelta = Number((whiteMaterial - blackMaterial).toFixed(1));
  const whitePressure = countPressure(state, "white");
  const blackPressure = countPressure(state, "black");

  return {
    white: {
      seat: "white",
      name: seatName(state.players, "white"),
      material: whiteMaterial,
      pressure: whitePressure,
      captures: captureTokens(state, "white"),
      connected: seatConnected(state.players, "white")
    },
    black: {
      seat: "black",
      name: seatName(state.players, "black"),
      material: blackMaterial,
      pressure: blackPressure,
      captures: captureTokens(state, "black"),
      connected: seatConnected(state.players, "black")
    },
    phaseLabel: phaseLabel(state, whiteMaterial + blackMaterial),
    advantageLabel: advantageLabel(state, materialDelta),
    situationLabel: situationLabel(state, materialDelta),
    leader: leaderFromDelta(state, materialDelta),
    materialDelta
  };
}

export function advantageWidths(delta: number): { white: number; black: number } {
  const strength = Math.min(Math.abs(delta) / 9, 1);
  const width = Number((strength * 50).toFixed(1));
  if (delta > 0.35) {
    return { white: width, black: 0 };
  }
  if (delta < -0.35) {
    return { white: 0, black: width };
  }
  return { white: 0, black: 0 };
}

function sumMaterial(state: GameState, color: ColorName): number {
  return Number(
    state.pieces
      .filter((piece) => piece.color === color)
      .reduce((total, piece) => total + (PIECE_VALUES[piece.kind] ?? 0), 0)
      .toFixed(1)
  );
}

function countPressure(state: GameState, attacker: ColorName): number {
  const attackedSquares = new Set(attacker === "white" ? state.attacked_by_white : state.attacked_by_black);
  const defender = attacker === "white" ? "black" : "white";
  return state.pieces.filter((piece) => piece.color === defender && attackedSquares.has(piece.square)).length;
}

function captureTokens(state: GameState, attacker: ColorName): string[] {
  const defender = attacker === "white" ? "black" : "white";
  const liveCounts: Record<string, number> = {};
  for (const piece of state.pieces) {
    if (piece.color !== defender) {
      continue;
    }
    liveCounts[piece.kind] = (liveCounts[piece.kind] ?? 0) + 1;
  }

  const tokens: string[] = [];
  for (const kind of CAPTURE_ORDER) {
    const missing = Math.max(0, STARTING_COUNTS[kind] - (liveCounts[kind] ?? 0));
    for (let index = 0; index < missing; index += 1) {
      tokens.push(PIECE_TOKENS[kind]);
    }
  }
  return tokens;
}

function seatName(players: PlayerView[], seat: ColorName): string {
  return players.find((player) => player.seat === seat)?.name ?? `${seat[0].toUpperCase()}${seat.slice(1)} seat`;
}

function seatConnected(players: PlayerView[], seat: ColorName): boolean {
  return players.find((player) => player.seat === seat)?.connected ?? false;
}

function phaseLabel(state: GameState, combinedMaterial: number): string {
  if (state.is_checkmate || state.is_stalemate || state.status === "finished") {
    return "Final";
  }
  if (state.status === "waiting") {
    return "Lobby";
  }
  if (state.move_history.length < 10) {
    return "Opening";
  }
  if (combinedMaterial <= 26) {
    return "Endgame";
  }
  if (state.move_history.length >= 28) {
    return "Late Midgame";
  }
  return "Midgame";
}

function advantageLabel(state: GameState, delta: number): string {
  if (state.is_checkmate) {
    return `${(state.winner ?? "draw").toUpperCase()} wins`;
  }
  if (state.is_stalemate) {
    return "Drawn board";
  }
  if (Math.abs(delta) < 0.35) {
    return "Board level";
  }
  const leader = delta > 0 ? "White" : "Black";
  return `${leader} +${Math.abs(delta).toFixed(1)}`;
}

function situationLabel(state: GameState, delta: number): string {
  if (state.status === "waiting") {
    return "Waiting for both seats";
  }
  if (state.is_checkmate) {
    return "Checkmate locked";
  }
  if (state.is_stalemate) {
    return "Stalemate";
  }
  if (state.in_check) {
    return `${capitalize(state.turn)} is in check`;
  }
  if (Math.abs(delta) < 0.35) {
    return "Pressure balanced";
  }
  if (Math.abs(delta) >= 4) {
    return `${delta > 0 ? "White" : "Black"} has a crushing edge`;
  }
  if (Math.abs(delta) >= 2) {
    return `${delta > 0 ? "White" : "Black"} has a solid edge`;
  }
  return `${delta > 0 ? "White" : "Black"} has the initiative`;
}

function leaderFromDelta(state: GameState, delta: number): ColorName | null {
  if (state.is_checkmate) {
    return state.winner === "white" || state.winner === "black" ? state.winner : null;
  }
  if (Math.abs(delta) < 0.35) {
    return null;
  }
  return delta > 0 ? "white" : "black";
}

function capitalize(value: string): string {
  return `${value[0]?.toUpperCase() ?? ""}${value.slice(1)}`;
}
