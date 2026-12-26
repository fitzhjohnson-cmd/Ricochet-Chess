import {
  Board,
  BounceEdge,
  CastlingRights,
  Color,
  GamePosition,
  Move,
  Piece,
  PieceType,
  Square,
} from './types';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

export const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3.5, // Slight premium for bounce capability
  r: 5,
  q: 9,
  k: 0,
};

export const PIECE_NAMES: Record<PieceType, string> = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

export function oppositeColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function inBounds(row: number, col: number): boolean {
  return row >= 0 && row < 8 && col >= 0 && col < 8;
}

export function squareToAlgebraic(sq: Square): string {
  return `${FILES[sq.col]}${RANKS[sq.row]}`;
}

export function sameSquare(a: Square | null | undefined, b: Square | null | undefined): boolean {
  if (!a || !b) return false;
  return a.row === b.row && a.col === b.col;
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function clonePosition(pos: GamePosition): GamePosition {
  return {
    board: cloneBoard(pos.board),
    turn: pos.turn,
    fullMoveNumber: pos.fullMoveNumber,
    castling: { ...pos.castling },
    enPassantTarget: pos.enPassantTarget ? { ...pos.enPassantTarget } : null,
    capturedByWhite: pos.capturedByWhite.map((p) => ({ ...p })),
    capturedByBlack: pos.capturedByBlack.map((p) => ({ ...p })),
    winner: pos.winner,
    winningMove: pos.winningMove ? { ...pos.winningMove } : null,
    isDraw: pos.isDraw,
    lastMove: pos.lastMove ? { ...pos.lastMove } : null,
  };
}

export function createInitialBoard(): Board {
  const backRank: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: Board = Array.from({ length: 8 }, () => Array<Piece | null>(8).fill(null));

  for (let c = 0; c < 8; c++) {
    board[0][c] = { type: backRank[c], color: 'b' };
    board[1][c] = { type: 'p', color: 'b' };
    board[6][c] = { type: 'p', color: 'w' };
    board[7][c] = { type: backRank[c], color: 'w' };
  }
  return board;
}

export function createInitialPosition(): GamePosition {
  return {
    board: createInitialBoard(),
    turn: 'w',
    fullMoveNumber: 1,
    castling: { wK: true, wQ: true, bK: true, bQ: true },
    enPassantTarget: null,
    capturedByWhite: [],
    capturedByBlack: [],
    winner: null,
    winningMove: null,
    isDraw: false,
    lastMove: null,
  };
}

export function areBouncesEnabled(fullMoveNumber: number): boolean {
  // Bounces cannot happen on Move 1 (either White's 1st move or Black's 1st move).
  return fullMoveNumber >= 2;
}

function getEdgeHit(row: number, col: number, dr: number, dc: number): { edge: BounceEdge; bdr: number; bdc: number } | null {
  // Check whether this edge square reflects the diagonal inward by 90 degrees.
  // Corners have no valid perpendicular continuation inside the 8x8 board.
  const hitTop = row === 0 && dr === -1;
  const hitBottom = row === 7 && dr === 1;
  const hitLeft = col === 0 && dc === -1;
  const hitRight = col === 7 && dc === 1;

  // Corner hit: both axes hit walls, so any 90-degree reflection immediately leaves the board.
  if ((hitTop || hitBottom) && (hitLeft || hitRight)) {
    return null;
  }

  if (hitTop) {
    return { edge: 'top', bdr: -dr, bdc: dc };
  }
  if (hitBottom) {
    return { edge: 'bottom', bdr: -dr, bdc: dc };
  }
  if (hitLeft) {
    return { edge: 'left', bdr: dr, bdc: -dc };
  }
  if (hitRight) {
    return { edge: 'right', bdr: dr, bdc: -dc };
  }
  return null;
}

const DIAGONALS: readonly [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const ORTHOGONALS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const KNIGHT_OFFSETS: readonly [number, number][] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

function generateBishopMoves(
  pos: GamePosition,
  from: Square,
  piece: Piece,
  allowBounce: boolean
): Move[] {
  const moves: Move[] = [];
  const { board } = pos;

  for (const [dr, dc] of DIAGONALS) {
    let r = from.row + dr;
    let c = from.col + dc;

    while (inBounds(r, c)) {
      const target = board[r][c];
      if (target) {
        if (target.color !== piece.color) {
          moves.push({
            from,
            to: { row: r, col: c },
            piece,
            captured: target,
            isKingCapture: target.type === 'k',
          });
        }
        // Occupied edge square cannot be bounced off; ray always stops here.
        break;
      }

      // Direct move to empty square (including empty edge square itself).
      moves.push({
        from,
        to: { row: r, col: c },
        piece,
      });

      // Only Bishops bounce, up to 1 time, off an EMPTY edge square at 90 degrees onto perpendicular diagonal.
      if (allowBounce) {
        const edgeHit = getEdgeHit(r, c, dr, dc);
        if (edgeHit) {
          let br = r + edgeHit.bdr;
          let bc = c + edgeHit.bdc;
          const bounceSquare: Square = { row: r, col: c };

          while (inBounds(br, bc)) {
            const bTarget = board[br][bc];
            if (bTarget) {
              if (bTarget.color !== piece.color) {
                moves.push({
                  from,
                  to: { row: br, col: bc },
                  piece,
                  captured: bTarget,
                  bounceSquare,
                  bounceEdge: edgeHit.edge,
                  isKingCapture: bTarget.type === 'k',
                });
              }
              break;
            }
            moves.push({
              from,
              to: { row: br, col: bc },
              piece,
              bounceSquare,
              bounceEdge: edgeHit.edge,
            });
            br += edgeHit.bdr;
            bc += edgeHit.bdc;
          }
          // Stop first leg after reaching the edge.
          break;
        }
      }

      r += dr;
      c += dc;
    }
  }

  return moves;
}

function generateSlidingMoves(
  board: Board,
  from: Square,
  piece: Piece,
  directions: readonly [number, number][]
): Move[] {
  const moves: Move[] = [];
  for (const [dr, dc] of directions) {
    let r = from.row + dr;
    let c = from.col + dc;
    while (inBounds(r, c)) {
      const target = board[r][c];
      if (target) {
        if (target.color !== piece.color) {
          moves.push({
            from,
            to: { row: r, col: c },
            piece,
            captured: target,
            isKingCapture: target.type === 'k',
          });
        }
        break;
      }
      moves.push({ from, to: { row: r, col: c }, piece });
      r += dr;
      c += dc;
    }
  }
  return moves;
}

function generatePawnMoves(pos: GamePosition, from: Square, piece: Piece): Move[] {
  const moves: Move[] = [];
  const { board, enPassantTarget } = pos;
  const dir = piece.color === 'w' ? -1 : 1;
  const startRow = piece.color === 'w' ? 6 : 1;
  const promoRow = piece.color === 'w' ? 0 : 7;

  const oneR = from.row + dir;
  if (inBounds(oneR, from.col) && !board[oneR][from.col]) {
    if (oneR === promoRow) {
      for (const promo of ['q', 'r', 'b', 'n'] as PieceType[]) {
        moves.push({ from, to: { row: oneR, col: from.col }, piece, promotion: promo });
      }
    } else {
      moves.push({ from, to: { row: oneR, col: from.col }, piece });
      const twoR = from.row + dir * 2;
      if (from.row === startRow && !board[twoR][from.col]) {
        moves.push({ from, to: { row: twoR, col: from.col }, piece });
      }
    }
  }

  for (const dc of [-1, 1]) {
    const capC = from.col + dc;
    if (!inBounds(oneR, capC)) continue;
    const target = board[oneR][capC];
    if (target && target.color !== piece.color) {
      if (oneR === promoRow) {
        for (const promo of ['q', 'r', 'b', 'n'] as PieceType[]) {
          moves.push({
            from,
            to: { row: oneR, col: capC },
            piece,
            captured: target,
            promotion: promo,
            isKingCapture: target.type === 'k',
          });
        }
      } else {
        moves.push({
          from,
          to: { row: oneR, col: capC },
          piece,
          captured: target,
          isKingCapture: target.type === 'k',
        });
      }
    } else if (enPassantTarget && enPassantTarget.row === oneR && enPassantTarget.col === capC) {
      const epPawn = board[from.row][capC];
      if (epPawn && epPawn.type === 'p' && epPawn.color !== piece.color) {
        moves.push({
          from,
          to: { row: oneR, col: capC },
          piece,
          captured: epPawn,
          isEnPassant: true,
        });
      }
    }
  }

  return moves;
}

function generateKnightMoves(board: Board, from: Square, piece: Piece): Move[] {
  const moves: Move[] = [];
  for (const [dr, dc] of KNIGHT_OFFSETS) {
    const r = from.row + dr;
    const c = from.col + dc;
    if (!inBounds(r, c)) continue;
    const target = board[r][c];
    if (!target) {
      moves.push({ from, to: { row: r, col: c }, piece });
    } else if (target.color !== piece.color) {
      moves.push({
        from,
        to: { row: r, col: c },
        piece,
        captured: target,
        isKingCapture: target.type === 'k',
      });
    }
  }
  return moves;
}

function generateKingMoves(pos: GamePosition, from: Square, piece: Piece): Move[] {
  const moves: Move[] = [];
  const { board, castling } = pos;

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const r = from.row + dr;
      const c = from.col + dc;
      if (!inBounds(r, c)) continue;
      const target = board[r][c];
      if (!target) {
        moves.push({ from, to: { row: r, col: c }, piece });
      } else if (target.color !== piece.color) {
        moves.push({
          from,
          to: { row: r, col: c },
          piece,
          captured: target,
          isKingCapture: target.type === 'k',
        });
      }
    }
  }

  // No check restrictions apply in this variant, so castling only requires
  // unmoved king & rook and empty squares between them.
  const homeRow = piece.color === 'w' ? 7 : 0;
  if (from.row === homeRow && from.col === 4) {
    const canK = piece.color === 'w' ? castling.wK : castling.bK;
    const canQ = piece.color === 'w' ? castling.wQ : castling.bQ;

    if (
      canK &&
      board[homeRow][7]?.type === 'r' &&
      board[homeRow][7]?.color === piece.color &&
      !board[homeRow][5] &&
      !board[homeRow][6]
    ) {
      moves.push({
        from,
        to: { row: homeRow, col: 6 },
        piece,
        isCastle: 'kingside',
      });
    }
    if (
      canQ &&
      board[homeRow][0]?.type === 'r' &&
      board[homeRow][0]?.color === piece.color &&
      !board[homeRow][1] &&
      !board[homeRow][2] &&
      !board[homeRow][3]
    ) {
      moves.push({
        from,
        to: { row: homeRow, col: 2 },
        piece,
        isCastle: 'queenside',
      });
    }
  }

  return moves;
}

/**
 * Generates all legal moves from a specific square.
 * Note: No check/checkmate restrictions apply. Bishops may bounce once off empty edges starting Move 2.
 */
export function getLegalMovesForSquare(pos: GamePosition, sq: Square): Move[] {
  if (pos.winner || pos.isDraw) return [];
  const piece = pos.board[sq.row][sq.col];
  if (!piece || piece.color !== pos.turn) return [];

  const allowBounce = areBouncesEnabled(pos.fullMoveNumber);

  switch (piece.type) {
    case 'p':
      return generatePawnMoves(pos, sq, piece);
    case 'n':
      return generateKnightMoves(pos.board, sq, piece);
    case 'b':
      return generateBishopMoves(pos, sq, piece, allowBounce);
    case 'r':
      return generateSlidingMoves(pos.board, sq, piece, ORTHOGONALS);
    case 'q':
      // Queens strictly CANNOT bounce.
      return generateSlidingMoves(pos.board, sq, piece, [...ORTHOGONALS, ...DIAGONALS]);
    case 'k':
      return generateKingMoves(pos, sq, piece);
  }
}

export function getAllLegalMoves(pos: GamePosition, forColor?: Color): Move[] {
  if (pos.winner || pos.isDraw) return [];
  const activeColor = forColor ?? pos.turn;
  const scopedPos = forColor && forColor !== pos.turn ? { ...pos, turn: forColor } : pos;
  const all: Move[] = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = pos.board[r][c];
      if (p && p.color === activeColor) {
        all.push(...getLegalMovesForSquare(scopedPos, { row: r, col: c }));
      }
    }
  }
  return all;
}

/**
 * Returns all moves by `attackerColor` that can capture `targetColor`'s King on the next turn.
 * Purely informational (no check restriction exists).
 */
export function getKingThreats(pos: GamePosition, targetColor: Color): Move[] {
  if (pos.winner || pos.isDraw) return [];
  const attackerColor = oppositeColor(targetColor);
  const attackerMoves = getAllLegalMoves(pos, attackerColor);
  return attackerMoves.filter((m) => m.isKingCapture);
}

export function findKing(board: Board, color: Color): Square | null {
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.type === 'k' && p.color === color) {
        return { row: r, col: c };
      }
    }
  }
  return null;
}

export function formatMoveNotation(move: Move): { notation: string; bounceLabel?: string } {
  if (move.isCastle === 'kingside') {
    return { notation: 'O-O' };
  }
  if (move.isCastle === 'queenside') {
    return { notation: 'O-O-O' };
  }

  const dest = squareToAlgebraic(move.to);
  const isCapture = Boolean(move.captured);

  let prefix = '';
  if (move.piece.type === 'p') {
    if (isCapture) {
      prefix = `${FILES[move.from.col]}x`;
    }
  } else {
    prefix = move.piece.type.toUpperCase();
    if (isCapture) {
      prefix += 'x';
    }
  }

  const promo = move.promotion ? `=${move.promotion.toUpperCase()}` : '';
  const kingCap = move.isKingCapture ? '!' : '';
  const bounceLabel = move.bounceSquare ? squareToAlgebraic(move.bounceSquare) : undefined;

  return {
    notation: `${prefix}${dest}${promo}${kingCap}`,
    bounceLabel,
  };
}

export function applyMove(pos: GamePosition, move: Move): GamePosition {
  const nextBoard = cloneBoard(pos.board);
  const nextCastling: CastlingRights = { ...pos.castling };
  const nextCapWhite = pos.capturedByWhite.map((p) => ({ ...p }));
  const nextCapBlack = pos.capturedByBlack.map((p) => ({ ...p }));

  const movingPiece: Piece = { ...move.piece };
  nextBoard[move.from.row][move.from.col] = null;

  let capturedPiece: Piece | null = null;
  if (move.isEnPassant) {
    capturedPiece = nextBoard[move.from.row][move.to.col];
    nextBoard[move.from.row][move.to.col] = null;
  } else {
    capturedPiece = nextBoard[move.to.row][move.to.col];
  }

  if (capturedPiece) {
    if (movingPiece.color === 'w') {
      nextCapWhite.push(capturedPiece);
    } else {
      nextCapBlack.push(capturedPiece);
    }
  }

  // Handle castling rook movement
  if (move.isCastle === 'kingside') {
    const row = move.from.row;
    const rook = nextBoard[row][7];
    nextBoard[row][7] = null;
    nextBoard[row][5] = rook;
  } else if (move.isCastle === 'queenside') {
    const row = move.from.row;
    const rook = nextBoard[row][0];
    nextBoard[row][0] = null;
    nextBoard[row][3] = rook;
  }

  // Place moving/promoted piece
  nextBoard[move.to.row][move.to.col] = move.promotion
    ? { type: move.promotion, color: movingPiece.color }
    : movingPiece;

  // Update castling rights
  if (movingPiece.type === 'k') {
    if (movingPiece.color === 'w') {
      nextCastling.wK = false;
      nextCastling.wQ = false;
    } else {
      nextCastling.bK = false;
      nextCastling.bQ = false;
    }
  }
  if (move.from.row === 7 && move.from.col === 0) nextCastling.wQ = false;
  if (move.from.row === 7 && move.from.col === 7) nextCastling.wK = false;
  if (move.from.row === 0 && move.from.col === 0) nextCastling.bQ = false;
  if (move.from.row === 0 && move.from.col === 7) nextCastling.bK = false;
  if (move.to.row === 7 && move.to.col === 0) nextCastling.wQ = false;
  if (move.to.row === 7 && move.to.col === 7) nextCastling.wK = false;
  if (move.to.row === 0 && move.to.col === 0) nextCastling.bQ = false;
  if (move.to.row === 0 && move.to.col === 7) nextCastling.bK = false;

  // Update en passant target
  let nextEnPassant: Square | null = null;
  if (movingPiece.type === 'p' && Math.abs(move.to.row - move.from.row) === 2) {
    nextEnPassant = {
      row: (move.from.row + move.to.row) / 2,
      col: move.from.col,
    };
  }

  const isKingCapture = capturedPiece?.type === 'k';
  const nextTurn = oppositeColor(pos.turn);
  const nextFullMove = pos.turn === 'b' ? pos.fullMoveNumber + 1 : pos.fullMoveNumber;

  const executedMove: Move = {
    ...move,
    captured: capturedPiece ?? undefined,
    isKingCapture,
  };

  const nextPos: GamePosition = {
    board: nextBoard,
    turn: nextTurn,
    fullMoveNumber: nextFullMove,
    castling: nextCastling,
    enPassantTarget: nextEnPassant,
    capturedByWhite: nextCapWhite,
    capturedByBlack: nextCapBlack,
    winner: isKingCapture ? movingPiece.color : null,
    winningMove: isKingCapture ? executedMove : null,
    isDraw: false,
    lastMove: executedMove,
  };

  if (!isKingCapture && getAllLegalMoves(nextPos).length === 0) {
    nextPos.isDraw = true;
  }

  return nextPos;
}

export function getMaterialAdvantage(pos: GamePosition): number {
  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = pos.board[r][c];
      if (!p) continue;
      score += p.color === 'w' ? PIECE_VALUES[p.type] : -PIECE_VALUES[p.type];
    }
  }
  return score;
}

export function isMoveForPromotion(move: Move): boolean {
  return Boolean(move.promotion);
}
