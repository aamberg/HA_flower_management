import { memo, useMemo } from "react";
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
import type { EditorLod } from "../editorMath";
import type {
  FlowerDragState,
  FurnitureDragState,
  FurnitureRotateState,
} from "../editorInteractionTypes";
import { statusStrokeVar } from "../editorMath";

interface FurnitureItemNodeProps {
  item: PlaceableItem;
  fx: number;
  fy: number;
  rotRad: number;
  scale: number;
  isSelected: boolean;
  showElevationBadge: boolean;
  isCoarsePointer: boolean;
  activeTool: EditorTool;
  worldToCanvas: (wx: number, wy: number) => Point2D;
  onStartFurnitureDrag: (
    item: PlaceableItem,
    clientX: number,
    clientY: number,
    node: SVGGElement | null,
    pointerType?: string,
  ) => void;
  onStartFurnitureRotate: (item: PlaceableItem) => void;
}

const FurnitureItemNode = memo(function FurnitureItemNode({
  item,
  fx,
  fy,
  rotRad,
  scale,
  isSelected,
  showElevationBadge,
  isCoarsePointer,
  activeTool,
  worldToCanvas,
  onStartFurnitureDrag,
  onStartFurnitureRotate,
}: FurnitureItemNodeProps) {
  const catalog = getFurnitureItem(item.catalog_id);
  if (!catalog) return null;

  const rotDeg = (rotRad * 180) / Math.PI;
  const center = worldToCanvas(fx, fy);
  const handleOffsetY = -item.depth_m / 2 - 0.28;
  const elevZ = item.z ?? 0;

  return (
    <g
      className={`fm-furniture-node ${isSelected ? "is-selected" : ""}`}
      transform={`translate(${center.x}, ${center.y}) rotate(${rotDeg}) scale(${scale})`}
      onPointerDown={(e) => {
        if (activeTool !== "select") return;
        e.stopPropagation();
        onStartFurnitureDrag(
          item,
          e.clientX,
          e.clientY,
          e.currentTarget,
          e.pointerType,
        );
      }}
    >
      <FurnitureSymbol2D
        item={catalog}
        width_m={item.width_m}
        depth_m={item.depth_m}
        color={item.color}
      />
      {elevZ > 0 && showElevationBadge && (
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
          {isCoarsePointer && (
            <circle
              cx={0}
              cy={handleOffsetY}
              r={18 / scale}
              className="fm-touch-hit"
              onPointerDown={(e) => {
                e.stopPropagation();
                onStartFurnitureRotate(item);
              }}
            />
          )}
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
});

interface FlowerItemNodeProps {
  flower: Flower;
  statusState: ComputedFlowerStatus["state"] | undefined;
  scale: number;
  isSelected: boolean;
  showLabel: boolean;
  showElevationBadge: boolean;
  isCoarsePointer: boolean;
  activeTool: EditorTool;
  worldToCanvas: (wx: number, wy: number) => Point2D;
  onStartFlowerDrag: (
    flower: Flower,
    clientX: number,
    clientY: number,
    node: SVGGElement | null,
    pointerType?: string,
  ) => void;
}

const FlowerItemNode = memo(function FlowerItemNode({
  flower,
  statusState,
  scale,
  isSelected,
  showLabel,
  showElevationBadge,
  isCoarsePointer,
  activeTool,
  worldToCanvas,
  onStartFlowerDrag,
}: FlowerItemNodeProps) {
  const center = worldToCanvas(flower.x, flower.y);
  const radiusPx = Math.max(10, (flower.diameter_m / 2) * scale);
  const strokeColor = statusStrokeVar(statusState);

  return (
    <g
      className="fm-flower-node"
      transform={`translate(${center.x}, ${center.y})`}
      onPointerDown={(e) => {
        if (activeTool !== "select") return;
        e.stopPropagation();
        onStartFlowerDrag(
          flower,
          e.clientX,
          e.clientY,
          e.currentTarget,
          e.pointerType,
        );
      }}
    >
      {isCoarsePointer && radiusPx < 20 && (
        <circle cx={0} cy={0} r={20} className="fm-touch-hit" />
      )}
      {isSelected && (
        <circle
          cx={0}
          cy={0}
          r={radiusPx + 4.5}
          className="fm-flower-selected-ring"
          pointerEvents="none"
        />
      )}
      <circle
        cx={0}
        cy={0}
        r={radiusPx}
        className={`fm-flower-circle ${isSelected ? "fm-flower-selected" : ""}`}
        style={{ stroke: strokeColor }}
      />
      <circle
        cx={0}
        cy={0}
        r={Math.max(4, radiusPx * 0.42)}
        className="fm-flower-core"
        style={{ fill: strokeColor }}
        pointerEvents="none"
      />
      {showLabel && (
        <text
          x={0}
          y={radiusPx + 13}
          textAnchor="middle"
          className="fm-flower-label"
          pointerEvents="none"
        >
          {flower.name}
        </text>
      )}
      {flower.z > 0 && showElevationBadge && (
        <g pointerEvents="none">
          <rect
            x={radiusPx * 0.35}
            y={-radiusPx - 8}
            width={38}
            height={15}
            rx={7}
            className="fm-flower-elev-pill"
          />
          <text
            x={radiusPx * 0.35 + 19}
            y={-radiusPx + 3}
            textAnchor="middle"
            className="fm-flower-elev-text"
          >
            ↑{flower.z.toFixed(1)}m
          </text>
        </g>
      )}
    </g>
  );
});

export interface EditorItemsLayerProps {
  placeables: PlaceableItem[];
  flowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  scale: number;
  lod: EditorLod;
  isCoarsePointer: boolean;
  activeTool: EditorTool;
  selection: EditorSelection;
  draggingFurniture: FurnitureDragState | null;
  rotatingFurniture: FurnitureRotateState | null;
  draggingFlower: FlowerDragState | null;
  worldToCanvas: (wx: number, wy: number) => Point2D;
  onStartFurnitureDrag: (
    item: PlaceableItem,
    clientX: number,
    clientY: number,
    node: SVGGElement | null,
    pointerType?: string,
  ) => void;
  onStartFurnitureRotate: (item: PlaceableItem) => void;
  onStartFlowerDrag: (
    flower: Flower,
    clientX: number,
    clientY: number,
    node: SVGGElement | null,
    pointerType?: string,
  ) => void;
}

export const EditorItemsLayer = memo(function EditorItemsLayer({
  placeables,
  flowers,
  flowerStatuses,
  scale,
  lod,
  isCoarsePointer,
  activeTool,
  selection,
  draggingFurniture,
  rotatingFurniture,
  worldToCanvas,
  onStartFurnitureDrag,
  onStartFurnitureRotate,
  onStartFlowerDrag,
}: EditorItemsLayerProps) {
  const furnitureItems = useMemo(
    () => placeables.filter((item) => item.kind === "furniture"),
    [placeables],
  );

  return (
    <>
      {/* Furniture layer (above rooms/zones, below flowers) */}
      <g className="fm-furniture-layer">
        {furnitureItems.map((item) => {
          const isSelected =
            selection?.kind === "furniture" && selection.id === item.id;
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

          return (
            <FurnitureItemNode
              key={item.id}
              item={item}
              fx={fx}
              fy={fy}
              rotRad={rotRad}
              scale={scale}
              isSelected={isSelected}
              showElevationBadge={lod.showElevationBadges || isSelected}
              isCoarsePointer={isCoarsePointer}
              activeTool={activeTool}
              worldToCanvas={worldToCanvas}
              onStartFurnitureDrag={onStartFurnitureDrag}
              onStartFurnitureRotate={onStartFurnitureRotate}
            />
          );
        })}
      </g>

      {/* Flowers layer */}
      <g className="fm-flowers-layer">
        {flowers.map((flower) => {
          const isSelected =
            selection?.kind === "flower" && selection.id === flower.id;
          return (
            <FlowerItemNode
              key={flower.id}
              flower={flower}
              statusState={flowerStatuses[flower.id]?.state}
              scale={scale}
              isSelected={isSelected}
              showLabel={lod.showFlowerLabels || isSelected}
              showElevationBadge={lod.showElevationBadges || isSelected}
              isCoarsePointer={isCoarsePointer}
              activeTool={activeTool}
              worldToCanvas={worldToCanvas}
              onStartFlowerDrag={onStartFlowerDrag}
            />
          );
        })}
      </g>
    </>
  );
});
