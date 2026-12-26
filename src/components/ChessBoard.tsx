import React, { useEffect, useMemo, useState } from 'react';
import {
  FILES,
  RANKS,
  areBouncesEnabled,
  findKing,
  getAllLegalMoves,
  sameSquare,
} from '../game/engine';
import { BounceEdge, GamePosition, Move, Square } from '../game/types';
import { ChessPiece } from './ChessPieces';

interface ChessBoardProps {
  position: GamePosition;
  flipped: boolean;
  interactive: boolean;
  selectedSquare: Square | null;
  legalMovesForSelected: Move[];
  showAllBounces: boolean;
  kingThreatMoves: Move[];
  animationKey: number;
  onSquareClick: (sq: Square) => void;
}

interface ActiveAnim {
  key: number;
  move: Move;
  phase: 'leg1' | 'leg2';
  currentPos: Square;
  durationMs: number;
}

function toDisplay(sq: Square, flipped: boolean): { r: number; c: number } {
  return {
    r: flipped ? 7 - sq.row : sq.row,
    c: flipped ? 7 - sq.col : sq.col,
  };
}

function sqCenter(sq: Square, flipped: boolean): { x: number; y: number } {
  const { r, c } = toDisplay(sq, flipped);
  return { x: c * 100 + 50, y: r * 100 + 50 };
}

function getWallSegment(
  bounceSq: Square,
  edge: BounceEdge,
  flipped: boolean
): { x1: number; y1: number; x2: number; y2: number } {
  const { r, c } = toDisplay(bounceSq, flipped);
  const x = c * 100;
  const y = r * 100;
  // Flip logical edge to visual edge when board is flipped
  let visualEdge = edge;
  if (flipped) {
    if (edge === 'top') visualEdge = 'bottom';
    else if (edge === 'bottom') visualEdge = 'top';
    else if (edge === 'left') visualEdge = 'right';
    else if (edge === 'right') visualEdge = 'left';
  }
  switch (visualEdge) {
    case 'top':
      return { x1: x + 4, y1: y + 2, x2: x + 96, y2: y + 2 };
    case 'bottom':
      return { x1: x + 4, y1: y + 98, x2: x + 96, y2: y + 98 };
    case 'left':
      return { x1: x + 2, y1: y + 4, x2: x + 2, y2: y + 96 };
    case 'right':
      return { x1: x + 98, y1: y + 4, x2: x + 98, y2: y + 96 };
  }
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  position,
  flipped,
  interactive,
  selectedSquare,
  legalMovesForSelected,
  showAllBounces,
  kingThreatMoves,
  animationKey,
  onSquareClick,
}) => {
  const [hoveredSquare, setHoveredSquare] = useState<Square | null>(null);
  const [anim, setAnim] = useState<ActiveAnim | null>(null);
  const [flashSquare, setFlashSquare] = useState<{ sq: Square; key: number } | null>(null);

  const bouncesActive = areBouncesEnabled(position.fullMoveNumber);

  // Trigger smooth piece slide (two-leg animation for Bishop bounces)
  useEffect(() => {
    const move = position.lastMove;
    if (!move || animationKey === 0) {
      setAnim(null);
      return;
    }

    const timers: number[] = [];

    if (move.bounceSquare) {
      const bSq = move.bounceSquare;
      setAnim({
        key: animationKey,
        move,
        phase: 'leg1',
        currentPos: move.from,
        durationMs: 165,
      });

      timers.push(
        window.setTimeout(() => {
          setAnim({
            key: animationKey,
            move,
            phase: 'leg1',
            currentPos: bSq,
            durationMs: 165,
          });
        }, 16)
      );

      timers.push(
        window.setTimeout(() => {
          setFlashSquare({ sq: bSq, key: animationKey });
          setAnim({
            key: animationKey,
            move,
            phase: 'leg2',
            currentPos: move.to,
            durationMs: 185,
          });
        }, 185)
      );

      timers.push(
        window.setTimeout(() => {
          setAnim(null);
        }, 390)
      );

      timers.push(
        window.setTimeout(() => {
          setFlashSquare(null);
        }, 720)
      );
    } else {
      setAnim({
        key: animationKey,
        move,
        phase: 'leg1',
        currentPos: move.from,
        durationMs: 165,
      });

      timers.push(
        window.setTimeout(() => {
          setAnim({
            key: animationKey,
            move,
            phase: 'leg1',
            currentPos: move.to,
            durationMs: 165,
          });
        }, 16)
      );

      timers.push(
        window.setTimeout(() => {
          setAnim(null);
        }, 200)
      );
    }

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, [animationKey, position.lastMove]);

  // All available bishop bounces for the active player (used when "Show Bounces" is enabled)
  const allBounceMoves = useMemo(() => {
    if (!showAllBounces || !bouncesActive || position.winner || position.isDraw) return [];
    return getAllLegalMoves(position).filter((m) => Boolean(m.bounceSquare));
  }, [showAllBounces, bouncesActive, position]);

  // Quick lookup for legal destinations from selected square
  const targetMap = useMemo(() => {
    const map = new Map<string, Move>();
    for (const m of legalMovesForSelected) {
      const k = `${m.to.row}-${m.to.col}`;
      // If multiple promotion moves share the same destination, keep one for indicator rendering
      if (!map.has(k)) {
        map.set(k, m);
      }
    }
    return map;
  }, [legalMovesForSelected]);

  const hoveredBounceMove = useMemo(() => {
    if (!hoveredSquare) return null;
    const m = targetMap.get(`${hoveredSquare.row}-${hoveredSquare.col}`);
    return m?.bounceSquare ? m : null;
  }, [hoveredSquare, targetMap]);

  const selectedBounceMoves = useMemo(() => {
    return legalMovesForSelected.filter((m) => Boolean(m.bounceSquare));
  }, [legalMovesForSelected]);

  const threatenedKingSq = useMemo(() => {
    if (kingThreatMoves.length === 0 || position.winner) return null;
    return findKing(position.board, position.turn);
  }, [kingThreatMoves, position.board, position.turn, position.winner]);

  const lastMove = position.lastMove;
  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  return (
    <div className="relative w-full max-w-[min(78vh,660px)] mx-auto select-none">
      {/* Outer walnut/slate architectural frame with subtle brass bounce bumpers when active */}
      <div
        className={`relative rounded-xl p-2 sm:p-2.5 bg-[#1F242D] shadow-[0_24px_64px_rgba(0,0,0,0.52)] border transition-colors duration-300 ${
          bouncesActive ? 'border-[#D99B38]/40' : 'border-[#2E3542]'
        }`}
      >
        {/* Subtle outer edge bounce-active strips (Move 2+) */}
        {bouncesActive && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-6 right-6 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#D99B38]/85 to-transparent"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-6 right-6 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#D99B38]/85 to-transparent"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 top-6 bottom-6 w-[2px] rounded-full bg-gradient-to-b from-transparent via-[#D99B38]/85 to-transparent"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-6 bottom-6 w-[2px] rounded-full bg-gradient-to-b from-transparent via-[#D99B38]/85 to-transparent"
            />
          </>
        )}

        {/* Inner 8x8 Grid */}
        <div
          className="relative aspect-square w-full grid grid-cols-8 grid-rows-8 rounded-[6px] overflow-hidden ring-1 ring-black/40"
          onMouseLeave={() => setHoveredSquare(null)}
        >
          {rows.map((row, displayRow) =>
            cols.map((col, displayCol) => {
              const sq: Square = { row, col };
              const piece = position.board[row][col];
              const isLight = (row + col) % 2 === 0;
              const isSelected = sameSquare(selectedSquare, sq);
              const isLastFrom = lastMove ? sameSquare(lastMove.from, sq) : false;
              const isLastTo = lastMove ? sameSquare(lastMove.to, sq) : false;
              const isLastBounce = lastMove?.bounceSquare
                ? sameSquare(lastMove.bounceSquare, sq)
                : false;
              const moveTarget = targetMap.get(`${row}-${col}`);
              const isBounceTarget = Boolean(moveTarget?.bounceSquare);
              const isKingTarget = Boolean(moveTarget?.isKingCapture);
              const isThreatenedKing = sameSquare(threatenedKingSq, sq);
              const isHovered = sameSquare(hoveredSquare, sq);

              const hidePieceForAnim =
                anim && sameSquare(anim.move.to, sq) && piece?.color === anim.move.piece.color;

              let bgClass = isLight ? 'bg-sq-light' : 'bg-sq-dark';
              if (isSelected) {
                bgClass = isLight ? 'bg-[#E9CF94]' : 'bg-[#9E8448]';
              } else if (isLastFrom || isLastTo) {
                bgClass = lastMove?.bounceSquare
                  ? isLight
                    ? 'bg-[#E8D5A6]'
                    : 'bg-[#8E7D4B]'
                  : isLight
                  ? 'bg-[#DCD9B4]'
                  : 'bg-[#7A8A68]';
              } else if (isLastBounce) {
                bgClass = isLight ? 'bg-[#EFE0B9]' : 'bg-[#98824B]';
              }

              return (
                <button
                  key={`${row}-${col}`}
                  type="button"
                  onClick={() => onSquareClick(sq)}
                  onMouseEnter={() => setHoveredSquare(sq)}
                  disabled={!interactive && !piece}
                  aria-label={`${FILES[col]}${RANKS[row]}${
                    piece ? ` ${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}` : ''
                  }${isBounceTarget ? ' bounce move' : ''}`}
                  className={`relative w-full h-full flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brass transition-colors duration-100 ${bgClass} ${
                    interactive ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  {/* Subtle warning halo if active player's King is currently capturable (no check rule) */}
                  {isThreatenedKing && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-[3px] rounded-full border-[3px] border-danger/85 bg-danger/20"
                    />
                  )}

                  {/* Edge-hover subtle ring for interactive targets */}
                  {moveTarget && isHovered && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 ${
                        isBounceTarget ? 'bg-brass/25' : 'bg-black/10'
                      }`}
                    />
                  )}

                  {/* Coordinate labels embedded cleanly on outer rank/file */}
                  {displayCol === 0 && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-[4%] left-[6%] font-mono text-[10px] sm:text-[11px] font-semibold leading-none ${
                        isLight ? 'text-[#526059]' : 'text-[#E7E2D4]/85'
                      }`}
                    >
                      {RANKS[row]}
                    </span>
                  )}
                  {displayRow === 7 && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute bottom-[4%] right-[6%] font-mono text-[10px] sm:text-[11px] font-semibold leading-none ${
                        isLight ? 'text-[#526059]' : 'text-[#E7E2D4]/85'
                      }`}
                    >
                      {FILES[col]}
                    </span>
                  )}

                  {/* Piece artwork */}
                  {piece && !hidePieceForAnim && (
                    <span
                      className={`relative z-10 w-[84%] h-[84%] flex items-center justify-center transition-transform duration-150 ${
                        isSelected ? 'scale-[1.06] -translate-y-[1px]' : ''
                      }`}
                    >
                      <ChessPiece type={piece.type} color={piece.color} />
                    </span>
                  )}

                  {/* Legal Move Affordances (distinct shape for Bounce vs Direct) */}
                  {moveTarget && !moveTarget.captured && !isBounceTarget && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute z-20 w-[26%] h-[26%] rounded-full bg-[#1C2128]/35"
                    />
                  )}

                  {moveTarget && moveTarget.captured && !isBounceTarget && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute z-20 inset-[7%] rounded-full border-[3.5px] sm:border-[4px] ${
                        isKingTarget ? 'border-danger' : 'border-[#1C2128]/45'
                      }`}
                    />
                  )}

                  {/* Bounce empty destination: warm brass rotated diamond */}
                  {moveTarget && !moveTarget.captured && isBounceTarget && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute z-20 w-[28%] h-[28%] rotate-45 rounded-[2px] border-[2.5px] border-brass bg-[#FAF6EE]/80 shadow-sm"
                    />
                  )}

                  {/* Bounce capture destination: crisp brass diamond-ring (or vermilion for King capture!) */}
                  {moveTarget && moveTarget.captured && isBounceTarget && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute z-20 inset-[8%] rounded-[4px] border-[3px] rotate-45 ${
                        isKingTarget
                          ? 'border-danger bg-danger/20'
                          : 'border-brass bg-brass/15'
                      }`}
                    />
                  )}
                </button>
              );
            })
          )}

          {/* SVG Ricochet Ray Overlay (coordinates mapped 0..800) */}
          <svg
            viewBox="0 0 800 800"
            className="pointer-events-none absolute inset-0 w-full h-full z-30"
            aria-hidden="true"
          >
            {/* 1. Optional "Show all bishop bounces" preview layer */}
            {showAllBounces &&
              allBounceMoves.map((m, idx) => {
                if (!m.bounceSquare || !m.bounceEdge) return null;
                const a = sqCenter(m.from, flipped);
                const b = sqCenter(m.bounceSquare, flipped);
                const c = sqCenter(m.to, flipped);
                return (
                  <g key={`all-${idx}`} opacity={m.isKingCapture ? 0.92 : 0.42}>
                    <polyline
                      points={`${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y}`}
                      fill="none"
                      stroke={m.isKingCapture ? '#C84B3B' : '#D99B38'}
                      strokeWidth={m.isKingCapture ? 5 : 3}
                      strokeDasharray={m.isKingCapture ? undefined : '10 8'}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <circle
                      cx={b.x}
                      cy={b.y}
                      r={6}
                      fill={m.isKingCapture ? '#C84B3B' : '#D99B38'}
                    />
                  </g>
                );
              })}

            {/* 2. Subtle persistent ray for the last executed bounce move */}
            {lastMove?.bounceSquare && lastMove.bounceEdge && (() => {
              const a = sqCenter(lastMove.from, flipped);
              const b = sqCenter(lastMove.bounceSquare, flipped);
              const c = sqCenter(lastMove.to, flipped);
              const wall = getWallSegment(lastMove.bounceSquare, lastMove.bounceEdge, flipped);
              return (
                <g opacity={0.82}>
                  <line
                    x1={wall.x1}
                    y1={wall.y1}
                    x2={wall.x2}
                    y2={wall.y2}
                    stroke="#D99B38"
                    strokeWidth={7}
                    strokeLinecap="round"
                  />
                  <polyline
                    points={`${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y}`}
                    fill="none"
                    stroke={lastMove.isKingCapture ? '#C84B3B' : '#D99B38'}
                    strokeWidth={5}
                    strokeDasharray="10 7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="animate-ray-draw"
                  />
                  <polygon
                    points={`${b.x},${b.y - 10} ${b.x + 10},${b.y} ${b.x},${b.y + 10} ${b.x - 10},${b.y}`}
                    fill="#FAF6EE"
                    stroke={lastMove.isKingCapture ? '#C84B3B' : '#D99B38'}
                    strokeWidth={4}
                  />
                </g>
              );
            })()}

            {/* 3. Subtle preview paths for ALL bounce squares of the currently selected Bishop */}
            {selectedBounceMoves.length > 0 &&
              !hoveredBounceMove &&
              selectedBounceMoves.map((m, idx) => {
                if (!m.bounceSquare) return null;
                const a = sqCenter(m.from, flipped);
                const b = sqCenter(m.bounceSquare, flipped);
                const c = sqCenter(m.to, flipped);
                return (
                  <g key={`sel-${idx}`} opacity={0.35}>
                    <polyline
                      points={`${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y}`}
                      fill="none"
                      stroke="#D99B38"
                      strokeWidth={3.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })}

            {/* 4. Crisp hovered bounce trajectory ray */}
            {hoveredBounceMove?.bounceSquare &&
              hoveredBounceMove.bounceEdge &&
              (() => {
                const a = sqCenter(hoveredBounceMove.from, flipped);
                const b = sqCenter(hoveredBounceMove.bounceSquare, flipped);
                const c = sqCenter(hoveredBounceMove.to, flipped);
                const wall = getWallSegment(
                  hoveredBounceMove.bounceSquare,
                  hoveredBounceMove.bounceEdge,
                  flipped
                );
                const rayColor = hoveredBounceMove.isKingCapture ? '#C84B3B' : '#D99B38';
                return (
                  <g>
                    <line
                      x1={wall.x1}
                      y1={wall.y1}
                      x2={wall.x2}
                      y2={wall.y2}
                      stroke={rayColor}
                      strokeWidth={10}
                      strokeLinecap="round"
                    />
                    <polyline
                      points={`${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y}`}
                      fill="none"
                      stroke="#14171D"
                      strokeWidth={10}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      opacity={0.35}
                    />
                    <polyline
                      points={`${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y}`}
                      fill="none"
                      stroke={rayColor}
                      strokeWidth={6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <polygon
                      points={`${b.x},${b.y - 12} ${b.x + 12},${b.y} ${b.x},${b.y + 12} ${b.x - 12},${b.y}`}
                      fill="#FAF6EE"
                      stroke={rayColor}
                      strokeWidth={4.5}
                    />
                    <circle cx={c.x} cy={c.y} r={9} fill={rayColor} stroke="#FAF6EE" strokeWidth={3} />
                  </g>
                );
              })()}

            {/* 5. Threat ray when active player's King is attacked by a Bishop bounce */}
            {kingThreatMoves
              .filter((m) => Boolean(m.bounceSquare))
              .slice(0, 1)
              .map((m, idx) => {
                if (!m.bounceSquare) return null;
                const a = sqCenter(m.from, flipped);
                const b = sqCenter(m.bounceSquare, flipped);
                const c = sqCenter(m.to, flipped);
                return (
                  <g key={`threat-${idx}`} opacity={0.7}>
                    <polyline
                      points={`${a.x},${a.y} ${b.x},${b.y} ${c.x},${c.y}`}
                      fill="none"
                      stroke="#C84B3B"
                      strokeWidth={4}
                      strokeDasharray="8 8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })}

            {/* 6. Rebound flash burst on bounce contact */}
            {flashSquare &&
              (() => {
                const pt = sqCenter(flashSquare.sq, flipped);
                return (
                  <circle
                    key={flashSquare.key}
                    cx={pt.x}
                    cy={pt.y}
                    r={28}
                    fill="none"
                    stroke="#FAF6EE"
                    strokeWidth={6}
                    className="animate-edge-flash"
                  />
                );
              })()}
          </svg>

          {/* Animated floating piece for single-leg or two-leg bounce movement */}
          {anim &&
            (() => {
              const disp = toDisplay(anim.currentPos, flipped);
              return (
                <div
                  key={anim.key}
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 left-0 z-40 w-[12.5%] h-[12.5%] flex items-center justify-center"
                  style={{
                    transform: `translate3d(${disp.c * 100}%, ${disp.r * 100}%, 0)`,
                    transitionProperty: 'transform',
                    transitionDuration: `${anim.durationMs}ms`,
                    transitionTimingFunction:
                      anim.phase === 'leg1' && anim.move.bounceSquare
                        ? 'cubic-bezier(0.35, 0, 0.85, 0.65)'
                        : 'cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                >
                  <div className="w-[84%] h-[84%]">
                    <ChessPiece
                      type={anim.move.promotion ?? anim.move.piece.type}
                      color={anim.move.piece.color}
                    />
                  </div>
                </div>
              );
            })()}
        </div>
      </div>
    </div>
  );
};
