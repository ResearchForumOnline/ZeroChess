export type ColorName = "white" | "black";
export type SideChoice = "white" | "black" | "random";
export type GameMode = "zero_solo" | "classic_duel" | "zero_duel";
export type GameVariant = "classic" | "zero_classic" | "zero_shift";
export type DifficultyPreset = "learner" | "casual" | "tricky" | "strong" | "monster";
export type QualityPreset = "lite" | "balanced" | "ultra";
export type ClockMode = "off" | "countdown" | "on_the_clock";
export type GameStatus = "waiting" | "active" | "finished";

export interface PieceView {
  square: string;
  kind: string;
  color: ColorName;
}

export interface MoveOption {
  uci: string;
  san: string;
  from_square: string;
  to_square: string;
  piece: string;
  capture: boolean;
  promotion: string | null;
  note: string | null;
}

export interface MoveRecord extends MoveOption {
  ply: number;
  player: ColorName;
  fen_after: string;
  timestamp: string;
  check: boolean;
  checkmate: boolean;
}

export interface CoachingSummary {
  headline: string;
  summary: string;
  tips: string[];
  warnings: string[];
  safe_moves: MoveOption[];
}

export interface OracleOverlayResponse {
  coaching: CoachingSummary;
  source: string;
  model: string | null;
  cached: boolean;
}

export interface PlayerView {
  name: string;
  seat: ColorName | null;
  connected: boolean;
  is_host: boolean;
}

export interface ClockState {
  preset: string;
  label: string;
  mode: ClockMode;
  initial_ms: number;
  increment_ms: number;
  warning_ms: number;
  white_ms: number;
  black_ms: number;
  running: ColorName | null;
  flagged: ColorName | null;
  server_now: string;
}

export interface GameState {
  game_id: string;
  mode: GameMode;
  variant: GameVariant;
  status: GameStatus;
  fen: string;
  turn: ColorName;
  you_are: ColorName | null;
  room_code: string | null;
  winner: string | null;
  is_chess960: boolean;
  in_check: boolean;
  is_checkmate: boolean;
  is_stalemate: boolean;
  pieces: PieceView[];
  legal_moves: MoveOption[];
  move_history: MoveRecord[];
  attacked_by_white: string[];
  attacked_by_black: string[];
  coaching: CoachingSummary;
  players: PlayerView[];
  last_move: MoveRecord | null;
  replay_ready: boolean;
  clock: ClockState | null;
}

export interface RoomTicket {
  room_code: string;
  game_id: string;
  invite_url: string;
  websocket_url: string;
  host_token: string;
  state: GameState;
}

export interface PublicConfig {
  api_base: string;
  websocket_base: string;
  ai_presets: DifficultyPreset[];
  quality_presets: QualityPreset[];
  modes: GameMode[];
  variants: GameVariant[];




}

export interface ReplayPayload {
  game_id: string;
  mode: GameMode;
  variant: GameVariant;
  pgn: string;
  winner: string | null;
  move_history: MoveRecord[];
  created_at: string;
  finished_at: string | null;
}

export interface AnalyticsEventPayload {
  event: string;
  session_id: string;
  game_id?: string;
  room_code?: string;
  metadata?: Record<string, string | number | boolean | null>;
}

const API_BASE = import.meta.env.VITE_API_BASE ?? "";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    },
    ...init
  });
  if (!response.ok) {
    const fallback = `${response.status} ${response.statusText}`;
    let detail = fallback;
    try {
      const payload = (await response.json()) as { detail?: string };
      detail = payload.detail ?? fallback;
    } catch {
      detail = fallback;
    }
    throw new Error(detail);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export class ApiClient {
  async getPublicConfig(): Promise<PublicConfig> {
    return request<PublicConfig>("/api/config/public");
  }

  async createSoloGame(payload: {
    side: SideChoice;
    difficulty: DifficultyPreset;
    variant: GameVariant;
    clock_preset: string;
  }): Promise<GameState> {
    return request<GameState>("/api/solo/new", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  async getGame(gameId: string): Promise<GameState> {
    return request<GameState>(`/api/games/${gameId}`);
  }

  async playSoloMove(gameId: string, uci: string): Promise<GameState> {
    return request<GameState>(`/api/solo/${gameId}/move`, {
      method: "POST",
      body: JSON.stringify({ uci })
    });
  }

  async requestSoloAssist(gameId: string): Promise<GameState> {
    return request<GameState>(`/api/solo/${gameId}/assist`, {
      method: "POST"
    });
  }

  async createRoom(payload: {
    host_name: string;
    mode: GameMode;
    variant: GameVariant;
    host_side: SideChoice;
    clock_preset: string;
  }): Promise<RoomTicket> {
    return request<RoomTicket>("/api/rooms", {
      method: "POST",
      body: JSON.stringify(payload)
    });
  }

  async getRoom(roomCode: string): Promise<GameState> {
    return request<GameState>(`/api/rooms/${roomCode}`);
  }

  async getReplay(gameId: string): Promise<ReplayPayload> {
    return request<ReplayPayload>(`/api/replays/${gameId}`);
  }

  async getGameOracle(gameId: string): Promise<OracleOverlayResponse> {
    return request<OracleOverlayResponse>(`/api/oracle/games/${gameId}`);
  }

  async getRoomOracle(roomCode: string, perspective: ColorName | null): Promise<OracleOverlayResponse> {
    const query = perspective ? `?perspective=${perspective}` : "";
    return request<OracleOverlayResponse>(`/api/oracle/rooms/${roomCode}${query}`);
  }

  async sendAnalytics(_payload: AnalyticsEventPayload): Promise<void> {}

}
