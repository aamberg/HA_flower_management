import { describe, expect, it, vi } from "vitest";
import type { Floor, HomeLocation } from "../api/types";
import {
  isSpotGridSettledForKey,
  putCachedSpotGrid,
  sampleOffFloorGridsSequential,
} from "../components/three/useSpotFinderGrid";
import { type FloorSunlightGrid, computeFloorSunlightGridCacheKey } from "../geometry/spotSampler";

const LOCATION: HomeLocation = {
  latitude: 52.52,
  longitude: 13.405,
  time_zone: "UTC",
  configured: true,
};

function makeFloor(id: string, name: string): Floor {
  return {
    id,
    name,
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    north_angle_deg: 0,
    vertices: {},
    walls: {},
    rooms: {},
    zones: {},
  };
}

function makeGrid(floorId: string, cacheKey: string): FloorSunlightGrid {
  return {
    floor_id: floorId,
    cache_key: cacheKey,
    grid_spacing_m: 0.5,
    step_minutes: 30,
    samples: [],
    computed_at: "2026-01-01T00:00:00Z",
  };
}

describe("useSpotFinderGrid helpers", () => {
  it("putCachedSpotGrid enforces bounded size by evicting the oldest entry", () => {
    const cache = new Map<string, FloorSunlightGrid>();
    putCachedSpotGrid(cache, makeGrid("f1", "k1"), 2);
    putCachedSpotGrid(cache, makeGrid("f2", "k2"), 2);
    putCachedSpotGrid(cache, makeGrid("f3", "k3"), 2);

    expect(cache.size).toBe(2);
    expect(cache.has("k1")).toBe(false);
    expect(cache.has("k2")).toBe(true);
    expect(cache.has("k3")).toBe(true);
  });

  it("sampleOffFloorGridsSequential reuses cached grids without recomputing", async () => {
    const floorA = makeFloor("fA", "Ground");
    const floorB = makeFloor("fB", "Upstairs");
    const cache = new Map<string, FloorSunlightGrid>();
    const keyA = computeFloorSunlightGridCacheKey(floorA, [], LOCATION, {});
    const cachedA = makeGrid("fA", keyA);
    cache.set(keyA, cachedA);

    const keyB = computeFloorSunlightGridCacheKey(floorB, [], LOCATION, {});
    const builtB = makeGrid("fB", keyB);
    const buildGrid = vi.fn(async () => builtB);
    const readyIds: string[] = [];
    const controller = new AbortController();

    const result = await sampleOffFloorGridsSequential({
      floors: [floorA, floorB],
      allPlaceables: [],
      location: LOCATION,
      openingStates: {},
      cache,
      signal: controller.signal,
      onFloorReady: (g) => readyIds.push(g.floor_id),
      buildGrid,
    });

    expect(buildGrid).toHaveBeenCalledTimes(1);
    expect(result.fA).toBe(cachedA);
    expect(result.fB).toBe(builtB);
    expect(cache.get(keyB)).toBe(builtB);
    expect(readyIds).toEqual(["fA", "fB"]);
  });

  it("sampleOffFloorGridsSequential aborts cleanly without populating cancelled floors", async () => {
    const floorA = makeFloor("fA", "Ground");
    const floorB = makeFloor("fB", "Upstairs");
    const cache = new Map<string, FloorSunlightGrid>();
    const controller = new AbortController();
    const keyA = computeFloorSunlightGridCacheKey(floorA, [], LOCATION, {});
    const gridA = makeGrid("fA", keyA);

    const buildGrid = vi.fn(async (floor: Floor) => {
      if (floor.id === "fA") {
        controller.abort();
        return null;
      }
      return makeGrid(floor.id, `k_${floor.id}`);
    });
    const readyIds: string[] = [];

    const result = await sampleOffFloorGridsSequential({
      floors: [floorA, floorB],
      allPlaceables: [],
      location: LOCATION,
      openingStates: {},
      cache,
      signal: controller.signal,
      onFloorReady: (g) => readyIds.push(g.floor_id),
      buildGrid,
    });

    expect(buildGrid).toHaveBeenCalledTimes(1);
    expect(result).toEqual({});
    expect(readyIds).toEqual([]);
    expect(cache.size).toBe(0);
    expect(gridA.floor_id).toBe("fA");
  });

  it("isSpotGridSettledForKey rejects stale previous-floor ready/empty states", () => {
    const gridA = makeGrid("fA", "key_A");
    expect(isSpotGridSettledForKey({ status: "idle" }, "key_A")).toBe(false);
    expect(isSpotGridSettledForKey({ status: "computing", completed: 1, total: 2 }, "key_A")).toBe(
      false,
    );
    expect(isSpotGridSettledForKey({ status: "ready", grid: gridA }, "key_A")).toBe(true);
    expect(isSpotGridSettledForKey({ status: "ready", grid: gridA }, "key_B")).toBe(false);
    expect(isSpotGridSettledForKey({ status: "empty", cacheKey: "key_A" }, "key_A")).toBe(true);
    expect(isSpotGridSettledForKey({ status: "empty", cacheKey: "key_A" }, "key_B")).toBe(false);
    expect(isSpotGridSettledForKey({ status: "ready", grid: gridA }, "")).toBe(false);
  });
});
