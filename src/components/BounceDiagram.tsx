import React from 'react';
import { ChessPiece } from './ChessPieces';

/**
 * Clean 5x5 mini-board diagram showing a Bishop rebounding 90 degrees
 * off an empty edge square onto the perpendicular diagonal.
 */
export const BounceDiagram: React.FC = () => {
  const size = 5;
  const pct = 100 / size;

  // Coordinates in 0..100 SVG space centered on each square
  const center = (r: number, c: number) => ({
    x: c * pct + pct / 2,
    y: r * pct + pct / 2,
  });

  // Bishop at (3, 2) -> empty right-edge square (1, 4) -> captures enemy King at (0, 3)
  const start = center(3, 2);
  const edge = center(1, 4);
  const target = center(0, 3);

  // Unit vectors toward start and toward target from edge center for exact 90-degree corner mark
  const s = 4.6;
  const cornerPath = `M ${edge.x - s},${edge.y + s} L ${edge.x - s * 2},${edge.y} L ${edge.x - s},${edge.y - s}`;

  return (
    <div className="shrink-0 w-[144px] sm:w-[156px] rounded-lg border border-line bg-[#1F242D] p-1.5 shadow-inner">
      <div className="relative aspect-square w-full rounded-[4px] overflow-hidden ring-1 ring-black/40">
        {/* 5x5 Squares */}
        <div className="grid grid-cols-5 grid-rows-5 w-full h-full">
          {Array.from({ length: size }).map((_, r) =>
            Array.from({ length: size }).map((__, c) => {
              const isLight = (r + c) % 2 === 0;
              const isBounceSq = r === 1 && c === 4;
              return (
                <div
                  key={`${r}-${c}`}
                  className={
                    isBounceSq
                      ? isLight
                        ? 'bg-[#EFE0B9]'
                        : 'bg-[#98824B]'
                      : isLight
                      ? 'bg-sq-light'
                      : 'bg-sq-dark'
                  }
                />
              );
            })
          )}
        </div>

        {/* Highlight right edge rebound bumper */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 bottom-0 right-0 w-[3px] bg-brass"
        />

        {/* Crisp 90-degree trajectory SVG (no nested SVGs inside!) */}
        <svg
          viewBox="0 0 100 100"
          className="pointer-events-none absolute inset-0 w-full h-full z-10"
          role="img"
          aria-label="Diagram of a bishop bouncing 90 degrees off an empty right-edge square to capture the enemy king"
        >
          {/* Subtle dark backing for readability across light & dark squares */}
          <polyline
            points={`${start.x},${start.y} ${edge.x},${edge.y} ${target.x},${target.y}`}
            fill="none"
            stroke="#14171D"
            strokeWidth={3.6}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.32}
          />
          <polyline
            points={`${start.x},${start.y} ${edge.x},${edge.y} ${target.x},${target.y}`}
            fill="none"
            stroke="#D99B38"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Exact 90-degree corner bracket */}
          <path
            d={cornerPath}
            fill="none"
            stroke="#FAF6EE"
            strokeWidth={1.15}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.95}
          />

          {/* Empty edge bounce diamond */}
          <polygon
            points={`${edge.x},${edge.y - 3.6} ${edge.x + 3.6},${edge.y} ${edge.x},${edge.y + 3.6} ${edge.x - 3.6},${edge.y}`}
            fill="#FAF6EE"
            stroke="#D99B38"
            strokeWidth={1.5}
          />

          {/* Capture ring around enemy King */}
          <circle
            cx={target.x}
            cy={target.y}
            r={8.4}
            fill="rgba(200, 75, 59, 0.22)"
            stroke="#C84B3B"
            strokeWidth={1.7}
          />
        </svg>

        {/* HTML-positioned pieces so ChessPiece SVGs always size strictly to one square */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-20 flex items-center justify-center"
          style={{
            top: `${3 * pct}%`,
            left: `${2 * pct}%`,
            width: `${pct}%`,
            height: `${pct}%`,
          }}
        >
          <div className="w-[82%] h-[82%]">
            <ChessPiece type="b" color="w" />
          </div>
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute z-20 flex items-center justify-center"
          style={{
            top: `${0 * pct}%`,
            left: `${3 * pct}%`,
            width: `${pct}%`,
            height: `${pct}%`,
          }}
        >
          <div className="w-[82%] h-[82%]">
            <ChessPiece type="k" color="b" />
          </div>
        </div>
      </div>
    </div>
  );
};
