export type Color = 'w' | 'b';

export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export type BounceEdge = 'top' | 'bottom' | 'left' | 'right';

export interface Piece {
  type: PieceType;
  color: Color;
}

export interface Square {
  row: number; // 0 = rank 8, 7 = rank 1
  col: number; // 0 = file a, 7 = file h
}

export type Board = (Piece | null)[][];

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface VariantRules {
  maxBounces: 1 | 2;
  bumperPillars: boolean;
  wallCooldown: boolean;
  bankShotOnly: boolean;
  portalEdges: boolean;
}

export type VariantPresetId =
  | 'classic'
  | 'pinball'
  | 'bumpers'
  | 'cooldown'
  | 'bankshot'
  | 'portals'
  | 'custom';

export type EdgeCooldowns = Partial<Record<BounceEdge, number>>;

export interface BounceStep {
  square: Square;
  edge?: BounceEdge;
  bumperSquare?: Square;
}

export interface Move {
  from: Square;
  to: Square;
  piece: Piece;
  captured?: Piece;
  promotion?: PieceType;
  isEnPassant?: boolean;
  isCastle?: 'kingside' | 'queenside';
  bounceSquare?: Square;
  bounceEdge?: BounceEdge;
  bouncePath?: BounceStep[];
  portalWrap?: {
    exitSquare: Square;
    entrySquare: Square;
    edge: BounceEdge;
  };
  isKingCapture?: boolean;
}

export interface HistoryEntry {
  move: Move;
  notation: string;
  bounceLabel?: string;
  turn: Color;
  fullMoveNumber: number;
  stateBefore: GamePosition;
}

export interface GamePosition {
  board: Board;
  turn: Color;
  fullMoveNumber: number;
  castling: CastlingRights;
  enPassantTarget: Square | null;
  capturedByWhite: Piece[];
  capturedByBlack: Piece[];
  winner: Color | null;
  winningMove: Move | null;
  isDraw: boolean;
  lastMove: Move | null;
  rules: VariantRules;
  cooledEdges: EdgeCooldowns;
}

export type GamePhase = 'TITLE_MENU' | 'PLAYING' | 'GAME_OVER';

export type GameMode = 'pvp' | 'ai';

export type AIDifficulty = 'casual' | 'strong';

export interface GameStats {
  wins: number;
  losses: number;
  draws: number;
  bounceKingCaptures: number;
  fastestWinMoves: number | null;
}

export interface Preferences {
  mode: GameMode;
  difficulty: AIDifficulty;
  playerSide: Color | 'random';
  muted: boolean;
  showAllBounces: boolean;
  variantRules: VariantRules;
}
