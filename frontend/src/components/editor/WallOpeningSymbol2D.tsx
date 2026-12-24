import { memo, type PointerEvent as ReactPointerEvent } from "react";
import type { WallOpening } from "../../api/types";

export interface WallOpeningSymbol2DProps {
  /** Wall start endpoint in screen pixels. */
  ax: number;
  ay: number;
  /** Wall end endpoint in screen pixels. */
  bx: number;
  by: number;
  /** Wall length in meters. */
  wallLenM: number;
  /** Screen pixels per meter. */
  scale: number;
  /** Wall thickness in screen pixels. */
  thicknessPx: number;
  opening: WallOpening;
  selected?: boolean;
  preview?: boolean;
  invalid?: boolean;
  onPointerDown?: (e: ReactPointerEvent<SVGGElement>) => void;
}

/**
 * Crisp 2D architectural SVG symbol for windows, interior doors, and single/double
 * terrace doors rendered aligned along a wall segment.
 */
export const WallOpeningSymbol2D = memo(function WallOpeningSymbol2D({
  ax,
  ay,
  bx,
  by,
  wallLenM,
  scale,
  thicknessPx,
  opening,
  selected = false,
  preview = false,
  invalid = false,
  onPointerDown,
}: WallOpeningSymbol2DProps) {
  if (wallLenM <= 1e-4) return null;

  const t = opening.offset_m / wallLenM;
  const cx = ax + (bx - ax) * t;
  const cy = ay + (by - ay) * t;
  const angleDeg = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;

  const wPx = Math.max(8, opening.width_m * scale);
  const halfW = wPx / 2;
  const halfT = Math.max(2, thicknessPx / 2);

  const swingSign = opening.swing_side === "right" ? 1 : -1;
  const hingeEnd = opening.hinge === "end";

  const stateClass = invalid
    ? "fm-opening-invalid"
    : selected
      ? "fm-opening-selected"
      : preview
        ? "fm-opening-preview"
        : "";

  const renderDoorLeaf = (
    hingeX: number,
    dirX: 1 | -1,
    leafLen: number,
    isGlass: boolean,
  ) => {
    const startY = swingSign * halfT;
    const tipY = startY + swingSign * leafLen;
    const endX = hingeX + dirX * leafLen;
    // Sweep flag chosen so the 90-degree arc connects (hingeX, tipY) to (endX, startY)
    const sweepFlag = dirX * swingSign > 0 ? 1 : 0;

    return (
      <g>
        <path
          d={`M ${hingeX} ${tipY} A ${leafLen} ${leafLen} 0 0 ${sweepFlag} ${endX} ${startY}`}
          className="fm-opening-arc"
        />
        <line
          x1={hingeX}
          y1={startY}
          x2={hingeX}
          y2={tipY}
          className={isGlass ? "fm-opening-leaf-glass" : "fm-opening-leaf"}
        />
      </g>
    );
  };

  return (
    <g
      transform={`translate(${cx}, ${cy}) rotate(${angleDeg})`}
      className={`fm-opening ${stateClass}`}
      pointerEvents={preview ? "none" : "auto"}
      onPointerDown={onPointerDown}
    >
      {/* Wall break mask so the opening carves cleanly into the wall */}
      <rect
        x={-halfW}
        y={-halfT - 1.5}
        width={wPx}
        height={thicknessPx + 3}
        className="fm-opening-mask"
      />

      {/* Selection / hover hit box */}
      {!preview && (
        <rect
          x={-halfW - 2}
          y={-halfT - 4}
          width={wPx + 4}
          height={thicknessPx + 8}
          rx={2}
          className="fm-opening-hit"
        />
      )}

      {/* Jamb end caps */}
      <line
        x1={-halfW}
        y1={-halfT}
        x2={-halfW}
        y2={halfT}
        className="fm-opening-jamb"
      />
      <line
        x1={halfW}
        y1={-halfT}
        x2={halfW}
        y2={halfT}
        className="fm-opening-jamb"
      />

      {opening.kind === "window" && (
        <g>
          {/* Outer frame edges */}
          <line
            x1={-halfW}
            y1={-halfT}
            x2={halfW}
            y2={-halfT}
            className="fm-opening-frame"
          />
          <line
            x1={-halfW}
            y1={halfT}
            x2={halfW}
            y2={halfT}
            className="fm-opening-frame"
          />
          {/* Double glass lines */}
          <line
            x1={-halfW}
            y1={-Math.min(2, halfT * 0.45)}
            x2={halfW}
            y2={-Math.min(2, halfT * 0.45)}
            className="fm-opening-glass"
          />
          <line
            x1={-halfW}
            y1={Math.min(2, halfT * 0.45)}
            x2={halfW}
            y2={Math.min(2, halfT * 0.45)}
            className="fm-opening-glass"
          />
          {(opening.hinge !== undefined || opening.swing_side !== undefined) &&
            renderDoorLeaf(
              hingeEnd ? halfW : -halfW,
              hingeEnd ? -1 : 1,
              wPx,
              true,
            )}
        </g>
      )}

      {opening.kind === "door" &&
        renderDoorLeaf(hingeEnd ? halfW : -halfW, hingeEnd ? -1 : 1, wPx, false)}

      {opening.kind === "terrace_single" && (
        <g>
          <line
            x1={-halfW}
            y1={0}
            x2={halfW}
            y2={0}
            className="fm-opening-glass"
          />
          {renderDoorLeaf(
            hingeEnd ? halfW : -halfW,
            hingeEnd ? -1 : 1,
            wPx,
            true,
          )}
        </g>
      )}

      {opening.kind === "terrace_double" && (
        <g>
          <line
            x1={-halfW}
            y1={0}
            x2={halfW}
            y2={0}
            className="fm-opening-glass"
          />
          {renderDoorLeaf(-halfW, 1, halfW, true)}
          {renderDoorLeaf(halfW, -1, halfW, true)}
        </g>
      )}
    </g>
  );
});
