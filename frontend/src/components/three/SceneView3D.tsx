import {
  ArrowRight,
  Bug,
  Check,
  CheckCircle2,
  Compass,
  Droplets,
  Home,
  Layers,
  MapPin,
  Moon,
  Sparkles,
  Sun,
  Thermometer,
  Undo2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ClimateReading,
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
import { evaluateFloorSpotMap } from "../../geometry/spotSampler";
import {
  buildDateAtLocalMinutes,
  computeSolarPosition,
  formatTimeMinutes,
  getCurrentDateAndMinutes,
} from "../../geometry/sunPosition";
import type { WallCutawayMode } from "../../geometry/wallCutaway";
import {
  computeWateringRunProgress,
  findNextFloorWithDuePlants,
  getDueFlowersOnFloor,
  isDueForWateringRun,
} from "../../geometry/wateringRun";
import type { Translator } from "../../i18n";
import { SceneController, type HoverTooltipState, type SpotPinAnchor } from "./SceneController";
import { SpotFinderCard } from "./SpotFinderCard";
import { SpotPinPopover } from "./SpotPinPopover";
import {
  type SpotFinderTarget,
  buildCreateFlowerAtSpotInput,
  buildMoveFlowerToSpotInput,
  computeFlowerCurrentFit,
  filterPinsExcludingCurrentSpot,
  formatSpotLocationLabel,
  formatSpotPinBadgeLabel,
  getPresetLocalizedName,
  getSpotScoreTier,
  pickDefaultSpotFinderTarget,
  resolveSpotFinderTarget,
} from "./spotFinderHelpers";
import { useSpotFinderGrid } from "./useSpotFinderGrid";

const FALLBACK_LOCATION: HomeLocation = {
  latitude: 52.52,
  longitude: 13.405,
  time_zone: "UTC",
  configured: false,
};

const UNDO_TOAST_DURATION_MS = 6000;

export type SceneLens = "overview" | "sun" | "watering" | "spot_finder";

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

function formatChipValue(reading: ClimateReading): string {
  const value =
    Number.isInteger(reading.value) || reading.value === null
      ? String(reading.value)
      : reading.value.toFixed(1);
  return reading.unit ? `${value} ${reading.unit}` : value;
}

function LabelClimateLine({ climate }: { climate?: RoomClimateReadings }) {
  const temp =
    climate?.temperature?.available && climate.temperature.value !== null
      ? climate.temperature
      : null;
  const hum =
    climate?.humidity?.available && climate.humidity.value !== null ? climate.humidity : null;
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
  const undoTimerRef = useRef<number | null>(null);
  const spotToastTimerRef = useRef<number | null>(null);
  const inFlightWaterIdsRef = useRef<Set<string>>(new Set());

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
  const [spotTarget, setSpotTarget] = useState<SpotFinderTarget | null>(initialSpotFinderTarget);
  const [activeSpotPinId, setActiveSpotPinId] = useState<string | null>(null);
  const [spotActionBusy, setSpotActionBusy] = useState(false);
  const [spotToast, setSpotToast] = useState<string | null>(null);

  useEffect(() => {
    if (initialSpotFinderTarget) {
      setSpotTarget(initialSpotFinderTarget);
    }
  }, [initialSpotFinderTarget]);

  const effectiveAllFloors = useMemo(
    () => (allFloors.length > 0 ? allFloors : [floor]),
    [allFloors, floor],
  );
  const effectiveAllFlowers = useMemo(
    () => (allFlowers.length > 0 ? allFlowers : flowers),
    [allFlowers, flowers],
  );

  const effectiveSpotTarget = useMemo(() => {
    if (spotTarget) {
      if (spotTarget.kind === "species") return spotTarget;
      if (effectiveAllFlowers.some((f) => f.id === spotTarget.flowerId)) {
        return spotTarget;
      }
    }
    return pickDefaultSpotFinderTarget(flowers, effectiveAllFlowers);
  }, [spotTarget, flowers, effectiveAllFlowers]);

  const resolvedSpotTarget = useMemo(
    () =>
      spotFinderMode
        ? resolveSpotFinderTarget(
            effectiveSpotTarget,
            effectiveAllFlowers,
            effectiveAllFloors,
            floor.id,
            language,
          )
        : null,
    [
      spotFinderMode,
      effectiveSpotTarget,
      effectiveAllFlowers,
      effectiveAllFloors,
      floor.id,
      language,
    ],
  );

  const spotGridState = useSpotFinderGrid({
    enabled: spotFinderMode,
    floor,
    placeables,
    location: effectiveLocation,
    openingStates,
  });

  const spotMap = useMemo(() => {
    if (!spotFinderMode || spotGridState.status !== "ready") return null;
    return evaluateFloorSpotMap(
      spotGridState.grid,
      resolvedSpotTarget?.needs,
      roomClimate,
      zoneClimate,
    );
  }, [spotFinderMode, spotGridState, resolvedSpotTarget?.needs, roomClimate, zoneClimate]);
  const [runSession, setRunSession] = useState<{
    floorId: string;
    totalDue: number;
    wateredIds: string[];
  } | null>(null);
  const [undoToast, setUndoToast] = useState<{
    flowerId: string;
    flowerName: string;
    eventId: string;
    key: number;
  } | null>(null);
  const [sunDateIso, setSunDateIso] = useState(
    () => getCurrentDateAndMinutes(effectiveLocation.time_zone).dateIso,
  );
  const [sunMinutes, setSunMinutes] = useState(
    () => getCurrentDateAndMinutes(effectiveLocation.time_zone).minutes,
  );
  const [hover, setHover] = useState<HoverTooltipState | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const sunDate = useMemo(
    () => buildDateAtLocalMinutes(sunDateIso, sunMinutes, effectiveLocation.time_zone),
    [sunDateIso, sunMinutes, effectiveLocation.time_zone],
  );

  const solarPos = useMemo(
    () => computeSolarPosition(sunDate, effectiveLocation.latitude, effectiveLocation.longitude),
    [sunDate, effectiveLocation.latitude, effectiveLocation.longitude],
  );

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

  const rooms = useMemo(() => Object.values(floor.rooms), [floor.rooms]);
  const zones = useMemo(() => Object.values(floor.zones ?? {}), [floor.zones]);
  const alertFlowers = useMemo(
    () => getDueFlowersOnFloor(flowers, flowerStatuses),
    [flowers, flowerStatuses],
  );
  const alertFlowersRef = useRef(alertFlowers);
  alertFlowersRef.current = alertFlowers;

  const sessionWateredIds = useMemo(
    () =>
      wateringMode && runSession?.floorId === floor.id
        ? new Set(runSession.wateredIds)
        : new Set<string>(),
    [floor.id, runSession, wateringMode],
  );

  const visibleAlertFlowers = useMemo(
    () => (wateringMode ? alertFlowers.filter((f) => !sessionWateredIds.has(f.id)) : alertFlowers),
    [alertFlowers, sessionWateredIds, wateringMode],
  );

  const badgeEntries = useMemo(() => {
    const alertIdSet = new Set(visibleAlertFlowers.map((f) => f.id));
    const entryMap = new Map<
      string,
      { flower: Flower; showDroplet: boolean; showQuarantine: boolean }
    >();
    for (const flower of visibleAlertFlowers) {
      entryMap.set(flower.id, {
        flower,
        showDroplet: true,
        showQuarantine:
          activeLens === "overview" && Boolean(flowerStatuses[flower.id]?.is_quarantined),
      });
    }
    if (activeLens === "overview") {
      for (const flower of flowers) {
        if (!flowerStatuses[flower.id]?.is_quarantined || alertIdSet.has(flower.id)) {
          continue;
        }
        entryMap.set(flower.id, {
          flower,
          showDroplet: false,
          showQuarantine: true,
        });
      }
    }
    return Array.from(entryMap.values());
  }, [activeLens, flowers, flowerStatuses, visibleAlertFlowers]);

  const flowerById = useMemo(() => {
    const map = new Map<string, Flower>();
    for (const f of flowers) map.set(f.id, f);
    return map;
  }, [flowers]);

  const clearUndoToast = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoToast(null);
  }, []);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      if (spotToastTimerRef.current !== null) {
        window.clearTimeout(spotToastTimerRef.current);
      }
    };
  }, []);

  // Dismiss active pin popover whenever lens, floor, or target changes
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset active pin selection on lens, floor, or target change
  useEffect(() => {
    setActiveSpotPinId(null);
  }, [spotFinderMode, floor.id, effectiveSpotTarget]);

  const showSpotToast = useCallback((message: string) => {
    if (spotToastTimerRef.current !== null) {
      window.clearTimeout(spotToastTimerRef.current);
    }
    setSpotToast(message);
    spotToastTimerRef.current = window.setTimeout(() => {
      spotToastTimerRef.current = null;
      setSpotToast(null);
    }, 4000);
  }, []);

  // Snapshot the floor's due count when entering Watering Run or switching floors
  useEffect(() => {
    if (!wateringMode) {
      setRunSession(null);
      clearUndoToast();
      return;
    }
    setRunSession((prev) => {
      if (prev && prev.floorId === floor.id) return prev;
      return {
        floorId: floor.id,
        totalDue: alertFlowersRef.current.length,
        wateredIds: [],
      };
    });
  }, [wateringMode, floor.id, clearUndoToast]);

  const handleWaterPlantImmediate = useCallback(
    async (flowerId: string) => {
      if (!onWaterFlowersBatch) {
        onOpenFlowerDetails(flowerId);
        return;
      }
      if (inFlightWaterIdsRef.current.has(flowerId)) return;
      inFlightWaterIdsRef.current.add(flowerId);
      try {
        const refs = await onWaterFlowersBatch([flowerId]);
        const ref = refs.find((r) => r.flower_id === flowerId) ?? refs[0];
        setRunSession((prev) => {
          if (!prev || prev.floorId !== floor.id) return prev;
          if (prev.wateredIds.includes(flowerId)) return prev;
          return {
            ...prev,
            wateredIds: [...prev.wateredIds, flowerId],
          };
        });
        if (ref) {
          if (undoTimerRef.current !== null) {
            window.clearTimeout(undoTimerRef.current);
          }
          const flowerName = flowerById.get(flowerId)?.name ?? "";
          setUndoToast({
            flowerId,
            flowerName,
            eventId: ref.event_id,
            key: Date.now(),
          });
          undoTimerRef.current = window.setTimeout(() => {
            undoTimerRef.current = null;
            setUndoToast(null);
          }, UNDO_TOAST_DURATION_MS);
        }
      } finally {
        inFlightWaterIdsRef.current.delete(flowerId);
      }
    },
    [floor.id, flowerById, onOpenFlowerDetails, onWaterFlowersBatch],
  );

  const handleUndoToast = useCallback(async () => {
    if (!undoToast || !onUnwaterFlower) return;
    const { flowerId, eventId } = undoToast;
    clearUndoToast();
    await onUnwaterFlower(flowerId, eventId);
    setRunSession((prev) => {
      if (!prev || prev.floorId !== floor.id) return prev;
      return {
        ...prev,
        wateredIds: prev.wateredIds.filter((id) => id !== flowerId),
      };
    });
  }, [clearUndoToast, floor.id, onUnwaterFlower, undoToast]);

  const handleSelectSpotTarget = useCallback(
    (nextTarget: SpotFinderTarget) => {
      setSpotTarget(nextTarget);
      if (nextTarget.kind === "flower" && onSwitchFloor) {
        const targetFlower = effectiveAllFlowers.find((f) => f.id === nextTarget.flowerId);
        if (targetFlower && targetFlower.floor_id !== floor.id) {
          onSwitchFloor(targetFlower.floor_id);
        }
      }
    },
    [effectiveAllFlowers, floor.id, onSwitchFloor],
  );

  onSelectPlantRef.current = (flowerId: string) => {
    if (spotFinderMode) {
      handleSelectSpotTarget({ kind: "flower", flowerId });
      return;
    }
    if (
      wateringMode &&
      !sessionWateredIds.has(flowerId) &&
      isDueForWateringRun(flowerStatuses[flowerId])
    ) {
      void handleWaterPlantImmediate(flowerId);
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
        onSelectPlantRef.current(flowerId);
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
    for (const [pinId, el] of spotPinNodesRef.current.entries()) {
      controller.registerSpotPinElement(pinId, el);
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
    // Theme, floor, flowers, and wallMode sync via dedicated effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    controllerRef.current?.setWateringRunWateredIds(sessionWateredIds);
  }, [sessionWateredIds]);

  const currentSpotFlower =
    spotFinderMode && resolvedSpotTarget?.flower && resolvedSpotTarget.flower.floor_id === floor.id
      ? resolvedSpotTarget.flower
      : null;

  const currentSpotFit = useMemo(
    () =>
      computeFlowerCurrentFit(
        currentSpotFlower,
        resolvedSpotTarget?.needs ?? null,
        spotMap,
        roomClimate,
        zoneClimate,
      ),
    [currentSpotFlower, resolvedSpotTarget?.needs, spotMap, roomClimate, zoneClimate],
  );

  const rankedSpotPins = useMemo(
    () =>
      spotFinderMode && spotMap
        ? filterPinsExcludingCurrentSpot(spotMap.best_spots, currentSpotFlower, floor.id)
        : [],
    [spotFinderMode, spotMap, currentSpotFlower, floor.id],
  );

  const activeSpotPin = useMemo(
    () => rankedSpotPins.find((p) => p.sample.id === activeSpotPinId) ?? null,
    [rankedSpotPins, activeSpotPinId],
  );

  useEffect(() => {
    controllerRef.current?.setSpotFinderMode(spotFinderMode);
  }, [spotFinderMode]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    const anchors: SpotPinAnchor[] = rankedSpotPins.map((pin) => ({
      id: pin.sample.id,
      x: pin.sample.x,
      y: pin.sample.z,
      z: pin.sample.y,
    }));
    if (currentSpotFlower) {
      anchors.push({
        id: "__current_spot__",
        x: currentSpotFlower.x,
        y: (currentSpotFlower.z ?? 0) + Math.max(0.35, currentSpotFlower.height_m ?? 0.45),
        z: currentSpotFlower.y,
      });
    }
    controller.setSpotPinAnchors(anchors);
  }, [rankedSpotPins, currentSpotFlower]);

  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller) return;
    if (spotFinderMode && spotMap) {
      controller.setSpotFinderHeatmap(spotMap, resolvedSpotTarget?.highlightFlowerId ?? null);
    } else {
      controller.clearSpotFinderHeatmap();
    }
  }, [spotFinderMode, spotMap, resolvedSpotTarget?.highlightFlowerId]);

  const handleMoveFlowerToActivePin = useCallback(async () => {
    if (!activeSpotPin || !resolvedSpotTarget?.flower || !onUpsertFlower || spotActionBusy) return;
    const flower = resolvedSpotTarget.flower;
    const locationLabel = formatSpotLocationLabel(activeSpotPin, floor, placeables, t);
    setSpotActionBusy(true);
    try {
      const saved = await onUpsertFlower(
        buildMoveFlowerToSpotInput(flower, activeSpotPin, floor.id),
      );
      if (saved) {
        setActiveSpotPinId(null);
        showSpotToast(t("scene3d.spotMovedToast", { name: saved.name, location: locationLabel }));
      }
    } finally {
      setSpotActionBusy(false);
    }
  }, [
    activeSpotPin,
    floor,
    onUpsertFlower,
    placeables,
    resolvedSpotTarget,
    showSpotToast,
    spotActionBusy,
    t,
  ]);

  const handleAddSpeciesAtActivePin = useCallback(async () => {
    if (!activeSpotPin || !resolvedSpotTarget?.preset || !onUpsertFlower || spotActionBusy) return;
    const preset = resolvedSpotTarget.preset;
    const locationLabel = formatSpotLocationLabel(activeSpotPin, floor, placeables, t);
    setSpotActionBusy(true);
    try {
      const saved = await onUpsertFlower(
        buildCreateFlowerAtSpotInput(preset, activeSpotPin, floor.id, language),
      );
      if (saved) {
        setActiveSpotPinId(null);
        setSpotTarget({ kind: "flower", flowerId: saved.id });
        showSpotToast(
          t("scene3d.spotAddedToast", {
            name: getPresetLocalizedName(preset, language),
            location: locationLabel,
          }),
        );
      }
    } finally {
      setSpotActionBusy(false);
    }
  }, [
    activeSpotPin,
    floor,
    language,
    onUpsertFlower,
    placeables,
    resolvedSpotTarget,
    showSpotToast,
    spotActionBusy,
    t,
  ]);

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

  const wateringProgress = useMemo(
    () =>
      computeWateringRunProgress(
        runSession?.floorId === floor.id ? runSession.totalDue : alertFlowers.length,
        runSession?.floorId === floor.id ? runSession.wateredIds.length : 0,
        visibleAlertFlowers.length,
      ),
    [alertFlowers.length, floor.id, runSession, visibleAlertFlowers.length],
  );

  const nextDueFloor = useMemo(
    () => findNextFloorWithDuePlants(allFloors, allFlowers, flowerStatuses, floor.id),
    [allFloors, allFlowers, flowerStatuses, floor.id],
  );

  return (
    <div className="fm-scene3d-shell">
      <div ref={containerRef} className="fm-scene3d-canvas-host" aria-label={t("shell.3dTitle")} />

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

      {/* Projected 2D HTML Clickable Badges (water-droplet & Overview quarantine; positions updated imperatively) */}
      <div className="fm-scene3d-badges-layer">
        {badgeEntries.map(({ flower, showDroplet, showQuarantine }) => {
          const state = flowerStatuses[flower.id]?.state ?? "overdue";
          return (
            <div
              key={flower.id}
              ref={(el) => {
                if (el) {
                  badgeNodesRef.current.set(flower.id, el);
                } else {
                  badgeNodesRef.current.delete(flower.id);
                }
                controllerRef.current?.registerBadgeElement(flower.id, el);
              }}
              className="fm-3d-badge-group"
              style={{ visibility: "hidden" }}
            >
              {showDroplet && (
                <button
                  type="button"
                  className={`fm-3d-droplet-badge fm-3d-droplet-${state}`}
                  title={`${flower.name} — ${t(`status.${state}`)}`}
                  aria-label={`${flower.name}: ${t(`status.${state}`)}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (spotFinderMode) {
                      handleSelectSpotTarget({ kind: "flower", flowerId: flower.id });
                    } else if (wateringMode && isDueForWateringRun(flowerStatuses[flower.id])) {
                      void handleWaterPlantImmediate(flower.id);
                    } else {
                      onOpenFlowerDetails(flower.id);
                    }
                  }}
                >
                  <Droplets size={14} aria-hidden="true" />
                </button>
              )}
              {showQuarantine && (
                <button
                  type="button"
                  className="fm-3d-droplet-badge fm-3d-quarantine-badge"
                  title={`${flower.name} — ${t("scene3d.quarantineBadgeLabel")}`}
                  aria-label={`${flower.name}: ${t("scene3d.quarantineBadgeLabel")}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenFlowerDetails(flower.id);
                  }}
                >
                  <Bug size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Projected 2D HTML Ranked Spot Finder Callout Pins & Current Spot Marker */}
      {spotFinderMode && (rankedSpotPins.length > 0 || currentSpotFlower) && (
        <div className="fm-scene3d-spot-pins-layer">
          {currentSpotFlower && (
            <div
              key="__current_spot__"
              ref={(el) => {
                if (el) {
                  spotPinNodesRef.current.set("__current_spot__", el);
                } else {
                  spotPinNodesRef.current.delete("__current_spot__");
                }
                controllerRef.current?.registerSpotPinElement("__current_spot__", el);
              }}
              className={`fm-spot-pin is-current ${
                currentSpotFit ? `fm-spot-tier-${getSpotScoreTier(currentSpotFit.score)}` : ""
              }`}
              style={{ visibility: "hidden" }}
              data-testid="spot-current-pin"
            >
              <span className="fm-spot-pin-pill">
                <MapPin size={13} aria-hidden="true" />
                <span>
                  {currentSpotFit
                    ? t("scene3d.spotFinderCurrentFit", { score: currentSpotFit.score })
                    : t("scene3d.spotPinCurrent")}
                </span>
              </span>
              <span className="fm-spot-pin-stem" aria-hidden="true" />
              <span className="fm-spot-pin-dot" aria-hidden="true" />
            </div>
          )}
          {rankedSpotPins.map((pin) => {
            const pinId = pin.sample.id;
            const isActive = activeSpotPinId === pinId;
            const isBest = pin.rank === 1;
            const badgeLabel = formatSpotPinBadgeLabel(pin, t);
            return (
              <button
                key={pinId}
                ref={(el) => {
                  if (el) {
                    spotPinNodesRef.current.set(pinId, el);
                  } else {
                    spotPinNodesRef.current.delete(pinId);
                  }
                  controllerRef.current?.registerSpotPinElement(pinId, el);
                }}
                type="button"
                className={`fm-spot-pin ${isBest ? "is-best" : ""} ${isActive ? "is-active" : ""}`}
                style={{ visibility: "hidden" }}
                aria-pressed={isActive}
                aria-label={`${badgeLabel} — ${formatSpotLocationLabel(pin, floor, placeables, t)}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveSpotPinId((prev) => (prev === pinId ? null : pinId));
                }}
              >
                <span className="fm-spot-pin-pill">
                  {isBest && <CheckCircle2 size={13} aria-hidden="true" />}
                  <span>{badgeLabel}</span>
                </span>
                <span className="fm-spot-pin-stem" aria-hidden="true" />
                <span className="fm-spot-pin-dot" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}

      {/* Active Spot Pin Breakdown Popover */}
      {spotFinderMode && activeSpotPin && (
        <SpotPinPopover
          t={t}
          language={language}
          pin={activeSpotPin}
          floor={floor}
          placeables={placeables}
          resolvedTarget={resolvedSpotTarget}
          busy={spotActionBusy}
          onMoveHere={onUpsertFlower ? () => void handleMoveFlowerToActivePin() : undefined}
          onAddHere={onUpsertFlower ? () => void handleAddSpeciesAtActivePin() : undefined}
          onClose={() => setActiveSpotPinId(null)}
        />
      )}

      {/* Floating Spot Finder Picker Card (top-left on desktop, above bottom dock on mobile) */}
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
          resolvedTarget={resolvedSpotTarget}
          gridState={spotGridState}
          spotMap={spotMap}
          getPhotoUrl={getPhotoUrl}
          onSelectTarget={handleSelectSpotTarget}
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

      {/* Bottom-Center Dock: Single Active Lens Overlay + Floating Lens Switcher */}
      <div className="fm-3d-bottom-dock">
        {spotToast && (
          <div className="fm-watering-toast" role="status" aria-live="polite">
            <span className="fm-watering-toast-text">{spotToast}</span>
          </div>
        )}
        {undoToast && (
          <div className="fm-watering-toast" role="status" aria-live="polite">
            <span className="fm-watering-toast-text">
              {t("scene3d.wateringToast", { name: undoToast.flowerName })}
            </span>
            {onUnwaterFlower && (
              <button
                type="button"
                className="fm-watering-toast-undo"
                onClick={() => void handleUndoToast()}
              >
                <Undo2 size={13} aria-hidden="true" />
                <span>{t("scene3d.wateringUndo")}</span>
              </button>
            )}
          </div>
        )}

        {wateringMode && (
          <div
            className="fm-watering-bar"
            role="region"
            aria-label={t("scene3d.wateringControlsAria")}
          >
            {visibleAlertFlowers.length > 0 ? (
              <>
                <span className="fm-watering-bar-icon" aria-hidden="true">
                  <Droplets size={15} />
                </span>
                <div className="fm-watering-progress-wrap">
                  <span className="fm-watering-progress-label">
                    {t("scene3d.wateringProgress", {
                      done: wateringProgress.completed,
                      total: wateringProgress.total,
                    })}
                  </span>
                  <div className="fm-watering-progress-track" aria-hidden="true">
                    {wateringProgress.completed > 0 && (
                      <div
                        className="fm-watering-progress-fill"
                        style={{
                          width: `${Math.round(wateringProgress.ratio * 100)}%`,
                        }}
                      />
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="fm-watering-bar-btn fm-watering-bar-close"
                  onClick={() => setActiveLens("overview")}
                  aria-label={t("scene3d.wateringDone")}
                  title={t("scene3d.wateringDone")}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <span className="fm-watering-bar-icon fm-watering-bar-icon-done" aria-hidden="true">
                  <Check size={15} />
                </span>
                <span className="fm-watering-caught-up">{t("scene3d.wateringCaughtUp")}</span>
                {nextDueFloor && onSwitchFloor && (
                  <button
                    type="button"
                    className="fm-watering-bar-btn fm-watering-bar-next"
                    onClick={() => onSwitchFloor(nextDueFloor.floor.id)}
                  >
                    <span>
                      {t("scene3d.wateringNextFloor", {
                        count: nextDueFloor.dueCount,
                      })}
                    </span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="fm-watering-bar-btn"
                  onClick={() => setActiveLens("overview")}
                >
                  {t("scene3d.wateringDone")}
                </button>
              </>
            )}
          </div>
        )}

        {sunMode && (
          <div className="fm-sun-bar" role="region" aria-label={t("scene3d.sunControlsAria")}>
            <input
              type="date"
              className="fm-sun-date"
              value={sunDateIso}
              aria-label={t("scene3d.sunDateAria")}
              onChange={(e) => {
                if (e.target.value) setSunDateIso(e.target.value);
              }}
            />
            <div className="fm-sun-slider-wrap">
              <input
                type="range"
                className="fm-sun-slider"
                min={0}
                max={1435}
                step={5}
                value={sunMinutes}
                aria-label={t("scene3d.sunTimeAria")}
                onPointerDown={() => controllerRef.current?.setSunScrubbing(true)}
                onPointerUp={() => controllerRef.current?.setSunScrubbing(false)}
                onPointerCancel={() => controllerRef.current?.setSunScrubbing(false)}
                onBlur={() => controllerRef.current?.setSunScrubbing(false)}
                onChange={(e) => setSunMinutes(Number(e.target.value))}
              />
              <span className="fm-sun-time">{formatTimeMinutes(sunMinutes)}</span>
            </div>
            <button type="button" className="fm-sun-now-btn" onClick={handleResetSunNow}>
              {t("scene3d.sunNow")}
            </button>
            {!isTouchDevice && (
              <button
                type="button"
                className={`fm-sun-now-btn ${realisticLight ? "fm-sun-btn-active" : ""}`}
                aria-pressed={realisticLight}
                title={t("scene3d.realisticLightTooltip")}
                onClick={() => setRealisticLight((prev) => !prev)}
              >
                <Sparkles size={12} aria-hidden="true" />
                <span>{t("scene3d.realisticLight")}</span>
              </button>
            )}
            <span className={`fm-sun-readout ${!solarPos.isDaylight ? "is-night" : ""}`}>
              {solarPos.isDaylight ? (
                <>
                  <Sun size={12} aria-hidden="true" />
                  <span>
                    {Math.round(solarPos.elevationDeg)}° · {Math.round(solarPos.azimuthDeg)}°
                  </span>
                </>
              ) : (
                <>
                  <Moon size={12} aria-hidden="true" />
                  <span>{t("scene3d.sunNight")}</span>
                </>
              )}
            </span>
            {!effectiveLocation.configured && (
              <span className="fm-sun-fallback-badge" title={t("scene3d.sunLocationFallback")}>
                {t("scene3d.sunLocationFallbackShort")}
              </span>
            )}
          </div>
        )}

        <div
          className="fm-3d-lens-switcher"
          role="tablist"
          aria-label={t("scene3d.lensSwitcherAria")}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeLens === "overview"}
            className={`fm-3d-lens-btn ${activeLens === "overview" ? "fm-3d-lens-btn-active" : ""}`}
            onClick={() => setActiveLens("overview")}
          >
            <Home size={14} aria-hidden="true" />
            <span>{t("scene3d.lensOverview")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeLens === "sun"}
            className={`fm-3d-lens-btn ${activeLens === "sun" ? "fm-3d-lens-btn-active" : ""}`}
            onClick={() => setActiveLens("sun")}
          >
            {activeLens === "sun" && !solarPos.isDaylight ? (
              <Moon size={14} aria-hidden="true" />
            ) : (
              <Sun size={14} aria-hidden="true" />
            )}
            <span>{t("scene3d.lensSun")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeLens === "watering"}
            className={`fm-3d-lens-btn ${activeLens === "watering" ? "fm-3d-lens-btn-active" : ""}`}
            onClick={() => setActiveLens("watering")}
          >
            <Droplets size={14} aria-hidden="true" />
            <span>{t("scene3d.lensWatering")}</span>
            {visibleAlertFlowers.length > 0 && (
              <span className="fm-3d-lens-badge">{visibleAlertFlowers.length}</span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeLens === "spot_finder"}
            className={`fm-3d-lens-btn ${activeLens === "spot_finder" ? "fm-3d-lens-btn-active" : ""}`}
            onClick={() => setActiveLens("spot_finder")}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>{t("scene3d.lensSpotFinder")}</span>
          </button>
        </div>
      </div>

      {/* Subtle Bottom-Left Interaction Hint (hidden on mobile < 768px and during Sun lens) */}
      {hasGeometry && activeLens === "overview" && (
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
          {hover.isQuarantined && (
            <span className="fm-pill fm-3d-tooltip-quarantine">{t("care.pillQuarantine")}</span>
          )}
          {wateringMode &&
            !sessionWateredIds.has(hover.id) &&
            isDueForWateringRun(flowerStatuses[hover.id]) && (
              <span className="fm-3d-tooltip-hint">{t("scene3d.wateringTapToWater")}</span>
            )}
          {spotFinderMode && (
            <span className="fm-3d-tooltip-hint">{t("scene3d.spotFinderTapToSelect")}</span>
          )}
        </div>
      )}

      {/* Empty Floorplan Prompt */}
      {!hasGeometry && <div className="fm-3d-empty-banner">{t("scene3d.noFloorplan")}</div>}

      {/* WebGL Context Lost Banner */}
      {contextLost && (
        <div className="fm-3d-empty-banner" role="alert">
          {t("scene3d.webglLost")}
        </div>
      )}
    </div>
  );
}
