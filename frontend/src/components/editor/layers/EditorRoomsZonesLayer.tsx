import type { Floor, Zone } from "../../../api/types";
import { roundMeters } from "../../../geometry/planarGraph";
import {
  type Point2D,
  getRoomPolygon,
  polygonArea,
  polygonCentroid,
} from "../../../geometry/pointInPolygon";
import type { EditorTool } from "../EditorToolbar";
import type { EditorSelection } from "../InspectorPanel";
import type {
  ZoneBodyDragState,
  ZoneVertexDragState,
} from "../editorInteractionTypes";
import type { ZoneValidationResult } from "../useFloorplanMutations";

export interface EditorRoomsZonesLayerProps {
  floor: Floor;
  effectiveVertices: Floor["vertices"];
  activeTool: EditorTool;
  selection: EditorSelection;
  draggingZoneVertex: ZoneVertexDragState | null;
  draggingZoneBody: ZoneBodyDragState | null;
  worldToScreen: (wx: number, wy: number) => Point2D;
  validateZonePoints: (
    points: Point2D[],
    excludeZoneId?: string,
  ) => ZoneValidationResult;
  onSelectRoom: (roomId: string) => void;
  onStartZoneBodyDrag: (zone: Zone, clientX: number, clientY: number) => void;
  onStartZoneVertexDrag: (zone: Zone, index: number) => void;
  onUpdateZone: (updated: Zone) => boolean;
}

export function EditorRoomsZonesLayer({
  floor,
  effectiveVertices,
  activeTool,
  selection,
  draggingZoneVertex,
  draggingZoneBody,
  worldToScreen,
  validateZonePoints,
  onSelectRoom,
  onStartZoneBodyDrag,
  onStartZoneVertexDrag,
  onUpdateZone,
}: EditorRoomsZonesLayerProps) {
  return (
    <>
      {/* Rooms layer */}
      <g className="fm-rooms-layer">
        {Object.values(floor.rooms).map((room) => {
          const poly = getRoomPolygon(room, effectiveVertices);
          if (poly.length < 3) return null;
          const pointsAttr = poly
            .map((p) => {
              const s = worldToScreen(p.x, p.y);
              return `${s.x},${s.y}`;
            })
            .join(" ");
          const center = polygonCentroid(poly);
          const centerScreen = worldToScreen(center.x, center.y);
          const area = polygonArea(poly);
          const isSelected =
            selection?.kind === "room" && selection.id === room.id;

          return (
            <g
              key={room.id}
              onPointerDown={(e) => {
                if (activeTool !== "select") return;
                e.stopPropagation();
                onSelectRoom(room.id);
              }}
            >
              <polygon
                points={pointsAttr}
                className={`fm-room-poly ${room.floor_color ? "fm-room-custom" : ""} ${isSelected ? "fm-room-selected" : ""}`}
                style={
                  room.floor_color ? { fill: room.floor_color } : undefined
                }
              />
              <text
                x={centerScreen.x}
                y={centerScreen.y - 4}
                textAnchor="middle"
                className="fm-room-label"
                pointerEvents="none"
              >
                {room.name}
              </text>
              <text
                x={centerScreen.x}
                y={centerScreen.y + 12}
                textAnchor="middle"
                className="fm-room-area-label"
                pointerEvents="none"
              >
                {area.toFixed(1)} m²
              </text>
            </g>
          );
        })}
      </g>

      {/* Zones layer */}
      <g className="fm-zones-layer">
        {Object.values(floor.zones ?? {}).map((zone) => {
          const points =
            draggingZoneVertex?.zoneId === zone.id
              ? draggingZoneVertex.points
              : draggingZoneBody?.zoneId === zone.id
                ? draggingZoneBody.points
                : zone.points;
          if (points.length < 3) return null;
          const isSelected =
            selection?.kind === "zone" && selection.id === zone.id;
          const isDraggingThis =
            draggingZoneVertex?.zoneId === zone.id ||
            draggingZoneBody?.zoneId === zone.id;
          const isInvalid =
            isDraggingThis && validateZonePoints(points, zone.id) !== "ok";
          const pointsAttr = points
            .map((p) => {
              const s = worldToScreen(p.x, p.y);
              return `${s.x},${s.y}`;
            })
            .join(" ");
          const center = polygonCentroid(points);
          const centerScreen = worldToScreen(center.x, center.y);
          const area = polygonArea(points);

          return (
            <g
              key={zone.id}
              onPointerDown={(e) => {
                if (activeTool !== "select") return;
                e.stopPropagation();
                onStartZoneBodyDrag(zone, e.clientX, e.clientY);
              }}
            >
              <polygon
                points={pointsAttr}
                className={`fm-zone-poly ${zone.floor_color ? "fm-zone-custom" : ""} ${isSelected ? "fm-zone-selected" : ""} ${isInvalid ? "fm-zone-invalid" : ""}`}
                style={
                  zone.floor_color && !isInvalid
                    ? { fill: zone.floor_color, stroke: zone.floor_color }
                    : undefined
                }
              />
              <text
                x={centerScreen.x}
                y={centerScreen.y - 3}
                textAnchor="middle"
                className="fm-zone-label"
                pointerEvents="none"
              >
                {zone.name}
              </text>
              <text
                x={centerScreen.x}
                y={centerScreen.y + 11}
                textAnchor="middle"
                className="fm-zone-area-label"
                pointerEvents="none"
              >
                {area.toFixed(1)} m²
              </text>

              {isSelected && activeTool === "select" && (
                <g>
                  {/* Edge midpoint handles (click to insert vertex) */}
                  {points.map((pt, idx) => {
                    const next = points[(idx + 1) % points.length]!;
                    const mid = {
                      x: roundMeters((pt.x + next.x) / 2),
                      y: roundMeters((pt.y + next.y) / 2),
                    };
                    const sm = worldToScreen(mid.x, mid.y);
                    return (
                      <circle
                        key={`mid-${idx}`}
                        cx={sm.x}
                        cy={sm.y}
                        r={4.5}
                        className="fm-zone-midpoint-handle"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const nextPoints = [
                            ...points.slice(0, idx + 1),
                            mid,
                            ...points.slice(idx + 1),
                          ];
                          onUpdateZone({ ...zone, points: nextPoints });
                        }}
                      />
                    );
                  })}
                  {/* Corner vertex handles (drag to reshape) */}
                  {points.map((pt, idx) => {
                    const sv = worldToScreen(pt.x, pt.y);
                    return (
                      <circle
                        key={`zv-${idx}`}
                        cx={sv.x}
                        cy={sv.y}
                        r={5.5}
                        className="fm-zone-vertex-handle"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onStartZoneVertexDrag(zone, idx);
                        }}
                      />
                    );
                  })}
                </g>
              )}
            </g>
          );
        })}
      </g>
    </>
  );
}
