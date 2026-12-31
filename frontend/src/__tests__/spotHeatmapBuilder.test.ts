import { describe, expect, it } from "vitest";
import type { Floor, Flower, PlaceableItem } from "../api/types";
import {
  FLOOR_HEATMAP_Y,
  FURNITURE_OVERLAY_Y_OFFSET,
  TARGET_PLANT_RING_Y_OFFSET,
  aggregateFurnitureScores,
  buildSpotHeatmapMeshes,
  computeHeatmapBounds,
  computeHeatmapFieldRgba,
  scoreToHeatmapColor,
} from "../components/three/SpotHeatmapBuilder";
import type { FloorSpotMap, ScoredSpotSample } from "../geometry/spotSampler";

function makeFloor(): Floor {
  return {
    id: "floor_1",
    name: "Ground",
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    north_angle_deg: 0,
    vertices: {
      v1: { id: "v1", x: 0, y: 0 },
      v2: { id: "v2", x: 6, y: 0 },
      v3: { id: "v3", x: 6, y: 4 },
      v4: { id: "v4", x: 0, y: 4 },
    },
    walls: {
      w1: { id: "w1", start_vertex_id: "v1", end_vertex_id: "v2", thickness_m: 0.15, openings: [] },
      w2: { id: "w2", start_vertex_id: "v2", end_vertex_id: "v3", thickness_m: 0.15, openings: [] },
      w3: { id: "w3", start_vertex_id: "v3", end_vertex_id: "v4", thickness_m: 0.15, openings: [] },
      w4: { id: "w4", start_vertex_id: "v4", end_vertex_id: "v1", thickness_m: 0.15, openings: [] },
    },
    rooms: {
      r1: {
        id: "r1",
        name: "Living Room",
        vertex_ids: ["v1", "v2", "v3", "v4"],
        wall_ids: ["w1", "w2", "w3", "w4"],
      },
    },
    zones: {},
  };
}

function makeSample(
  overrides: Partial<ScoredSpotSample> & { score: number | null },
): ScoredSpotSample {
  const { score, ...rest } = overrides;
  return {
    id: "s_1",
    x: 2,
    y: 2,
    z: 0,
    surface: "floor",
    room_id: "r1",
    zone_id: null,
    placeable_id: null,
    sunlight: {
      spring_min: 60,
      summer_min: 90,
      autumn_min: 60,
      winter_min: 30,
      spring_indirect_min: 240,
      summer_indirect_min: 300,
      autumn_indirect_min: 210,
      winter_indirect_min: 150,
      light_level: "bright_indirect",
      computed_at: "2026-01-01T00:00:00Z",
    },
    suitability: {
      score,
      band:
        score === null
          ? "unknown"
          : score >= 80
            ? "great"
            : score >= 60
              ? "good"
              : score >= 40
                ? "fair"
                : "poor",
      factors: null,
      warnings: [],
      has_issue: score !== null && score < 65,
    },
    ...rest,
  };
}

function makePlaceables(): PlaceableItem[] {
  return [
    {
      id: "furn_table",
      floor_id: "floor_1",
      room_id: "r1",
      kind: "furniture",
      catalog_id: "sideboard",
      label: "Sideboard",
      x: 3,
      y: 1.5,
      z: 0,
      width_m: 1.4,
      depth_m: 0.5,
      height_m: 0.8,
      rotation_rad: 0.25,
      can_place_flowers: true,
      can_wall_mount: false,
      metadata: {},
    },
    {
      id: "furn_sofa",
      floor_id: "floor_1",
      room_id: "r1",
      kind: "furniture",
      catalog_id: "sofa",
      label: "Sofa",
      x: 3,
      y: 3,
      z: 0,
      width_m: 2.2,
      depth_m: 0.9,
      height_m: 0.85,
      rotation_rad: 0,
      can_place_flowers: false,
      can_wall_mount: false,
      metadata: {},
    },
    {
      id: "furn_other_floor",
      floor_id: "floor_2",
      room_id: null,
      kind: "furniture",
      catalog_id: "sideboard",
      label: "Upstairs Console",
      x: 1,
      y: 1,
      z: 0,
      width_m: 1.0,
      depth_m: 0.4,
      height_m: 0.75,
      rotation_rad: 0,
      can_place_flowers: true,
      can_wall_mount: false,
      metadata: {},
    },
  ];
}

function makeFlower(): Flower {
  return {
    id: "fl_1",
    data_version: 1,
    floor_id: "floor_1",
    room_id: "r1",
    zone_id: null,
    name: "Calathea",
    species: "Calathea orbifolia",
    x: 1.5,
    y: 2.0,
    z: 0,
    diameter_m: 0.35,
    height_m: 0.55,
    watering_interval_days: 5,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

describe("SpotHeatmapBuilder pure helpers", () => {
  it("maps low scores to amber and high scores to botanical emerald in light and dark themes", () => {
    const lowLight = scoreToHeatmapColor(10, "light");
    const midLight = scoreToHeatmapColor(55, "light");
    const highLight = scoreToHeatmapColor(95, "light");

    // Low score is warm amber (red dominates green & blue)
    expect(lowLight.r).toBeGreaterThan(lowLight.g);
    expect(lowLight.r).toBeGreaterThan(lowLight.b);
    // High score is emerald (green dominates red & blue)
    expect(highLight.g).toBeGreaterThan(highLight.r);
    expect(highLight.g).toBeGreaterThan(highLight.b);
    // Mid score transitions between amber and green
    expect(midLight.g).toBeGreaterThan(lowLight.g);
    expect(midLight.r).toBeGreaterThan(highLight.r);

    // Dark theme produces brighter emerald than light theme
    const highDark = scoreToHeatmapColor(100, "dark");
    expect(highDark.g).toBeGreaterThan(highLight.g);

    // Clamps out-of-range and NaN safely
    expect(scoreToHeatmapColor(-50, "light")).toEqual(scoreToHeatmapColor(0, "light"));
    expect(scoreToHeatmapColor(250, "light")).toEqual(scoreToHeatmapColor(100, "light"));
    expect(scoreToHeatmapColor(Number.NaN, "light")).toEqual(scoreToHeatmapColor(0, "light"));
  });

  it("aggregates scored furniture samples per placeable_id weighted toward max score", () => {
    const samples: ScoredSpotSample[] = [
      makeSample({ id: "f1", surface: "floor", placeable_id: null, score: 90 }),
      makeSample({ id: "t1", surface: "furniture", placeable_id: "furn_table", score: 60 }),
      makeSample({ id: "t2", surface: "furniture", placeable_id: "furn_table", score: 90 }),
      makeSample({ id: "t3", surface: "furniture", placeable_id: "furn_table", score: null }),
    ];

    const agg = aggregateFurnitureScores(samples);
    expect(agg.size).toBe(1);
    const table = agg.get("furn_table");
    expect(table).toBeDefined();
    expect(table?.sampleCount).toBe(2);
    expect(table?.maxScore).toBe(90);
    expect(table?.avgScore).toBe(75);
    // 0.65 * 90 + 0.35 * 75 = 84.75 -> 85
    expect(table?.score).toBe(85);
  });

  it("computes tight padded heatmap bounds and returns null when no floor samples are scored", () => {
    const floor = makeFloor();
    expect(computeHeatmapBounds(floor, [])).toBeNull();
    expect(
      computeHeatmapBounds(floor, [
        makeSample({ id: "t1", surface: "furniture", placeable_id: "furn_table", score: 85 }),
      ]),
    ).toBeNull();

    const bounds = computeHeatmapBounds(floor, [makeSample({ id: "f1", x: 2, y: 2, score: 80 })]);
    expect(bounds).not.toBeNull();
    expect(bounds!.minX).toBeLessThan(0);
    expect(bounds!.maxX).toBeGreaterThan(6);
    expect(bounds!.canvasWidth).toBe(512);
    expect(bounds!.canvasHeight).toBeGreaterThanOrEqual(64);
    expect(bounds!.canvasHeight).toBeLessThan(512);
    expect(bounds!.fieldWidth).toBe(128);
  });

  it("computes smooth Gaussian-splatted RGBA field with emerald vs amber zones and transparent outskirts", () => {
    const floor = makeFloor();
    const samples: ScoredSpotSample[] = [
      makeSample({ id: "good", x: 1.0, y: 2.0, score: 96 }),
      makeSample({ id: "poor", x: 5.0, y: 2.0, score: 12 }),
    ];
    const bounds = computeHeatmapBounds(floor, samples)!;
    const rgba = computeHeatmapFieldRgba(samples, bounds, 0.5, "light");

    expect(rgba.length).toBe(bounds.fieldWidth * bounds.fieldHeight * 4);

    const sampleAt = (worldX: number, worldY: number) => {
      const px = Math.min(
        bounds.fieldWidth - 1,
        Math.max(0, Math.floor(((worldX - bounds.minX) / bounds.widthM) * bounds.fieldWidth)),
      );
      const py = Math.min(
        bounds.fieldHeight - 1,
        Math.max(0, Math.floor(((worldY - bounds.minY) / bounds.depthM) * bounds.fieldHeight)),
      );
      const idx = (py * bounds.fieldWidth + px) * 4;
      return {
        r: rgba[idx]!,
        g: rgba[idx + 1]!,
        b: rgba[idx + 2]!,
        a: rgba[idx + 3]!,
      };
    };

    const nearGood = sampleAt(1.0, 2.0);
    const nearPoor = sampleAt(5.0, 2.0);
    const farCorner = sampleAt(3.0, 0.05);

    expect(nearGood.a).toBeGreaterThan(80);
    expect(nearGood.g).toBeGreaterThan(nearGood.r);

    expect(nearPoor.a).toBeGreaterThan(80);
    expect(nearPoor.r).toBeGreaterThan(nearPoor.g);

    // Far from both isolated samples fades smoothly to transparent
    expect(farCorner.a).toBe(0);
  });
});

describe("buildSpotHeatmapMeshes", () => {
  it("builds furniture overlays only for can_place_flowers items on the floor and renders target plant ring", () => {
    const floor = makeFloor();
    const placeables = makePlaceables();
    const flower = makeFlower();
    const spotMap: FloorSpotMap = {
      floor_id: "floor_1",
      cache_key: "k1",
      grid_spacing_m: 0.5,
      samples: [
        makeSample({ id: "f1", x: 2, y: 2, score: 92 }),
        makeSample({
          id: "t1",
          x: 3,
          y: 1.5,
          z: 0.8,
          surface: "furniture",
          placeable_id: "furn_table",
          score: 88,
        }),
        makeSample({
          id: "sofa_ignored",
          x: 3,
          y: 3,
          z: 0.85,
          surface: "furniture",
          placeable_id: "furn_sofa",
          score: 70,
        }),
        makeSample({
          id: "other_floor_ignored",
          x: 1,
          y: 1,
          z: 0.75,
          surface: "furniture",
          placeable_id: "furn_other_floor",
          score: 95,
        }),
      ],
      best_spots: [],
    };

    const handles = buildSpotHeatmapMeshes(floor, spotMap, placeables, [flower], "light", "fl_1");

    expect(handles.floorId).toBe("floor_1");
    expect(handles.furnitureOverlayCount).toBe(1);
    expect(handles.hasTargetRing).toBe(true);

    const tableOverlay = handles.root.getObjectByName("spot_heatmap_furniture_furn_table");
    expect(tableOverlay).toBeDefined();
    expect(tableOverlay!.position.y).toBeCloseTo(0.8 + FURNITURE_OVERLAY_Y_OFFSET, 4);
    expect(tableOverlay!.rotation.y).toBeCloseTo(-0.25, 4);

    const ringMesh = handles.root.getObjectByName("spot_heatmap_target_ring");
    expect(ringMesh).toBeDefined();
    expect(ringMesh!.position.x).toBeCloseTo(flower.x, 4);
    expect(ringMesh!.position.z).toBeCloseTo(flower.y, 4);
    expect(ringMesh!.position.y).toBeGreaterThanOrEqual(TARGET_PLANT_RING_Y_OFFSET);

    expect(FLOOR_HEATMAP_Y).toBeGreaterThan(0.005);

    // Theme switching & disposal work cleanly without throwing
    expect(() => handles.applyTheme("dark")).not.toThrow();
    expect(() => handles.applyTheme("light")).not.toThrow();
    expect(() => handles.dispose()).not.toThrow();
  });
});
