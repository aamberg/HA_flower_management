import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  BinarySensorOption,
  ClimateSensorOption,
  ComputedFlowerStatus,
  Floor,
  FloorBlueprint,
  Flower,
  OpeningStateReading,
  PlaceableItem,
  RoomClimateReadings,
  SaveFloorplanInput,
  UpdateBlueprintInput,
  UpsertFlowerInput,
  UpsertPlaceableInput,
  WallOpeningKind,
  ZoneClimateReadings,
} from "../../api/types";
import type { Translator } from "../../i18n";
import { blurActiveEditableInRoot, isEditableKeyboardEvent } from "../../utils/keyboard";
import { BlueprintCalibrationBar } from "./BlueprintCalibrationBar";
import { CompassWidget } from "./CompassWidget";
import { EditorToolbar, type EditorTool, type ZoneDrawMode } from "./EditorToolbar";
import { InspectorPanel, type EditorSelection } from "./InspectorPanel";
import { EditorBlueprintLayer } from "./layers/EditorBlueprintLayer";
import { EditorGridLayer } from "./layers/EditorGridLayer";
import { EditorItemsLayer } from "./layers/EditorItemsLayer";
import { EditorPreviewLayer } from "./layers/EditorPreviewLayer";
import { EditorRoomsZonesLayer } from "./layers/EditorRoomsZonesLayer";
import { EditorWallsLayer } from "./layers/EditorWallsLayer";
import { useEditorInteractions } from "./useEditorInteractions";
import { useEditorViewport } from "./useEditorViewport";
import { useFloorplanMutations } from "./useFloorplanMutations";

export interface FloorplanEditor2DProps {
  t: Translator;
  floor: Floor;
  flowers: Flower[];
  placeables?: PlaceableItem[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  roomClimate: Record<string, RoomClimateReadings>;
  zoneClimate: Record<string, ZoneClimateReadings>;
  openingStates?: Record<string, OpeningStateReading>;
  temperatureSensors: ClimateSensorOption[];
  humiditySensors: ClimateSensorOption[];
  openingSensors?: BinarySensorOption[];
  onSaveFloorplan: (input: SaveFloorplanInput) => Promise<void>;
  onUpsertFlower: (input: UpsertFlowerInput) => Promise<Flower | null>;
  onDeleteFlower: (flowerId: string) => Promise<void>;
  onUpsertPlaceable?: (input: UpsertPlaceableInput) => Promise<PlaceableItem | null>;
  onDeletePlaceable?: (placeableId: string) => Promise<void>;
  onUploadBlueprint?: (floorId: string, file: File) => Promise<FloorBlueprint | null>;
  getBlueprintUrl?: (blueprintId: string) => Promise<string>;
  onUpdateBlueprint?: (input: UpdateBlueprintInput) => Promise<FloorBlueprint | null>;
  onDeleteBlueprint?: (floorId: string) => Promise<void>;
  openBlueprintSignal?: number;
  onBlueprintPopoverOpenChange?: (open: boolean) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onWaterFlower: (flowerId: string) => Promise<void>;
  onOpenFlowerDetails: (flowerId: string) => void;
  isDevMode: boolean;
  onResetDemo?: () => void;
}

export function FloorplanEditor2D({
  t,
  floor,
  flowers,
  placeables = [],
  flowerStatuses,
  roomClimate,
  zoneClimate,
  openingStates = {},
  temperatureSensors,
  humiditySensors,
  openingSensors = [],
  onSaveFloorplan,
  onUpsertFlower,
  onDeleteFlower,
  onUpsertPlaceable,
  onDeletePlaceable,
  onUploadBlueprint,
  getBlueprintUrl,
  onUpdateBlueprint,
  onDeleteBlueprint,
  openBlueprintSignal = 0,
  onBlueprintPopoverOpenChange,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onWaterFlower,
  onOpenFlowerDetails,
  isDevMode,
  onResetDemo,
}: FloorplanEditor2DProps) {
  const [activeTool, setActiveTool] = useState<EditorTool>("select");
  const [selectedCatalogId, setSelectedCatalogId] = useState("dining_table");
  const [openingKind, setOpeningKind] = useState<WallOpeningKind>("window");
  const [zoneDrawMode, setZoneDrawMode] = useState<ZoneDrawMode>("rect");
  const [zoneError, setZoneError] = useState<string | null>(null);
  const [gridSnap, setGridSnap] = useState(true);
  const [shiftHeld, setShiftHeld] = useState(false);
  const [selection, setSelection] = useState<EditorSelection>(null);
  const [blueprintPopoverOpen, setBlueprintPopoverOpen] = useState(false);
  const [blueprintOpacityOverride, setBlueprintOpacityOverride] = useState<number | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Shift" && !isEditableKeyboardEvent(e)) {
        setShiftHeld(true);
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === "Shift") {
        setShiftHeld(false);
      }
    };
    const clearShift = () => setShiftHeld(false);
    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        clearShift();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", clearShift);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", clearShift);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    onBlueprintPopoverOpenChange?.(blueprintPopoverOpen);
  }, [blueprintPopoverOpen, onBlueprintPopoverOpenChange]);

  useEffect(() => {
    return () => {
      onBlueprintPopoverOpenChange?.(false);
    };
  }, [onBlueprintPopoverOpenChange]);

  const lastBlueprintSignalRef = useRef(openBlueprintSignal);
  useEffect(() => {
    if (openBlueprintSignal !== lastBlueprintSignalRef.current) {
      lastBlueprintSignalRef.current = openBlueprintSignal;
      if (openBlueprintSignal > 0) {
        setBlueprintPopoverOpen(true);
      }
    }
  }, [openBlueprintSignal]);

  const isCoarsePointer = useMemo(
    () =>
      typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true,
    [],
  );

  const viewportState = useEditorViewport({ floor, gridSnap });

  const mutations = useFloorplanMutations({
    t,
    floor,
    onSaveFloorplan,
    onUpsertFlower,
    setSelection,
    setActiveTool,
    setZoneError,
  });

  const interactions = useEditorInteractions({
    t,
    floor,
    flowers,
    placeables,
    svgRef: viewportState.svgRef,
    liveViewportRef: viewportState.liveViewportRef,
    refreshSvgRect: viewportState.refreshSvgRect,
    getSvgRect: viewportState.getSvgRect,
    applyImperativePan: viewportState.applyImperativePan,
    applyImperativeGesture: viewportState.applyImperativeGesture,
    commitViewport: viewportState.commitViewport,
    worldToScreen: viewportState.worldToScreen,
    screenToWorld: viewportState.screenToWorld,
    resolveSnappedPoint: viewportState.resolveSnappedPoint,
    findNearestWall: viewportState.findNearestWall,
    activeTool,
    setActiveTool,
    selectedCatalogId,
    openingKind,
    zoneDrawMode,
    gridSnap,
    selection,
    setSelection,
    setZoneError,
    commitGraph: mutations.commitGraph,
    commitWalls: mutations.commitWalls,
    commitNewZone: mutations.commitNewZone,
    handleUpdateZone: mutations.handleUpdateZone,
    handleDeleteZone: mutations.handleDeleteZone,
    handleUpdateOpening: mutations.handleUpdateOpening,
    handleDeleteOpening: mutations.handleDeleteOpening,
    onUpsertFlower,
    onDeleteFlower,
    onUpsertPlaceable,
    onDeletePlaceable,
    onUpdateBlueprint,
    canUndo,
    canRedo,
    onUndo,
    onRedo,
  });

  // Stabilized callbacks for memoized child components
  const handleSelectTool = useCallback(
    (tool: EditorTool) => {
      setActiveTool(tool);
      interactions.cancelInteraction();
    },
    [interactions.cancelInteraction],
  );

  const handleSelectOpeningKind = useCallback(
    (kind: WallOpeningKind) => {
      setOpeningKind(kind);
      interactions.clearHoverOpeningPreview();
    },
    [interactions.clearHoverOpeningPreview],
  );

  const handleSelectZoneDrawMode = useCallback(
    (mode: ZoneDrawMode) => {
      setZoneDrawMode(mode);
      interactions.clearZoneDraft();
    },
    [interactions.clearZoneDraft],
  );

  const handleToggleGridSnap = useCallback(() => {
    setGridSnap((prev) => !prev);
  }, []);

  const handleToggleBlueprintPopover = useCallback(() => {
    setBlueprintPopoverOpen((prev) => !prev);
  }, []);

  const handleCloseBlueprintPopover = useCallback(() => {
    setBlueprintPopoverOpen(false);
    setBlueprintOpacityOverride(null);
  }, []);

  const handleSelectRoom = useCallback((roomId: string) => {
    setSelection({ kind: "room", id: roomId });
  }, []);

  const handleSelectWall = useCallback((wallId: string) => {
    setSelection({ kind: "wall", id: wallId });
  }, []);

  const handleSelectOpening = useCallback((wallId: string, openingId: string) => {
    setSelection({ kind: "opening", wallId, id: openingId });
  }, []);

  const handleWaterFlower = useCallback(
    (flowerId: string) => onWaterFlower(flowerId),
    [onWaterFlower],
  );

  const handleDeleteFlower = useCallback(
    (flowerId: string) => {
      void onDeleteFlower(flowerId);
      setSelection(null);
    },
    [onDeleteFlower],
  );

  const handleUpsertPlaceable = useCallback(
    (input: UpsertPlaceableInput) => {
      if (onUpsertPlaceable) {
        void onUpsertPlaceable(input);
      }
    },
    [onUpsertPlaceable],
  );

  const handleDeletePlaceable = useCallback(
    (placeableId: string) => {
      if (onDeletePlaceable) {
        void onDeletePlaceable(placeableId);
      }
      setSelection(null);
    },
    [onDeletePlaceable],
  );

  const handleCloseInspector = useCallback(() => {
    setSelection(null);
  }, []);

  const isInspectorOpen = useMemo(() => {
    if (!selection) return false;
    switch (selection.kind) {
      case "wall":
        return Boolean(floor.walls[selection.id]);
      case "opening":
        return Boolean(
          floor.walls[selection.wallId]?.openings?.some((op) => op.id === selection.id),
        );
      case "room":
        return Boolean(floor.rooms[selection.id]);
      case "zone":
        return Boolean(floor.zones?.[selection.id]);
      case "flower":
        return flowers.some((f) => f.id === selection.id);
      case "furniture":
        return placeables.some((p) => p.id === selection.id);
      default:
        return false;
    }
  }, [floor, flowers, placeables, selection]);

  // Re-fit view and clear transient tool state when switching floors
  const lastFittedFloorRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastFittedFloorRef.current !== floor.id) {
      lastFittedFloorRef.current = floor.id;
      setSelection(null);
      setBlueprintOpacityOverride(null);
      interactions.cancelInteraction();
      viewportState.fitView();
    }
  }, [floor.id, interactions.cancelInteraction, viewportState.fitView]);

  const isCalibrating = interactions.calibration !== null;
  const fineSnapActive = shiftHeld && gridSnap && !isCalibrating;
  const blueprintCalibrationSig = floor.blueprint
    ? `${floor.blueprint.id}:${floor.blueprint.rotation_deg}:${floor.blueprint.width_px}:${floor.blueprint.height_px}`
    : null;
  const activeCalibrationSigRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isCalibrating) {
      activeCalibrationSigRef.current = null;
      return;
    }
    if (!blueprintCalibrationSig || !onUpdateBlueprint) {
      activeCalibrationSigRef.current = null;
      interactions.cancelInteraction();
      return;
    }
    if (activeCalibrationSigRef.current === null) {
      activeCalibrationSigRef.current = blueprintCalibrationSig;
      return;
    }
    if (activeCalibrationSigRef.current !== blueprintCalibrationSig) {
      activeCalibrationSigRef.current = null;
      interactions.cancelInteraction();
    }
  }, [isCalibrating, blueprintCalibrationSig, onUpdateBlueprint, interactions.cancelInteraction]);
  const canvasCursorClass = isCalibrating
    ? interactions.isSpacePanning || interactions.calibration?.step === "confirm"
      ? "fm-cursor-select"
      : "fm-cursor-calibrate"
    : `fm-cursor-${activeTool}`;

  return (
    <div className="fm-editor-shell">
      <div className="fm-editor-workspace">
        <div className={`fm-canvas-wrap ${isInspectorOpen ? "is-inspector-open" : ""}`}>
          <svg
            ref={viewportState.svgRef}
            className={`fm-canvas ${canvasCursorClass}`}
            aria-label={t("editor.canvasAria")}
            onWheel={viewportState.handleWheel}
            onPointerDownCapture={(e) => blurActiveEditableInRoot(e.currentTarget)}
            onPointerDown={interactions.handleCanvasPointerDown}
            onPointerMove={interactions.handleCanvasPointerMove}
            onPointerUp={interactions.handleCanvasPointerUp}
            onPointerCancel={interactions.handleCanvasPointerCancel}
            onDoubleClick={interactions.handleCanvasDoubleClick}
            onPointerLeave={interactions.handleCanvasPointerLeave}
          >
            <EditorGridLayer
              viewport={viewportState.viewport}
              zoom={viewportState.zoom}
              scale={viewportState.scale}
              pan={viewportState.pan}
              fineSnap={fineSnapActive}
              axisRulers={viewportState.axisRulers}
              minorPatternRef={viewportState.minorPatternRef}
              majorPatternRef={viewportState.majorPatternRef}
            />

            <g
              ref={viewportState.cameraGroupRef}
              transform={`translate(${viewportState.pan.x}, ${viewportState.pan.y})`}
            >
              <g
                className={isCalibrating ? "fm-canvas-layers-disabled" : undefined}
                pointerEvents={isCalibrating ? "none" : undefined}
              >
                {getBlueprintUrl && (
                  <EditorBlueprintLayer
                    floorId={floor.id}
                    blueprint={floor.blueprint}
                    scale={viewportState.scale}
                    activeTool={activeTool}
                    isBlueprintPopoverOpen={blueprintPopoverOpen}
                    isCalibrating={isCalibrating}
                    opacityOverride={blueprintOpacityOverride}
                    getBlueprintUrl={getBlueprintUrl}
                    onStartBlueprintDrag={interactions.startBlueprintDrag}
                  />
                )}

                <EditorRoomsZonesLayer
                  floor={floor}
                  effectiveVertices={interactions.effectiveVertices}
                  scale={viewportState.scale}
                  activeTool={activeTool}
                  selection={selection}
                  isCoarsePointer={isCoarsePointer}
                  draggingZoneVertex={interactions.draggingZoneVertex}
                  draggingZoneBody={interactions.draggingZoneBody}
                  worldToCanvas={viewportState.worldToCanvas}
                  validateZonePoints={mutations.validateZonePoints}
                  onSelectRoom={handleSelectRoom}
                  onStartZoneBodyDrag={interactions.startZoneBodyDrag}
                  onStartZoneVertexDrag={interactions.startZoneVertexDrag}
                  onUpdateZone={mutations.handleUpdateZone}
                />

                <EditorWallsLayer
                  floor={floor}
                  effectiveVertices={interactions.effectiveVertices}
                  scale={viewportState.scale}
                  lod={viewportState.lod}
                  isCoarsePointer={isCoarsePointer}
                  activeTool={activeTool}
                  selection={selection}
                  draggingOpening={interactions.draggingOpening}
                  hoverOpeningPreview={interactions.hoverOpeningPreview}
                  worldToCanvas={viewportState.worldToCanvas}
                  onSelectWall={handleSelectWall}
                  onStartOpeningDrag={interactions.startOpeningDrag}
                  onStartVertexDrag={interactions.startVertexDrag}
                />

                <EditorItemsLayer
                  placeables={placeables}
                  flowers={flowers}
                  flowerStatuses={flowerStatuses}
                  scale={viewportState.scale}
                  lod={viewportState.lod}
                  isCoarsePointer={isCoarsePointer}
                  activeTool={activeTool}
                  selection={selection}
                  draggingFurniture={interactions.draggingFurniture}
                  rotatingFurniture={interactions.rotatingFurniture}
                  draggingFlower={interactions.draggingFlower}
                  worldToCanvas={viewportState.worldToCanvas}
                  onStartFurnitureDrag={interactions.startFurnitureDrag}
                  onStartFurnitureRotate={interactions.startFurnitureRotate}
                  onStartFlowerDrag={interactions.startFlowerDrag}
                />
              </g>

              <EditorPreviewLayer
                floor={floor}
                scale={viewportState.scale}
                activeTool={activeTool}
                zoneDrawMode={zoneDrawMode}
                selectedCatalogId={selectedCatalogId}
                isCoarsePointer={isCoarsePointer}
                wallAnchor={interactions.wallAnchor}
                cursorWorld={interactions.cursorWorld}
                typedLength={interactions.typedLength}
                roomDrag={interactions.roomDrag}
                zoneRectDrag={interactions.zoneRectDrag}
                zonePolyDraft={interactions.zonePolyDraft}
                calibration={interactions.calibration}
                onStartCalibrationEndpointDrag={interactions.startCalibrationEndpointDrag}
                worldToCanvas={viewportState.worldToCanvas}
                validateZonePoints={mutations.validateZonePoints}
              />
            </g>
          </svg>

          {fineSnapActive && (
            <div
              className={`fm-fine-snap-floating ${interactions.typedLength ? "is-below-length" : ""}`}
              role="status"
              aria-live="polite"
            >
              <span className="fm-fine-snap-pill">{t("editor.fineSnapBadge")}</span>
            </div>
          )}

          {interactions.calibration && floor.blueprint && onUpdateBlueprint && (
            <BlueprintCalibrationBar
              t={t}
              floorId={floor.id}
              blueprint={floor.blueprint}
              calibration={interactions.calibration}
              onApply={onUpdateBlueprint}
              onReset={interactions.resetBlueprintCalibration}
              onCancel={interactions.cancelInteraction}
            />
          )}

          <EditorToolbar
            t={t}
            activeTool={activeTool}
            onSelectTool={handleSelectTool}
            openingKind={openingKind}
            onSelectOpeningKind={handleSelectOpeningKind}
            zoneDrawMode={zoneDrawMode}
            onSelectZoneDrawMode={handleSelectZoneDrawMode}
            selectedCatalogId={selectedCatalogId}
            onSelectCatalogId={setSelectedCatalogId}
            onAddExactRoom={mutations.handleAddExactRoom}
            gridSnap={gridSnap}
            onToggleGridSnap={handleToggleGridSnap}
            zoom={viewportState.zoom}
            onZoomIn={viewportState.zoomIn}
            onZoomOut={viewportState.zoomOut}
            onFitView={viewportState.fitView}
            typedLengthBuffer={interactions.typedLength}
            floorId={floor.id}
            blueprint={floor.blueprint}
            blueprintPopoverOpen={blueprintPopoverOpen}
            onToggleBlueprintPopover={handleToggleBlueprintPopover}
            onCloseBlueprintPopover={handleCloseBlueprintPopover}
            onUploadBlueprint={onUploadBlueprint}
            onUpdateBlueprint={onUpdateBlueprint}
            onDeleteBlueprint={onDeleteBlueprint}
            onPreviewBlueprintOpacity={setBlueprintOpacityOverride}
            onStartBlueprintCalibration={
              onUpdateBlueprint ? interactions.startBlueprintCalibration : undefined
            }
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={interactions.handleUndo}
            onRedo={interactions.handleRedo}
            isDevMode={isDevMode}
            onResetDemo={onResetDemo}
          />

          <CompassWidget
            t={t}
            angleDeg={floor.north_angle_deg ?? 0}
            onChange={mutations.handleSetNorthAngle}
          />
          {zoneError && (
            <div className="fm-zone-error-toast" role="alert">
              {zoneError}
            </div>
          )}

          {isInspectorOpen && (
            <InspectorPanel
              t={t}
              floor={floor}
              flowers={flowers}
              placeables={placeables}
              flowerStatuses={flowerStatuses}
              selection={selection}
              onClose={handleCloseInspector}
              onResizeWall={mutations.handleResizeWall}
              onDeleteWall={mutations.handleDeleteWall}
              onSetWallColor={mutations.handleSetWallColor}
              onSelectOpening={handleSelectOpening}
              onUpdateOpening={mutations.handleUpdateOpening}
              onDeleteOpening={mutations.handleDeleteOpening}
              onRenameRoom={mutations.handleRenameRoom}
              onSetRoomColor={mutations.handleSetRoomColor}
              onSetRoomClimate={mutations.handleSetRoomClimate}
              roomClimate={roomClimate}
              zoneClimate={zoneClimate}
              openingStates={openingStates}
              temperatureSensors={temperatureSensors}
              humiditySensors={humiditySensors}
              openingSensors={openingSensors}
              onUpdateZone={mutations.handleUpdateZone}
              onDeleteZone={mutations.handleDeleteZone}
              zoneError={zoneError}
              onUpdateFlower={mutations.handleUpdateFlower}
              onWaterFlower={handleWaterFlower}
              onDeleteFlower={handleDeleteFlower}
              onOpenFlowerDetails={onOpenFlowerDetails}
              onUpsertPlaceable={handleUpsertPlaceable}
              onDeletePlaceable={handleDeletePlaceable}
            />
          )}
        </div>
      </div>
    </div>
  );
}
