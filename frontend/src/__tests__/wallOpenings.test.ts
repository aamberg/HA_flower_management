import { describe, expect, it } from "vitest";
import type { Floor, WallOpening } from "../api/types";
import { buildFloorplanMeshes } from "../components/three/FloorplanMeshBuilder";
import {
  type FloorplanGraph,
  addWall,
  getWallLength,
  setWallLength,
} from "../geometry/planarGraph";
import {
  DEFAULT_OPENING_DIMENSIONS,
  clampOpeningOffset,
  clampOpeningsToWallLength,
  createDefaultOpening,
  findValidOpeningOffset,
  getOpeningRange,
  isOpeningHingedWindow,
  openingOverlapsSibling,
  resolveOpeningDimensions,
  resolveOpeningIsOpen,
  splitOpeningsForWallSegment,
} from "../geometry/wallOpenings";

describe("wallOpenings — defaults, ranges, clamping & overlaps", () => {
  it("resolves smart defaults and optional height/sill overrides", () => {
    const win = createDefaultOpening("op1", "window", 2.0);
    expect(win.hinge).toBeUndefined();
    expect(win.swing_side).toBeUndefined();
    expect(resolveOpeningDimensions(win)).toEqual(DEFAULT_OPENING_DIMENSIONS.window);

    const hingedWin = createDefaultOpening("op1_hinged", "window", 2.0, {
      hinge: "end",
      swing_side: "right",
    });
    expect(hingedWin.hinge).toBe("end");
    expect(hingedWin.swing_side).toBe("right");

    const custom = resolveOpeningDimensions(
      {
        kind: "window",
        width_m: 1.5,
        height_m: 1.8,
        sill_height_m: 1.2,
      },
      2.5,
    );
    expect(custom).toEqual({
      width_m: 1.5,
      height_m: 1.3, // clamped to fit within 2.5 m wall height
      sill_height_m: 1.2,
    });

    const door = createDefaultOpening("op2", "door", 1.5);
    expect(door.swing_side).toBe("left");
    expect(door.hinge).toBe("start");
    expect(resolveOpeningDimensions(door)).toEqual(DEFAULT_OPENING_DIMENSIONS.door);
  });

  it("computes opening ranges and detects overlaps including gap", () => {
    const a: WallOpening = {
      id: "a",
      kind: "window",
      offset_m: 1.5,
      width_m: 1.2,
    };
    expect(getOpeningRange(a)).toEqual({ start_m: 0.9, end_m: 2.1 });

    expect(openingOverlapsSibling({ offset_m: 2.6, width_m: 0.9 }, [a])).toBe(false); // exact 0.05 m gap boundary (2.10 -> 2.15) is valid
    expect(openingOverlapsSibling({ offset_m: 2.55, width_m: 0.9 }, [a])).toBe(true);
    expect(openingOverlapsSibling({ offset_m: 3.0, width_m: 0.9 }, [a])).toBe(false);
    expect(openingOverlapsSibling({ offset_m: 1.5, width_m: 1.2 }, [a], "a")).toBe(false);
  });

  it("clamps offsets inside wall margins and returns null when too narrow", () => {
    expect(clampOpeningOffset(0.1, 1.2, 4.0)).toBe(0.65);
    expect(clampOpeningOffset(3.9, 1.2, 4.0)).toBe(3.35);
    expect(clampOpeningOffset(1.0, 1.2, 1.25)).toBeNull();
  });

  it("finds nearest valid non-overlapping offset along a wall", () => {
    const siblings: WallOpening[] = [
      { id: "s1", kind: "window", offset_m: 2.0, width_m: 1.2 }, // [1.4, 2.6]
    ];
    // Desired position overlaps s1 slightly on the right -> slides right past s1 + 0.05 gap
    const rightSlot = findValidOpeningOffset(2.5, 0.9, 5.0, siblings);
    expect(rightSlot).toBe(3.1); // 2.6 + 0.05 + 0.45 = 3.1

    // Desired position overlaps s1 on the left -> slides left
    const leftSlot = findValidOpeningOffset(1.5, 0.9, 5.0, siblings);
    expect(leftSlot).toBe(0.9); // 1.4 - 0.05 - 0.45 = 0.9

    // Too narrow on both sides -> returns null
    const tight = findValidOpeningOffset(1.0, 1.8, 3.0, siblings);
    expect(tight).toBeNull();
  });
});

describe("wallOpenings — splitting and resizing with planarGraph", () => {
  it("transfers openings cleanly on segment split and drops straddling openings", () => {
    const openings: WallOpening[] = [
      { id: "left_win", kind: "window", offset_m: 1.2, width_m: 1.0 }, // [0.7, 1.7]
      { id: "mid_door", kind: "door", offset_m: 3.0, width_m: 0.9 }, // [2.55, 3.45] straddles 3.0
      { id: "right_win", kind: "window", offset_m: 4.6, width_m: 1.2 }, // [4.0, 5.2]
    ];

    const left = splitOpeningsForWallSegment(openings, 0, 3.0);
    expect(left).toEqual([{ id: "left_win", kind: "window", offset_m: 1.2, width_m: 1.0 }]);

    const right = splitOpeningsForWallSegment(openings, 3.0, 6.0);
    expect(right).toEqual([{ id: "right_win", kind: "window", offset_m: 1.6, width_m: 1.2 }]);
  });

  it("clamps and drops openings when wall length shrinks", () => {
    const openings: WallOpening[] = [
      { id: "w1", kind: "window", offset_m: 1.0, width_m: 1.0 },
      { id: "d1", kind: "door", offset_m: 4.0, width_m: 0.9 },
    ];
    const clamped = clampOpeningsToWallLength(openings, 3.0);
    expect(clamped).toHaveLength(2);
    expect(clamped[0]!.offset_m).toBe(1.0);
    expect(clamped[1]!.offset_m).toBe(2.5);

    const dropped = clampOpeningsToWallLength(openings, 1.5);
    expect(dropped).toHaveLength(1);
    expect(dropped[0]!.id).toBe("w1");
    expect(dropped[0]!.offset_m).toBe(0.95); // clamped to 1.5 - 0.5 - 0.05
  });

  it("transfers openings when a T-junction wall splits a wall in planarGraph", () => {
    let g: FloorplanGraph = {
      vertices: {
        v1: { id: "v1", x: 0, y: 0 },
        v2: { id: "v2", x: 6, y: 0 },
      },
      walls: {
        w1: {
          id: "w1",
          start_vertex_id: "v1",
          end_vertex_id: "v2",
          openings: [
            { id: "op_l", kind: "window", offset_m: 1.5, width_m: 1.2 },
            { id: "op_mid", kind: "door", offset_m: 3.0, width_m: 0.9 },
            { id: "op_r", kind: "window", offset_m: 4.5, width_m: 1.2 },
          ],
        },
      },
      rooms: {},
    };

    // Add a vertical T-junction wall meeting w1 at (3, 0)
    g = addWall(g, { x: 3, y: 0 }, { x: 3, y: 3 });

    const allOpenings = Object.values(g.walls).flatMap((w) => w.openings ?? []);
    expect(allOpenings).toHaveLength(2);
    const opL = allOpenings.find((o) => o.id === "op_l");
    const opR = allOpenings.find((o) => o.id === "op_r");
    expect(opL?.offset_m).toBe(1.5);
    expect(opR?.offset_m).toBe(1.5); // 4.5 - 3.0
  });

  it("clamps openings when resizing a wall with setWallLength", () => {
    let g: FloorplanGraph = {
      vertices: {
        v1: { id: "v1", x: 0, y: 0 },
        v2: { id: "v2", x: 5, y: 0 },
      },
      walls: {
        w1: {
          id: "w1",
          start_vertex_id: "v1",
          end_vertex_id: "v2",
          openings: [{ id: "op_d", kind: "terrace_double", offset_m: 4.0, width_m: 1.8 }],
        },
      },
      rooms: {},
    };

    g = setWallLength(g, "w1", 3.0);
    expect(getWallLength(g, "w1")).toBe(3.0);
    expect(g.walls.w1?.openings).toHaveLength(1);
    expect(g.walls.w1!.openings![0]!.offset_m).toBe(2.05); // 3.0 - 0.9 - 0.05

    g = setWallLength(g, "w1", 1.5);
    expect(g.walls.w1?.openings).toBeUndefined();
  });

  it("resolves open/closed defaults, hinged window flags, and 3D door shadows", () => {
    expect(resolveOpeningIsOpen({ id: "d1", kind: "door" })).toBe(true);
    expect(resolveOpeningIsOpen({ id: "w1", kind: "window" })).toBe(false);
    expect(resolveOpeningIsOpen({ id: "t1", kind: "terrace_single" })).toBe(false);
    expect(resolveOpeningIsOpen({ id: "t2", kind: "terrace_double" })).toBe(false);

    expect(isOpeningHingedWindow({ kind: "window" })).toBe(false);
    expect(isOpeningHingedWindow({ kind: "window", hinge: "start", swing_side: "left" })).toBe(
      true,
    );
    expect(isOpeningHingedWindow({ kind: "door", hinge: "start", swing_side: "left" })).toBe(false);

    const floor: Floor = {
      id: "f1",
      name: "Ground",
      order: 0,
      wall_height_m: 2.5,
      wall_thickness_m: 0.15,
      vertices: {
        v1: { id: "v1", x: 0, y: 0 },
        v2: { id: "v2", x: 8, y: 0 },
      },
      walls: {
        w1: {
          id: "w1",
          start_vertex_id: "v1",
          end_vertex_id: "v2",
          openings: [
            {
              id: "d_default",
              kind: "door",
              offset_m: 1.5,
              width_m: 0.9,
              hinge: "start",
              swing_side: "left",
            },
            {
              id: "d_closed",
              kind: "door",
              offset_m: 3.5,
              width_m: 0.9,
              hinge: "start",
              swing_side: "right",
            },
            { id: "w_hung", kind: "window", offset_m: 5.2, width_m: 1.0 },
            {
              id: "w_hinged",
              kind: "window",
              offset_m: 6.8,
              width_m: 1.0,
              hinge: "end",
              swing_side: "left",
            },
          ],
        },
      },
      rooms: {},
      zones: {},
    };

    const handles = buildFloorplanMeshes(floor, "light", {
      d_closed: {
        is_open: false,
        source: "sensor",
        entity_id: "binary_sensor.door",
        available: true,
      },
      w_hung: {
        is_open: true,
        source: "sensor",
        entity_id: "binary_sensor.win1",
        available: true,
      },
      w_hinged: {
        is_open: true,
        source: "sensor",
        entity_id: "binary_sensor.win2",
        available: true,
      },
    });

    // Only closed solid door should produce a door shadow caster
    const shadowOpenings: string[] = [];
    handles.root.traverse((obj) => {
      if (obj.userData.openingId && obj.castShadow) {
        shadowOpenings.push(String(obj.userData.openingId));
      }
    });
    expect(shadowOpenings).toEqual(["d_closed"]);

    // Verify open door & hinged window leaves are rotated open while closed door is flush
    const leafRotations: Record<string, number> = {};
    handles.root.traverse((obj) => {
      if (
        obj.type === "Group" &&
        typeof obj.userData.openingId === "string" &&
        typeof obj.userData.openingOpen === "boolean"
      ) {
        leafRotations[obj.userData.openingId] = obj.rotation.y;
      }
    });
    expect(Math.abs(leafRotations.d_default ?? 0)).toBeGreaterThan(1.0);
    expect(leafRotations.d_closed).toBe(0);
    expect(Math.abs(leafRotations.w_hinged ?? 0)).toBeGreaterThan(1.0);

    // Cutaway scales open leaves cleanly with wall height
    handles.setWallHeightRatio("w1", 0.3);
    const w1Handle = handles.wallHandles.get("w1")!;
    for (const slice of w1Handle.slices ?? []) {
      if (slice.yBottom >= 0.3 * 2.5 - 1e-4) {
        expect(slice.mesh.visible).toBe(false);
      }
    }

    handles.dispose();
  });
});
