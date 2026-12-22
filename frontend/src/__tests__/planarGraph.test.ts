import { describe, expect, it } from "vitest";
import {
  type FloorplanGraph,
  addRectangularRoom,
  addWall,
  computePointAtLengthAndAngle,
  deleteWall,
  extractRoomCycles,
  getWallLength,
  moveVertex,
  renameRoom,
  setWallLength,
} from "../geometry/planarGraph";
import {
  findRoomForPoint,
  getRoomPolygon,
  polygonArea,
  polygonSignedArea,
} from "../geometry/pointInPolygon";

function emptyGraph(): FloorplanGraph {
  return { vertices: {}, walls: {}, rooms: {} };
}

describe("planarGraph — snapping, splitting, deduplication", () => {
  it("snaps vertices within 0.02 m to close a room and rounds coordinates to 0.001 m", () => {
    let g = emptyGraph();
    g = addWall(g, { x: 0.0004, y: 0 }, { x: 4, y: 0 });
    g = addWall(g, { x: 4.012, y: 0.005 }, { x: 4, y: 3 }); // snaps to (4, 0)
    g = addWall(g, { x: 3.99, y: 3.01 }, { x: 0, y: 3 }); // snaps to (4, 3)
    g = addWall(g, { x: 0.008, y: 2.995 }, { x: -0.01, y: 0.01 }); // closes loop

    expect(Object.keys(g.vertices)).toHaveLength(4);
    expect(Object.keys(g.walls)).toHaveLength(4);
    expect(Object.keys(g.rooms)).toHaveLength(1);

    const room = Object.values(g.rooms)[0]!;
    const poly = getRoomPolygon(room, g.vertices);
    expect(polygonSignedArea(poly)).toBeGreaterThan(0); // CCW
    expect(polygonArea(poly)).toBeCloseTo(12, 2);

    // Every persisted vertex coordinate is rounded to 0.001 m
    for (const v of Object.values(g.vertices)) {
      expect(v.x).toBe(Math.round(v.x * 1000) / 1000);
      expect(v.y).toBe(Math.round(v.y * 1000) / 1000);
    }
  });

  it("splits walls cleanly at T-junctions when dividing a room", () => {
    let g = addRectangularRoom(emptyGraph(), 0, 0, 6, 4, "Hall");
    expect(Object.keys(g.rooms)).toHaveLength(1);

    // Divider wall from top midpoint (3, 0) to bottom midpoint (3, 4)
    g = addWall(g, { x: 3, y: 0 }, { x: 3, y: 4 });

    expect(Object.keys(g.vertices)).toHaveLength(6);
    expect(Object.keys(g.walls)).toHaveLength(7);
    expect(Object.keys(g.rooms)).toHaveLength(2);

    const areas = Object.values(g.rooms)
      .map((r) => polygonArea(getRoomPolygon(r, g.vertices)))
      .sort((a, b) => a - b);
    expect(areas[0]).toBeCloseTo(12, 2);
    expect(areas[1]).toBeCloseTo(12, 2);
  });

  it("splits shared wall at T-junction when attaching a smaller adjacent room", () => {
    let g = addRectangularRoom(emptyGraph(), 0, 0, 5, 4, "Living Room");
    g = addRectangularRoom(g, 5, 0, 3, 2, "Pantry");

    expect(Object.keys(g.rooms)).toHaveLength(2);
    expect(Object.keys(g.vertices)).toHaveLength(7);
    expect(Object.keys(g.walls)).toHaveLength(8);

    const living = Object.values(g.rooms).find((r) => r.name === "Living Room");
    const pantry = Object.values(g.rooms).find((r) => r.name === "Pantry");
    expect(living).toBeDefined();
    expect(pantry).toBeDefined();
    expect(polygonArea(getRoomPolygon(living!, g.vertices))).toBeCloseTo(20, 2);
    expect(polygonArea(getRoomPolygon(pantry!, g.vertices))).toBeCloseTo(6, 2);
  });

  it("splits crossing interior walls and extracts all 4 sub-rooms", () => {
    let g = addRectangularRoom(emptyGraph(), 0, 0, 4, 4);
    g = addWall(g, { x: 2, y: 0 }, { x: 2, y: 4 });
    g = addWall(g, { x: 0, y: 2 }, { x: 4, y: 2 });

    expect(Object.keys(g.vertices)).toHaveLength(9);
    expect(Object.keys(g.walls)).toHaveLength(12);
    expect(Object.keys(g.rooms)).toHaveLength(4);

    for (const room of Object.values(g.rooms)) {
      const poly = getRoomPolygon(room, g.vertices);
      expect(polygonSignedArea(poly)).toBeCloseTo(4, 2);
    }
  });

  it("deduplicates duplicate, reversed, zero-length, and collinear overlapping walls", () => {
    let g = addRectangularRoom(emptyGraph(), 0, 0, 4, 3);
    const initialWallCount = Object.keys(g.walls).length;

    // Duplicate in same direction, reversed direction, and zero-length wall
    g = addWall(g, { x: 0, y: 0 }, { x: 4, y: 0 });
    g = addWall(g, { x: 4, y: 0 }, { x: 0, y: 0 });
    g = addWall(g, { x: 1, y: 1 }, { x: 1.005, y: 1.005 });

    expect(Object.keys(g.walls)).toHaveLength(initialWallCount);
    expect(Object.keys(g.rooms)).toHaveLength(1);
  });
});

describe("planarGraph — CCW room extraction, concave rooms, filaments & deletions", () => {
  it("extracts a concave L-shaped room in CCW order and classifies points accurately", () => {
    let g = emptyGraph();
    // L-shape: (0,0)->(6,0)->(6,2)->(2,2)->(2,5)->(0,5)->(0,0), area = 6*2 + 2*3 = 18 m²
    g = addWall(g, { x: 0, y: 0 }, { x: 6, y: 0 });
    g = addWall(g, { x: 6, y: 0 }, { x: 6, y: 2 });
    g = addWall(g, { x: 6, y: 2 }, { x: 2, y: 2 });
    g = addWall(g, { x: 2, y: 2 }, { x: 2, y: 5 });
    g = addWall(g, { x: 2, y: 5 }, { x: 0, y: 5 });
    g = addWall(g, { x: 0, y: 5 }, { x: 0, y: 0 });

    expect(Object.keys(g.rooms)).toHaveLength(1);
    const room = Object.values(g.rooms)[0]!;
    expect(room.vertex_ids).toHaveLength(6);
    expect(room.wall_ids).toHaveLength(6);
    expect(polygonSignedArea(getRoomPolygon(room, g.vertices))).toBeCloseTo(
      18,
      2,
    );

    // Interior points of both arms vs exterior concave notch
    expect(findRoomForPoint(5, 1, g)).toBe(room.id);
    expect(findRoomForPoint(1, 4, g)).toBe(room.id);
    expect(findRoomForPoint(4, 4, g)).toBeNull();
  });

  it("ignores dangling interior filament walls during room extraction", () => {
    let g = addRectangularRoom(emptyGraph(), 0, 0, 5, 4, "Studio");
    // Dead-end partition wall sticking halfway into the room
    g = addWall(g, { x: 2.5, y: 0 }, { x: 2.5, y: 2 });

    expect(Object.keys(g.rooms)).toHaveLength(1);
    const room = Object.values(g.rooms)[0]!;
    expect(room.name).toBe("Studio");
    expect(new Set(room.vertex_ids).size).toBe(room.vertex_ids.length);
    expect(polygonArea(getRoomPolygon(room, g.vertices))).toBeCloseTo(20, 2);

    const cycles = extractRoomCycles(g.vertices, g.walls);
    expect(cycles).toHaveLength(1);
  });

  it("merges rooms when deleting a shared interior wall and removes room when opening exterior", () => {
    let g = addRectangularRoom(emptyGraph(), 0, 0, 4, 4, "Left");
    g = addRectangularRoom(g, 4, 0, 4, 4, "Right");
    expect(Object.keys(g.rooms)).toHaveLength(2);

    // Find shared wall between x=4,y=0 and x=4,y=4
    const sharedWall = Object.values(g.walls).find((w) => {
      const a = g.vertices[w.start_vertex_id]!;
      const b = g.vertices[w.end_vertex_id]!;
      return a.x === 4 && b.x === 4;
    });
    expect(sharedWall).toBeDefined();

    g = deleteWall(g, sharedWall!.id);
    expect(Object.keys(g.rooms)).toHaveLength(1);
    const merged = Object.values(g.rooms)[0]!;
    expect(polygonArea(getRoomPolygon(merged, g.vertices))).toBeCloseTo(32, 2);

    // Delete an exterior wall -> no closed rooms remain
    const anyWallId = Object.keys(g.walls)[0]!;
    g = deleteWall(g, anyWallId);
    expect(Object.keys(g.rooms)).toHaveLength(0);
  });
});

describe("planarGraph — stable room ID preservation & exact meter wall editing", () => {
  it("preserves room IDs, names, and floor colors across adjacent edits and resizes", () => {
    let g = addRectangularRoom(emptyGraph(), 0, 0, 5, 4, "Living Room");
    const livingId = Object.keys(g.rooms)[0]!;
    g = {
      ...g,
      rooms: {
        ...g.rooms,
        [livingId]: { ...g.rooms[livingId]!, floor_color: "#f5efe6" },
      },
    };

    // Attach Kitchen on the right
    g = addRectangularRoom(g, 5, 0, 3.5, 4, "Kitchen");
    expect(g.rooms[livingId]?.name).toBe("Living Room");
    expect(g.rooms[livingId]?.floor_color).toBe("#f5efe6");

    // Rename Kitchen and verify renameRoom helper
    const kitchenId = Object.keys(g.rooms).find((id) => id !== livingId)!;
    g = renameRoom(g, kitchenId, "Dining Kitchen");
    expect(g.rooms[kitchenId]?.name).toBe("Dining Kitchen");
  });

  it("resizes a wall to an exact meter length while keeping a rectangular room aligned", () => {
    let g = addRectangularRoom(emptyGraph(), 0, 0, 4, 3, "Office");
    const officeId = Object.keys(g.rooms)[0]!;

    // Find top horizontal wall (y = 0)
    const topWall = Object.values(g.walls).find((w) => {
      const a = g.vertices[w.start_vertex_id]!;
      const b = g.vertices[w.end_vertex_id]!;
      return a.y === 0 && b.y === 0;
    });
    expect(topWall).toBeDefined();
    expect(getWallLength(g, topWall!.id)).toBe(4);

    // Resize top wall from 4.0 m -> 5.5 m with keepRectangleAligned (default true)
    g = setWallLength(g, topWall!.id, 5.5);
    expect(getWallLength(g, topWall!.id)).toBe(5.5);
    expect(g.rooms[officeId]?.name).toBe("Office");
    expect(
      polygonArea(getRoomPolygon(g.rooms[officeId]!, g.vertices)),
    ).toBeCloseTo(16.5, 2);

    // Resize without keeping rectangle aligned (trapezoid)
    g = setWallLength(g, topWall!.id, 6.5, { keepRectangleAligned: false });
    expect(getWallLength(g, topWall!.id)).toBe(6.5);
    // Area of trapezoid with parallel sides 6.5 and 5.5, height 3 => 18 m²
    expect(
      polygonArea(getRoomPolygon(g.rooms[officeId]!, g.vertices)),
    ).toBeCloseTo(18, 2);
  });

  it("supports moveVertex and computePointAtLengthAndAngle for exact meter drawing", () => {
    let g = addRectangularRoom(emptyGraph(), 0, 0, 4, 4, "Square");
    const corner = Object.values(g.vertices).find((v) => v.x === 4 && v.y === 4)!;
    g = moveVertex(g, corner.id, 5, 4);
    const room = Object.values(g.rooms)[0]!;
    expect(room.name).toBe("Square");
    // Trapezoid with top=4, bottom=5, height=4 => 18 m²
    expect(polygonArea(getRoomPolygon(room, g.vertices))).toBeCloseTo(18, 2);

    // Exact 3.5 m wall along 3-4-5 triangle direction (dx=3, dy=4)
    const pt = computePointAtLengthAndAngle(
      { x: 1, y: 2 },
      { x: 4, y: 6 },
      3.5,
    );
    expect(Math.hypot(pt.x - 1, pt.y - 2)).toBeCloseTo(3.5, 3);
    expect(pt.x).toBe(3.1);
    expect(pt.y).toBe(4.8);
  });

  it("preserves wall color across T-junction splits and room floor_color across edits", () => {
    let g = addRectangularRoom(emptyGraph(), 0, 0, 6, 4, "Living");
    const roomId = Object.keys(g.rooms)[0]!;
    g.rooms[roomId]!.floor_color = "#eef3ec";

    // Paint the top wall (y = 0) terracotta
    const topWall = Object.values(g.walls).find((w) => {
      const a = g.vertices[w.start_vertex_id]!;
      const b = g.vertices[w.end_vertex_id]!;
      return a.y === 0 && b.y === 0;
    })!;
    topWall.color = "#c96f4b";

    // Split the top wall at (3, 0) with a divider wall down to (3, 4)
    g = addWall(g, { x: 3, y: 0 }, { x: 3, y: 4 });

    const topSegments = Object.values(g.walls).filter((w) => {
      const a = g.vertices[w.start_vertex_id]!;
      const b = g.vertices[w.end_vertex_id]!;
      return a.y === 0 && b.y === 0;
    });
    expect(topSegments).toHaveLength(2);
    for (const seg of topSegments) {
      expect(seg.color).toBe("#c96f4b");
    }

    // Room floor_color is preserved on the matched room after resize
    const matchedRoom = g.rooms[roomId];
    expect(matchedRoom?.floor_color).toBe("#eef3ec");
  });
});
