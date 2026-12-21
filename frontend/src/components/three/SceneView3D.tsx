import { Compass, Droplets, Grid2x2, Layers } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  ComputedFlowerStatus,
  Floor,
  Flower,
  ThemeMode,
} from "../../api/types";
import type { WallCutawayMode } from "../../geometry/wallCutaway";
import type { Translator } from "../../i18n";
import { nextPixelScale, type PixelScale } from "./PixelPass";
import {
  SceneController,
  type HoverTooltipState,
  type SceneOverlaySnapshot,
} from "./SceneController";

export interface SceneView3DProps {
  t: Translator;
  floor: Floor;
  flowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  theme: ThemeMode;
  renderMode?: "3d" | "pixel";
  onOpenFlowerMenu: (flowerId: string, anchor: { x: number; y: number }) => void;
}

export function SceneView3D({
  t,
  floor,
  flowers,
  flowerStatuses,
  theme,
  renderMode = "3d",
  onOpenFlowerMenu,
}: SceneView3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SceneController | null>(null);
  const onOpenFlowerMenuRef = useRef(onOpenFlowerMenu);
  onOpenFlowerMenuRef.current = onOpenFlowerMenu;

  const [wallMode, setWallMode] = useState<WallCutawayMode>("auto");
  const [pixelScale, setPixelScale] = useState<PixelScale>(2);
  const [overlays, setOverlays] = useState<SceneOverlaySnapshot>({
    rooms: [],
    badges: [],
  });
  const [hover, setHover] = useState<HoverTooltipState | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const isTouchDevice =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  // Mount SceneController once and wire ResizeObserver
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const controller = new SceneController(container, theme, {
      onSelectFlower: (flowerId, anchor) => {
        onOpenFlowerMenuRef.current(flowerId, anchor);
      },
      onOverlayUpdate: (snapshot) => {
        setOverlays(snapshot);
      },
      onHoverChange: (nextHover) => {
        setHover(nextHover);
      },
      onContextLostChange: (lost) => {
        setContextLost(lost);
      },
    });
    controllerRef.current = controller;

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

      {/* Projected 2D HTML Room Labels (non-interactive) */}
      <div className="fm-scene3d-overlay-layer" aria-hidden="true">
        {overlays.rooms.map((room) => (
          <div
            key={room.id}
            className={`fm-3d-room-label ${room.active ? "fm-3d-room-label-active" : ""}`}
            style={{
              transform: `translate3d(${room.x}px, ${room.y}px, 0) translate(-50%, -50%)`,
            }}
          >
            {room.name}
          </div>
        ))}
      </div>

      {/* Projected 2D HTML Clickable Water-Droplet Badges for Overdue / Due-Soon Plants */}
      <div className="fm-scene3d-badges-layer">
        {overlays.badges.map((badge) => (
          <button
            key={badge.flowerId}
            type="button"
            className={`fm-3d-droplet-badge fm-3d-droplet-${badge.state}`}
            style={{
              transform: `translate3d(${badge.x}px, ${badge.y}px, 0) translate(-50%, -100%)`,
            }}
            title={`${badge.name} — ${t(`status.${badge.state}`)}`}
            aria-label={`${badge.name}: ${t(`status.${badge.state}`)}`}
            onClick={(e) => {
              e.stopPropagation();
              onOpenFlowerMenu(badge.flowerId, { x: e.clientX, y: e.clientY });
            }}
          >
            <Droplets size={14} aria-hidden="true" />
          </button>
        ))}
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
