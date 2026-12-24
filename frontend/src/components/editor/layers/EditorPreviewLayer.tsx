import { memo } from "react";
import { DEFAULT_FLOWER_DIAMETER_M } from "../../../api/status";
import type { Floor } from "../../../api/types";
import { getFurnitureItem } from "../../../furniture/catalog";
import { snapFurnitureToWall } from "../../../geometry/furnitureSnap";
import { computePointAtLengthAndAngle } from "../../../geometry/planarGraph";
import { type Point2D, distance2D } from "../../../geometry/pointInPolygon";
import type { EditorTool, ZoneDrawMode } from "../EditorToolbar";
import { FurnitureSymbol2D } from "../FurnitureSymbol2D";
import type { RectDragState } from "../editorInteractionTypes";
import type { ZoneValidationResult } from "../useFloorplanMutations";

export interface EditorPreviewLayerProps {
  floor: Floor;
  scale: number;
  activeTool: EditorTool;
  zoneDrawMode: ZoneDrawMode;
  selectedCatalogId: string;
  wallAnchor: Point2D | null;
  cursorWorld: Point2D | null;
  typedLength: string;
  roomDrag: RectDragState | null;
  zoneRectDrag: RectDragState | null;
  zonePolyDraft: Point2D[];
  worldToCanvas: (wx: number, wy: number) => Point2D;
  validateZonePoints: (
    points: Point2D[],
    excludeZoneId?: string,
  ) => ZoneValidationResult;
}

export const EditorPreviewLayer = memo(function EditorPreviewLayer({
  floor,
  scale,
  activeTool,
  zoneDrawMode,
  selectedCatalogId,
  wallAnchor,
  cursorWorld,
  typedLength,
  roomDrag,
  zoneRectDrag,
  zonePolyDraft,
  worldToCanvas,
  validateZonePoints,
}: EditorPreviewLayerProps) {
  if (activeTool === "select") {
    return null;
  }

  return (
    <>
      {activeTool === "wall" && wallAnchor && cursorWorld && (
        <g pointerEvents="none">
          {(() => {
            const sa = worldToCanvas(wallAnchor.x, wallAnchor.y);
            const typedVal = Number.parseFloat(typedLength);
            const previewEnd =
              typedLength && Number.isFinite(typedVal) && typedVal > 0
                ? computePointAtLengthAndAngle(
                    wallAnchor,
                    cursorWorld,
                    typedVal,
                  )
                : cursorWorld;
            const sb = worldToCanvas(previewEnd.x, previewEnd.y);
            const lenM = distance2D(wallAnchor, previewEnd);
            return (
              <>
                <line
                  x1={sa.x}
                  y1={sa.y}
                  x2={sb.x}
                  y2={sb.y}
                  className="fm-preview-wall"
                />
                <circle cx={sa.x} cy={sa.y} r={5} className="fm-preview-dot" />
                <circle cx={sb.x} cy={sb.y} r={5} className="fm-preview-dot" />
                <text
                  x={(sa.x + sb.x) / 2}
                  y={(sa.y + sb.y) / 2 - 10}
                  textAnchor="middle"
                  className="fm-preview-label"
                >
                  {lenM.toFixed(2)} m
                </text>
              </>
            );
          })()}
        </g>
      )}

      {activeTool === "room" && roomDrag && (
        <g pointerEvents="none">
          {(() => {
            const x0 = Math.min(roomDrag.start.x, roomDrag.current.x);
            const y0 = Math.min(roomDrag.start.y, roomDrag.current.y);
            const w = Math.abs(roomDrag.current.x - roomDrag.start.x);
            const d = Math.abs(roomDrag.current.y - roomDrag.start.y);
            const topLeft = worldToCanvas(x0, y0);
            return (
              <>
                <rect
                  x={topLeft.x}
                  y={topLeft.y}
                  width={w * scale}
                  height={d * scale}
                  className="fm-preview-room"
                />
                <text
                  x={topLeft.x + (w * scale) / 2}
                  y={topLeft.y + (d * scale) / 2}
                  textAnchor="middle"
                  className="fm-preview-label"
                >
                  {w.toFixed(2)} × {d.toFixed(2)} m
                </text>
              </>
            );
          })()}
        </g>
      )}

      {activeTool === "zone" && zoneDrawMode === "rect" && zoneRectDrag && (
        <g pointerEvents="none">
          {(() => {
            const x0 = Math.min(zoneRectDrag.start.x, zoneRectDrag.current.x);
            const y0 = Math.min(zoneRectDrag.start.y, zoneRectDrag.current.y);
            const w = Math.abs(zoneRectDrag.current.x - zoneRectDrag.start.x);
            const d = Math.abs(zoneRectDrag.current.y - zoneRectDrag.start.y);
            const rectPts: Point2D[] = [
              { x: x0, y: y0 },
              { x: x0 + w, y: y0 },
              { x: x0 + w, y: y0 + d },
              { x: x0, y: y0 + d },
            ];
            const invalid =
              w >= 0.2 && d >= 0.2 && validateZonePoints(rectPts) !== "ok";
            const topLeft = worldToCanvas(x0, y0);
            return (
              <>
                <rect
                  x={topLeft.x}
                  y={topLeft.y}
                  width={w * scale}
                  height={d * scale}
                  className={`fm-preview-zone ${invalid ? "fm-preview-invalid" : ""}`}
                />
                <text
                  x={topLeft.x + (w * scale) / 2}
                  y={topLeft.y + (d * scale) / 2}
                  textAnchor="middle"
                  className="fm-preview-label"
                >
                  {w.toFixed(2)} × {d.toFixed(2)} m
                </text>
              </>
            );
          })()}
        </g>
      )}

      {activeTool === "zone" &&
        zoneDrawMode === "polygon" &&
        zonePolyDraft.length > 0 && (
          <g pointerEvents="none">
            {(() => {
              const previewPts = cursorWorld
                ? [...zonePolyDraft, cursorWorld]
                : zonePolyDraft;
              const invalid =
                previewPts.length >= 3 &&
                validateZonePoints(previewPts) !== "ok";
              const ptsAttr = previewPts
                .map((p) => {
                  const s = worldToCanvas(p.x, p.y);
                  return `${s.x},${s.y}`;
                })
                .join(" ");
              return (
                <>
                  {previewPts.length >= 3 ? (
                    <polygon
                      points={ptsAttr}
                      className={`fm-preview-zone ${invalid ? "fm-preview-invalid" : ""}`}
                    />
                  ) : (
                    <polyline
                      points={ptsAttr}
                      fill="none"
                      className={`fm-preview-zone-line ${invalid ? "fm-preview-invalid" : ""}`}
                    />
                  )}
                  {zonePolyDraft.map((p, i) => {
                    const s = worldToCanvas(p.x, p.y);
                    return (
                      <circle
                        key={`zpd-${i}`}
                        cx={s.x}
                        cy={s.y}
                        r={i === 0 ? 6 : 4.5}
                        className="fm-preview-dot"
                      />
                    );
                  })}
                </>
              );
            })()}
          </g>
        )}

      {activeTool === "furniture" &&
        cursorWorld &&
        (() => {
          const catalog = getFurnitureItem(selectedCatalogId);
          if (!catalog) return null;
          const wallSnap = catalog.defaultCanWallMount
            ? snapFurnitureToWall({
                x: cursorWorld.x,
                y: cursorWorld.y,
                depth_m: catalog.defaultDepthM,
                floor,
              })
            : { snapped: false, x: cursorWorld.x, y: cursorWorld.y };
          const sc = worldToCanvas(wallSnap.x, wallSnap.y);
          const rotDeg = wallSnap.snapped
            ? ((wallSnap.rotation_rad ?? 0) * 180) / Math.PI
            : 0;
          return (
            <g
              pointerEvents="none"
              opacity={0.55}
              transform={`translate(${sc.x}, ${sc.y}) rotate(${rotDeg}) scale(${scale})`}
            >
              <FurnitureSymbol2D
                item={catalog}
                width_m={catalog.defaultWidthM}
                depth_m={catalog.defaultDepthM}
                color={catalog.defaultColor}
              />
            </g>
          );
        })()}

      {activeTool === "flower" && cursorWorld && (
        <g pointerEvents="none">
          {(() => {
            const sc = worldToCanvas(cursorWorld.x, cursorWorld.y);
            return (
              <circle
                cx={sc.x}
                cy={sc.y}
                r={Math.max(10, (DEFAULT_FLOWER_DIAMETER_M / 2) * scale)}
                className="fm-preview-flower"
              />
            );
          })()}
        </g>
      )}
    </>
  );
});
