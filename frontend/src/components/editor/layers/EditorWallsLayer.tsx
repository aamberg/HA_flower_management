import { memo, useMemo } from "react";
import type { Floor, WallOpening } from "../../../api/types";
import { type Point2D, distance2D } from "../../../geometry/pointInPolygon";
import type { EditorTool } from "../EditorToolbar";
import type { EditorSelection } from "../InspectorPanel";
import { WallOpeningSymbol2D } from "../WallOpeningSymbol2D";
import type { EditorLod } from "../editorMath";
import type {
  OpeningDragState,
  OpeningPreviewState,
} from "../editorInteractionTypes";

export interface EditorWallsLayerProps {
  floor: Floor;
  effectiveVertices: Floor["vertices"];
  scale: number;
  lod: EditorLod;
  isCoarsePointer: boolean;
  activeTool: EditorTool;
  selection: EditorSelection;
  draggingOpening: OpeningDragState | null;
  hoverOpeningPreview: OpeningPreviewState | null;
  worldToCanvas: (wx: number, wy: number) => Point2D;
  onSelectWall: (wallId: string) => void;
  onStartOpeningDrag: (wallId: string, opening: WallOpening) => void;
  onStartVertexDrag: (vertexId: string, x: number, y: number) => void;
}

export const EditorWallsLayer = memo(function EditorWallsLayer({
  floor,
  effectiveVertices,
  scale,
  lod,
  isCoarsePointer,
  activeTool,
  selection,
  draggingOpening,
  hoverOpeningPreview,
  worldToCanvas,
  onSelectWall,
  onStartOpeningDrag,
  onStartVertexDrag,
}: EditorWallsLayerProps) {
  const walls = useMemo(() => Object.values(floor.walls), [floor.walls]);
  const vertices = useMemo(
    () => Object.values(effectiveVertices),
    [effectiveVertices],
  );

  return (
    <>
      {/* Walls layer */}
      <g className="fm-walls-layer">
        {walls.map((wall) => {
          const a = effectiveVertices[wall.start_vertex_id];
          const b = effectiveVertices[wall.end_vertex_id];
          if (!a || !b) return null;
          const sa = worldToCanvas(a.x, a.y);
          const sb = worldToCanvas(b.x, b.y);
          const thicknessPx = Math.max(
            4,
            (wall.thickness_m ?? floor.wall_thickness_m) * scale,
          );
          const lenM = distance2D(a, b);
          const midX = (sa.x + sb.x) / 2;
          const midY = (sa.y + sb.y) / 2;
          const isSelected =
            selection?.kind === "wall" && selection.id === wall.id;
          const showDimPill = lenM >= 0.4 && (lod.showDimPills || isSelected);

          return (
            <g
              key={wall.id}
              onPointerDown={(e) => {
                if (activeTool !== "select") return;
                e.stopPropagation();
                onSelectWall(wall.id);
              }}
            >
              {wall.color && (
                <line
                  x1={sa.x}
                  y1={sa.y}
                  x2={sb.x}
                  y2={sb.y}
                  strokeWidth={thicknessPx + 3.5}
                  strokeLinecap="round"
                  className={
                    isSelected ? "fm-wall-casing-selected" : "fm-wall-casing"
                  }
                />
              )}
              <line
                x1={sa.x}
                y1={sa.y}
                x2={sb.x}
                y2={sb.y}
                strokeWidth={thicknessPx}
                strokeLinecap="round"
                className={`fm-wall-line ${wall.color ? "fm-wall-line-custom" : ""} ${isSelected ? "fm-wall-selected" : ""}`}
                style={wall.color ? { stroke: wall.color } : undefined}
              />
              {showDimPill && (
                <g pointerEvents="none">
                  <rect
                    x={midX - 24}
                    y={midY - 9}
                    width={48}
                    height={18}
                    rx={4}
                    className="fm-dim-pill"
                  />
                  <text
                    x={midX}
                    y={midY + 4}
                    textAnchor="middle"
                    className="fm-dim-label"
                  >
                    {lenM.toFixed(2)}m
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </g>

      {/* Wall openings layer (architectural symbols carving into walls) */}
      <g className="fm-openings-layer">
        {walls.map((wall) => {
          if (!wall.openings || wall.openings.length === 0) return null;
          const a = effectiveVertices[wall.start_vertex_id];
          const b = effectiveVertices[wall.end_vertex_id];
          if (!a || !b) return null;
          const sa = worldToCanvas(a.x, a.y);
          const sb = worldToCanvas(b.x, b.y);
          const wallLenM = distance2D(a, b);
          const thicknessPx = Math.max(
            4,
            (wall.thickness_m ?? floor.wall_thickness_m) * scale,
          );
          return wall.openings.map((op) => {
            const isDragging =
              draggingOpening?.wallId === wall.id &&
              draggingOpening.openingId === op.id;
            const effectiveOp = isDragging
              ? { ...op, offset_m: draggingOpening.currentOffset }
              : op;
            const isSelected =
              selection?.kind === "opening" &&
              selection.wallId === wall.id &&
              selection.id === op.id;
            return (
              <WallOpeningSymbol2D
                key={`${wall.id}-${op.id}`}
                ax={sa.x}
                ay={sa.y}
                bx={sb.x}
                by={sb.y}
                wallLenM={wallLenM}
                scale={scale}
                thicknessPx={thicknessPx}
                opening={effectiveOp}
                selected={isSelected}
                onPointerDown={(e) => {
                  if (activeTool !== "select") return;
                  e.stopPropagation();
                  onStartOpeningDrag(wall.id, op);
                }}
              />
            );
          });
        })}

        {activeTool === "opening" &&
          hoverOpeningPreview &&
          (() => {
            const wall = floor.walls[hoverOpeningPreview.wallId];
            const a = wall
              ? effectiveVertices[wall.start_vertex_id]
              : undefined;
            const b = wall ? effectiveVertices[wall.end_vertex_id] : undefined;
            if (!wall || !a || !b) return null;
            const sa = worldToCanvas(a.x, a.y);
            const sb = worldToCanvas(b.x, b.y);
            const wallLenM = distance2D(a, b);
            const thicknessPx = Math.max(
              4,
              (wall.thickness_m ?? floor.wall_thickness_m) * scale,
            );
            return (
              <WallOpeningSymbol2D
                ax={sa.x}
                ay={sa.y}
                bx={sb.x}
                by={sb.y}
                wallLenM={wallLenM}
                scale={scale}
                thicknessPx={thicknessPx}
                opening={hoverOpeningPreview.opening}
                preview
                invalid={!hoverOpeningPreview.valid}
              />
            );
          })()}
      </g>

      {/* Vertices layer (draggable in Select mode) */}
      <g className="fm-vertices-layer">
        {vertices.map((v) => {
          const sv = worldToCanvas(v.x, v.y);
          const startDrag = (e: { stopPropagation: () => void }) => {
            if (activeTool !== "select") return;
            e.stopPropagation();
            onStartVertexDrag(v.id, v.x, v.y);
          };
          return (
            <g key={v.id}>
              {isCoarsePointer && activeTool === "select" && (
                <circle
                  cx={sv.x}
                  cy={sv.y}
                  r={18}
                  className="fm-touch-hit"
                  onPointerDown={startDrag}
                />
              )}
              <circle
                cx={sv.x}
                cy={sv.y}
                r={activeTool === "select" ? 5 : 3.5}
                className="fm-vertex-handle"
                onPointerDown={startDrag}
              />
            </g>
          );
        })}
      </g>
    </>
  );
});
