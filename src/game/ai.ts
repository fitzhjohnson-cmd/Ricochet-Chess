import {
  applyMove,
  getAllLegalMoves,
  oppositeColor,
} from './engine';
import { AIDifficulty, Color, GamePosition, Move, PieceType } from './types';

const BASE_VALUE: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 375, // Extra tactical value because Bishops can bounce off empty edges
  r: 500,
  q: 900,
  k: 20000,
};

// Light positional bonuses from White's perspective (row 0 = rank 8, row 7 = rank 1)
const CENTER_BONUS: number[][] = [
  [0, 0, 5, 5, 5, 5, 0, 0],
  [0, 5, 10, 10, 10, 10, 5, 0],
  [5, 10, 18, 22, 22, 18, 10, 5],
  [5, 12, 22, 28, 28, 22, 12, 5],
  [5, 12, 22, 28, 28, 22, 12, 5],
  [5, 10, 18, 22, 22, 18, 10, 5],
  [0, 5, 10, 10, 10, 10, 5, 0],
  [0, 0, 5, 5, 5, 5, 0, 0],
];

const PAWN_ADVANCE: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [18, 20, 22, 28, 28, 22, 20, 18],
  [8, 10, 14, 24, 24, 14, 10, 8],
  [4, 4, 8, 20, 20, 8, 4, 4],
  [2, -2, -4, 4, 4, -4, -2, 2],
  [4, 6, 6, -12, -12, 6, 6, 4],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const KING_SAFE: number[][] = [
  [-20, -25, -30, -35, -35, -30, -25, -20],
  [-20, -25, -30, -35, -35, -30, -25, -20],
  [-20, -25, -30, -35, -35, -30, -25, -20],
  [-18, -22, -25, -30, -30, -25, -22, -18],
  [-12, -16, -20, -25, -25, -20, -16, -12],
  [-6, -8, -12, -16, -16, -12, -8, -6],
  [10, 10, 2, -4, -4, 2, 10, 10],
  [16, 22, 12, 0, 0, 12, 22, 16],
];

function evaluatePosition(pos: GamePosition, perspective: Color): number {
  if (pos.winner) {
    return pos.winner === perspective ? 1000000 : -1000000;
  }
  if (pos.isDraw) return 0;

  let score = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = pos.board[r][c];
      if (!p) continue;
      const lookupRow = p.color === 'w' ? r : 7 - r;
      let val = BASE_VALUE[p.type];

      if (p.type === 'p') {
        val += PAWN_ADVANCE[lookupRow][c];
      } else if (p.type === 'k') {
        val += KING_SAFE[lookupRow][c];
      } else if (p.type === 'b' || p.type === 'n') {
        val += CENTER_BONUS[lookupRow][c];
      } else if (p.type === 'q') {
        val += Math.round(CENTER_BONUS[lookupRow][c] * 0.45);
      } else if (p.type === 'r') {
        val += lookupRow === 1 ? 14 : 0;
      }

      score += p.color === perspective ? val : -val;
    }
  }

  return score;
}

function orderMoves(moves: Move[]): Move[] {
  return [...moves].sort((a, b) => {
    const scoreMove = (m: Move): number => {
      if (m.isKingCapture) return 100000;
      let s = 0;
      if (m.captured) {
        s += BASE_VALUE[m.captured.type] * 10 - BASE_VALUE[m.piece.type];
      }
      if (m.promotion) {
        s += BASE_VALUE[m.promotion];
      }
      if (m.bounceSquare) {
        s += m.bouncePath && m.bouncePath.length >= 2 ? 32 : 25;
      }
      if (m.portalWrap) {
        s += 22;
      }
      if (m.isCastle) {
        s += 40;
      }
      return s;
    };
    return scoreMove(b) - scoreMove(a);
  });
}

function negamax(
  pos: GamePosition,
  depth: number,
  alpha: number,
  beta: number,
  color: Color
): number {
  if (pos.winner) {
    // Prefer faster king captures, delay own king loss
    return pos.winner === color ? 900000 + depth * 1000 : -900000 - depth * 1000;
  }
  if (pos.isDraw || depth === 0) {
    return evaluatePosition(pos, color);
  }

  const moves = orderMoves(getAllLegalMoves(pos));
  if (moves.length === 0) return 0;

  let best = -Infinity;
  for (const move of moves) {
    // Immediate king capture short-circuit
    if (move.isKingCapture) {
      return 900000 + depth * 1000;
    }
    const nextPos = applyMove(pos, move);
    const val = -negamax(nextPos, depth - 1, -beta, -alpha, oppositeColor(color));
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }

  return best;
}

export function chooseAIMove(pos: GamePosition, difficulty: AIDifficulty): Move | null {
  const moves = orderMoves(getAllLegalMoves(pos));
  if (moves.length === 0) return null;

  // Always immediately capture the enemy King if possible (including bounce captures!).
  const winningCapture = moves.find((m) => m.isKingCapture);
  if (winningCapture) return winningCapture;

  const color = pos.turn;

  if (difficulty === 'casual') {
    // 1-ply tactical lookahead + random among strong candidates so it feels human & fun
    // while still avoiding leaving its King trivially capturable on the next move.
    const scored = moves.map((move) => {
      const nextPos = applyMove(pos, move);
      const replyMoves = getAllLegalMoves(nextPos);
      const hangsKing = replyMoves.some((r) => r.isKingCapture);
      if (hangsKing) {
        return { move, score: -900000 + Math.random() * 10 };
      }
      const immediateEval = evaluatePosition(nextPos, color);
      const jitter = (Math.random() - 0.5) * 90;
      const bounceFlavor = move.bounceSquare ? 20 : 0;
      return { move, score: immediateEval + jitter + bounceFlavor };
    });

    scored.sort((a, b) => b.score - a.score);
    const topPool = scored.slice(0, Math.min(3, scored.length));
    return topPool[Math.floor(Math.random() * topPool.length)].move;
  }

  // Strong difficulty: depth-2 full alpha-beta (with King-hang detection and bounce awareness)
  // On sparse boards (< 18 pieces), search depth 3 for extra sharpness.
  let pieceCount = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (pos.board[r][c]) pieceCount++;
    }
  }
  const searchDepth = pieceCount <= 14 ? 3 : 2;

  let bestScore = -Infinity;
  let bestMoves: Move[] = [];

  for (const move of moves) {
    const nextPos = applyMove(pos, move);
    const val = -negamax(nextPos, searchDepth - 1, -Infinity, -bestScore + 15, oppositeColor(color));
    if (val > bestScore + 15) {
      bestScore = val;
      bestMoves = [move];
    } else if (val >= bestScore - 15) {
      bestMoves.push(move);
      if (val > bestScore) bestScore = val;
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)] ?? moves[0];
}
