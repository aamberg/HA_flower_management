import { describe, expect, it } from "vitest";
import type { PlaceableItem } from "../api/types";
import {
  computePlacedFlowerZ,
  computeSnappedFlowerZ,
  findSupportingFurniture,
  isFlowerRestingOnFurniture,
  isPointInFurniture,
  snapAngleRad,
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
});
