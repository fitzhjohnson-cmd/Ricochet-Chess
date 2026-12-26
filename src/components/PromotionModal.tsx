import React from 'react';
import { PIECE_NAMES } from '../game/engine';
import { Color, PieceType } from '../game/types';
import { ChessPiece } from './ChessPieces';

interface PromotionModalProps {
  color: Color;
  onSelect: (piece: PieceType) => void;
  onCancel: () => void;
}

const CHOICES: PieceType[] = ['q', 'r', 'b', 'n'];

export const PromotionModal: React.FC<PromotionModalProps> = ({
  color,
  onSelect,
  onCancel,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Promote pawn"
    >
      <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-6 shadow-2xl animate-settle-in">
        <h2 className="font-display text-xl font-semibold text-ink">
          Promote pawn
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          Promoted bishops gain the edge-bounce rule. Queens cannot bounce.
        </p>

        <div className="mt-5 grid grid-cols-4 gap-3">
          {CHOICES.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => onSelect(type)}
              className="group flex flex-col items-center gap-2 rounded-lg border border-line bg-surface-elevated p-3 hover:border-brass hover:bg-[#2A303B] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brass"
            >
              <span className="w-12 h-12 flex items-center justify-center transition-transform duration-150 group-hover:scale-105">
                <ChessPiece type={type} color={color} />
              </span>
              <span className="text-xs font-medium text-ink">{PIECE_NAMES[type]}</span>
            </button>
          ))}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium text-ink-muted hover:text-ink transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
