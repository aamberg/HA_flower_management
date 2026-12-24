import { describe, expect, it } from "vitest";
import type { Floor, HomeLocation, PlaceableItem } from "../api/types";
import {
  buildSunlightOcclusionScene,
  classifyPlantLightLevel,
  estimatePlantSeasonalSunlight,
  formatSunlightHours,
  isSunlightRayOccluded,
} from "../geometry/sunlightEstimate";

const BERLIN: HomeLocation = {
  latitude: 52.52,
  longitude: 13.405,
  time_zone: "Europe/Berlin",
  configured: true,
};

function makeBoxRoom(
  width: number,
  depth: number,
  options?: { northAngleDeg?: number; southOpening?: Floor["walls"][string]["openings"] },
): Floor {
  return {
    id: "floor_1",
    name: "Test Floor",
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    north_angle_deg: options?.northAngleDeg ?? 0,
    vertices: {
      v1: { id: "v1", x: 0, y: 0 },
      v2: { id: "v2", x: width, y: 0 },
      v3: { id: "v3", x: width, y: depth },
      v4: { id: "v4", x: 0, y: depth },
    },
    walls: {
      w_n: { id: "w_n", start_vertex_id: "v1", end_vertex_id: "v2" },
      w_e: { id: "w_e", start_vertex_id: "v2", end_vertex_id: "v3" },
      w_s: {
        id: "w_s",
        start_vertex_id: "v3",
        end_vertex_id: "v4",
        openings: options?.southOpening,
      },
      w_w: { id: "w_w", start_vertex_id: "v4", end_vertex_id: "v1" },
    },
    rooms: {
      r1: {
        id: "r1",
        name: "Room",
        vertex_ids: ["v1", "v2", "v3", "v4"],
        wall_ids: ["w_n", "w_e", "w_s", "w_w"],
      },
    },
    zones: {},
  };
}

describe("sunlightEstimate — rounding & pure 3D raycasting", () => {
  it("rounds daily sunlight minutes up to whole hours with 0 staying 0", () => {
    expect(formatSunlightHours(0)).toBe(0);
    expect(formatSunlightHours(-10)).toBe(0);
    expect(formatSunlightHours(1)).toBe(1);
    expect(formatSunlightHours(59)).toBe(1);
    expect(formatSunlightHours(60)).toBe(1);
    expect(formatSunlightHours(61)).toBe(2);
    expect(formatSunlightHours(120)).toBe(2);
    expect(formatSunlightHours(125)).toBe(3);
  });

  it("reports 0 minutes for a plant inside a windowless enclosed room", () => {
    const floor = makeBoxRoom(4, 4);
    const est = estimatePlantSeasonalSunlight(
      { x: 2, y: 2, z: 0, diameter_m: 0.4, height_m: 0.8 },
      floor,
      [],
      BERLIN,
      {},
      { year: 2026, computedAt: "2026-06-21T12:00:00.000Z" },
    );
    expect(est.spring_min).toBe(0);
    expect(est.summer_min).toBe(0);
    expect(est.autumn_min).toBe(0);
    expect(est.winter_min).toBe(0);
    expect(est.spring_indirect_min).toBe(0);
    expect(est.summer_indirect_min).toBe(0);
    expect(est.autumn_indirect_min).toBe(0);
    expect(est.winter_indirect_min).toBe(0);
    expect(est.light_level).toBe("low_light");
    expect(est.computed_at).toBe("2026-06-21T12:00:00.000Z");
  });

  it("gives an outdoor balcony plant full seasonal daylight (summer > winter in north)", () => {
    const floor = makeBoxRoom(4, 4);
    // Placed well south of the room so it sits unobstructed outdoors
    const est = estimatePlantSeasonalSunlight(
      { x: 2, y: 12, z: 0, diameter_m: 0.4, height_m: 0.8 },
      floor,
      [],
      BERLIN,
      {},
      { year: 2026 },
    );
    expect(est.summer_min).toBeGreaterThan(800);
    expect(est.winter_min).toBeGreaterThan(350);
    expect(est.summer_min).toBeGreaterThan(est.winter_min);
    expect(est.spring_min).toBeGreaterThan(est.winter_min);
    expect(est.spring_min).toBeLessThan(est.summer_min);
  });

  it("lets sunlight enter through a south-facing window and responds to north rotation", () => {
    const southWinFloor = makeBoxRoom(4, 4, {
      northAngleDeg: 0,
      southOpening: [
        {
          id: "win_s",
          kind: "window",
          offset_m: 2.0,
          width_m: 2.4,
          height_m: 1.6,
          sill_height_m: 0.5,
        },
      ],
    });
    const estSouth = estimatePlantSeasonalSunlight(
      { x: 2, y: 3.65, z: 0.8, diameter_m: 0.35, height_m: 0.6 },
      southWinFloor,
      [],
      BERLIN,
      {},
      { year: 2026 },
    );
    expect(estSouth.winter_min).toBeGreaterThan(0);
    expect(estSouth.summer_min).toBeGreaterThan(0);

    // Rotating the floor 180° makes that window face North -> dramatically less winter sun
    const northWinFloor = makeBoxRoom(4, 4, {
      northAngleDeg: 180,
      southOpening: southWinFloor.walls.w_s!.openings,
    });
    const estNorth = estimatePlantSeasonalSunlight(
      { x: 2, y: 3.65, z: 0.8, diameter_m: 0.35, height_m: 0.6 },
      northWinFloor,
      [],
      BERLIN,
      {},
      { year: 2026 },
    );
    expect(estNorth.winter_min).toBe(0);
    expect(estSouth.winter_min).toBeGreaterThan(estNorth.winter_min);
  });

  it("occludes sunlight through a closed solid door but allows it through an open door", () => {
    const doorFloor = makeBoxRoom(4, 4, {
      southOpening: [
        {
          id: "door_s",
          kind: "door",
          offset_m: 2.0,
          width_m: 1.2,
          height_m: 2.1,
          sill_height_m: 0.0,
        },
      ],
    });

    const openScene = buildSunlightOcclusionScene(doorFloor, [], {
      door_s: {
        is_open: true,
        source: "sensor",
        entity_id: "binary_sensor.d",
        available: true,
      },
    });
    const closedScene = buildSunlightOcclusionScene(doorFloor, [], {
      door_s: {
        is_open: false,
        source: "sensor",
        entity_id: "binary_sensor.d",
        available: true,
      },
    });

    const origin = { x: 2.0, y: 1.0, z: 3.4 };
    const southRay = { x: 0, y: 0.25, z: 0.968 }; // low southern ray straight out the doorway

    expect(isSunlightRayOccluded(origin, southRay, openScene)).toBe(false);
    expect(isSunlightRayOccluded(origin, southRay, closedScene)).toBe(true);
  });

  it("occludes sunlight with furniture bounding boxes", () => {
    const floor: Floor = {
      id: "f1",
      name: "Deck",
      order: 0,
      wall_height_m: 2.5,
      wall_thickness_m: 0.15,
      vertices: {},
      walls: {},
      rooms: {},
      zones: {},
    };
    const tallCabinet: PlaceableItem = {
      id: "cab1",
      kind: "furniture",
      floor_id: "f1",
      room_id: null,
      x: 2.0,
      y: 3.0,
      z: 0,
      rotation_rad: 0,
      width_m: 2.0,
      depth_m: 0.6,
      height_m: 2.2,
      can_place_flowers: false,
      can_wall_mount: false,
      metadata: {},
    };

    const bareEst = estimatePlantSeasonalSunlight(
      { x: 2.0, y: 2.0, z: 0, diameter_m: 0.35, height_m: 0.6 },
      floor,
      [],
      BERLIN,
      {},
      { year: 2026 },
    );
    const shadedEst = estimatePlantSeasonalSunlight(
      { x: 2.0, y: 2.0, z: 0, diameter_m: 0.35, height_m: 0.6 },
      floor,
      [tallCabinet],
      BERLIN,
      {},
      { year: 2026 },
    );

    expect(shadedEst.winter_min).toBeLessThan(bareEst.winter_min);
  });

  it("reports substantial indirect daylight for a plant deep inside a bright windowed room", () => {
    // 5m x 5m living room with a large south terrace double door
    const livingRoom = makeBoxRoom(5, 5, {
      northAngleDeg: 0,
      southOpening: [
        {
          id: "terrace_s",
          kind: "terrace_double",
          offset_m: 2.5,
          width_m: 2.6,
          height_m: 2.1,
          sill_height_m: 0.0,
        },
      ],
    });
    // Plant 3.5 m deep inside the room: low winter sun may reach it directly,
    // while high summer sun is blocked by the lintel/ceiling -> bright indirect daylight!
    const est = estimatePlantSeasonalSunlight(
      { x: 2.5, y: 1.5, z: 0, diameter_m: 0.45, height_m: 1.2 },
      livingRoom,
      [],
      BERLIN,
      {},
      { year: 2026 },
    );

    expect(est.summer_indirect_min).toBeGreaterThan(300);
    expect(est.spring_indirect_min).toBeGreaterThan(240);
    expect(est.light_level).toBe("bright_indirect");
  });

  it("classifies light levels across full_sun, bright_indirect, medium_indirect, and low_light", () => {
    expect(
      classifyPlantLightLevel({
        spring_min: 300,
        summer_min: 420,
        autumn_min: 240,
        winter_min: 120,
        spring_indirect_min: 180,
        summer_indirect_min: 180,
        autumn_indirect_min: 180,
        winter_indirect_min: 120,
      }),
    ).toBe("full_sun");

    expect(
      classifyPlantLightLevel({
        spring_min: 0,
        summer_min: 60,
        autumn_min: 0,
        winter_min: 180,
        spring_indirect_min: 420,
        summer_indirect_min: 540,
        autumn_indirect_min: 400,
        winter_indirect_min: 180,
      }),
    ).toBe("bright_indirect");

    expect(
      classifyPlantLightLevel({
        spring_min: 0,
        summer_min: 0,
        autumn_min: 0,
        winter_min: 0,
        spring_indirect_min: 180,
        summer_indirect_min: 240,
        autumn_indirect_min: 180,
        winter_indirect_min: 60,
      }),
    ).toBe("medium_indirect");

    expect(
      classifyPlantLightLevel({
        spring_min: 0,
        summer_min: 0,
        autumn_min: 0,
        winter_min: 0,
        spring_indirect_min: 0,
        summer_indirect_min: 30,
        autumn_indirect_min: 0,
        winter_indirect_min: 0,
      }),
    ).toBe("low_light");
  });
});
