import { useEffect, useRef, useState } from "react";
import type {
  BinarySensorOption,
  ClimateSensorOption,
  ComputedFlowerStatus,
  Floor,
  Flower,
  OpeningStateReading,
  PlaceableItem,
  RoomClimateReadings,
  SaveFloorplanInput,
  UpsertFlowerInput,
  UpsertPlaceableInput,
  WallOpeningKind,
  ZoneClimateReadings,
} from "../../api/types";
import type { Translator } from "../../i18n";
import { CompassWidget } from "./CompassWidget";
import {
  EditorToolbar,
  type EditorTool,
  type ZoneDrawMode,
} from "./EditorToolbar";
import { FurnitureCatalogBar } from "./FurnitureCatalogBar";
import { InspectorPanel, type EditorSelection } from "./InspectorPanel";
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
  onUpsertPlaceable?: (
    input: UpsertPlaceableInput,
  ) => Promise<PlaceableItem | null>;
  onDeletePlaceable?: (placeableId: string) => Promise<void>;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onWaterFlower: (flowerId: string) => Promise<void>;
  onOpenFlowerMenu: (
    flowerId: string,
    anchor: { x: number; y: number },
  ) => void;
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
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onWaterFlower,
  onOpenFlowerMenu,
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
  const [selection, setSelection] = useState<EditorSelection>(null);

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
    pan: viewportState.pan,
    setPan: viewportState.setPan,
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
    onOpenFlowerMenu,
    canUndo,
    canRedo,
    onUndo,
    onRedo,
  });

  // Re-fit view and clear transient tool state when switching floors
  const lastFittedFloorRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastFittedFloorRef.current !== floor.id) {
      lastFittedFloorRef.current = floor.id;
      setSelection(null);
      interactions.clearTransientState();
      viewportState.fitView();
    }
  }, [floor.id, interactions.clearTransientState, viewportState.fitView]);

  return (
    <div className="fm-editor-shell">
      <EditorToolbar
        t={t}
        activeTool={activeTool}
        onSelectTool={(tool) => {
          setActiveTool(tool);
          interactions.clearTransientState();
        }}
        openingKind={openingKind}
        onSelectOpeningKind={(kind) => {
          setOpeningKind(kind);
          interactions.clearHoverOpeningPreview();
        }}
        zoneDrawMode={zoneDrawMode}
        onSelectZoneDrawMode={(mode) => {
          setZoneDrawMode(mode);
          interactions.clearZoneDraft();
        }}
        gridSnap={gridSnap}
        onToggleGridSnap={() => setGridSnap((prev) => !prev)}
        zoom={viewportState.zoom}
        onZoomIn={viewportState.zoomIn}
        onZoomOut={viewportState.zoomOut}
        onFitView={viewportState.fitView}
        typedLengthBuffer={interactions.typedLength}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
      />

      {activeTool === "furniture" && (
        <FurnitureCatalogBar
          t={t}
          selectedCatalogId={selectedCatalogId}
          onSelectCatalogId={setSelectedCatalogId}
        />
      )}

      <div className="fm-editor-workspace">
        <div className="fm-canvas-wrap">
          <svg
            ref={viewportState.svgRef}
            className={`fm-canvas fm-cursor-${activeTool}`}
            aria-label={t("editor.canvasAria")}
            onWheel={viewportState.handleWheel}
            onPointerDown={interactions.handleCanvasPointerDown}
            onPointerMove={interactions.handleCanvasPointerMove}
            onPointerUp={interactions.handleCanvasPointerUp}
            onDoubleClick={interactions.handleCanvasDoubleClick}
            onPointerLeave={interactions.handleCanvasPointerLeave}
          >
            <EditorGridLayer
              gridLines={viewportState.gridLines}
              viewport={viewportState.viewport}
            />

            <EditorRoomsZonesLayer
              floor={floor}
              effectiveVertices={interactions.effectiveVertices}
              activeTool={activeTool}
              selection={selection}
              draggingZoneVertex={interactions.draggingZoneVertex}
              draggingZoneBody={interactions.draggingZoneBody}
              worldToScreen={viewportState.worldToScreen}
              validateZonePoints={mutations.validateZonePoints}
              onSelectRoom={(roomId) =>
                setSelection({ kind: "room", id: roomId })
              }
              onStartZoneBodyDrag={interactions.startZoneBodyDrag}
              onStartZoneVertexDrag={interactions.startZoneVertexDrag}
              onUpdateZone={mutations.handleUpdateZone}
            />

            <EditorWallsLayer
              floor={floor}
              effectiveVertices={interactions.effectiveVertices}
              scale={viewportState.scale}
              activeTool={activeTool}
              selection={selection}
              draggingOpening={interactions.draggingOpening}
              hoverOpeningPreview={interactions.hoverOpeningPreview}
              worldToScreen={viewportState.worldToScreen}
              onSelectWall={(wallId) =>
                setSelection({ kind: "wall", id: wallId })
              }
              onStartOpeningDrag={interactions.startOpeningDrag}
              onStartVertexDrag={interactions.startVertexDrag}
            />

            <EditorItemsLayer
              placeables={placeables}
              flowers={flowers}
              flowerStatuses={flowerStatuses}
              scale={viewportState.scale}
              activeTool={activeTool}
              selection={selection}
              draggingFurniture={interactions.draggingFurniture}
              rotatingFurniture={interactions.rotatingFurniture}
              draggingFlower={interactions.draggingFlower}
              worldToScreen={viewportState.worldToScreen}
              onStartFurnitureDrag={interactions.startFurnitureDrag}
              onStartFurnitureRotate={interactions.startFurnitureRotate}
              onStartFlowerDrag={interactions.startFlowerDrag}
            />

            <EditorPreviewLayer
              floor={floor}
              scale={viewportState.scale}
              activeTool={activeTool}
              zoneDrawMode={zoneDrawMode}
              selectedCatalogId={selectedCatalogId}
              wallAnchor={interactions.wallAnchor}
              cursorWorld={interactions.cursorWorld}
              typedLength={interactions.typedLength}
              roomDrag={interactions.roomDrag}
              zoneRectDrag={interactions.zoneRectDrag}
              zonePolyDraft={interactions.zonePolyDraft}
              worldToScreen={viewportState.worldToScreen}
              validateZonePoints={mutations.validateZonePoints}
            />
          </svg>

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
        </div>

        <InspectorPanel
          t={t}
          floor={floor}
          flowers={flowers}
          placeables={placeables}
          flowerStatuses={flowerStatuses}
          selection={selection}
          activeTool={activeTool}
          onResizeWall={mutations.handleResizeWall}
          onDeleteWall={mutations.handleDeleteWall}
          onSetWallColor={mutations.handleSetWallColor}
          onSelectOpening={(wallId, openingId) => {
            setSelection({ kind: "opening", wallId, id: openingId });
          }}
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
          onAddExactRoom={mutations.handleAddExactRoom}
          onUpdateFlower={mutations.handleUpdateFlower}
          onWaterFlower={(flowerId) => void onWaterFlower(flowerId)}
          onDeleteFlower={(flowerId) => {
            void onDeleteFlower(flowerId);
            setSelection(null);
          }}
          onOpenFlowerDetails={onOpenFlowerDetails}
          onUpsertPlaceable={(input) => {
            if (onUpsertPlaceable) {
              void onUpsertPlaceable(input);
            }
          }}
          onDeletePlaceable={(placeableId) => {
            if (onDeletePlaceable) {
              void onDeletePlaceable(placeableId);
            }
            setSelection(null);
          }}
          isDevMode={isDevMode}
          onResetDemo={onResetDemo}
        />
      </div>
    </div>
  );
}
