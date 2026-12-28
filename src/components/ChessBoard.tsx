import React, { useEffect, useMemo, useState } from 'react';
import {
  FILES,
  RANKS,
  areBouncesEnabled,
  findKing,
  getAllLegalMoves,
  sameSquare,
} from '../game/engine';
import { isBumperSquare, isEdgeCooled } from '../game/rules';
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
  legIndex: number;
  currentPos: Square;
  durationMs: number;
  isFinalLeg: boolean;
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

function flipEdge(edge: BounceEdge, flipped: boolean): BounceEdge {
  if (!flipped) return edge;
  switch (edge) {
    case 'top':
      return 'bottom';
    case 'bottom':
      return 'top';
    case 'left':
      return 'right';
    case 'right':
      return 'left';
  }
}

function getWallSegment(
  bounceSq: Square,
  edge: BounceEdge,
  flipped: boolean
): { x1: number; y1: number; x2: number; y2: number } {
  const { r, c } = toDisplay(bounceSq, flipped);
  const x = c * 100;
  const y = r * 100;
  switch (flipEdge(edge, flipped)) {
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

function getBouncePoints(move: Move): Square[] {
  if (move.bouncePath && move.bouncePath.length > 0) {
    return move.bouncePath.map((s) => s.square);
  }
  if (move.bounceSquare) return [move.bounceSquare];
  return [];
}

function polylinePoints(move: Move, flipped: boolean): string {
  const nodes = [move.from, ...getBouncePoints(move), move.to];
  return nodes.map((sq) => {
    const pt = sqCenter(sq, flipped);
    return `${pt.x},${pt.y}`;
  }).join(' ');
}

function getPortalEdgePoints(
  sq: Square,
  edge: BounceEdge,
  flipped: boolean
): { x: number; y: number } {
  const center = sqCenter(sq, flipped);
  switch (flipEdge(edge, flipped)) {
    case 'top':
      return { x: center.x, y: 0 };
    case 'bottom':
      return { x: center.x, y: 800 };
    case 'left':
      return { x: 0, y: center.y };
    case 'right':
      return { x: 800, y: center.y };
  }
}

function oppositeEdge(edge: BounceEdge): BounceEdge {
  switch (edge) {
    case 'top':
      return 'bottom';
    case 'bottom':
      return 'top';
    case 'left':
      return 'right';
    case 'right':
      return 'left';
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
  const [flashSquares, setFlashSquares] = useState<{ squares: Square[]; key: number } | null>(null);

  const bouncesActive = areBouncesEnabled(position.fullMoveNumber);
  const { rules, cooledEdges } = position;

  // Trigger smooth piece slide (multi-leg animation for 1x or 2x bounces)
  useEffect(() => {
    const move = position.lastMove;
    if (!move || animationKey === 0) {
      setAnim(null);
      return;
    }

    const timers: number[] = [];
    const bounces = getBouncePoints(move);

    if (bounces.length > 0) {
      const waypoints = [...bounces, move.to];
      const legDuration = bounces.length >= 2 ? 145 : 165;

      setAnim({
        key: animationKey,
        move,
        legIndex: 0,
        currentPos: move.from,
        durationMs: legDuration,
        isFinalLeg: false,
      });

      let elapsed = 16;
      waypoints.forEach((wp, idx) => {
        const isFinal = idx === waypoints.length - 1;
        const t = elapsed;
        timers.push(
          window.setTimeout(() => {
            if (idx > 0) {
              setFlashSquares({ squares: [waypoints[idx - 1]], key: animationKey + idx * 1000 });
            }
            setAnim({
              key: animationKey,
              move,
              legIndex: idx,
              currentPos: wp,
              durationMs: isFinal ? legDuration + 20 : legDuration,
              isFinalLeg: isFinal,
            });
          }, t)
        );
        elapsed += legDuration + 18;
      });

      timers.push(
        window.setTimeout(() => {
          setAnim(null);
        }, elapsed + 40)
      );

      timers.push(
        window.setTimeout(() => {
          setFlashSquares(null);
        }, elapsed + 360)
      );
    } else {
      setAnim({
        key: animationKey,
        move,
        legIndex: 0,
        currentPos: move.from,
        durationMs: 165,
        isFinalLeg: true,
      });

      timers.push(
        window.setTimeout(() => {
          setAnim({
            key: animationKey,
            move,
            legIndex: 0,
            currentPos: move.to,
            durationMs: 165,
            isFinalLeg: true,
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

  // All available bishop bounces (and portal moves if enabled) for preview overlay
  const allSpecialMoves = useMemo(() => {
    if (!showAllBounces || position.winner || position.isDraw) return [];
    const all = getAllLegalMoves(position);
    return all.filter((m) => (bouncesActive && Boolean(m.bounceSquare)) || Boolean(m.portalWrap));
  }, [showAllBounces, bouncesActive, position]);

  const targetMap = useMemo(() => {
    const map = new Map<string, Move>();
    for (const m of legalMovesForSelected) {
      const k = `${m.to.row}-${m.to.col}`;
      if (!map.has(k)) {
        map.set(k, m);
      }
    }
    return map;
  }, [legalMovesForSelected]);

  const hoveredSpecialMove = useMemo(() => {
    if (!hoveredSquare) return null;
    const m = targetMap.get(`${hoveredSquare.row}-${hoveredSquare.col}`);
    return m && (m.bounceSquare || m.portalWrap) ? m : null;
  }, [hoveredSquare, targetMap]);

  const selectedBounceMoves = useMemo(
    () => legalMovesForSelected.filter((m) => Boolean(m.bounceSquare)),
    [legalMovesForSelected]
  );

  const threatenedKingSq = useMemo(() => {
    if (kingThreatMoves.length === 0 || position.winner) return null;
    return findKing(position.board, position.turn);
  }, [kingThreatMoves, position.board, position.turn, position.winner]);

  const lastMove = position.lastMove;
  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const renderEdgeStrip = (visualSide: BounceEdge) => {
    const logicalSide = flipEdge(visualSide, flipped);
    const cooled = rules.wallCooldown && isEdgeCooled(cooledEdges, logicalSide);
    const portal = rules.portalEdges;

    const colorClass = cooled
      ? 'bg-gradient-to-r from-transparent via-[#4D5666]/55 to-transparent opacity-60'
      : portal && !bouncesActive
      ? 'bg-gradient-to-r from-transparent via-[#66B8B0]/80 to-transparent'
      : 'bg-gradient-to-r from-transparent via-[#D99B38]/85 to-transparent';

    const vertColorClass = cooled
      ? 'bg-gradient-to-b from-transparent via-[#4D5666]/55 to-transparent opacity-60'
      : portal && !bouncesActive
      ? 'bg-gradient-to-b from-transparent via-[#66B8B0]/80 to-transparent'
      : 'bg-gradient-to-b from-transparent via-[#D99B38]/85 to-transparent';

    if (!bouncesActive && !portal) return null;

    switch (visualSide) {
      case 'top':
        return (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-0 left-6 right-6 h-[2.5px] rounded-full transition-opacity ${colorClass}`}
          />
        );
      case 'bottom':
        return (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute bottom-0 left-6 right-6 h-[2.5px] rounded-full transition-opacity ${colorClass}`}
          />
        );
      case 'left':
        return (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute left-0 top-6 bottom-6 w-[2.5px] rounded-full transition-opacity ${vertColorClass}`}
          />
        );
      case 'right':
        return (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute right-0 top-6 bottom-6 w-[2.5px] rounded-full transition-opacity ${vertColorClass}`}
          />
        );
    }
  };

  const lastMoveBounces = lastMove ? getBouncePoints(lastMove) : [];

  return (
    <div className="relative w-full max-w-[min(78vh,660px)] mx-auto select-none">
      {/* Outer architectural slate frame with brass/portal edge rails */}
      <div
        className={`relative rounded-xl p-2 sm:p-2.5 bg-[#1F242D] shadow-[0_24px_64px_rgba(0,0,0,0.52)] border transition-colors duration-300 ${
          bouncesActive ? 'border-[#D99B38]/40' : rules.portalEdges ? 'border-[#66B8B0]/35' : 'border-[#2E3542]'
        }`}
      >
        {renderEdgeStrip('top')}
        {renderEdgeStrip('bottom')}
        {renderEdgeStrip('left')}
        {renderEdgeStrip('right')}

        {/* Inner 8x8 Grid */}
        <div
          className="relative aspect-square w-full grid grid-cols-8 grid-rows-8 rounded-[6px] overflow-hidden ring-1 ring-black/40"
          onMouseLeave={() => setHoveredSquare(null)}
        >
          {rows.map((row, displayRow) =>
            cols.map((col, displayCol) => {
              const sq: Square = { row, col };
              const piece = position.board[row][col];
              const isBumper = isBumperSquare(rules, row, col);
              const isLight = (row + col) % 2 === 0;
              const isSelected = sameSquare(selectedSquare, sq);
              const isLastFrom = lastMove ? sameSquare(lastMove.from, sq) : false;
              const isLastTo = lastMove ? sameSquare(lastMove.to, sq) : false;
              const isLastBounce = lastMoveBounces.some((bsq) => sameSquare(bsq, sq));
              const moveTarget = targetMap.get(`${row}-${col}`);
              const isBounceTarget = Boolean(moveTarget?.bounceSquare);
              const isPortalTarget = Boolean(moveTarget?.portalWrap);
              const isKingTarget = Boolean(moveTarget?.isKingCapture);
              const isThreatenedKing = sameSquare(threatenedKingSq, sq);
              const isHovered = sameSquare(hoveredSquare, sq);
              const isShieldedKing = rules.bankShotOnly && piece?.type === 'k';

              const hidePieceForAnim =
                anim && sameSquare(anim.move.to, sq) && piece?.color === anim.move.piece.color;

              let bgClass = isLight ? 'bg-sq-light' : 'bg-sq-dark';
              if (isBumper) {
                bgClass = 'bg-[#2A2F38]';
              } else if (isSelected) {
                bgClass = isLight ? 'bg-[#E9CF94]' : 'bg-[#9E8448]';
              } else if (isLastFrom || isLastTo) {
                bgClass = lastMove?.bounceSquare
                  ? isLight
                    ? 'bg-[#E8D5A6]'
                    : 'bg-[#8E7D4B]'
                  : lastMove?.portalWrap
                  ? isLight
                    ? 'bg-[#C9DDD9]'
                    : 'bg-[#567C78]'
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
                  disabled={isBumper || (!interactive && !piece)}
                  aria-label={`${FILES[col]}${RANKS[row]}${
                    isBumper
                      ? ' bumper pillar'
                      : piece
                      ? ` ${piece.color === 'w' ? 'White' : 'Black'} ${piece.type}`
                      : ''
                  }${isBounceTarget ? ' bounce move' : isPortalTarget ? ' portal move' : ''}`}
                  className={`relative w-full h-full flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brass transition-colors duration-100 ${bgClass} ${
                    interactive && !isBumper ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  {/* Neutral brass bumper pillar */}
                  {isBumper && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-[12%] rounded-md rotate-45 bg-gradient-to-br from-[#F2C97D] via-[#C88B2B] to-[#7D5214] shadow-[inset_0_2px_4px_rgba(255,255,255,0.45),0_4px_12px_rgba(0,0,0,0.5)] border border-[#FAF6EE]/50 flex items-center justify-center"
                    >
                      <span className="w-[42%] h-[42%] rounded-sm bg-[#242933] border border-[#F2C97D]/60" />
                    </span>
                  )}

                  {/* Subtle Bank-Shot shield halo around Kings */}
                  {isShieldedKing && !isThreatenedKing && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-[5px] rounded-full border-2 border-dashed border-brass/55"
                    />
                  )}

                  {/* Threat halo when King is capturable */}
                  {isThreatenedKing && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-[3px] rounded-full border-[3px] border-danger/85 bg-danger/20"
                    />
                  )}

                  {/* Target hover tint */}
                  {moveTarget && isHovered && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 ${
                        isBounceTarget
                          ? 'bg-brass/25'
                          : isPortalTarget
                          ? 'bg-[#66B8B0]/25'
                          : 'bg-black/10'
                      }`}
                    />
                  )}

                  {/* Coordinates */}
                  {displayCol === 0 && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute top-[4%] left-[6%] font-mono text-[10px] sm:text-[11px] font-semibold leading-none ${
                        isLight && !isBumper ? 'text-[#526059]' : 'text-[#E7E2D4]/85'
                      }`}
                    >
                      {RANKS[row]}
                    </span>
                  )}
                  {displayRow === 7 && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute bottom-[4%] right-[6%] font-mono text-[10px] sm:text-[11px] font-semibold leading-none ${
                        isLight && !isBumper ? 'text-[#526059]' : 'text-[#E7E2D4]/85'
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

                  {/* Direct empty target */}
                  {moveTarget && !moveTarget.captured && !isBounceTarget && !isPortalTarget && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute z-20 w-[26%] h-[26%] rounded-full bg-[#1C2128]/35"
                    />
                  )}

                  {/* Direct capture target */}
                  {moveTarget && moveTarget.captured && !isBounceTarget && !isPortalTarget && (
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
                      className={`pointer-events-none absolute z-20 w-[28%] h-[28%] rotate-45 rounded-[2px] border-[2.5px] border-brass shadow-sm ${
                        moveTarget.bouncePath && moveTarget.bouncePath.length >= 2
                          ? 'bg-brass/80'
                          : 'bg-[#FAF6EE]/80'
                      }`}
                    />
                  )}

                  {/* Bounce capture destination */}
                  {moveTarget && moveTarget.captured && isBounceTarget && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute z-20 inset-[8%] rounded-[4px] border-[3px] rotate-45 ${
                        isKingTarget ? 'border-danger bg-danger/20' : 'border-brass bg-brass/15'
                      }`}
                    />
                  )}

                  {/* Portal Rook destination */}
                  {moveTarget && !moveTarget.captured && isPortalTarget && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute z-20 w-[30%] h-[30%] rounded-full border-[2.5px] border-dashed border-[#66B8B0] bg-[#FAF6EE]/70"
                    />
                  )}
                  {moveTarget && moveTarget.captured && isPortalTarget && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute z-20 inset-[7%] rounded-full border-[3.5px] border-dashed ${
                        isKingTarget ? 'border-danger bg-danger/15' : 'border-[#66B8B0] bg-[#66B8B0]/15'
                      }`}
                    />
                  )}
                </button>
              );
            })
          )}

          {/* SVG Trajectory Overlay */}
          <svg
            viewBox="0 0 800 800"
            className="pointer-events-none absolute inset-0 w-full h-full z-30"
            aria-hidden="true"
          >
            {/* 1. Optional "Show rays" layer */}
            {showAllBounces &&
              allSpecialMoves.map((m, idx) => {
                if (m.portalWrap) {
                  const a = sqCenter(m.from, flipped);
                  const exitPt = getPortalEdgePoints(m.portalWrap.exitSquare, m.portalWrap.edge, flipped);
                  const entryPt = getPortalEdgePoints(
                    m.portalWrap.entrySquare,
                    oppositeEdge(m.portalWrap.edge),
                    flipped
                  );
                  const c = sqCenter(m.to, flipped);
                  return (
                    <g key={`all-p-${idx}`} opacity={0.42}>
                      <line
                        x1={a.x}
                        y1={a.y}
                        x2={exitPt.x}
                        y2={exitPt.y}
                        stroke="#66B8B0"
                        strokeWidth={3}
                        strokeDasharray="6 6"
                      />
                      <line
                        x1={entryPt.x}
                        y1={entryPt.y}
                        x2={c.x}
                        y2={c.y}
                        stroke="#66B8B0"
                        strokeWidth={3}
                        strokeDasharray="6 6"
                      />
                    </g>
                  );
                }
                const pts = getBouncePoints(m);
                if (pts.length === 0) return null;
                return (
                  <g key={`all-b-${idx}`} opacity={m.isKingCapture ? 0.92 : 0.42}>
                    <polyline
                      points={polylinePoints(m, flipped)}
                      fill="none"
                      stroke={m.isKingCapture ? '#C84B3B' : '#D99B38'}
                      strokeWidth={m.isKingCapture ? 5 : 3}
                      strokeDasharray={m.isKingCapture ? undefined : '10 8'}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    {pts.map((bSq, bi) => {
                      const pt = sqCenter(bSq, flipped);
                      return (
                        <circle
                          key={`bp-${bi}`}
                          cx={pt.x}
                          cy={pt.y}
                          r={6}
                          fill={m.isKingCapture ? '#C84B3B' : '#D99B38'}
                        />
                      );
                    })}
                  </g>
                );
              })}

            {/* 2. Last executed bounce move ray */}
            {lastMove && lastMoveBounces.length > 0 && (() => {
              const steps =
                lastMove.bouncePath && lastMove.bouncePath.length > 0
                  ? lastMove.bouncePath
                  : lastMove.bounceSquare
                  ? [{ square: lastMove.bounceSquare, edge: lastMove.bounceEdge }]
                  : [];
              return (
                <g opacity={0.85}>
                  {steps.map((step, si) => {
                    if (!step.edge) return null;
                    const wall = getWallSegment(step.square, step.edge, flipped);
                    return (
                      <line
                        key={`lw-${si}`}
                        x1={wall.x1}
                        y1={wall.y1}
                        x2={wall.x2}
                        y2={wall.y2}
                        stroke="#D99B38"
                        strokeWidth={7}
                        strokeLinecap="round"
                      />
                    );
                  })}
                  <polyline
                    points={polylinePoints(lastMove, flipped)}
                    fill="none"
                    stroke={lastMove.isKingCapture ? '#C84B3B' : '#D99B38'}
                    strokeWidth={5}
                    strokeDasharray="10 7"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="animate-ray-draw"
                  />
                  {lastMoveBounces.map((bSq, bi) => {
                    const b = sqCenter(bSq, flipped);
                    return (
                      <polygon
                        key={`ld-${bi}`}
                        points={`${b.x},${b.y - 10} ${b.x + 10},${b.y} ${b.x},${b.y + 10} ${b.x - 10},${b.y}`}
                        fill="#FAF6EE"
                        stroke={lastMove.isKingCapture ? '#C84B3B' : '#D99B38'}
                        strokeWidth={4}
                      />
                    );
                  })}
                </g>
              );
            })()}

            {/* 2b. Last executed portal rook wrap */}
            {lastMove?.portalWrap && (() => {
              const a = sqCenter(lastMove.from, flipped);
              const exitPt = getPortalEdgePoints(
                lastMove.portalWrap.exitSquare,
                lastMove.portalWrap.edge,
                flipped
              );
              const entryPt = getPortalEdgePoints(
                lastMove.portalWrap.entrySquare,
                oppositeEdge(lastMove.portalWrap.edge),
                flipped
              );
              const c = sqCenter(lastMove.to, flipped);
              return (
                <g opacity={0.85}>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={exitPt.x}
                    y2={exitPt.y}
                    stroke="#66B8B0"
                    strokeWidth={5}
                    strokeDasharray="9 7"
                    strokeLinecap="round"
                  />
                  <line
                    x1={entryPt.x}
                    y1={entryPt.y}
                    x2={c.x}
                    y2={c.y}
                    stroke="#66B8B0"
                    strokeWidth={5}
                    strokeDasharray="9 7"
                    strokeLinecap="round"
                  />
                  <circle cx={exitPt.x} cy={exitPt.y} r={9} fill="#66B8B0" stroke="#FAF6EE" strokeWidth={2.5} />
                  <circle cx={entryPt.x} cy={entryPt.y} r={9} fill="#66B8B0" stroke="#FAF6EE" strokeWidth={2.5} />
                </g>
              );
            })()}

            {/* 3. Subtle preview paths for selected bishop */}
            {selectedBounceMoves.length > 0 &&
              !hoveredSpecialMove &&
              selectedBounceMoves.map((m, idx) => (
                <g key={`sel-${idx}`} opacity={0.34}>
                  <polyline
                    points={polylinePoints(m, flipped)}
                    fill="none"
                    stroke="#D99B38"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              ))}

            {/* 4. Hovered bounce or portal trajectory */}
            {hoveredSpecialMove?.portalWrap && (() => {
              const a = sqCenter(hoveredSpecialMove.from, flipped);
              const exitPt = getPortalEdgePoints(
                hoveredSpecialMove.portalWrap.exitSquare,
                hoveredSpecialMove.portalWrap.edge,
                flipped
              );
              const entryPt = getPortalEdgePoints(
                hoveredSpecialMove.portalWrap.entrySquare,
                oppositeEdge(hoveredSpecialMove.portalWrap.edge),
                flipped
              );
              const c = sqCenter(hoveredSpecialMove.to, flipped);
              const rayColor = hoveredSpecialMove.isKingCapture ? '#C84B3B' : '#66B8B0';
              return (
                <g>
                  <line
                    x1={a.x}
                    y1={a.y}
                    x2={exitPt.x}
                    y2={exitPt.y}
                    stroke={rayColor}
                    strokeWidth={6}
                    strokeLinecap="round"
                  />
                  <line
                    x1={entryPt.x}
                    y1={entryPt.y}
                    x2={c.x}
                    y2={c.y}
                    stroke={rayColor}
                    strokeWidth={6}
                    strokeLinecap="round"
                  />
                  <circle cx={exitPt.x} cy={exitPt.y} r={10} fill="#FAF6EE" stroke={rayColor} strokeWidth={4} />
                  <circle cx={entryPt.x} cy={entryPt.y} r={10} fill="#FAF6EE" stroke={rayColor} strokeWidth={4} />
                  <circle cx={c.x} cy={c.y} r={9} fill={rayColor} stroke="#FAF6EE" strokeWidth={3} />
                </g>
              );
            })()}

            {hoveredSpecialMove && !hoveredSpecialMove.portalWrap && (() => {
              const pts = getBouncePoints(hoveredSpecialMove);
              if (pts.length === 0) return null;
              const steps =
                hoveredSpecialMove.bouncePath && hoveredSpecialMove.bouncePath.length > 0
                  ? hoveredSpecialMove.bouncePath
                  : hoveredSpecialMove.bounceSquare
                  ? [{ square: hoveredSpecialMove.bounceSquare, edge: hoveredSpecialMove.bounceEdge }]
                  : [];
              const c = sqCenter(hoveredSpecialMove.to, flipped);
              const rayColor = hoveredSpecialMove.isKingCapture ? '#C84B3B' : '#D99B38';
              const poly = polylinePoints(hoveredSpecialMove, flipped);
              return (
                <g>
                  {steps.map((step, si) => {
                    if (!step.edge) return null;
                    const wall = getWallSegment(step.square, step.edge, flipped);
                    return (
                      <line
                        key={`hw-${si}`}
                        x1={wall.x1}
                        y1={wall.y1}
                        x2={wall.x2}
                        y2={wall.y2}
                        stroke={rayColor}
                        strokeWidth={10}
                        strokeLinecap="round"
                      />
                    );
                  })}
                  <polyline
                    points={poly}
                    fill="none"
                    stroke="#14171D"
                    strokeWidth={10}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.35}
                  />
                  <polyline
                    points={poly}
                    fill="none"
                    stroke={rayColor}
                    strokeWidth={6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {pts.map((bSq, bi) => {
                    const b = sqCenter(bSq, flipped);
                    return (
                      <polygon
                        key={`hd-${bi}`}
                        points={`${b.x},${b.y - 12} ${b.x + 12},${b.y} ${b.x},${b.y + 12} ${b.x - 12},${b.y}`}
                        fill="#FAF6EE"
                        stroke={rayColor}
                        strokeWidth={4.5}
                      />
                    );
                  })}
                  <circle cx={c.x} cy={c.y} r={9} fill={rayColor} stroke="#FAF6EE" strokeWidth={3} />
                </g>
              );
            })()}

            {/* 5. King threat bounce ray */}
            {kingThreatMoves
              .filter((m) => Boolean(m.bounceSquare))
              .slice(0, 1)
              .map((m, idx) => (
                <g key={`threat-${idx}`} opacity={0.7}>
                  <polyline
                    points={polylinePoints(m, flipped)}
                    fill="none"
                    stroke="#C84B3B"
                    strokeWidth={4}
                    strokeDasharray="8 8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              ))}

            {/* 6. Rebound flash burst */}
            {flashSquares &&
              flashSquares.squares.map((sq, i) => {
                const pt = sqCenter(sq, flipped);
                return (
                  <circle
                    key={`${flashSquares.key}-${i}`}
                    cx={pt.x}
                    cy={pt.y}
                    r={28}
                    fill="none"
                    stroke="#FAF6EE"
                    strokeWidth={6}
                    className="animate-edge-flash"
                  />
                );
              })}
          </svg>

          {/* Animated floating piece */}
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
                      !anim.isFinalLeg && anim.move.bounceSquare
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
