import { Compass, Layers } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ComputedFlowerStatus,
  Floor,
  Flower,
  HomeLocation,
  Language,
  OpeningStateReading,
  PlaceableItem,
  RoomClimateReadings,
  ThemeMode,
  UpsertFlowerInput,
  WaterBatchEventRef,
  ZoneClimateReadings,
} from "../../api/types";
import {
  buildDateAtLocalMinutes,
  computeSolarPosition,
  getCurrentDateAndMinutes,
} from "../../geometry/sunPosition";
import type { WallCutawayMode } from "../../geometry/wallCutaway";
import { isDueForWateringRun } from "../../geometry/wateringRun";
import type { Translator } from "../../i18n";
import { PlantPickerMenu } from "./PlantPickerMenu";
import { type HoverTooltipState, SceneController } from "./SceneController";
import { SceneLensDock } from "./SceneLensDock";
import { SceneOverlays3D } from "./SceneOverlays3D";
import {
  buildSceneBadgeEntries,
  buildSpotPinAnchors,
  FALLBACK_LOCATION,
  type SceneLens,
} from "./sceneView3dHelpers";
import { SpotFinderCard } from "./SpotFinderCard";
import { SpotPinPopover } from "./SpotPinPopover";
import type { SpotFinderTarget } from "./spotFinderHelpers";
import { useSceneSpotFinder } from "./useSceneSpotFinder";
import { useWateringRunSession } from "./useWateringRunSession";

export type { SceneLens };

export interface SceneView3DProps {
  t: Translator;
  language?: Language;
  floor: Floor;
  allFloors?: Floor[];
  flowers: Flower[];
  allFlowers?: Flower[];
  placeables?: PlaceableItem[];
  allPlaceables?: PlaceableItem[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  roomClimate?: Record<string, RoomClimateReadings>;
  zoneClimate?: Record<string, ZoneClimateReadings>;
  openingStates?: Record<string, OpeningStateReading>;
  location?: HomeLocation;
  theme: ThemeMode;
  activeLens?: SceneLens;
  initialSpotFinderTarget?: SpotFinderTarget | null;
  onLensChange?: (lens: SceneLens) => void;
  onOpenFlowerDetails: (flowerId: string) => void;
  onSwitchFloor?: (floorId: string) => void;
  onWaterFlowersBatch?: (flowerIds: string[]) => Promise<WaterBatchEventRef[]>;
  onUnwaterFlower?: (flowerId: string, eventId: string) => Promise<void>;
  onUpsertFlower?: (input: UpsertFlowerInput) => Promise<Flower | null>;
  getPhotoUrl?: (photoId: string, size?: "full" | "thumb") => Promise<string>;
}

export function SceneView3D({
  t,
  language = "en",
  floor,
  allFloors = [],
  flowers,
  allFlowers = [],
  placeables = [],
  allPlaceables,
  flowerStatuses,
  roomClimate = {},
  zoneClimate = {},
  openingStates = {},
  location,
  theme,
  activeLens: controlledLens,
  initialSpotFinderTarget = null,
  onLensChange,
  onOpenFlowerDetails,
  onSwitchFloor,
  onWaterFlowersBatch,
  onUnwaterFlower,
  onUpsertFlower,
  getPhotoUrl,
}: SceneView3DProps) {
  const effectiveLocation = location ?? FALLBACK_LOCATION;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SceneController | null>(null);
  const roomLabelNodesRef = useRef<Map<string, HTMLElement>>(new Map());
  const zoneLabelNodesRef = useRef<Map<string, HTMLElement>>(new Map());
  const badgeNodesRef = useRef<Map<string, HTMLElement>>(new Map());
  const spotPinNodesRef = useRef<Map<string, HTMLElement>>(new Map());
  const onSelectPlantRef = useRef<(flowerId: string) => void>(onOpenFlowerDetails);

  const [wallMode, setWallMode] = useState<WallCutawayMode>("auto");
  const [internalLens, setInternalLens] = useState<SceneLens>("overview");
  const activeLens = controlledLens ?? internalLens;
  const setActiveLens = useCallback(
    (lens: SceneLens) => {
      if (onLensChange) {
        onLensChange(lens);
      } else {
        setInternalLens(lens);
      }
    },
    [onLensChange],
  );
  const sunMode = activeLens === "sun";
  const wateringMode = activeLens === "watering";
  const spotFinderMode = activeLens === "spot_finder";

  const [sunDateIso, setSunDateIso] = useState(
    () => getCurrentDateAndMinutes(effectiveLocation.time_zone).dateIso,
  );
  const [sunMinutes, setSunMinutes] = useState(
    () => getCurrentDateAndMinutes(effectiveLocation.time_zone).minutes,
  );
  const [hover, setHover] = useState<HoverTooltipState | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [pickerState, setPickerState] = useState<{
    flowerIds: string[];
    anchor: { x: number; y: number };
    activeFlowerId: string | null;
  } | null>(null);

  const isTouchDevice =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  const [realisticLight, setRealisticLight] = useState<boolean>(() => {
    if (isTouchDevice) return false;
    try {
      const stored = window.localStorage.getItem("fm_realistic_sun_light");
      return stored === null ? true : stored === "1";
    } catch {
      return true;
    }
  });

  const effectiveAllFloors = useMemo(
    () => (allFloors.length > 0 ? allFloors : [floor]),
    [allFloors, floor],
  );
  const effectiveAllFlowers = useMemo(
    () => (allFlowers.length > 0 ? allFlowers : flowers),
    [allFlowers, flowers],
  );

  const watering = useWateringRunSession({
    wateringMode,
    floorId: floor.id,
    allFloors,
    allFlowers,
    flowers,
    flowerStatuses,
    onOpenFlowerDetails,
    onWaterFlowersBatch,
    onUnwaterFlower,
  });

  const spotFinder = useSceneSpotFinder({
    t,
    language,
    spotFinderMode,
    initialSpotFinderTarget,
    floor,
    effectiveAllFloors,
    flowers,
    effectiveAllFlowers,
    placeables,
    allPlaceables,
    openingStates,
    effectiveLocation,
    roomClimate,
    zoneClimate,
    onSwitchFloor,
    onUpsertFlower,
  });

  const sunDate = useMemo(
    () => buildDateAtLocalMinutes(sunDateIso, sunMinutes, effectiveLocation.time_zone),
    [sunDateIso, sunMinutes, effectiveLocation.time_zone],
  );
  const solarPos = useMemo(
    () => computeSolarPosition(sunDate, effectiveLocation.latitude, effectiveLocation.longitude),
    [sunDate, effectiveLocation.latitude, effectiveLocation.longitude],
  );
  const rooms = useMemo(() => Object.values(floor.rooms), [floor.rooms]);
  const zones = useMemo(() => Object.values(floor.zones ?? {}), [floor.zones]);
  const badgeEntries = useMemo(
    () => buildSceneBadgeEntries(activeLens, flowers, watering.visibleAlertFlowers, flowerStatuses),
    [activeLens, flowers, watering.visibleAlertFlowers, flowerStatuses],
  );

  onSelectPlantRef.current = (flowerId: string) => {
    if (spotFinderMode) {
      spotFinder.handleSelectSpotTarget({ kind: "flower", flowerId });
      return;
    }
    if (
      wateringMode &&
      !watering.sessionWateredIds.has(flowerId) &&
      isDueForWateringRun(flowerStatuses[flowerId])
    ) {
      void watering.handleWaterPlantImmediate(flowerId);
      return;
    }
    onOpenFlowerDetails(flowerId);
  };

  // Mount SceneController once and wire ResizeObserver
  // biome-ignore lint/correctness/useExhaustiveDependencies: SceneController mounts once; theme updates are synced in a dedicated effect
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const controller = new SceneController(container, theme, {
      onSelectFlower: (flowerId) => {
        setPickerState(null);
        onSelectPlantRef.current(flowerId);
      },
      onSelectFlowers: (flowerIds, anchor) => {
        setHover(null);
        setPickerState({
          flowerIds,
          anchor,
          activeFlowerId: flowerIds[0] ?? null,
        });
      },
      onCameraMove: () => setPickerState((prev) => (prev === null ? prev : null)),
      onEmptyTap: () => setPickerState((prev) => (prev === null ? prev : null)),
      onHoverChange: setHover,
      onContextLostChange: (lost) => {
        setContextLost(lost);
        if (lost) setPickerState(null);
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
    for (const [pinId, el] of spotPinNodesRef.current.entries()) {
      controller.registerSpotPinElement(pinId, el);
    }

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) controller.resize(width, height);
      }
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setTheme(theme);
  }, [theme]);
  useEffect(() => {
    controllerRef.current?.setFloorplan(floor);
  }, [floor]);
  useEffect(() => {
    controllerRef.current?.setOpeningStates(openingStates);
  }, [openingStates]);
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
    controllerRef.current?.setSunState(sunDate, effectiveLocation);
  }, [sunDate, effectiveLocation]);
  useEffect(() => {
    controllerRef.current?.setSunMode(sunMode);
  }, [sunMode]);
  useEffect(() => {
    controllerRef.current?.setWateringRunMode(wateringMode);
  }, [wateringMode]);
  useEffect(() => {
    controllerRef.current?.setWateringRunWateredIds(watering.sessionWateredIds);
  }, [watering.sessionWateredIds]);

  useEffect(() => {
    controllerRef.current?.setSpotFinderMode(spotFinderMode);
  }, [spotFinderMode]);

  // Dismiss proximity picker when switching floors or lenses
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally reset picker on floor/lens change
  useEffect(() => {
    setPickerState(null);
  }, [floor.id, activeLens]);

  // Sync hovered/focused picker plant to the 3D callout pin
  useEffect(() => {
    controllerRef.current?.setPickerHighlightFlower(pickerState?.activeFlowerId ?? null);
  }, [pickerState?.activeFlowerId]);

  const pickerFlowers = useMemo(() => {
    if (!pickerState) return [];
    const byId = new Map(flowers.map((f) => [f.id, f]));
    return pickerState.flowerIds.map((id) => byId.get(id)).filter((f): f is Flower => Boolean(f));
  }, [pickerState, flowers]);

  const pickerHighlightFlower = useMemo(() => {
    if (!pickerState?.activeFlowerId) return null;
    return pickerFlowers.find((f) => f.id === pickerState.activeFlowerId) ?? null;
  }, [pickerFlowers, pickerState?.activeFlowerId]);

  const handleClosePicker = useCallback(() => {
    setPickerState(null);
  }, []);

  const handlePickerActiveChange = useCallback((flowerId: string | null) => {
    setPickerState((prev) =>
      prev && prev.activeFlowerId !== flowerId ? { ...prev, activeFlowerId: flowerId } : prev,
    );
  }, []);

  const handlePickerSelect = useCallback((flowerId: string) => {
    setPickerState(null);
    onSelectPlantRef.current(flowerId);
  }, []);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    controller.setSpotPinAnchors(
      buildSpotPinAnchors(spotFinder.rankedSpotPins, spotFinder.currentSpotFlower),
    );
  }, [spotFinder.rankedSpotPins, spotFinder.currentSpotFlower]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    if (spotFinderMode && spotFinder.spotMap) {
      controller.setSpotFinderHeatmap(
        spotFinder.spotMap,
        spotFinder.resolvedSpotTarget?.highlightFlowerId ?? null,
      );
    } else {
      controller.clearSpotFinderHeatmap();
    }
  }, [spotFinderMode, spotFinder.spotMap, spotFinder.resolvedSpotTarget?.highlightFlowerId]);

  useEffect(() => {
    if (isTouchDevice) return;
    controllerRef.current?.setRealisticSunLighting(realisticLight);
    try {
      window.localStorage.setItem("fm_realistic_sun_light", realisticLight ? "1" : "0");
    } catch {
      // Ignore storage quota / private mode errors
    }
  }, [realisticLight, isTouchDevice]);

  const handleResetSunNow = () => {
    const now = getCurrentDateAndMinutes(effectiveLocation.time_zone);
    setSunDateIso(now.dateIso);
    setSunMinutes(now.minutes);
  };

  const hasGeometry = Object.keys(floor.walls).length > 0 || flowers.length > 0;

  return (
    <div className="fm-scene3d-shell">
      <div ref={containerRef} className="fm-scene3d-canvas-host" aria-label={t("shell.3dTitle")} />

      <SceneOverlays3D
        t={t}
        floor={floor}
        placeables={placeables}
        rooms={rooms}
        zones={zones}
        roomClimate={roomClimate}
        zoneClimate={zoneClimate}
        badgeEntries={badgeEntries}
        flowerStatuses={flowerStatuses}
        spotFinderMode={spotFinderMode}
        wateringMode={wateringMode}
        sessionWateredIds={watering.sessionWateredIds}
        rankedSpotPins={spotFinder.rankedSpotPins}
        currentSpotFlower={spotFinder.currentSpotFlower}
        currentSpotFit={spotFinder.currentSpotFit}
        activeSpotPinId={spotFinder.activeSpotPinId}
        onToggleSpotPin={(pinId) =>
          spotFinder.setActiveSpotPinId((prev) => (prev === pinId ? null : pinId))
        }
        onSelectSpotTarget={spotFinder.handleSelectSpotTarget}
        onWaterPlantImmediate={watering.handleWaterPlantImmediate}
        onOpenFlowerDetails={onOpenFlowerDetails}
        pickerHighlightFlower={pickerHighlightFlower}
        hover={pickerState ? null : hover}
        controllerRef={controllerRef}
        roomLabelNodesRef={roomLabelNodesRef}
        zoneLabelNodesRef={zoneLabelNodesRef}
        badgeNodesRef={badgeNodesRef}
        spotPinNodesRef={spotPinNodesRef}
      />

      {pickerState && pickerFlowers.length > 0 && (
        <PlantPickerMenu
          t={t}
          flowers={pickerFlowers}
          flowerStatuses={flowerStatuses}
          anchor={pickerState.anchor}
          containerRef={containerRef}
          getPhotoUrl={getPhotoUrl}
          activeFlowerId={pickerState.activeFlowerId}
          onActiveFlowerChange={handlePickerActiveChange}
          onSelect={handlePickerSelect}
          onClose={handleClosePicker}
        />
      )}

      {spotFinderMode && spotFinder.activeSpotPin && (
        <SpotPinPopover
          t={t}
          language={language}
          pin={spotFinder.activeSpotPin}
          floor={floor}
          placeables={placeables}
          resolvedTarget={spotFinder.resolvedSpotTarget}
          busy={spotFinder.spotActionBusy}
          onMoveHere={
            onUpsertFlower ? () => void spotFinder.handleMoveFlowerToActivePin() : undefined
          }
          onAddHere={
            onUpsertFlower ? () => void spotFinder.handleAddSpeciesAtActivePin() : undefined
          }
          onClose={() => spotFinder.setActiveSpotPinId(null)}
        />
      )}

      {spotFinderMode && (
        <SpotFinderCard
          t={t}
          language={language}
          floor={floor}
          allFloors={effectiveAllFloors}
          allFlowers={effectiveAllFlowers}
          placeables={placeables}
          allPlaceables={allPlaceables ?? placeables}
          openingStates={openingStates}
          location={effectiveLocation}
          roomClimate={roomClimate}
          zoneClimate={zoneClimate}
          resolvedTarget={spotFinder.resolvedSpotTarget}
          gridState={spotFinder.spotGridState}
          spotMap={spotFinder.spotMap}
          bestMatchOverride={spotFinder.crossFloorBestMatch}
          offFloorScanStatus={spotFinder.offFloorScanStatus}
          onSwitchFloor={onSwitchFloor ? spotFinder.handleSwitchBestMatchFloor : undefined}
          getPhotoUrl={getPhotoUrl}
          onSelectTarget={spotFinder.handleSelectSpotTarget}
          onOpenFlowerDetails={onOpenFlowerDetails}
          onClose={() => setActiveLens("overview")}
        />
      )}

      {/* Compact 3D Utility Pill (top-right) */}
      <div className="fm-3d-hud">
        <button
          type="button"
          className={`fm-3d-hud-btn ${wallMode === "all_low" ? "fm-3d-hud-btn-active" : ""}`}
          onClick={() => setWallMode((prev) => (prev === "auto" ? "all_low" : "auto"))}
        >
          <Layers size={14} aria-hidden="true" />
          <span>{wallMode === "auto" ? t("scene3d.wallsAuto") : t("scene3d.wallsAllLow")}</span>
        </button>
        <span className="fm-3d-hud-divider" aria-hidden="true" />
        <button
          type="button"
          className="fm-3d-hud-btn"
          onClick={() => controllerRef.current?.resetCamera()}
        >
          <Compass size={14} aria-hidden="true" />
          <span>{t("scene3d.resetCamera")}</span>
        </button>
      </div>

      <SceneLensDock
        t={t}
        activeLens={activeLens}
        onSelectLens={setActiveLens}
        spotToast={spotFinder.spotToast}
        undoToast={watering.undoToast}
        onUndoToast={onUnwaterFlower ? watering.handleUndoToast : undefined}
        visibleAlertCount={watering.visibleAlertFlowers.length}
        wateringProgress={watering.wateringProgress}
        nextDueFloor={watering.nextDueFloor}
        onSwitchFloor={onSwitchFloor}
        sunDateIso={sunDateIso}
        onChangeSunDateIso={setSunDateIso}
        sunMinutes={sunMinutes}
        onChangeSunMinutes={setSunMinutes}
        onSunScrubbingChange={(scrubbing) => controllerRef.current?.setSunScrubbing(scrubbing)}
        onResetSunNow={handleResetSunNow}
        isTouchDevice={isTouchDevice}
        realisticLight={realisticLight}
        onToggleRealisticLight={() => setRealisticLight((prev) => !prev)}
        solarPos={solarPos}
        effectiveLocation={effectiveLocation}
      />

      {hasGeometry && activeLens === "overview" && (
        <div className="fm-3d-hint">
          {isTouchDevice ? t("scene3d.hintTouch") : t("scene3d.hintDesktop")}
        </div>
      )}

      {!hasGeometry && <div className="fm-3d-empty-banner">{t("scene3d.noFloorplan")}</div>}

      {contextLost && (
        <div className="fm-3d-empty-banner" role="alert">
          {t("scene3d.webglLost")}
        </div>
      )}
    </div>
  );
}
