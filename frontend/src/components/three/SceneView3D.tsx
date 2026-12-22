import { Compass, Droplets, Grid2x2, Layers, Thermometer } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ClimateReading,
  ComputedFlowerStatus,
  Floor,
  Flower,
  PlaceableItem,
  RoomClimateReadings,
  ThemeMode,
  ZoneClimateReadings,
} from "../../api/types";
import type { WallCutawayMode } from "../../geometry/wallCutaway";
import type { Translator } from "../../i18n";
import { nextPixelScale, type PixelScale } from "./PixelPass";
import { SceneController, type HoverTooltipState } from "./SceneController";

export interface SceneView3DProps {
  t: Translator;
  floor: Floor;
  flowers: Flower[];
  placeables?: PlaceableItem[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  roomClimate?: Record<string, RoomClimateReadings>;
  zoneClimate?: Record<string, ZoneClimateReadings>;
  theme: ThemeMode;
  renderMode?: "3d" | "pixel";
  onOpenFlowerMenu: (flowerId: string, anchor: { x: number; y: number }) => void;
}

function formatChipValue(reading: ClimateReading): string {
  const value =
    Number.isInteger(reading.value) || reading.value === null
      ? String(reading.value)
      : reading.value.toFixed(1);
  return reading.unit ? `${value} ${reading.unit}` : value;
}

function LabelClimateLine({
  climate,
}: {
  climate?: RoomClimateReadings;
}) {
  const temp =
    climate?.temperature?.available && climate.temperature.value !== null
      ? climate.temperature
      : null;
  const hum =
    climate?.humidity?.available && climate.humidity.value !== null
      ? climate.humidity
      : null;
  if (!temp && !hum) return null;

  return (
    <span className="fm-3d-label-climate">
      {temp && (
        <span className="fm-3d-label-chip">
          <Thermometer size={10} aria-hidden="true" />
          <span>{formatChipValue(temp)}</span>
        </span>
      )}
      {temp && hum && (
        <span className="fm-3d-label-sep" aria-hidden="true">
          ·
        </span>
      )}
      {hum && (
        <span className="fm-3d-label-chip">
          <Droplets size={10} aria-hidden="true" />
          <span>{formatChipValue(hum)}</span>
        </span>
      )}
    </span>
  );
}

export function SceneView3D({
  t,
  floor,
  flowers,
  placeables = [],
  flowerStatuses,
  roomClimate = {},
  zoneClimate = {},
  theme,
  renderMode = "3d",
  onOpenFlowerMenu,
}: SceneView3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SceneController | null>(null);
  const roomLabelNodesRef = useRef<Map<string, HTMLElement>>(new Map());
  const zoneLabelNodesRef = useRef<Map<string, HTMLElement>>(new Map());
  const badgeNodesRef = useRef<Map<string, HTMLElement>>(new Map());
  const onOpenFlowerMenuRef = useRef(onOpenFlowerMenu);
  onOpenFlowerMenuRef.current = onOpenFlowerMenu;

  const [wallMode, setWallMode] = useState<WallCutawayMode>("auto");
  const [pixelScale, setPixelScale] = useState<PixelScale>(2);
  const [hover, setHover] = useState<HoverTooltipState | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const isTouchDevice =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  const rooms = useMemo(() => Object.values(floor.rooms), [floor.rooms]);
  const zones = useMemo(
    () => Object.values(floor.zones ?? {}),
    [floor.zones],
  );
  const alertFlowers = useMemo(
    () =>
      flowers.filter((flower) => {
        const state = flowerStatuses[flower.id]?.state ?? "unknown";
        return state === "overdue" || state === "due_soon";
      }),
    [flowers, flowerStatuses],
  );

  // Mount SceneController once and wire ResizeObserver
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const controller = new SceneController(container, theme, {
      onSelectFlower: (flowerId, anchor) => {
        onOpenFlowerMenuRef.current(flowerId, anchor);
      },
      onHoverChange: (nextHover) => {
        setHover(nextHover);
      },
      onContextLostChange: (lost) => {
        setContextLost(lost);
      },
    });
    controllerRef.current = controller;
    for (const [roomId, el] of roomLabelNodesRef.current.entries()) {
      controller.registerRoomLabelElement(roomId, el);
    }
    for (const [zoneId, el] of zoneLabelNodesRef.current.entries()) {
      controller.registerZoneLabelElement(zoneId, el);
    }
    for (const [flowerId, el] of badgeNodesRef.current.entries()) {
      controller.registerBadgeElement(flowerId, el);
    }

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          controller.resize(width, height);
        }
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      controller.dispose();
      controllerRef.current = null;
    };
    // Theme, floor, flowers, wallMode, and renderMode sync via dedicated effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    controllerRef.current?.setFloorplan(floor);
  }, [floor]);

  useEffect(() => {
    controllerRef.current?.setFlowers(flowers, flowerStatuses);
  }, [flowers, flowerStatuses]);

  useEffect(() => {
    controllerRef.current?.setPlaceables(placeables);
  }, [placeables]);

  useEffect(() => {
    controllerRef.current?.setWallMode(wallMode);
  }, [wallMode]);

  useEffect(() => {
    controllerRef.current?.setRenderMode(renderMode);
  }, [renderMode]);

  useEffect(() => {
    controllerRef.current?.setPixelScale(pixelScale);
  }, [pixelScale]);

  const hasGeometry =
    Object.keys(floor.walls).length > 0 || flowers.length > 0;

  return (
    <div className="fm-scene3d-shell">
      <div
        ref={containerRef}
        className="fm-scene3d-canvas-host"
        aria-label={
          renderMode === "pixel" ? t("shell.pixelTitle") : t("shell.3dTitle")
        }
      />

      {/* Projected 2D HTML Room Labels (positions updated imperatively by SceneController) */}
      <div className="fm-scene3d-overlay-layer" aria-hidden="true">
        {rooms.map((room) => (
          <div
            key={room.id}
            ref={(el) => {
              if (el) {
                roomLabelNodesRef.current.set(room.id, el);
              } else {
                roomLabelNodesRef.current.delete(room.id);
              }
              controllerRef.current?.registerRoomLabelElement(room.id, el);
            }}
            className="fm-3d-room-label"
            style={{ visibility: "hidden" }}
          >
            <span className="fm-3d-label-name">{room.name}</span>
            <LabelClimateLine climate={roomClimate[room.id]} />
          </div>
        ))}
        {zones.map((zone) => (
          <div
            key={zone.id}
            ref={(el) => {
              if (el) {
                zoneLabelNodesRef.current.set(zone.id, el);
              } else {
                zoneLabelNodesRef.current.delete(zone.id);
              }
              controllerRef.current?.registerZoneLabelElement(zone.id, el);
            }}
            className="fm-3d-zone-label"
            style={{ visibility: "hidden" }}
          >
            <span className="fm-3d-label-name">{zone.name}</span>
            <LabelClimateLine climate={zoneClimate[zone.id]} />
          </div>
        ))}
      </div>

      {/* Projected 2D HTML Clickable Water-Droplet Badges (positions updated imperatively) */}
      <div className="fm-scene3d-badges-layer">
        {alertFlowers.map((flower) => {
          const state = flowerStatuses[flower.id]?.state ?? "overdue";
          return (
            <button
              key={flower.id}
              ref={(el) => {
                if (el) {
                  badgeNodesRef.current.set(flower.id, el);
                } else {
                  badgeNodesRef.current.delete(flower.id);
                }
                controllerRef.current?.registerBadgeElement(flower.id, el);
              }}
              type="button"
              className={`fm-3d-droplet-badge fm-3d-droplet-${state}`}
              style={{ visibility: "hidden" }}
              title={`${flower.name} — ${t(`status.${state}`)}`}
              aria-label={`${flower.name}: ${t(`status.${state}`)}`}
              onClick={(e) => {
                e.stopPropagation();
                onOpenFlowerMenu(flower.id, { x: e.clientX, y: e.clientY });
              }}
            >
              <Droplets size={14} aria-hidden="true" />
            </button>
          );
        })}
      </div>

      {/* Compact 3D / Pixel HUD (top-right) */}
      <div className="fm-3d-hud">
        {renderMode === "pixel" && (
          <button
            type="button"
            className="fm-3d-hud-btn"
            onClick={() => setPixelScale((prev) => nextPixelScale(prev))}
          >
            <Grid2x2 size={14} aria-hidden="true" />
            <span>{t("scene3d.pixelScale", { scale: pixelScale })}</span>
          </button>
        )}
        <button
          type="button"
          className={`fm-3d-hud-btn ${wallMode === "all_low" ? "fm-3d-hud-btn-active" : ""}`}
          onClick={() =>
            setWallMode((prev) => (prev === "auto" ? "all_low" : "auto"))
          }
        >
          <Layers size={14} aria-hidden="true" />
          <span>
            {wallMode === "auto"
              ? t("scene3d.wallsAuto")
              : t("scene3d.wallsAllLow")}
          </span>
        </button>
        <button
          type="button"
          className="fm-3d-hud-btn"
          onClick={() => controllerRef.current?.resetCamera()}
        >
          <Compass size={14} aria-hidden="true" />
          <span>{t("scene3d.resetCamera")}</span>
        </button>
      </div>

      {/* Subtle Bottom-Left Interaction Hint */}
      {hasGeometry && (
        <div className="fm-3d-hint">
          {isTouchDevice ? t("scene3d.hintTouch") : t("scene3d.hintDesktop")}
        </div>
      )}

      {/* Desktop Hover Tooltip */}
      {hover && (
        <div
          className="fm-3d-tooltip"
          style={{
            transform: `translate3d(${hover.x + 14}px, ${hover.y + 14}px, 0)`,
          }}
          role="status"
        >
          <span>{hover.label}</span>
          {hover.statusState && (
            <span className={`fm-pill fm-pill-${hover.statusState}`}>
              {t(`status.${hover.statusState}`)}
            </span>
          )}
        </div>
      )}

      {/* Empty Floorplan Prompt */}
      {!hasGeometry && (
        <div className="fm-3d-empty-banner">{t("scene3d.noFloorplan")}</div>
      )}

      {/* WebGL Context Lost Banner */}
      {contextLost && (
        <div className="fm-3d-empty-banner" role="alert">
          {t("scene3d.webglLost")}
        </div>
      )}
    </div>
  );
}
