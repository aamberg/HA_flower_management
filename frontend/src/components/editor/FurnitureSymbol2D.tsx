import { memo, useMemo } from "react";
import type { Furniture2DPart, FurnitureCatalogItem } from "../../furniture/types";
import { deriveFurniturePalette } from "../../furniture/materials";

export interface FurnitureSymbol2DProps {
  item: FurnitureCatalogItem;
  width_m: number;
  depth_m: number;
  color?: string;
}

function renderPart(part: Furniture2DPart, index: number) {
  switch (part.kind) {
    case "rect":
      return (
        <rect
          key={index}
          x={part.x}
          y={part.y}
          width={part.width}
          height={part.height}
          rx={part.rx}
          fill={part.fill ?? "none"}
          stroke={part.stroke}
          strokeWidth={part.strokeWidth}
          opacity={part.opacity}
        />
      );
    case "circle":
      return (
        <circle
          key={index}
          cx={part.cx}
          cy={part.cy}
          r={part.r}
          fill={part.fill ?? "none"}
          stroke={part.stroke}
          strokeWidth={part.strokeWidth}
          opacity={part.opacity}
        />
      );
    case "ellipse":
      return (
        <ellipse
          key={index}
          cx={part.cx}
          cy={part.cy}
          rx={part.rx}
          ry={part.ry}
          fill={part.fill ?? "none"}
          stroke={part.stroke}
          strokeWidth={part.strokeWidth}
          opacity={part.opacity}
        />
      );
    case "line":
      return (
        <line
          key={index}
          x1={part.x1}
          y1={part.y1}
          x2={part.x2}
          y2={part.y2}
          stroke={part.stroke ?? "#333333"}
          strokeWidth={part.strokeWidth}
          opacity={part.opacity}
        />
      );
  }
}

/**
 * Renders a catalog item's 2D top-down architectural parts in local meter space
 * centered at `(0, 0)`. Callers wrap this in an SVG `<g transform="...">` scaled
 * by pixels-per-meter and rotated by `rotation_rad`.
 */
export const FurnitureSymbol2D = memo(function FurnitureSymbol2D({
  item,
  width_m,
  depth_m,
  color,
}: FurnitureSymbol2DProps) {
  const renderedParts = useMemo(() => {
    const palette = deriveFurniturePalette(color, item.defaultColor);
    const parts = item.render2D({
      width_m,
      depth_m,
      primaryColor: palette.primary,
      accentColor: palette.accent,
      highlightColor: palette.highlight,
      strokeColor: palette.stroke,
    });
    return parts.map(renderPart);
  }, [item, width_m, depth_m, color]);

  return <g className="fm-furniture-symbol">{renderedParts}</g>;
});
