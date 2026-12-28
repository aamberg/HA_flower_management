import { describe, expect, it } from "vitest";
import { createSeededMockData, DEFAULT_MOCK_LOCATION } from "../api/mock/seedData";
import { createLargeDemoFloor } from "../api/mockLargeFloor";
import type { Floor, PlaceableItem, RoomClimateReadings, ZoneClimateReadings } from "../api/types";
import { isPointInFurniture } from "../geometry/furnitureSnap";
import { findPlantSpeciesPreset, presetToEnvironmentNeeds } from "../geometry/plantNeeds";
import {
  buildFloorSunlightGrid,
  buildFloorSunlightGridAsync,
  computeFloorSunlightGridCacheKey,
  DEFAULT_MIN_PIN_SEPARATION_M,
  evaluateFloorSpotMap,
  generateCandidateSpotPoints,
} from "../geometry/spotSampler";

describe("generateCandidateSpotPoints — floor grid & furniture surfaces", () => {
  it("generates floor samples inside rooms, excludes non-plant furniture, and samples can_place_flowers tops", () => {
    const data = createSeededMockData();
    const floor = data.floors[0]!;
    const placeables: PlaceableItem[] = [
      ...Object.values(data.placeables),
      {
        id: "furn_bed_no_plants",
        kind: "furniture",
        floor_id: floor.id,
        room_id: "room_bedroom",
        catalog_id: "double_bed",
        x: 2.5,
        y: 5.75,
        z: 0,
        rotation_rad: 0,
        width_m: 1.8,
        depth_m: 2.0,
        height_m: 0.55,
        can_place_flowers: false,
        can_wall_mount: false,
        metadata: {},
      },
    ];

    const candidates = generateCandidateSpotPoints(floor, placeables);
    const floorSamples = candidates.filter((c) => c.surface === "floor");
    const furnSamples = candidates.filter((c) => c.surface === "furniture");

    expect(floorSamples.length).toBeGreaterThan(20);
    expect(furnSamples.length).toBeGreaterThan(0);

    // No floor sample may lie inside the non-plant bed footprint
    const bed = placeables.find((p) => p.id === "furn_bed_no_plants")!;
    for (const s of floorSamples) {
      expect(s.z).toBe(0);
      expect(s.placeable_id).toBeNull();
      expect(isPointInFurniture(s.x, s.y, bed, 0.04)).toBe(false);
    }

    // Every furniture sample must sit on top of a can_place_flowers item
    for (const s of furnSamples) {
      expect(s.z).toBeGreaterThan(0);
      expect(s.placeable_id).not.toBeNull();
      const item = placeables.find((p) => p.id === s.placeable_id);
      expect(item?.can_place_flowers).toBe(true);
    }
  });
});

describe("buildFloorSunlightGrid & evaluateFloorSpotMap", () => {
  it("re-scores a cached sunlight grid across species and enforces >= 1.2 m pin separation", () => {
    const data = createSeededMockData();
    const floor = data.floors[0]!;
    const placeables = Object.values(data.placeables);

    const grid = buildFloorSunlightGrid(floor, placeables, DEFAULT_MOCK_LOCATION, undefined, {
      computedAt: "2026-06-01T12:00:00Z",
    });
    expect(grid.samples.length).toBeGreaterThan(20);

    const basilNeeds = presetToEnvironmentNeeds(findPlantSpeciesPreset("basil")!);
    const snakeNeeds = presetToEnvironmentNeeds(findPlantSpeciesPreset("sansevieria")!);

    const basilMap = evaluateFloorSpotMap(grid, basilNeeds);
    const snakeMap = evaluateFloorSpotMap(grid, snakeNeeds);

    expect(basilMap.samples.length).toBe(grid.samples.length);
    expect(snakeMap.samples.length).toBe(grid.samples.length);
    expect(basilMap.best_spots.length).toBeGreaterThan(0);
    expect(basilMap.best_spots.length).toBeLessThanOrEqual(3);

    // Pins sorted descending and pairwise separated by >= 1.2 m
    for (let i = 0; i < basilMap.best_spots.length; i++) {
      const a = basilMap.best_spots[i]!;
      expect(a.rank).toBe(i + 1);
      if (i > 0) {
        expect(a.score).toBeLessThanOrEqual(basilMap.best_spots[i - 1]!.score);
      }
      for (let j = i + 1; j < basilMap.best_spots.length; j++) {
        const b = basilMap.best_spots[j]!;
        const dist = Math.hypot(a.sample.x - b.sample.x, a.sample.y - b.sample.y);
        expect(dist).toBeGreaterThanOrEqual(DEFAULT_MIN_PIN_SEPARATION_M - 1e-6);
      }
    }
  });

  it("incorporates zone climate overrides over room climate when scoring spots", () => {
    const data = createSeededMockData();
    const floor = data.floors[0]!;
    floor.zones = {
      zone_dry_corner: {
        id: "zone_dry_corner",
        name: "Radiator Corner",
        points: [
          { x: 0, y: 0 },
          { x: 5, y: 0 },
          { x: 5, y: 4 },
          { x: 0, y: 4 },
        ],
      },
    };
    const grid = buildFloorSunlightGrid(floor, [], DEFAULT_MOCK_LOCATION);
    const fernNeeds = presetToEnvironmentNeeds(findPlantSpeciesPreset("boston_fern")!);

    const roomClimate: Record<string, RoomClimateReadings> = {
      room_living: {
        temperature: { entity_id: "sensor.living_t", value: 21, unit: "°C", available: true },
        humidity: { entity_id: "sensor.living_h", value: 65, unit: "%", available: true },
      },
    };
    const zoneClimate: Record<string, ZoneClimateReadings> = {
      zone_dry_corner: {
        temperature: { entity_id: "sensor.zone_t", value: 21, unit: "°C", available: true },
        humidity: { entity_id: "sensor.zone_h", value: 20, unit: "%", available: true },
      },
    };

    const map = evaluateFloorSpotMap(grid, fernNeeds, roomClimate, zoneClimate);
    const livingSamples = map.samples.filter((s) => s.zone_id === "zone_dry_corner");
    expect(livingSamples.length).toBeGreaterThan(0);
    expect(livingSamples[0]!.suitability.factors?.humidity?.observed_pct).toBe(20);
    expect(livingSamples[0]!.suitability.warnings.some((w) => w.code === "too_dry")).toBe(true);
  });

  it("handles empty floors, unconfigured location, and cache key invalidation", () => {
    const emptyFloor: Floor = {
      id: "floor_empty",
      name: "Empty",
      order: 0,
      wall_height_m: 2.5,
      wall_thickness_m: 0.15,
      north_angle_deg: 0,
      vertices: {},
      walls: {},
      rooms: {},
      zones: {},
    };
    const emptyGrid = buildFloorSunlightGrid(emptyFloor, [], DEFAULT_MOCK_LOCATION);
    expect(emptyGrid.samples).toEqual([]);
    const emptyMap = evaluateFloorSpotMap(
      emptyGrid,
      presetToEnvironmentNeeds(findPlantSpeciesPreset("monstera")!),
    );
    expect(emptyMap.best_spots).toEqual([]);

    const data = createSeededMockData();
    const floor = data.floors[0]!;
    const unconfiguredGrid = buildFloorSunlightGrid(floor, [], {
      ...DEFAULT_MOCK_LOCATION,
      configured: false,
    });
    expect(unconfiguredGrid.samples).toEqual([]);

    const keyA = computeFloorSunlightGridCacheKey(floor, [], DEFAULT_MOCK_LOCATION);
    const rotatedFloor: Floor = { ...floor, north_angle_deg: 90 };
    const keyB = computeFloorSunlightGridCacheKey(rotatedFloor, [], DEFAULT_MOCK_LOCATION);
    expect(keyA).not.toBe(keyB);
  });

  it("supports chunked async execution with progress callbacks and AbortSignal", async () => {
    const data = createSeededMockData();
    const floor = data.floors[0]!;
    const placeables = Object.values(data.placeables);

    const progressEvents: Array<[number, number]> = [];
    const asyncGrid = await buildFloorSunlightGridAsync(
      floor,
      placeables,
      DEFAULT_MOCK_LOCATION,
      undefined,
      {
        chunkSize: 16,
        computedAt: "2026-06-01T12:00:00Z",
        onProgress: (done, total) => progressEvents.push([done, total]),
      },
    );
    const syncGrid = buildFloorSunlightGrid(floor, placeables, DEFAULT_MOCK_LOCATION, undefined, {
      computedAt: "2026-06-01T12:00:00Z",
    });

    expect(asyncGrid).not.toBeNull();
    expect(asyncGrid!.samples.length).toBe(syncGrid.samples.length);
    expect(progressEvents.length).toBeGreaterThan(1);
    const lastProgress = progressEvents[progressEvents.length - 1]!;
    expect(lastProgress[0]).toBe(lastProgress[1]);

    // Pre-aborted signal returns null immediately
    const controller = new AbortController();
    controller.abort();
    const aborted = await buildFloorSunlightGridAsync(
      floor,
      placeables,
      DEFAULT_MOCK_LOCATION,
      undefined,
      { signal: controller.signal },
    );
    expect(aborted).toBeNull();
  });

  it("completes grid sampling and instant re-scoring within budget on mockLargeFloor", () => {
    const large = createLargeDemoFloor(new Date("2026-06-01T12:00:00Z"));
    const started = performance.now();
    const grid = buildFloorSunlightGrid(
      large.floor,
      Object.values(large.placeables),
      DEFAULT_MOCK_LOCATION,
    );
    const gridMs = performance.now() - started;

    expect(grid.samples.length).toBeGreaterThan(50);
    expect(gridMs).toBeLessThan(3000);

    const rescoreStart = performance.now();
    const map = evaluateFloorSpotMap(
      grid,
      presetToEnvironmentNeeds(findPlantSpeciesPreset("monstera")!),
    );
    const rescoreMs = performance.now() - rescoreStart;
    expect(map.best_spots.length).toBe(3);
    expect(rescoreMs).toBeLessThan(100);
  });
});
