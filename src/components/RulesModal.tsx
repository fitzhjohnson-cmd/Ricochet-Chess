import React from 'react';
import { X } from 'lucide-react';
import { BounceDiagram } from './BounceDiagram';

interface RulesModalProps {
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Game rules"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-line bg-surface p-6 shadow-2xl animate-settle-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-ink">Rules</h2>
            <p className="mt-1 text-sm text-ink-muted">
              Standard 8×8 chess starting position with one tactical twist.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rules"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-elevated hover:text-ink transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-col sm:flex-row gap-5 items-center sm:items-start">
          <BounceDiagram />
          <div className="space-y-3 text-sm leading-relaxed text-ink-muted">
            <p>
              <strong className="text-ink font-semibold">Bishop edge bounce.</strong>{' '}
              Only Bishops may bounce up to <span className="text-ink">1 time</span> off
              any of the 4 board edges at a 90° angle onto the perpendicular diagonal,
              provided that edge square is empty.
            </p>
            <p>
              <strong className="text-ink font-semibold">Move 1 lockout.</strong>{' '}
              Bounces cannot happen on Move 1 (either side&apos;s first move). Starting
              Move 2, the brass border activates.
            </p>
            <p>
              <strong className="text-ink font-semibold">Queens cannot bounce.</strong>{' '}
              Queens, Rooks, Knights, Pawns, and Kings follow standard movement. Corner
              squares cannot produce an inward bounce.
            </p>
            <p>
              <strong className="text-ink font-semibold">Capture the King.</strong>{' '}
              No check or checkmate restrictions apply. You may move into attack, and
              the first player to capture the enemy King wins immediately.
            </p>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-line space-y-1.5 text-xs text-ink-muted">
          <div className="font-semibold text-ink">Optional Ricochet Presets</div>
          <p>
            <strong className="text-ink">Pinball 2×:</strong> Chain up to 2 empty-edge bounces per move.{' '}
            <strong className="text-ink">Bumpers:</strong> Neutral brass pillars on c4 and f5 deflect bishops 90°.{' '}
            <strong className="text-ink">Wall Cooldown:</strong> Used edges lock for 1 full turn.{' '}
            <strong className="text-ink">Bank-Shot:</strong> Kings can only be captured via a bishop bounce.{' '}
            <strong className="text-ink">Portal Rooks:</strong> Rooks wrap once across clear opposite edges.
          </p>
        </div>

        <div className="mt-5 pt-4 border-t border-line flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rotate-45 border-[1.5px] border-brass bg-[#FAF6EE]/80 inline-block" />
              Bounce move
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-ink-muted/60 inline-block" />
              Direct move
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-brass text-[#14161A] text-xs font-semibold hover:bg-brass-soft transition-colors whitespace-nowrap shrink-0"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
