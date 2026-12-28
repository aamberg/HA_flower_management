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

import { useEffect, useMemo, useRef, useState } from "react";
import type { Floor, HomeLocation, OpeningStateReading, PlaceableItem } from "../../api/types";
import {
  type FloorSunlightGrid,
  buildFloorSunlightGridAsync,
  computeFloorSunlightGridCacheKey,
} from "../../geometry/spotSampler";

const MAX_CACHED_GRIDS = 12;

export type SpotGridState =
  | { status: "idle" }
  | { status: "unconfigured" }
  | { status: "computing"; completed: number; total: number }
  | { status: "ready"; grid: FloorSunlightGrid }
  | { status: "empty" };

export interface UseSpotFinderGridParams {
  enabled: boolean;
  floor: Floor;
  placeables: readonly PlaceableItem[];
  location: HomeLocation | null | undefined;
  openingStates?: Record<string, OpeningStateReading>;
}

export function useSpotFinderGrid({
  enabled,
  floor,
  placeables,
  location,
  openingStates,
}: UseSpotFinderGridParams): SpotGridState {
  const cacheRef = useRef<Map<string, FloorSunlightGrid>>(new Map());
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
      setState(cached.samples.length > 0 ? { status: "ready", grid: cached } : { status: "empty" });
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

      // Evict oldest entry when cache reaches cap
      if (cacheRef.current.size >= MAX_CACHED_GRIDS) {
        const oldestKey = cacheRef.current.keys().next().value;
        if (oldestKey !== undefined) {
          cacheRef.current.delete(oldestKey);
        }
      }
      cacheRef.current.set(grid.cache_key, grid);

      setState(grid.samples.length > 0 ? { status: "ready", grid } : { status: "empty" });
    });

    return () => {
      controller.abort();
    };
  }, [enabled, cacheKey, locationConfigured]);

  return state;
}
