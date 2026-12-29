import {
  memo,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  Armchair,
  DoorOpen,
  Flower2,
  Image as ImageIcon,
  Magnet,
  Maximize2,
  MousePointer2,
  PenTool,
  Pentagon,
  Plus,
  Redo2,
  RotateCcw,
  Ruler,
  Square,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { FloorBlueprint, UpdateBlueprintInput, WallOpeningKind } from "../../api/types";
import type { Translator } from "../../i18n";
import { BlueprintPopover } from "./BlueprintPopover";
import { FurnitureCatalogBar } from "./FurnitureCatalogBar";

export type EditorTool = "select" | "room" | "wall" | "opening" | "zone" | "furniture" | "flower";
export type ZoneDrawMode = "rect" | "polygon";

export interface EditorToolbarProps {
  t: Translator;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  openingKind?: WallOpeningKind;
  onSelectOpeningKind?: (kind: WallOpeningKind) => void;
  zoneDrawMode?: ZoneDrawMode;
  onSelectZoneDrawMode?: (mode: ZoneDrawMode) => void;
  selectedCatalogId?: string;
  onSelectCatalogId?: (catalogId: string) => void;
  onAddExactRoom?: (widthM: number, depthM: number, name: string) => void;
  gridSnap: boolean;
  onToggleGridSnap: () => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitView: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  typedLengthBuffer: string;
  floorId?: string;
  blueprint?: FloorBlueprint | null;
  blueprintPopoverOpen?: boolean;
  onToggleBlueprintPopover?: () => void;
  onCloseBlueprintPopover?: () => void;
  onUploadBlueprint?: (floorId: string, file: File) => Promise<FloorBlueprint | null>;
  onUpdateBlueprint?: (input: UpdateBlueprintInput) => Promise<FloorBlueprint | null>;
  onDeleteBlueprint?: (floorId: string) => Promise<void>;
  onPreviewBlueprintOpacity?: (opacity: number | null) => void;
  onStartBlueprintCalibration?: () => void;
  isDevMode?: boolean;
  onResetDemo?: () => void;
}

const stopPointer = (e: ReactPointerEvent) => {
  e.stopPropagation();
};

const stopWheel = (e: ReactWheelEvent) => {
  e.stopPropagation();
};

export const EditorToolbar = memo(function EditorToolbar({
  t,
  activeTool,
  onSelectTool,
  openingKind = "window",
  onSelectOpeningKind,
  zoneDrawMode = "rect",
  onSelectZoneDrawMode,
  selectedCatalogId = "dining_table",
  onSelectCatalogId,
  onAddExactRoom,
  gridSnap,
  onToggleGridSnap,
  zoom,
  onZoomIn,
  onZoomOut,
  onFitView,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  typedLengthBuffer,
  floorId,
  blueprint,
  blueprintPopoverOpen = false,
  onToggleBlueprintPopover,
  onCloseBlueprintPopover,
  onUploadBlueprint,
  onUpdateBlueprint,
  onDeleteBlueprint,
  onPreviewBlueprintOpacity,
  onStartBlueprintCalibration,
  isDevMode = false,
  onResetDemo,
}: EditorToolbarProps) {
  const [exactRoomOpen, setExactRoomOpen] = useState(false);
  const [exactWidth, setExactWidth] = useState("4.0");
  const [exactDepth, setExactDepth] = useState("3.5");
  const [exactRoomName, setExactRoomName] = useState("");
  const exactRoomContainerRef = useRef<HTMLDivElement | null>(null);
  const blueprintContainerRef = useRef<HTMLDivElement | null>(null);

  // Dismiss blueprint popover on outside click or Escape
  useEffect(() => {
    if (!blueprintPopoverOpen || !onCloseBlueprintPopover) return;

    const handlePointerDown = (event: PointerEvent) => {
      const container = blueprintContainerRef.current;
      if (!container) return;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      if (
        path.includes(container) ||
        (event.target instanceof Node && container.contains(event.target))
      ) {
        return;
      }
      // Keep the popover open when grabbing an unlocked blueprint on the canvas
      const isBlueprintDragTarget = path.some(
        (el) =>
          el instanceof Element &&
          el.classList.contains("fm-blueprint-layer") &&
          el.classList.contains("is-draggable"),
      );
      if (isBlueprintDragTarget) {
        return;
      }
      onCloseBlueprintPopover();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseBlueprintPopover();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [blueprintPopoverOpen, onCloseBlueprintPopover]);

  // Close the exact-room popover when switching away from the Room tool
  useEffect(() => {
    if (activeTool !== "room") {
      setExactRoomOpen(false);
    }
  }, [activeTool]);

  // Dismiss exact-room popover on outside click or Escape
  useEffect(() => {
    if (!exactRoomOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const container = exactRoomContainerRef.current;
      if (!container) return;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      if (
        path.includes(container) ||
        (event.target instanceof Node && container.contains(event.target))
      ) {
        return;
      }
      setExactRoomOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setExactRoomOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [exactRoomOpen]);

  const handleExactRoomSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!onAddExactRoom) return;
    const w = Number.parseFloat(exactWidth);
    const d = Number.parseFloat(exactDepth);
    if (Number.isFinite(w) && Number.isFinite(d) && w >= 0.2 && d >= 0.2) {
      onAddExactRoom(w, d, exactRoomName.trim());
      setExactRoomName("");
      setExactRoomOpen(false);
    }
  };

  const hasSubpill =
    activeTool === "room" ||
    (activeTool === "opening" && Boolean(onSelectOpeningKind)) ||
    (activeTool === "zone" && Boolean(onSelectZoneDrawMode)) ||
    (activeTool === "furniture" && Boolean(onSelectCatalogId));

  return (
    <>
      {/* Desktop: Left floating vertical tool rail | Mobile: Scrollable bottom tool strip */}
      <div
        className="fm-editor-rail"
        role="toolbar"
        aria-label={t("views.editor")}
        onPointerDown={stopPointer}
        onWheel={stopWheel}
      >
        <div className="fm-rail-group">
          <button
            type="button"
            className={`fm-rail-btn ${activeTool === "select" ? "is-active" : ""}`}
            aria-pressed={activeTool === "select"}
            aria-label={t("editor.toolSelect")}
            title={t("editor.toolSelect")}
            onClick={() => onSelectTool("select")}
          >
            <MousePointer2 size={18} aria-hidden="true" />
            <span className="fm-rail-btn-label">{t("editor.toolSelect")}</span>
          </button>
        </div>

        <span className="fm-rail-divider" aria-hidden="true" />

        <div className="fm-rail-group" aria-label={t("editor.groupBuild")}>
          <span className="fm-rail-group-label" aria-hidden="true">
            {t("editor.groupBuild")}
          </span>
          <button
            type="button"
            className={`fm-rail-btn ${activeTool === "room" ? "is-active" : ""}`}
            aria-pressed={activeTool === "room"}
            aria-label={t("editor.toolRoom")}
            title={t("editor.toolRoom")}
            onClick={() => onSelectTool("room")}
          >
            <Square size={18} aria-hidden="true" />
            <span className="fm-rail-btn-label">{t("editor.toolRoom")}</span>
          </button>
          <button
            type="button"
            className={`fm-rail-btn ${activeTool === "wall" ? "is-active" : ""}`}
            aria-pressed={activeTool === "wall"}
            aria-label={t("editor.toolWall")}
            title={t("editor.toolWall")}
            onClick={() => onSelectTool("wall")}
          >
            <PenTool size={18} aria-hidden="true" />
            <span className="fm-rail-btn-label">{t("editor.toolWall")}</span>
          </button>
          <button
            type="button"
            className={`fm-rail-btn ${activeTool === "opening" ? "is-active" : ""}`}
            aria-pressed={activeTool === "opening"}
            aria-label={t("editor.toolOpening")}
            title={t("editor.toolOpening")}
            onClick={() => onSelectTool("opening")}
          >
            <DoorOpen size={18} aria-hidden="true" />
            <span className="fm-rail-btn-label">{t("editor.toolOpening")}</span>
          </button>
          <button
            type="button"
            className={`fm-rail-btn ${activeTool === "zone" ? "is-active" : ""}`}
            aria-pressed={activeTool === "zone"}
            aria-label={t("editor.toolZone")}
            title={t("editor.toolZone")}
            onClick={() => onSelectTool("zone")}
          >
            <Pentagon size={18} aria-hidden="true" />
            <span className="fm-rail-btn-label">{t("editor.toolZone")}</span>
          </button>
        </div>

        <span className="fm-rail-divider" aria-hidden="true" />

        <div className="fm-rail-group" aria-label={t("editor.groupPlace")}>
          <span className="fm-rail-group-label" aria-hidden="true">
            {t("editor.groupPlace")}
          </span>
          <button
            type="button"
            className={`fm-rail-btn ${activeTool === "furniture" ? "is-active" : ""}`}
            aria-pressed={activeTool === "furniture"}
            aria-label={t("editor.toolFurniture")}
            title={t("editor.toolFurniture")}
            onClick={() => onSelectTool("furniture")}
          >
            <Armchair size={18} aria-hidden="true" />
            <span className="fm-rail-btn-label">{t("editor.toolFurniture")}</span>
          </button>
          <button
            type="button"
            className={`fm-rail-btn ${activeTool === "flower" ? "is-active" : ""}`}
            aria-pressed={activeTool === "flower"}
            aria-label={t("editor.toolFlower")}
            title={t("editor.toolFlower")}
            onClick={() => onSelectTool("flower")}
          >
            <Flower2 size={18} aria-hidden="true" />
            <span className="fm-rail-btn-label">{t("editor.toolFlower")}</span>
          </button>
        </div>
      </div>

      {/* Contextual sub-pills for active tool */}
      {hasSubpill && (
        <div className="fm-editor-subpill-anchor" onPointerDown={stopPointer} onWheel={stopWheel}>
          {activeTool === "room" && (
            <div ref={exactRoomContainerRef} className="fm-room-subpill-wrap">
              <div className="fm-editor-subpill" role="group" aria-label={t("editor.toolRoom")}>
                <button
                  type="button"
                  className={`fm-subpill-btn ${!exactRoomOpen ? "is-active" : ""}`}
                  aria-pressed={!exactRoomOpen}
                  onClick={() => setExactRoomOpen(false)}
                >
                  <Square size={13} aria-hidden="true" />
                  <span>{t("editor.roomDrawMode")}</span>
                </button>
                {onAddExactRoom && (
                  <>
                    <span className="fm-subpill-divider" aria-hidden="true" />
                    <button
                      type="button"
                      className={`fm-subpill-btn ${exactRoomOpen ? "is-active" : ""}`}
                      aria-expanded={exactRoomOpen}
                      aria-controls="fm-exact-room-popover"
                      onClick={() => setExactRoomOpen((prev) => !prev)}
                    >
                      <Ruler size={13} aria-hidden="true" />
                      <span>{t("editor.exactRoomToggle")}</span>
                    </button>
                  </>
                )}
              </div>

              {exactRoomOpen && onAddExactRoom && (
                <div
                  id="fm-exact-room-popover"
                  className="fm-exact-room-popover"
                  role="dialog"
                  aria-label={t("inspector.quickRoomTitle")}
                >
                  <div className="fm-exact-room-header">
                    <span className="fm-exact-room-title">{t("inspector.quickRoomTitle")}</span>
                    <button
                      type="button"
                      className="fm-exact-room-close"
                      aria-label={t("editor.exactRoomClose")}
                      title={t("editor.exactRoomClose")}
                      onClick={() => setExactRoomOpen(false)}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                  <form className="fm-inspector-form" onSubmit={handleExactRoomSubmit}>
                    <div className="fm-field-row">
                      <label className="fm-field">
                        <span>{t("inspector.widthM")}</span>
                        <input
                          type="number"
                          className="fm-input"
                          min="0.2"
                          max="50"
                          step="0.1"
                          value={exactWidth}
                          onChange={(e) => setExactWidth(e.target.value)}
                        />
                      </label>
                      <label className="fm-field">
                        <span>{t("inspector.depthM")}</span>
                        <input
                          type="number"
                          className="fm-input"
                          min="0.2"
                          max="50"
                          step="0.1"
                          value={exactDepth}
                          onChange={(e) => setExactDepth(e.target.value)}
                        />
                      </label>
                    </div>
                    <label className="fm-field">
                      <span>{t("inspector.optionalName")}</span>
                      <input
                        type="text"
                        className="fm-input"
                        value={exactRoomName}
                        onChange={(e) => setExactRoomName(e.target.value)}
                      />
                    </label>
                    <button type="submit" className="fm-btn fm-btn-primary">
                      <Plus size={14} aria-hidden="true" />
                      <span>{t("inspector.placeRoom")}</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {activeTool === "opening" && onSelectOpeningKind && (
            <div className="fm-editor-subpill" role="group" aria-label={t("editor.toolOpening")}>
              {(
                [
                  ["window", "editor.openingWindow"],
                  ["door", "editor.openingDoor"],
                  ["terrace_single", "editor.openingTerraceSingle"],
                  ["terrace_double", "editor.openingTerraceDouble"],
                ] as const
              ).map(([kind, labelKey]) => (
                <button
                  key={kind}
                  type="button"
                  className={`fm-subpill-btn ${openingKind === kind ? "is-active" : ""}`}
                  aria-pressed={openingKind === kind}
                  onClick={() => onSelectOpeningKind(kind)}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
          )}

          {activeTool === "zone" && onSelectZoneDrawMode && (
            <div className="fm-editor-subpill" role="group" aria-label={t("editor.toolZone")}>
              <button
                type="button"
                className={`fm-subpill-btn ${zoneDrawMode === "rect" ? "is-active" : ""}`}
                aria-pressed={zoneDrawMode === "rect"}
                onClick={() => onSelectZoneDrawMode("rect")}
              >
                {t("editor.zoneRect")}
              </button>
              <button
                type="button"
                className={`fm-subpill-btn ${zoneDrawMode === "polygon" ? "is-active" : ""}`}
                aria-pressed={zoneDrawMode === "polygon"}
                onClick={() => onSelectZoneDrawMode("polygon")}
              >
                {t("editor.zonePolygon")}
              </button>
            </div>
          )}

          {activeTool === "furniture" && onSelectCatalogId && (
            <FurnitureCatalogBar
              t={t}
              selectedCatalogId={selectedCatalogId}
              onSelectCatalogId={onSelectCatalogId}
            />
          )}
        </div>
      )}

      {/* Live typed wall-length badge (top-center when typing meters with Wall tool) */}
      {typedLengthBuffer && (
        <div className="fm-live-length-floating" role="status" aria-live="polite">
          <span className="fm-live-length-badge">
            {t("editor.liveLength", { value: typedLengthBuffer })}
          </span>
        </div>
      )}

      {/* Desktop: Bottom-left floating canvas pill | Mobile: Slim top-left Undo/Snap/Fit pill */}
      <div
        className={`fm-canvas-pill ${blueprintPopoverOpen ? "is-popover-open" : ""}`}
        role="toolbar"
        aria-label={t("editor.canvasControlsAria")}
        onPointerDown={stopPointer}
        onWheel={stopWheel}
      >
        {onUndo && onRedo && (
          <>
            <button
              type="button"
              className="fm-canvas-pill-btn fm-canvas-pill-icon"
              disabled={!canUndo}
              onClick={onUndo}
              title={t("editor.undoTooltip")}
              aria-label={t("editor.undo")}
            >
              <Undo2 size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="fm-canvas-pill-btn fm-canvas-pill-icon"
              disabled={!canRedo}
              onClick={onRedo}
              title={t("editor.redoTooltip")}
              aria-label={t("editor.redo")}
            >
              <Redo2 size={15} aria-hidden="true" />
            </button>
            <span className="fm-canvas-pill-divider" aria-hidden="true" />
          </>
        )}

        <button
          type="button"
          className={`fm-canvas-pill-btn fm-canvas-pill-snap ${gridSnap ? "is-active" : ""}`}
          aria-pressed={gridSnap}
          onClick={onToggleGridSnap}
          title={t("editor.gridSnap")}
          aria-label={t("editor.gridSnap")}
        >
          <Magnet size={15} aria-hidden="true" />
          <span className="fm-canvas-pill-snap-label">{t("editor.gridSnap")}</span>
        </button>

        {floorId &&
          onToggleBlueprintPopover &&
          onCloseBlueprintPopover &&
          onUploadBlueprint &&
          onUpdateBlueprint &&
          onDeleteBlueprint && (
            <div ref={blueprintContainerRef} className="fm-blueprint-pill-anchor">
              <button
                type="button"
                className={`fm-canvas-pill-btn fm-canvas-pill-icon fm-canvas-pill-blueprint ${
                  blueprintPopoverOpen || blueprint ? "is-active" : ""
                }`}
                aria-expanded={blueprintPopoverOpen}
                aria-haspopup="dialog"
                onClick={onToggleBlueprintPopover}
                title={t("blueprint.buttonTooltip")}
                aria-label={t("blueprint.title")}
              >
                <ImageIcon size={15} aria-hidden="true" />
                {blueprint && (
                  <span
                    className={`fm-blueprint-pill-dot ${
                      blueprint.calibrated ? "is-calibrated" : "is-uncalibrated"
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>

              {blueprintPopoverOpen && (
                <BlueprintPopover
                  t={t}
                  floorId={floorId}
                  blueprint={blueprint}
                  onClose={onCloseBlueprintPopover}
                  onUploadBlueprint={onUploadBlueprint}
                  onUpdateBlueprint={onUpdateBlueprint}
                  onDeleteBlueprint={onDeleteBlueprint}
                  onPreviewOpacity={onPreviewBlueprintOpacity}
                  onStartCalibration={onStartBlueprintCalibration}
                />
              )}
            </div>
          )}

        <span className="fm-canvas-pill-divider" aria-hidden="true" />

        <div className="fm-canvas-pill-zoom">
          <button
            type="button"
            className="fm-canvas-pill-btn fm-canvas-pill-icon"
            onClick={onZoomOut}
            title={t("editor.zoomOut")}
            aria-label={t("editor.zoomOut")}
          >
            <ZoomOut size={15} aria-hidden="true" />
          </button>
          <span className="fm-zoom-label">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            className="fm-canvas-pill-btn fm-canvas-pill-icon"
            onClick={onZoomIn}
            title={t("editor.zoomIn")}
            aria-label={t("editor.zoomIn")}
          >
            <ZoomIn size={15} aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          className="fm-canvas-pill-btn fm-canvas-pill-icon"
          onClick={onFitView}
          title={t("editor.resetView")}
          aria-label={t("editor.resetView")}
        >
          <Maximize2 size={15} aria-hidden="true" />
        </button>

        {isDevMode && onResetDemo && (
          <>
            <span className="fm-canvas-pill-divider" aria-hidden="true" />
            <button
              type="button"
              className="fm-canvas-pill-btn fm-canvas-pill-icon"
              onClick={onResetDemo}
              title={t("summary.resetDemo")}
              aria-label={t("summary.resetDemo")}
            >
              <RotateCcw size={15} aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </>
  );
});
