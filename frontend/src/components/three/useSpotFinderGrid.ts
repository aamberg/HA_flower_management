/**
 * React hook for computing and caching the per-floor `FloorSunlightGrid`
 * asynchronously when the 3D `Spot Finder` lens is active.
 *
 * Key invariants:
 * - Explicit discriminated union state (`idle` | `unconfigured` | `computing` | `ready` | `empty`).
 * - Caches grids in memory by `cache_key` so switching plants/species re-scores
 *   instantaneously with zero additional raycasts.
 * - Cancels in-flight chunked computation cleanly via `AbortController` on
 *   floor switch, geometry/opening change, lens exit, or unmount.
 */

import { type MutableRefObject, useEffect, useMemo, useRef, useState } from "react";
import type { Floor, HomeLocation, OpeningStateReading, PlaceableItem } from "../../api/types";
import {
  type FloorSunlightGrid,
  buildFloorSunlightGridAsync,
  computeFloorSunlightGridCacheKey,
} from "../../geometry/spotSampler";

export const MAX_CACHED_GRIDS = 12;

/**
 * Insert a `FloorSunlightGrid` into a bounded insertion-order cache,
 * evicting the oldest entry when the cap is reached.
 */
export function putCachedSpotGrid(
  cache: Map<string, FloorSunlightGrid>,
  grid: FloorSunlightGrid,
  maxEntries: number = MAX_CACHED_GRIDS,
): void {
  if (cache.has(grid.cache_key)) {
    cache.delete(grid.cache_key);
  } else if (cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(grid.cache_key, grid);
}

export type SpotGridState =
  | { status: "idle" }
  | { status: "unconfigured" }
  | { status: "computing"; completed: number; total: number }
  | { status: "ready"; grid: FloorSunlightGrid }
  | { status: "empty"; cacheKey: string };

/**
 * Check whether a `SpotGridState` has settled specifically for `expectedCacheKey`.
 * Prevents stale previous-floor state from flashing or starting off-floor scans
 * during the render/commit immediately after a floor or geometry switch.
 */
export function isSpotGridSettledForKey(state: SpotGridState, expectedCacheKey: string): boolean {
  if (!expectedCacheKey) return false;
  if (state.status === "ready") return state.grid.cache_key === expectedCacheKey;
  if (state.status === "empty") return state.cacheKey === expectedCacheKey;
  return false;
}

export type OffFloorScanStatus = "idle" | "scanning" | "done";

export interface OffFloorSpotGridsState {
  status: OffFloorScanStatus;
  grids: Record<string, FloorSunlightGrid>;
}

export interface UseSpotFinderGridParams {
  enabled: boolean;
  floor: Floor;
  placeables: readonly PlaceableItem[];
  location: HomeLocation | null | undefined;
  openingStates?: Record<string, OpeningStateReading>;
  /** Optional shared cache across active-floor and background off-floor sampling. */
  cacheRef?: MutableRefObject<Map<string, FloorSunlightGrid>>;
}

export function useSpotFinderGrid({
  enabled,
  floor,
  placeables,
  location,
  openingStates,
  cacheRef: externalCacheRef,
}: UseSpotFinderGridParams): SpotGridState {
  const internalCacheRef = useRef<Map<string, FloorSunlightGrid>>(new Map());
  const cacheRef = externalCacheRef ?? internalCacheRef;
  const [state, setState] = useState<SpotGridState>({ status: "idle" });

  const cacheKey = useMemo(
    () =>
      enabled ? computeFloorSunlightGridCacheKey(floor, placeables, location, openingStates) : "",
    [enabled, floor, placeables, location, openingStates],
  );

  // Keep latest props in refs so the effect keys strictly on `(enabled, cacheKey, configured)`
  const latestRef = useRef({ floor, placeables, location, openingStates });
  latestRef.current = { floor, placeables, location, openingStates };

  const locationConfigured = Boolean(location?.configured);

  useEffect(() => {
    if (!enabled) {
      setState({ status: "idle" });
      return;
    }

    if (!locationConfigured) {
      setState({ status: "unconfigured" });
      return;
    }

    const cached = cacheRef.current.get(cacheKey);
    if (cached) {
      setState(
        cached.samples.length > 0
          ? { status: "ready", grid: cached }
          : { status: "empty", cacheKey },
      );
      return;
    }

    const controller = new AbortController();
    setState({ status: "computing", completed: 0, total: 0 });

    const {
      floor: curFloor,
      placeables: curPlaceables,
      location: curLocation,
      openingStates: curOpenings,
    } = latestRef.current;

    void buildFloorSunlightGridAsync(curFloor, curPlaceables, curLocation, curOpenings, {
      signal: controller.signal,
      onProgress: (completed, total) => {
        if (controller.signal.aborted) return;
        setState({ status: "computing", completed, total });
      },
    }).then((grid) => {
      if (controller.signal.aborted || !grid) return;
      putCachedSpotGrid(cacheRef.current, grid);
      setState(
        grid.samples.length > 0
          ? { status: "ready", grid }
          : { status: "empty", cacheKey: grid.cache_key },
      );
    });

    return () => {
      controller.abort();
    };
  }, [enabled, cacheKey, locationConfigured, cacheRef]);

  return state;
}

export interface SampleOffFloorGridsParams {
  floors: readonly Floor[];
  allPlaceables: readonly PlaceableItem[];
  location: HomeLocation | null | undefined;
  openingStates?: Record<string, OpeningStateReading>;
  cache: Map<string, FloorSunlightGrid>;
  signal: AbortSignal;
  onFloorReady?: (grid: FloorSunlightGrid) => void;
  buildGrid?: typeof buildFloorSunlightGridAsync;
}

/**
 * Sequentially sample off-floor `FloorSunlightGrid`s, reusing cached entries
 * immediately and aborting cleanly whenever `signal` fires.
 */
export async function sampleOffFloorGridsSequential({
  floors,
  allPlaceables,
  location,
  openingStates,
  cache,
  signal,
  onFloorReady,
  buildGrid = buildFloorSunlightGridAsync,
}: SampleOffFloorGridsParams): Promise<Record<string, FloorSunlightGrid>> {
  const results: Record<string, FloorSunlightGrid> = {};
  for (const offFloor of floors) {
    if (signal.aborted) break;
    const floorPlaceables = allPlaceables.filter((p) => p.floor_id === offFloor.id);
    const key = computeFloorSunlightGridCacheKey(
      offFloor,
      floorPlaceables,
      location,
      openingStates,
    );
    const cached = cache.get(key);
    if (cached) {
      results[offFloor.id] = cached;
      onFloorReady?.(cached);
      continue;
    }

    const grid = await buildGrid(offFloor, floorPlaceables, location, openingStates, { signal });
    if (signal.aborted || !grid) break;
    putCachedSpotGrid(cache, grid);
    results[offFloor.id] = grid;
    onFloorReady?.(grid);
  }
  return results;
}

export interface UseOffFloorSpotGridsParams {
  enabled: boolean;
  activeFloorSettled: boolean;
  activeFloorId: string;
  targetKey: string;
  allFloors: readonly Floor[];
  allPlaceables: readonly PlaceableItem[];
  location: HomeLocation | null | undefined;
  openingStates?: Record<string, OpeningStateReading>;
  cacheRef: MutableRefObject<Map<string, FloorSunlightGrid>>;
}

/**
 * Lazily sample off-floor `FloorSunlightGrid`s in the background after the
 * active floor finishes (`ready` or `empty`), sharing `cacheRef` with
 * `useSpotFinderGrid` so floor switches reuse cached grids instantly.
 */
export function useOffFloorSpotGrids({
  enabled,
  activeFloorSettled,
  activeFloorId,
  targetKey,
  allFloors,
  allPlaceables,
  location,
  openingStates,
  cacheRef,
}: UseOffFloorSpotGridsParams): OffFloorSpotGridsState {
  const [state, setState] = useState<OffFloorSpotGridsState>({ status: "idle", grids: {} });

  const offFloorSignature = useMemo(() => {
    if (!enabled) return "";
    return allFloors
      .filter((fl) => fl.id !== activeFloorId)
      .map((fl) => {
        const floorPlaceables = allPlaceables.filter((p) => p.floor_id === fl.id);
        return computeFloorSunlightGridCacheKey(fl, floorPlaceables, location, openingStates);
      })
      .join("|");
  }, [enabled, allFloors, activeFloorId, allPlaceables, location, openingStates]);

  const latestRef = useRef({ allFloors, allPlaceables, location, openingStates, activeFloorId });
  latestRef.current = { allFloors, allPlaceables, location, openingStates, activeFloorId };

  const locationConfigured = Boolean(location?.configured);

  // biome-ignore lint/correctness/useExhaustiveDependencies: targetKey intentionally restarts/aborts scan on target change
  useEffect(() => {
    if (!enabled || !locationConfigured || !activeFloorSettled) {
      setState({ status: "idle", grids: {} });
      return;
    }

    const {
      allFloors: curFloors,
      allPlaceables: curPlaceables,
      location: curLocation,
      openingStates: curOpenings,
      activeFloorId: curActiveId,
    } = latestRef.current;
    const offFloors = curFloors.filter((fl) => fl.id !== curActiveId);

    if (offFloors.length === 0) {
      setState({ status: "idle", grids: {} });
      return;
    }

    const cachedGrids: Record<string, FloorSunlightGrid> = {};
    const missingFloors: Floor[] = [];
    for (const fl of offFloors) {
      const floorPlaceables = curPlaceables.filter((p) => p.floor_id === fl.id);
      const key = computeFloorSunlightGridCacheKey(fl, floorPlaceables, curLocation, curOpenings);
      const hit = cacheRef.current.get(key);
      if (hit) {
        cachedGrids[fl.id] = hit;
      } else {
        missingFloors.push(fl);
      }
    }

    if (missingFloors.length === 0) {
      setState({ status: "done", grids: cachedGrids });
      return;
    }

    const controller = new AbortController();
    setState({ status: "scanning", grids: cachedGrids });

    void sampleOffFloorGridsSequential({
      floors: missingFloors,
      allPlaceables: curPlaceables,
      location: curLocation,
      openingStates: curOpenings,
      cache: cacheRef.current,
      signal: controller.signal,
      onFloorReady: (grid) => {
        if (controller.signal.aborted) return;
        setState((prev) => ({
          status: prev.status === "done" ? "done" : "scanning",
          grids: { ...prev.grids, [grid.floor_id]: grid },
        }));
      },
    }).then(() => {
      if (controller.signal.aborted) return;
      setState((prev) => ({ status: "done", grids: prev.grids }));
    });

    return () => {
      controller.abort();
    };
  }, [
    enabled,
    locationConfigured,
    activeFloorSettled,
    activeFloorId,
    targetKey,
    offFloorSignature,
    cacheRef,
  ]);

  return state;
}
