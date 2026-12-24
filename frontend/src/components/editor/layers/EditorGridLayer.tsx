import { memo, type RefObject, useId } from "react";
import type { Point2D } from "../../../geometry/pointInPolygon";
import type { AxisRulerLabels, ViewportSize } from "../editorMath";

export interface EditorGridLayerProps {
  viewport: ViewportSize;
  zoom: number;
  scale: number;
  pan: Point2D;
  axisRulers: AxisRulerLabels;
  minorPatternRef: RefObject<SVGPatternElement | null>;
  majorPatternRef: RefObject<SVGPatternElement | null>;
}

export const EditorGridLayer = memo(function EditorGridLayer({
  viewport,
  zoom,
  scale,
  pan,
  axisRulers,
  minorPatternRef,
  majorPatternRef,
}: EditorGridLayerProps) {
  const uid = useId();
  const minorId = `fm-grid-minor-${uid}`;
  const majorId = `fm-grid-major-${uid}`;

  const minorStepM = zoom >= 0.7 ? 0.2 : 0.5;
  const minorSize = Math.max(4, minorStepM * scale);
  const majorSize = Math.max(8, scale);
  const patternTransform = `translate(${pan.x}, ${pan.y})`;

  return (
    <g className="fm-grid-layer" pointerEvents="none">
      <defs>
        <pattern
          ref={minorPatternRef}
          id={minorId}
          width={minorSize}
          height={minorSize}
          patternUnits="userSpaceOnUse"
          patternTransform={patternTransform}
        >
          <path
            d={`M ${minorSize} 0 L 0 0 0 ${minorSize}`}
            fill="none"
            className="fm-grid-minor"
          />
        </pattern>
        <pattern
          ref={majorPatternRef}
          id={majorId}
          width={majorSize}
          height={majorSize}
          patternUnits="userSpaceOnUse"
          patternTransform={patternTransform}
        >
          <path
            d={`M ${majorSize} 0 L 0 0 0 ${majorSize}`}
            fill="none"
            className="fm-grid-major"
          />
        </pattern>
      </defs>

      <rect
        x={0}
        y={0}
        width={viewport.width}
        height={viewport.height}
        fill={`url(#${minorId})`}
      />
      <rect
        x={0}
        y={0}
        width={viewport.width}
        height={viewport.height}
        fill={`url(#${majorId})`}
      />

      {axisRulers.verticals.map((line) => (
        <text
          key={`vx-${line.x}`}
          x={line.screenX + 4}
          y={14}
          className="fm-grid-label"
        >
          {line.x}m
        </text>
      ))}
      {axisRulers.horizontals.map((line) => (
        <text
          key={`hy-${line.y}`}
          x={6}
          y={line.screenY - 4}
          className="fm-grid-label"
        >
          {line.y}m
        </text>
      ))}
    </g>
  );
});
