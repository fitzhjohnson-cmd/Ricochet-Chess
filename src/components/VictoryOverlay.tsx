import React from 'react';
import { RotateCcw, Settings2 } from 'lucide-react';
import { squareToAlgebraic } from '../game/engine';
import { GamePosition } from '../game/types';
import { ChessPiece } from './ChessPieces';

interface VictoryOverlayProps {
  position: GamePosition;
  totalPlies: number;
  playerLabel: string;
  onPlayAgain: () => void;
  onOpenSetup: () => void;
  onClose: () => void;
}

export const VictoryOverlay: React.FC<VictoryOverlayProps> = ({
  position,
  totalPlies,
  playerLabel,
  onPlayAgain,
  onOpenSetup,
  onClose,
}) => {
  const winningMove = position.winningMove;
  const wasBounceWin = Boolean(winningMove?.bounceSquare);
  const fullMoves = Math.ceil(totalPlies / 2);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/68 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Game over"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-xl border border-line bg-surface p-6 text-center shadow-2xl animate-settle-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border border-line bg-surface-elevated">
          {position.winner ? (
            <div className="h-11 w-11">
              <ChessPiece
                type={wasBounceWin ? 'b' : 'k'}
                color={position.winner}
              />
            </div>
          ) : (
            <div className="h-10 w-10">
              <ChessPiece type="k" color="w" />
            </div>
          )}
        </div>

        <h2 className="mt-4 font-display text-2xl font-semibold text-ink">
          {position.winner ? `${playerLabel} wins` : 'Draw'}
        </h2>

        <p className="mt-2 text-sm text-ink-muted">
          {position.winner
            ? wasBounceWin && winningMove?.bounceSquare
              ? `Enemy king captured by bishop bounce off ${squareToAlgebraic(winningMove.bounceSquare)}.`
              : 'Enemy king captured.'
            : 'No legal moves remain.'}
        </p>

        <div className="mt-5 flex items-center justify-center gap-3 text-xs text-ink-muted tabular-nums">
          <span>{fullMoves} {fullMoves === 1 ? 'move' : 'moves'}</span>
          <span aria-hidden="true">·</span>
          <span>White took {position.capturedByWhite.length}</span>
          <span aria-hidden="true">·</span>
          <span>Black took {position.capturedByBlack.length}</span>
        </div>

        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onPlayAgain}
            className="inline-flex items-center gap-2 rounded-lg bg-brass px-5 py-2.5 text-sm font-semibold text-[#14161A] hover:bg-brass-soft transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-4 w-4" />
            Play Again
          </button>
          <button
            type="button"
            onClick={onOpenSetup}
            className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface-elevated px-4 py-2.5 text-sm font-medium text-ink hover:bg-[#2A303C] transition-colors whitespace-nowrap shrink-0"
          >
            <Settings2 className="h-4 w-4" />
            Setup
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="mt-4 text-xs text-ink-muted hover:text-ink transition-colors"
        >
          View board
        </button>
      </div>
    </div>
  );
};
