import type { GridLines, ViewportSize } from "../editorMath";

export interface EditorGridLayerProps {
  gridLines: GridLines;
  viewport: ViewportSize;
}

export function EditorGridLayer({ gridLines, viewport }: EditorGridLayerProps) {
  return (
    <g className="fm-grid-layer" pointerEvents="none">
      {gridLines.verticals.map((line) => (
        <g key={`v-${line.x}`}>
          <line
            x1={line.screenX}
            y1={0}
            x2={line.screenX}
            y2={viewport.height}
            className={line.major ? "fm-grid-major" : "fm-grid-minor"}
          />
          {line.major && (
            <text x={line.screenX + 4} y={14} className="fm-grid-label">
              {line.x}m
            </text>
          )}
        </g>
      ))}
      {gridLines.horizontals.map((line) => (
        <g key={`h-${line.y}`}>
          <line
            x1={0}
            y1={line.screenY}
            x2={viewport.width}
            y2={line.screenY}
            className={line.major ? "fm-grid-major" : "fm-grid-minor"}
          />
          {line.major && (
            <text x={6} y={line.screenY - 4} className="fm-grid-label">
              {line.y}m
            </text>
          )}
        </g>
      ))}
    </g>
  );
}
