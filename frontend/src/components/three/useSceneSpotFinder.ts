import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  Floor,
  Flower,
  HomeLocation,
  Language,
  OpeningStateReading,
  PlaceableItem,
  RoomClimateReadings,
  UpsertFlowerInput,
  ZoneClimateReadings,
} from "../../api/types";
import {
  type FloorSunlightGrid,
  computeFloorSunlightGridCacheKey,
  evaluateFloorSpotMap,
} from "../../geometry/spotSampler";
import type { Translator } from "../../i18n";
import { SPOT_TOAST_DURATION_MS } from "./sceneView3dHelpers";
import {
  buildCreateFlowerAtSpotInput,
  buildMoveFlowerToSpotInput,
  computeFlowerCurrentFit,
  filterPinsExcludingCurrentSpot,
  type FloorSpotEntry,
  formatSpotLocationLabel,
  getPresetLocalizedName,
  pickDefaultSpotFinderTarget,
  resolveSpotFinderTarget,
  selectCrossFloorBestMatch,
  type SpotFinderTarget,
} from "./spotFinderHelpers";
import {
  isSpotGridSettledForKey,
  useOffFloorSpotGrids,
  useSpotFinderGrid,
} from "./useSpotFinderGrid";

interface UseSceneSpotFinderParams {
  t: Translator;
  language: Language;
  spotFinderMode: boolean;
  initialSpotFinderTarget: SpotFinderTarget | null;
  floor: Floor;
  effectiveAllFloors: Floor[];
  flowers: Flower[];
  effectiveAllFlowers: Flower[];
  placeables: PlaceableItem[];
  allPlaceables?: PlaceableItem[];
  openingStates: Record<string, OpeningStateReading>;
  effectiveLocation: HomeLocation;
  roomClimate: Record<string, RoomClimateReadings>;
  zoneClimate: Record<string, ZoneClimateReadings>;
  onSwitchFloor?: (floorId: string) => void;
  onUpsertFlower?: (input: UpsertFlowerInput) => Promise<Flower | null>;
}

export function useSceneSpotFinder({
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
}: UseSceneSpotFinderParams) {
  const spotToastTimerRef = useRef<number | null>(null);
  const spotGridCacheRef = useRef<Map<string, FloorSunlightGrid>>(new Map());
  const [spotTarget, setSpotTarget] = useState<SpotFinderTarget | null>(initialSpotFinderTarget);
  const [activeSpotPinId, setActiveSpotPinId] = useState<string | null>(null);
  const [spotActionBusy, setSpotActionBusy] = useState(false);
  const [spotToast, setSpotToast] = useState<string | null>(null);

  useEffect(() => {
    if (initialSpotFinderTarget) {
      setSpotTarget(initialSpotFinderTarget);
    }
  }, [initialSpotFinderTarget]);

  useEffect(() => {
    return () => {
      if (spotToastTimerRef.current !== null) {
        window.clearTimeout(spotToastTimerRef.current);
      }
    };
  }, []);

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
    cacheRef: spotGridCacheRef,
  });

  const activeCacheKey = useMemo(
    () =>
      spotFinderMode
        ? computeFloorSunlightGridCacheKey(floor, placeables, effectiveLocation, openingStates)
        : "",
    [spotFinderMode, floor, placeables, effectiveLocation, openingStates],
  );

  const effectiveAllPlaceables = allPlaceables ?? placeables;
  const activeFloorSettled = isSpotGridSettledForKey(spotGridState, activeCacheKey);
  const targetKey = resolvedSpotTarget
    ? resolvedSpotTarget.target.kind === "flower"
      ? `flower:${resolvedSpotTarget.target.flowerId}`
      : `species:${resolvedSpotTarget.target.presetId}`
    : "";

  const offFloorGridsState = useOffFloorSpotGrids({
    enabled: spotFinderMode,
    activeFloorSettled,
    activeFloorId: floor.id,
    targetKey,
    allFloors: effectiveAllFloors,
    allPlaceables: effectiveAllPlaceables,
    location: effectiveLocation,
    openingStates,
    cacheRef: spotGridCacheRef,
  });

  const spotMap = useMemo(() => {
    if (
      !spotFinderMode ||
      spotGridState.status !== "ready" ||
      spotGridState.grid.cache_key !== activeCacheKey
    ) {
      return null;
    }
    return evaluateFloorSpotMap(
      spotGridState.grid,
      resolvedSpotTarget?.needs,
      roomClimate,
      zoneClimate,
    );
  }, [
    spotFinderMode,
    spotGridState,
    activeCacheKey,
    resolvedSpotTarget?.needs,
    roomClimate,
    zoneClimate,
  ]);

  const crossFloorBestMatch = useMemo(() => {
    if (!spotFinderMode || !activeFloorSettled) return null;
    const offFloorEntries: FloorSpotEntry[] = [];
    for (const offFloor of effectiveAllFloors) {
      if (offFloor.id === floor.id) continue;
      const offGrid = offFloorGridsState.grids[offFloor.id];
      if (!offGrid || offGrid.samples.length === 0) continue;
      const offSpotMap = evaluateFloorSpotMap(
        offGrid,
        resolvedSpotTarget?.needs,
        roomClimate,
        zoneClimate,
      );
      offFloorEntries.push({
        floor: offFloor,
        spotMap: offSpotMap,
        placeables: effectiveAllPlaceables.filter((p) => p.floor_id === offFloor.id),
      });
    }
    return selectCrossFloorBestMatch(
      floor,
      spotMap,
      placeables,
      offFloorEntries,
      roomClimate,
      zoneClimate,
      t,
    );
  }, [
    spotFinderMode,
    activeFloorSettled,
    effectiveAllFloors,
    floor,
    offFloorGridsState.grids,
    resolvedSpotTarget?.needs,
    roomClimate,
    zoneClimate,
    effectiveAllPlaceables,
    spotMap,
    placeables,
    t,
  ]);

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
    }, SPOT_TOAST_DURATION_MS);
  }, []);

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

  const handleSwitchBestMatchFloor = useCallback(
    (floorId: string) => {
      if (effectiveSpotTarget) {
        setSpotTarget(effectiveSpotTarget);
      }
      onSwitchFloor?.(floorId);
    },
    [effectiveSpotTarget, onSwitchFloor],
  );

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

  return {
    resolvedSpotTarget,
    spotGridState,
    offFloorScanStatus: offFloorGridsState.status,
    crossFloorBestMatch,
    spotMap,
    currentSpotFlower,
    currentSpotFit,
    rankedSpotPins,
    activeSpotPin,
    activeSpotPinId,
    setActiveSpotPinId,
    spotActionBusy,
    spotToast,
    handleSelectSpotTarget,
    handleSwitchBestMatchFloor,
    handleMoveFlowerToActivePin,
    handleAddSpeciesAtActivePin,
  };
}
