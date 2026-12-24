import type {
  ComputedFlowerStatus,
  Flower,
  PlaceableItem,
} from "../../../api/types";
import { getFurnitureItem } from "../../../furniture/catalog";
import type { Point2D } from "../../../geometry/pointInPolygon";
import type { EditorTool } from "../EditorToolbar";
import { FurnitureSymbol2D } from "../FurnitureSymbol2D";
import type { EditorSelection } from "../InspectorPanel";
import type {
  FlowerDragState,
  FurnitureDragState,
  FurnitureRotateState,
} from "../editorInteractionTypes";
import { statusStrokeVar } from "../editorMath";

export interface EditorItemsLayerProps {
  placeables: PlaceableItem[];
  flowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  scale: number;
  activeTool: EditorTool;
  selection: EditorSelection;
  draggingFurniture: FurnitureDragState | null;
  rotatingFurniture: FurnitureRotateState | null;
  draggingFlower: FlowerDragState | null;
  worldToScreen: (wx: number, wy: number) => Point2D;
  onStartFurnitureDrag: (
    item: PlaceableItem,
    clientX: number,
    clientY: number,
  ) => void;
  onStartFurnitureRotate: (item: PlaceableItem) => void;
  onStartFlowerDrag: (
    flower: Flower,
    clientX: number,
    clientY: number,
  ) => void;
}

export function EditorItemsLayer({
  placeables,
  flowers,
  flowerStatuses,
  scale,
  activeTool,
  selection,
  draggingFurniture,
  rotatingFurniture,
  draggingFlower,
  worldToScreen,
  onStartFurnitureDrag,
  onStartFurnitureRotate,
  onStartFlowerDrag,
}: EditorItemsLayerProps) {
  return (
    <>
      {/* Furniture layer (above rooms/zones, below flowers) */}
      <g className="fm-furniture-layer">
        {placeables
          .filter((item) => item.kind === "furniture")
          .map((item) => {
            const catalog = getFurnitureItem(item.catalog_id);
            if (!catalog) return null;
            const fx =
              draggingFurniture?.item.id === item.id
                ? draggingFurniture.x
                : item.x;
            const fy =
              draggingFurniture?.item.id === item.id
                ? draggingFurniture.y
                : item.y;
            const rotRad =
              rotatingFurniture?.item.id === item.id
                ? rotatingFurniture.rotationRad
                : draggingFurniture?.item.id === item.id
                  ? draggingFurniture.rotationRad
                  : item.rotation_rad;
            const rotDeg = (rotRad * 180) / Math.PI;
            const center = worldToScreen(fx, fy);
            const isSelected =
              selection?.kind === "furniture" && selection.id === item.id;
            const handleOffsetY = -item.depth_m / 2 - 0.28;
            const elevZ = item.z ?? 0;

            return (
              <g
                key={item.id}
                className={`fm-furniture-node ${isSelected ? "is-selected" : ""}`}
                transform={`translate(${center.x}, ${center.y}) rotate(${rotDeg}) scale(${scale})`}
                onPointerDown={(e) => {
                  if (activeTool !== "select") return;
                  e.stopPropagation();
                  onStartFurnitureDrag(item, e.clientX, e.clientY);
                }}
              >
                <FurnitureSymbol2D
                  item={catalog}
                  width_m={item.width_m}
                  depth_m={item.depth_m}
                  color={item.color}
                />
                {elevZ > 0 && (
                  <g
                    pointerEvents="none"
                    transform={`rotate(${-rotDeg}) scale(${1 / scale})`}
                  >
                    <rect
                      x={-19}
                      y={-8}
                      width={38}
                      height={15}
                      rx={7}
                      className="fm-flower-elev-pill"
                    />
                    <text
                      x={0}
                      y={3}
                      textAnchor="middle"
                      className="fm-flower-elev-text"
                    >
                      ↑{elevZ.toFixed(1)}m
                    </text>
                  </g>
                )}
                {isSelected && (
                  <>
                    <rect
                      x={-item.width_m / 2 - 0.04}
                      y={-item.depth_m / 2 - 0.04}
                      width={item.width_m + 0.08}
                      height={item.depth_m + 0.08}
                      rx={0.04}
                      fill="none"
                      stroke="var(--fm-primary)"
                      strokeWidth={2 / scale}
                      strokeDasharray={`${5 / scale} ${3 / scale}`}
                      pointerEvents="none"
                    />
                    <line
                      x1={0}
                      y1={-item.depth_m / 2 - 0.04}
                      x2={0}
                      y2={handleOffsetY}
                      stroke="var(--fm-primary)"
                      strokeWidth={1.5 / scale}
                      pointerEvents="none"
                    />
                    <circle
                      cx={0}
                      cy={handleOffsetY}
                      r={7 / scale}
                      className="fm-furniture-rotate-handle"
                      strokeWidth={2 / scale}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        onStartFurnitureRotate(item);
                      }}
                    />
                  </>
                )}
              </g>
            );
          })}
      </g>

      {/* Flowers layer */}
      <g className="fm-flowers-layer">
        {flowers.map((flower) => {
          const fx =
            draggingFlower?.flower.id === flower.id
              ? draggingFlower.x
              : flower.x;
          const fy =
            draggingFlower?.flower.id === flower.id
              ? draggingFlower.y
              : flower.y;
          const center = worldToScreen(fx, fy);
          const radiusPx = Math.max(10, (flower.diameter_m / 2) * scale);
          const status = flowerStatuses[flower.id];
          const isSelected =
            selection?.kind === "flower" && selection.id === flower.id;

          return (
            <g
              key={flower.id}
              className="fm-flower-node"
              onPointerDown={(e) => {
                if (activeTool !== "select") return;
                e.stopPropagation();
                onStartFlowerDrag(flower, e.clientX, e.clientY);
              }}
            >
              <circle
                cx={center.x}
                cy={center.y}
                r={radiusPx}
                className={`fm-flower-circle ${isSelected ? "fm-flower-selected" : ""}`}
                style={{ stroke: statusStrokeVar(status?.state) }}
              />
              <circle
                cx={center.x}
                cy={center.y}
                r={Math.max(4, radiusPx * 0.42)}
                className="fm-flower-core"
                style={{ fill: statusStrokeVar(status?.state) }}
                pointerEvents="none"
              />
              <text
                x={center.x}
                y={center.y + radiusPx + 13}
                textAnchor="middle"
                className="fm-flower-label"
                pointerEvents="none"
              >
                {flower.name}
              </text>
              {flower.z > 0 && (
                <g pointerEvents="none">
                  <rect
                    x={center.x + radiusPx * 0.35}
                    y={center.y - radiusPx - 8}
                    width={38}
                    height={15}
                    rx={7}
                    className="fm-flower-elev-pill"
                  />
                  <text
                    x={center.x + radiusPx * 0.35 + 19}
                    y={center.y - radiusPx + 3}
                    textAnchor="middle"
                    className="fm-flower-elev-text"
                  >
                    ↑{flower.z.toFixed(1)}m
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </g>
    </>
  );
}
