import { FILES, RANKS, squareToAlgebraic } from './engine';
import { Board, BounceEdge, CastlingRights, Color, Piece, PieceType, Square } from './types';

export const INITIAL_BOARD_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

export function boardToFen(board: Board): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let empty = 0;
    let rowStr = '';
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) {
        empty++;
      } else {
        if (empty > 0) {
          rowStr += String(empty);
          empty = 0;
        }
        rowStr += p.color === 'w' ? p.type.toUpperCase() : p.type;
      }
    }
    if (empty > 0) rowStr += String(empty);
    rows.push(rowStr);
  }
  return rows.join('/');
}

export function fenToBoard(fen: string): Board {
  const board: Board = Array.from({ length: 8 }, () => Array<Piece | null>(8).fill(null));
  const ranks = fen.split('/');
  for (let r = 0; r < Math.min(8, ranks.length); r++) {
    let c = 0;
    for (const ch of ranks[r]) {
      if (c >= 8) break;
      const digit = Number(ch);
      if (!Number.isNaN(digit) && digit >= 1 && digit <= 8) {
        c += digit;
      } else {
        const lower = ch.toLowerCase();
        if (lower === 'p' || lower === 'n' || lower === 'b' || lower === 'r' || lower === 'q' || lower === 'k') {
          const color: Color = ch === lower ? 'b' : 'w';
          board[r][c] = { type: lower as PieceType, color };
          c++;
        }
      }
    }
  }
  return board;
}

export function castlingToString(c: CastlingRights): string {
  const s = `${c.wK ? 'K' : ''}${c.wQ ? 'Q' : ''}${c.bK ? 'k' : ''}${c.bQ ? 'q' : ''}`;
  return s || '-';
}

export function stringToCastling(s: string): CastlingRights {
  return {
    wK: s.includes('K'),
    wQ: s.includes('Q'),
    bK: s.includes('k'),
    bQ: s.includes('q'),
  };
}

export function algebraicToSquare(alg: string): Square | null {
  if (!alg || alg.length !== 2) return null;
  const col = FILES.indexOf(alg[0] as (typeof FILES)[number]);
  const row = RANKS.indexOf(alg[1] as (typeof RANKS)[number]);
  if (col === -1 || row === -1) return null;
  return { row, col };
}

export function serializeLastMove(
  move: {
    from: Square;
    to: Square;
    piece: Piece;
    captured?: Piece;
    promotion?: PieceType;
    bounceSquare?: Square;
    bounceEdge?: BounceEdge;
    isKingCapture?: boolean;
  },
  notation: string
) {
  return {
    from: squareToAlgebraic(move.from),
    to: squareToAlgebraic(move.to),
    piece: move.piece.type,
    color: move.piece.color,
    notation: notation.slice(0, 16),
    bounceSquare: move.bounceSquare ? squareToAlgebraic(move.bounceSquare) : '',
    bounceEdge: (move.bounceEdge ?? '') as '' | BounceEdge,
    isKingCapture: Boolean(move.isKingCapture),
    captured: move.captured ? move.captured.type : '',
    promotion: move.promotion ? move.promotion : '',
  };
}
