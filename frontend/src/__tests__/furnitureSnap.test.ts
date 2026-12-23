import { describe, expect, it } from "vitest";
import type { Floor, PlaceableItem } from "../api/types";
import {
  computePlacedFlowerZ,
  computePlacedPlaceableZ,
  computeSnappedFlowerZ,
  computeSnappedPlaceableZ,
  findSupportingFurniture,
  getFurnitureSurfaceZ,
  isFlowerRestingOnFurniture,
  isPointInFurniture,
  snapAngleRad,
  snapFurnitureToWall,
} from "../geometry/furnitureSnap";

function makeItem(overrides: Partial<PlaceableItem>): PlaceableItem {
  return {
    id: "p1",
    kind: "furniture",
    floor_id: "floor_1",
    room_id: "room_1",
    catalog_id: "dining_table",
    x: 2.0,
    y: 2.0,
    rotation_rad: 0,
    width_m: 1.6,
    depth_m: 0.8,
    height_m: 0.75,
    can_place_flowers: true,
    can_wall_mount: false,
    metadata: {},
    ...overrides,
  };
}

describe("furnitureSnap geometry", () => {
  it("detects points inside rotated rectangles accurately", () => {
    const table = makeItem({ x: 2.0, y: 2.0, width_m: 2.0, depth_m: 0.6 });
    expect(isPointInFurniture(2.8, 2.2, table)).toBe(true);
    expect(isPointInFurniture(2.2, 2.8, table)).toBe(false);

    // Rotate 90° so X/Y extents swap
    const rotated = makeItem({
      x: 2.0,
      y: 2.0,
      width_m: 2.0,
      depth_m: 0.6,
      rotation_rad: Math.PI / 2,
    });
    expect(isPointInFurniture(2.8, 2.2, rotated)).toBe(false);
    expect(isPointInFurniture(2.2, 2.8, rotated)).toBe(true);
  });

  it("ignores non-flower-safe items and picks tallest overlapping support", () => {
    const sofa = makeItem({
      id: "sofa",
      x: 2.0,
      y: 2.0,
      height_m: 0.82,
      can_place_flowers: false,
    });
    const lowTable = makeItem({
      id: "low",
      x: 2.0,
      y: 2.0,
      height_m: 0.45,
      can_place_flowers: true,
    });
    const highStand = makeItem({
      id: "stand",
      x: 2.0,
      y: 2.0,
      width_m: 0.5,
      depth_m: 0.5,
      height_m: 0.9,
      can_place_flowers: true,
    });

    expect(findSupportingFurniture(2.0, 2.0, [sofa])?.id ?? null).toBeNull();
    expect(
      findSupportingFurniture(2.0, 2.0, [sofa, lowTable, highStand])?.id,
    ).toBe("stand");
    expect(computePlacedFlowerZ(2.0, 2.0, [lowTable, highStand])).toBe(0.9);
    expect(computePlacedFlowerZ(5.0, 5.0, [lowTable, highStand])).toBe(0.0);
  });

  it("snaps on drop and resets to 0 only when leaving matched surface height", () => {
    const table = makeItem({ x: 2.0, y: 2.0, height_m: 0.75 });
    const items = [table];

    // Drag from floor onto table -> snaps to 0.75
    expect(
      computeSnappedFlowerZ({
        prevX: 5.0,
        prevY: 5.0,
        prevZ: 0.0,
        nextX: 2.0,
        nextY: 2.0,
        placeables: items,
      }),
    ).toBe(0.75);

    // Drag from table (z = 0.75) to empty floor -> resets to 0.0
    expect(
      computeSnappedFlowerZ({
        prevX: 2.0,
        prevY: 2.0,
        prevZ: 0.75,
        nextX: 5.0,
        nextY: 5.0,
        placeables: items,
      }),
    ).toBe(0.0);

    // Drag from table area with custom manual z (e.g. hanging plant z = 1.6) to floor -> preserves 1.6
    expect(
      computeSnappedFlowerZ({
        prevX: 2.0,
        prevY: 2.0,
        prevZ: 1.6,
        nextX: 5.0,
        nextY: 5.0,
        placeables: items,
      }),
    ).toBe(1.6);

    // Free-floating on floor keeps its manual z
    expect(
      computeSnappedFlowerZ({
        prevX: 5.0,
        prevY: 5.0,
        prevZ: 1.2,
        nextX: 5.5,
        nextY: 5.0,
        placeables: items,
      }),
    ).toBe(1.2);
  });

  it("detects when a flower is resting flush on furniture and snaps angles", () => {
    const table = makeItem({ x: 2.0, y: 2.0, height_m: 0.75 });
    expect(isFlowerRestingOnFurniture(2.0, 2.0, 0.75, [table])?.id).toBe("p1");
    expect(isFlowerRestingOnFurniture(2.0, 2.0, 1.5, [table])).toBeNull();
    expect(isFlowerRestingOnFurniture(5.0, 5.0, 0.75, [table])).toBeNull();

    const snapped = snapAngleRad((22 * Math.PI) / 180, 15);
    expect(snapped).toBeCloseTo((15 * Math.PI) / 180, 4);
  });

  it("uses z + height_m as resting surface height for wall-mounted items", () => {
    const shelf = makeItem({
      id: "wall_shelf",
      x: 2.0,
      y: 0.25,
      z: 1.2,
      height_m: 0.3,
      depth_m: 0.34,
      can_place_flowers: true,
      can_wall_mount: true,
    });
    expect(getFurnitureSurfaceZ(shelf)).toBe(1.5);
    expect(computePlacedFlowerZ(2.0, 0.25, [shelf])).toBe(1.5);
    expect(isFlowerRestingOnFurniture(2.0, 0.25, 1.5, [shelf])?.id).toBe(
      "wall_shelf",
    );
    expect(
      computeSnappedFlowerZ({
        prevX: 2.0,
        prevY: 0.25,
        prevZ: 1.5,
        nextX: 5.0,
        nextY: 5.0,
        placeables: [shelf],
      }),
    ).toBe(0.0);
  });

  it("snaps wall-mountable items flush to the nearest wall face", () => {
    const floor: Floor = {
      id: "f1",
      name: "Ground",
      order: 0,
      wall_height_m: 2.5,
      wall_thickness_m: 0.16,
      vertices: {
        v1: { id: "v1", x: 0, y: 0 },
        v2: { id: "v2", x: 4, y: 0 },
        v3: { id: "v3", x: 0, y: 4 },
      },
      walls: {
        w_top: { id: "w_top", start_vertex_id: "v1", end_vertex_id: "v2" },
        w_left: { id: "w_left", start_vertex_id: "v1", end_vertex_id: "v3" },
      },
      rooms: {},
      zones: {},
    };

    // Near top horizontal wall, from below (+Y side): center at y = 0.08 + 0.17 = 0.25, rotation = 0
    const snapTop = snapFurnitureToWall({
      x: 2.0,
      y: 0.28,
      depth_m: 0.34,
      floor,
    });
    expect(snapTop.snapped).toBe(true);
    expect(snapTop.wallId).toBe("w_top");
    expect(snapTop.x).toBeCloseTo(2.0, 3);
    expect(snapTop.y).toBeCloseTo(0.25, 3);
    expect(snapTop.rotation_rad).toBeCloseTo(0, 3);

    // Near left vertical wall, from right (+X side): center at x = 0.25, rotated -90° so +Y points +X
    const snapLeft = snapFurnitureToWall({
      x: 0.3,
      y: 2.0,
      depth_m: 0.34,
      floor,
    });
    expect(snapLeft.snapped).toBe(true);
    expect(snapLeft.wallId).toBe("w_left");
    expect(snapLeft.x).toBeCloseTo(0.25, 3);
    expect(snapLeft.y).toBeCloseTo(2.0, 3);
    expect(snapLeft.rotation_rad).toBeCloseTo(-Math.PI / 2, 3);

    // Far from all walls -> no snap
    const noSnap = snapFurnitureToWall({
      x: 2.5,
      y: 2.5,
      depth_m: 0.34,
      floor,
    });
    expect(noSnap.snapped).toBe(false);
  });

  it("snaps tabletop electronics onto underlying flat furniture surfaces", () => {
    const desk = makeItem({
      id: "desk_1",
      catalog_id: "desk",
      x: 2.0,
      y: 2.0,
      z: 0,
      width_m: 1.4,
      depth_m: 0.7,
      height_m: 0.75,
      can_place_flowers: true,
    });
    const monitor = makeItem({
      id: "mon_1",
      catalog_id: "pc_monitor",
      x: 2.0,
      y: 2.0,
      z: 0.75,
      width_m: 0.6,
      depth_m: 0.22,
      height_m: 0.45,
      can_place_flowers: false,
    });

    // Placing monitor over desk snaps to 0.75; placing on empty floor uses 0
    expect(
      computePlacedPlaceableZ({
        x: 2.0,
        y: 2.0,
        placeables: [desk],
        snapToFurnitureSurface: true,
      }),
    ).toBe(0.75);
    expect(
      computePlacedPlaceableZ({
        x: 5.0,
        y: 5.0,
        placeables: [desk],
        snapToFurnitureSurface: true,
      }),
    ).toBe(0);
    // Wall-snapped TV preserves defaultElevationM (0) instead of snapping to underlying surface
    expect(
      computePlacedPlaceableZ({
        x: 2.0,
        y: 2.0,
        placeables: [desk],
        snapToFurnitureSurface: true,
        wallSnapped: true,
      }),
    ).toBe(0);
    // Non-tabletop item with defaultElevationM uses defaultElevationM
    expect(
      computePlacedPlaceableZ({
        x: 2.0,
        y: 2.0,
        placeables: [desk],
        defaultElevationM: 1.4,
        snapToFurnitureSurface: false,
      }),
    ).toBe(1.4);

    // Dragging monitor off desk onto empty floor resets z to 0
    expect(
      computeSnappedPlaceableZ({
        item: monitor,
        nextX: 5.0,
        nextY: 5.0,
        placeables: [desk, monitor],
        snapToFurnitureSurface: true,
      }),
    ).toBe(0);

    // Dragging monitor onto desk from floor snaps to 0.75
    expect(
      computeSnappedPlaceableZ({
        item: { ...monitor, x: 5.0, y: 5.0, z: 0 },
        nextX: 2.0,
        nextY: 2.0,
        placeables: [desk, monitor],
        snapToFurnitureSurface: true,
      }),
    ).toBe(0.75);

    // Wall-snapped drag preserves existing z
    expect(
      computeSnappedPlaceableZ({
        item: { ...monitor, z: 1.2 },
        nextX: 5.0,
        nextY: 5.0,
        placeables: [desk, monitor],
        snapToFurnitureSurface: true,
        wallSnapped: true,
      }),
    ).toBe(1.2);
  });
});
