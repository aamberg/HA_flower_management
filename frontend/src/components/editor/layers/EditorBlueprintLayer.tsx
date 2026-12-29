import { memo, useEffect, useRef, useState } from "react";
import type { FloorBlueprint } from "../../../api/types";
import type { EditorTool } from "../EditorToolbar";
import { formatBlueprintNodeTransform } from "../editorInteractionMachine";

export interface EditorBlueprintLayerProps {
  floorId: string;
  blueprint: FloorBlueprint | null | undefined;
  scale: number;
  activeTool: EditorTool;
  isBlueprintPopoverOpen: boolean;
  isCalibrating?: boolean;
  /** Live opacity preview override while the user drags the opacity slider. */
  opacityOverride?: number | null;
  getBlueprintUrl: (blueprintId: string) => Promise<string>;
  onStartBlueprintDrag: (
    blueprint: FloorBlueprint,
    clientX: number,
    clientY: number,
    node: SVGGElement | null,
    pointerType?: string,
    pointerId?: number,
  ) => void;
}

export interface BlueprintUrlFetchState {
  blueprintId: string;
  url: string;
}

export function computeBlueprintDisplayMetrics(blueprint: FloorBlueprint, scale: number) {
  const widthM = blueprint.width_px * blueprint.meters_per_px;
  const heightM = blueprint.height_px * blueprint.meters_per_px;
  const widthPx = widthM * scale;
  const heightPx = heightM * scale;
  const rotationTransform =
    blueprint.rotation_deg !== 0
      ? `rotate(${blueprint.rotation_deg}, ${widthPx / 2}, ${heightPx / 2})`
      : undefined;
  return {
    widthM,
    heightM,
    widthPx,
    heightPx,
    rotationTransform,
  };
}

export const EditorBlueprintLayer = memo(function EditorBlueprintLayer({
  floorId,
  blueprint,
  scale,
  activeTool,
  isBlueprintPopoverOpen,
  isCalibrating = false,
  opacityOverride,
  getBlueprintUrl,
  onStartBlueprintDrag,
}: EditorBlueprintLayerProps) {
  const [loaded, setLoaded] = useState<BlueprintUrlFetchState | null>(null);
  const loadedRef = useRef<BlueprintUrlFetchState | null>(null);
  const inFlightIdRef = useRef<string | null>(null);
  const activeKeyRef = useRef<string>("");

  const blueprintId = blueprint?.id ?? null;
  const isVisible = Boolean(blueprint?.visible);

  useEffect(() => {
    const targetKey = blueprintId ? `${floorId}:${blueprintId}` : "";
    activeKeyRef.current = targetKey;

    if (!blueprintId) {
      inFlightIdRef.current = null;
      loadedRef.current = null;
      setLoaded(null);
      return;
    }

    if (!isVisible) {
      return;
    }

    if (loadedRef.current?.blueprintId === blueprintId && loadedRef.current.url) {
      return;
    }

    if (inFlightIdRef.current === targetKey) {
      return;
    }

    let cancelled = false;
    inFlightIdRef.current = targetKey;

    void getBlueprintUrl(blueprintId)
      .then((url) => {
        if (cancelled || activeKeyRef.current !== targetKey) {
          return;
        }
        inFlightIdRef.current = null;
        const next = url ? { blueprintId, url } : null;
        loadedRef.current = next;
        setLoaded(next);
      })
      .catch(() => {
        if (cancelled || activeKeyRef.current !== targetKey) {
          return;
        }
        inFlightIdRef.current = null;
        loadedRef.current = null;
        setLoaded(null);
      });

    return () => {
      cancelled = true;
      if (inFlightIdRef.current === targetKey) {
        inFlightIdRef.current = null;
      }
    };
  }, [floorId, blueprintId, isVisible, getBlueprintUrl]);

  if (!blueprint || !blueprint.visible) {
    return null;
  }

  const imageUrl = loaded?.blueprintId === blueprint.id ? loaded.url : "";
  if (!imageUrl) {
    return null;
  }

  const { widthPx, heightPx, rotationTransform } = computeBlueprintDisplayMetrics(blueprint, scale);
  const effectiveOpacity = opacityOverride ?? blueprint.opacity;
  const isDraggable =
    !isCalibrating && !blueprint.locked && (activeTool === "select" || isBlueprintPopoverOpen);
  const groupTransform = formatBlueprintNodeTransform(
    blueprint.offset_x_m,
    blueprint.offset_y_m,
    scale,
  );

  return (
    <g
      className={`fm-blueprint-layer ${isDraggable ? "is-draggable" : ""}`}
      data-blueprint-id={blueprint.id}
      transform={groupTransform}
      pointerEvents={isDraggable ? "auto" : "none"}
      onPointerDown={(e) => {
        if (!isDraggable || e.button !== 0) return;
        e.stopPropagation();
        onStartBlueprintDrag(
          blueprint,
          e.clientX,
          e.clientY,
          e.currentTarget,
          e.pointerType,
          e.pointerId,
        );
      }}
    >
      <g transform={rotationTransform}>
        <image
          href={imageUrl}
          x={0}
          y={0}
          width={widthPx}
          height={heightPx}
          opacity={effectiveOpacity}
          preserveAspectRatio="none"
          className="fm-blueprint-image"
        />
        {!blueprint.locked && (
          <rect
            x={0}
            y={0}
            width={widthPx}
            height={heightPx}
            fill="none"
            className="fm-blueprint-unlocked-outline"
            pointerEvents="none"
          />
        )}
      </g>
    </g>
  );
});
