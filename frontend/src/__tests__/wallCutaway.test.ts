import { describe, expect, it } from "vitest";
import type { Floor } from "../api/types";
import {
  CUTAWAY_SNAP_EPSILON,
  CUTAWAY_WALL_HEIGHT_RATIO,
  DEFAULT_WALL_HEIGHT_RATIO,
  buildFloorCutawayCache,
  computePillarTargetRatios,
  computeRoomWallOutwardNormal,
  computeWallTargetRatios,
  computeWallTargetsFromCache,
  dampHeightRatio,
} from "../geometry/wallCutaway";

function makeTwoRoomFloor(): Floor {
  // Room A (Left):  (0,0) -> (4,0) -> (4,3) -> (0,3)
  // Room B (Right): (4,0) -> (8,0) -> (8,3) -> (4,3)
  // Shared interior wall: w_shared (v2 -> v5) along x = 4
  return {
    id: "floor_1",
    name: "Ground Floor",
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    vertices: {
      v1: { id: "v1", x: 0, y: 0 },
      v2: { id: "v2", x: 4, y: 0 },
      v3: { id: "v3", x: 8, y: 0 },
      v4: { id: "v4", x: 0, y: 3 },
      v5: { id: "v5", x: 4, y: 3 },
      v6: { id: "v6", x: 8, y: 3 },
    },
    walls: {
      w_a_north: { id: "w_a_north", start_vertex_id: "v1", end_vertex_id: "v2" },
      w_b_north: { id: "w_b_north", start_vertex_id: "v2", end_vertex_id: "v3" },
      w_b_east: { id: "w_b_east", start_vertex_id: "v3", end_vertex_id: "v6" },
      w_b_south: { id: "w_b_south", start_vertex_id: "v5", end_vertex_id: "v6" },
      w_shared: { id: "w_shared", start_vertex_id: "v2", end_vertex_id: "v5" },
      w_a_south: { id: "w_a_south", start_vertex_id: "v4", end_vertex_id: "v5" },
      w_a_west: { id: "w_a_west", start_vertex_id: "v1", end_vertex_id: "v4" },
    },
    rooms: {
      room_a: {
        id: "room_a",
        name: "Living Room",
        vertex_ids: ["v1", "v2", "v5", "v4"],
        wall_ids: ["w_a_north", "w_shared", "w_a_south", "w_a_west"],
      },
      room_b: {
        id: "room_b",
        name: "Kitchen",
        vertex_ids: ["v2", "v3", "v6", "v5"],
        wall_ids: ["w_b_north", "w_b_east", "w_b_south", "w_shared"],
      },
    },
    zones: {},
  };
}

function makeLShapedFloor(): Floor {
  // L-shaped room:
  // (0,0) -> (6,0) -> (6,2) -> (2,2) -> (2,5) -> (0,5)
  // Inner concave corner at (2,2)
  return {
    id: "floor_l",
    name: "L Floor",
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    vertices: {
      v1: { id: "v1", x: 0, y: 0 },
      v2: { id: "v2", x: 6, y: 0 },
      v3: { id: "v3", x: 6, y: 2 },
      v4: { id: "v4", x: 2, y: 2 },
      v5: { id: "v5", x: 2, y: 5 },
      v6: { id: "v6", x: 0, y: 5 },
    },
    walls: {
      w1: { id: "w1", start_vertex_id: "v1", end_vertex_id: "v2" }, // north (0,-1)
      w2: { id: "w2", start_vertex_id: "v2", end_vertex_id: "v3" }, // east (+1,0)
      w3: { id: "w3", start_vertex_id: "v3", end_vertex_id: "v4" }, // inner south (0,+1)
      w4: { id: "w4", start_vertex_id: "v4", end_vertex_id: "v5" }, // inner east (+1,0)
      w5: { id: "w5", start_vertex_id: "v5", end_vertex_id: "v6" }, // south (0,+1)
      w6: { id: "w6", start_vertex_id: "v6", end_vertex_id: "v1" }, // west (-1,0)
    },
    rooms: {
      room_l: {
        id: "room_l",
        name: "Hallway",
        vertex_ids: ["v1", "v2", "v3", "v4", "v5", "v6"],
        wall_ids: ["w1", "w2", "w3", "w4", "w5", "w6"],
      },
    },
    zones: {},
  };
}

describe("wallCutaway", () => {
  it("cuts front-facing exterior walls and keeps back exterior walls at 80% from all quadrants", () => {
    const floor = makeTwoRoomFloor();

    // Camera in South-East: south & east exterior walls + non-parallel shared wall lower; north & west stay 80%
    const se = computeWallTargetRatios(floor, { x: 10, y: 10 });
    expect(se.w_a_south).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(se.w_b_south).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(se.w_b_east).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(se.w_shared).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(se.w_a_north).toBe(DEFAULT_WALL_HEIGHT_RATIO);
    expect(se.w_b_north).toBe(DEFAULT_WALL_HEIGHT_RATIO);
    expect(se.w_a_west).toBe(DEFAULT_WALL_HEIGHT_RATIO);

    // Camera in North-West: north & west exterior walls + shared wall lower; south & east stay 80%
    const nw = computeWallTargetRatios(floor, { x: -4, y: -5 });
    expect(nw.w_a_north).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(nw.w_b_north).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(nw.w_a_west).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(nw.w_shared).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(nw.w_a_south).toBe(DEFAULT_WALL_HEIGHT_RATIO);
    expect(nw.w_b_south).toBe(DEFAULT_WALL_HEIGHT_RATIO);
    expect(nw.w_b_east).toBe(DEFAULT_WALL_HEIGHT_RATIO);

    // Camera directly South of shared wall (x = 4, y = 12): shared wall is edge-on so stays 80%!
    const dueSouth = computeWallTargetRatios(floor, { x: 4, y: 12 });
    expect(dueSouth.w_a_south).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(dueSouth.w_b_south).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(dueSouth.w_shared).toBe(DEFAULT_WALL_HEIGHT_RATIO);
    expect(dueSouth.w_a_north).toBe(DEFAULT_WALL_HEIGHT_RATIO);
    expect(dueSouth.w_b_north).toBe(DEFAULT_WALL_HEIGHT_RATIO);
  });

  it("flips outward normal on a shared interior wall depending on which adjacent room is queried", () => {
    const floor = makeTwoRoomFloor();

    const normalForA = computeRoomWallOutwardNormal(
      floor,
      floor.rooms.room_a!,
      "w_shared",
    );
    const normalForB = computeRoomWallOutwardNormal(
      floor,
      floor.rooms.room_b!,
      "w_shared",
    );

    expect(normalForA).toEqual({ x: 1, y: 0 });
    expect(normalForB).toEqual({ x: -1, y: 0 });
  });

  it("cuts freestanding walls (0 rooms) when facing camera and keeps them 80% when edge-on", () => {
    const floor: Floor = {
      id: "floor_open",
      name: "Open Loft",
      order: 0,
      wall_height_m: 2.5,
      wall_thickness_m: 0.15,
      vertices: {
        v1: { id: "v1", x: 0, y: 0 },
        v2: { id: "v2", x: 4, y: 0 },
      },
      walls: {
        w_div: { id: "w_div", start_vertex_id: "v1", end_vertex_id: "v2" },
      },
      rooms: {},
      zones: {},
    };

    // Broadside view from South -> cuts to 30%
    expect(computeWallTargetRatios(floor, { x: 2, y: 6 }).w_div).toBe(
      CUTAWAY_WALL_HEIGHT_RATIO,
    );
    // Edge-on view from East -> stays 80%
    expect(computeWallTargetRatios(floor, { x: 10, y: 0 }).w_div).toBe(
      DEFAULT_WALL_HEIGHT_RATIO,
    );
  });

  it("computes accurate outward normals on non-convex (L-shaped) rooms", () => {
    const floor = makeLShapedFloor();
    const room = floor.rooms.room_l!;

    // Inner-corner walls w3 (south-facing) and w4 (east-facing) must point into the empty notch (+y / +x)
    expect(computeRoomWallOutwardNormal(floor, room, "w3")).toEqual({ x: 0, y: 1 });
    expect(computeRoomWallOutwardNormal(floor, room, "w4")).toEqual({ x: 1, y: 0 });

    // Camera looking from the South-East notch (x = 8, y = 8) lowers w2, w3, w4, w5
    const ratios = computeWallTargetRatios(floor, { x: 8, y: 8 });
    expect(ratios.w2).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(ratios.w3).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(ratios.w4).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(ratios.w5).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(ratios.w1).toBe(DEFAULT_WALL_HEIGHT_RATIO);
    expect(ratios.w6).toBe(DEFAULT_WALL_HEIGHT_RATIO);
  });

  it("lowers all walls in all_low mode regardless of camera position", () => {
    const floor = makeTwoRoomFloor();
    const ratios = computeWallTargetRatios(floor, { x: 4, y: 10 }, "all_low");
    for (const ratio of Object.values(ratios)) {
      expect(ratio).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    }
  });

  it("scales corner pillars to the minimum ratio of their incident walls and matches cached solver", () => {
    const floor = makeTwoRoomFloor();
    const cam = { x: 4, y: 12 }; // Due south: south exterior walls low; shared, east, west, north stay 80%
    const wallRatios = computeWallTargetRatios(floor, cam);
    const pillars = computePillarTargetRatios(floor, wallRatios);

    expect(pillars.v4).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(pillars.v5).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(pillars.v6).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
    expect(pillars.v1).toBe(DEFAULT_WALL_HEIGHT_RATIO);
    expect(pillars.v2).toBe(DEFAULT_WALL_HEIGHT_RATIO);
    expect(pillars.v3).toBe(DEFAULT_WALL_HEIGHT_RATIO);

    const cache = buildFloorCutawayCache(floor);
    const wallMap = new Map<string, number>();
    const pillarMap = new Map<string, number>();
    computeWallTargetsFromCache(cache, cam, "auto", wallMap, pillarMap);

    for (const [wid, expected] of Object.entries(wallRatios)) {
      expect(wallMap.get(wid)).toBe(expected);
    }
    for (const [vid, expected] of Object.entries(pillars)) {
      expect(pillarMap.get(vid)).toBe(expected);
    }
  });

  it("smoothly damps wall height ratios toward target and snaps within epsilon", () => {
    let ratio = DEFAULT_WALL_HEIGHT_RATIO;
    for (let i = 0; i < 35; i++) {
      ratio = dampHeightRatio(ratio, CUTAWAY_WALL_HEIGHT_RATIO, 1 / 60);
    }
    expect(Math.abs(ratio - CUTAWAY_WALL_HEIGHT_RATIO)).toBeLessThanOrEqual(
      CUTAWAY_SNAP_EPSILON,
    );
    expect(
      dampHeightRatio(
        CUTAWAY_WALL_HEIGHT_RATIO + CUTAWAY_SNAP_EPSILON * 0.5,
        CUTAWAY_WALL_HEIGHT_RATIO,
        1 / 60,
      ),
    ).toBe(CUTAWAY_WALL_HEIGHT_RATIO);
  });
});
