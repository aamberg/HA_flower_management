import { memo } from "react";
import {
  Armchair,
  DoorOpen,
  Flower2,
  Magnet,
  Maximize2,
  MousePointer2,
  PenTool,
  Pentagon,
  Redo2,
  Square,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { WallOpeningKind } from "../../api/types";
import type { Translator } from "../../i18n";

export type EditorTool =
  | "select"
  | "room"
  | "wall"
  | "opening"
  | "zone"
  | "furniture"
  | "flower";
export type ZoneDrawMode = "rect" | "polygon";

export interface EditorToolbarProps {
  t: Translator;
  activeTool: EditorTool;
  onSelectTool: (tool: EditorTool) => void;
  openingKind?: WallOpeningKind;
  onSelectOpeningKind?: (kind: WallOpeningKind) => void;
  zoneDrawMode?: ZoneDrawMode;
  onSelectZoneDrawMode?: (mode: ZoneDrawMode) => void;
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
}

export const EditorToolbar = memo(function EditorToolbar({
  t,
  activeTool,
  onSelectTool,
  openingKind = "window",
  onSelectOpeningKind,
  zoneDrawMode = "rect",
  onSelectZoneDrawMode,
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
}: EditorToolbarProps) {
  const hintKey =
    activeTool === "room"
      ? "editor.hintRoom"
      : activeTool === "wall"
        ? "editor.hintWall"
        : activeTool === "opening"
          ? "editor.hintOpening"
          : activeTool === "zone"
            ? zoneDrawMode === "polygon"
              ? "editor.hintZonePolygon"
              : "editor.hintZoneRect"
            : activeTool === "furniture"
              ? "editor.hintFurniture"
              : activeTool === "flower"
                ? "editor.hintFlower"
                : "editor.hintSelect";

  return (
    <div className="fm-editor-toolbar">
      <div className="fm-toolbar-group" role="toolbar" aria-label={t("views.editor")}>
        <button
          type="button"
          className={`fm-btn ${activeTool === "select" ? "fm-btn-primary" : ""}`}
          aria-pressed={activeTool === "select"}
          onClick={() => onSelectTool("select")}
        >
          <MousePointer2 size={14} aria-hidden="true" />
          <span>{t("editor.toolSelect")}</span>
        </button>
        <button
          type="button"
          className={`fm-btn ${activeTool === "room" ? "fm-btn-primary" : ""}`}
          aria-pressed={activeTool === "room"}
          onClick={() => onSelectTool("room")}
        >
          <Square size={14} aria-hidden="true" />
          <span>{t("editor.toolRoom")}</span>
        </button>
        <button
          type="button"
          className={`fm-btn ${activeTool === "wall" ? "fm-btn-primary" : ""}`}
          aria-pressed={activeTool === "wall"}
          onClick={() => onSelectTool("wall")}
        >
          <PenTool size={14} aria-hidden="true" />
          <span>{t("editor.toolWall")}</span>
        </button>
        <button
          type="button"
          className={`fm-btn ${activeTool === "opening" ? "fm-btn-primary" : ""}`}
          aria-pressed={activeTool === "opening"}
          onClick={() => onSelectTool("opening")}
        >
          <DoorOpen size={14} aria-hidden="true" />
          <span>{t("editor.toolOpening")}</span>
        </button>
        <button
          type="button"
          className={`fm-btn ${activeTool === "zone" ? "fm-btn-primary" : ""}`}
          aria-pressed={activeTool === "zone"}
          onClick={() => onSelectTool("zone")}
        >
          <Pentagon size={14} aria-hidden="true" />
          <span>{t("editor.toolZone")}</span>
        </button>
        <button
          type="button"
          className={`fm-btn ${activeTool === "furniture" ? "fm-btn-primary" : ""}`}
          aria-pressed={activeTool === "furniture"}
          onClick={() => onSelectTool("furniture")}
        >
          <Armchair size={14} aria-hidden="true" />
          <span>{t("editor.toolFurniture")}</span>
        </button>
        <button
          type="button"
          className={`fm-btn ${activeTool === "flower" ? "fm-btn-primary" : ""}`}
          aria-pressed={activeTool === "flower"}
          onClick={() => onSelectTool("flower")}
        >
          <Flower2 size={14} aria-hidden="true" />
          <span>{t("editor.toolFlower")}</span>
        </button>

        {activeTool === "opening" && onSelectOpeningKind && (
          <>
            <span className="fm-toolbar-divider" aria-hidden="true" />
            <div
              className="fm-segmented"
              role="group"
              aria-label={t("editor.toolOpening")}
            >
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
                  className={`fm-btn fm-btn-compact ${openingKind === kind ? "fm-btn-active" : ""}`}
                  aria-pressed={openingKind === kind}
                  onClick={() => onSelectOpeningKind(kind)}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
          </>
        )}

        {activeTool === "zone" && onSelectZoneDrawMode && (
          <>
            <span className="fm-toolbar-divider" aria-hidden="true" />
            <div className="fm-segmented" role="group" aria-label={t("editor.toolZone")}>
              <button
                type="button"
                className={`fm-btn fm-btn-compact ${zoneDrawMode === "rect" ? "fm-btn-active" : ""}`}
                aria-pressed={zoneDrawMode === "rect"}
                onClick={() => onSelectZoneDrawMode("rect")}
              >
                {t("editor.zoneRect")}
              </button>
              <button
                type="button"
                className={`fm-btn fm-btn-compact ${zoneDrawMode === "polygon" ? "fm-btn-active" : ""}`}
                aria-pressed={zoneDrawMode === "polygon"}
                onClick={() => onSelectZoneDrawMode("polygon")}
              >
                {t("editor.zonePolygon")}
              </button>
            </div>
          </>
        )}

        <span className="fm-toolbar-divider" aria-hidden="true" />

        <button
          type="button"
          className={`fm-btn ${gridSnap ? "fm-btn-active" : ""}`}
          aria-pressed={gridSnap}
          onClick={onToggleGridSnap}
          title={t("editor.gridSnap")}
        >
          <Magnet size={14} aria-hidden="true" />
          <span>{t("editor.gridSnap")}</span>
        </button>
      </div>

      <div className="fm-toolbar-hint">
        {typedLengthBuffer ? (
          <span className="fm-live-length-badge">
            {t("editor.liveLength", { value: typedLengthBuffer })}
          </span>
        ) : (
          <span>{t(hintKey)}</span>
        )}
      </div>

      <div className="fm-toolbar-group">
        {onUndo && onRedo && (
          <>
            <button
              type="button"
              className="fm-btn fm-btn-icon"
              disabled={!canUndo}
              onClick={onUndo}
              title={t("editor.undoTooltip")}
              aria-label={t("editor.undo")}
            >
              <Undo2 size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="fm-btn fm-btn-icon"
              disabled={!canRedo}
              onClick={onRedo}
              title={t("editor.redoTooltip")}
              aria-label={t("editor.redo")}
            >
              <Redo2 size={14} aria-hidden="true" />
            </button>
            <span className="fm-toolbar-divider" aria-hidden="true" />
          </>
        )}
        <button
          type="button"
          className="fm-btn fm-btn-icon"
          onClick={onZoomOut}
          title={t("editor.zoomOut")}
          aria-label={t("editor.zoomOut")}
        >
          <ZoomOut size={14} aria-hidden="true" />
        </button>
        <span className="fm-zoom-label">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="fm-btn fm-btn-icon"
          onClick={onZoomIn}
          title={t("editor.zoomIn")}
          aria-label={t("editor.zoomIn")}
        >
          <ZoomIn size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="fm-btn fm-btn-icon"
          onClick={onFitView}
          title={t("editor.resetView")}
          aria-label={t("editor.resetView")}
        >
          <Maximize2 size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
});
