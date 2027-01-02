import { describe, expect, it } from "vitest";
import {
  collectNearbyPlantIds,
  computeClampedMenuPosition,
  PLANT_PROXIMITY_RADIUS_PX,
  PLANT_PROXIMITY_RADIUS_TOUCH_PX,
} from "../components/three/plantPicking";

function makeLinearProjector(screenCoords: Record<string, { sx: number; sy: number; z?: number }>) {
  // Maps worldX directly as lookup key into an 800x600 viewport
  const byIndex = Object.values(screenCoords);
  return (x: number) => {
    const entry = byIndex[x]!;
    return {
      x: (entry.sx / 800) * 2 - 1,
      y: -(entry.sy / 600) * 2 + 1,
      z: entry.z ?? 0,
    };
  };
}

describe("plantPicking helpers", () => {
  it("orders deduplicated raycast hits first, followed by proximity matches sorted by distance", () => {
    const project = makeLinearProjector({
      hitA: { sx: 400, sy: 300 },
      nearB: { sx: 424, sy: 300 }, // 24 px away
      nearC: { sx: 410, sy: 300 }, // 10 px away
      farD: { sx: 460, sy: 300 }, // 60 px away (excluded)
      behindE: { sx: 402, sy: 300, z: 1.2 }, // outside frustum depth (excluded)
    });

    const result = collectNearbyPlantIds({
      raycastHitIds: ["fl_front", "fl_back", "fl_front"],
      targets: [
        { flowerId: "fl_front", worldX: 0, worldY: 0, worldZ: 0 },
        { flowerId: "fl_near_b", worldX: 1, worldY: 0, worldZ: 0 },
        { flowerId: "fl_near_c", worldX: 2, worldY: 0, worldZ: 0 },
        { flowerId: "fl_far_d", worldX: 3, worldY: 0, worldZ: 0 },
        { flowerId: "fl_behind_e", worldX: 4, worldY: 0, worldZ: 0 },
      ],
      clickX: 400,
      clickY: 300,
      viewportWidth: 800,
      viewportHeight: 600,
      projectToNdc: project,
      radiusPx: PLANT_PROXIMITY_RADIUS_PX,
    });

    expect(result).toEqual(["fl_front", "fl_back", "fl_near_c", "fl_near_b"]);
  });

  it("includes a plant right on the 28 px boundary and breaks distance ties by id", () => {
    const project = makeLinearProjector({
      pB: { sx: 428, sy: 300 }, // exactly 28 px
      pA: { sx: 372, sy: 300 }, // exactly 28 px
    });

    const result = collectNearbyPlantIds({
      raycastHitIds: [],
      targets: [
        { flowerId: "fl_b", worldX: 0, worldY: 0, worldZ: 0 },
        { flowerId: "fl_a", worldX: 1, worldY: 0, worldZ: 0 },
      ],
      clickX: 400,
      clickY: 300,
      viewportWidth: 800,
      viewportHeight: 600,
      projectToNdc: project,
    });

    expect(result).toEqual(["fl_a", "fl_b"]);
  });

  it("returns empty array when no raycast hit or proximity match exists", () => {
    const project = makeLinearProjector({
      far: { sx: 100, sy: 100 },
    });

    const result = collectNearbyPlantIds({
      raycastHitIds: [],
      targets: [{ flowerId: "fl_far", worldX: 0, worldY: 0, worldZ: 0 }],
      clickX: 500,
      clickY: 400,
      viewportWidth: 800,
      viewportHeight: 600,
      projectToNdc: project,
    });

    expect(result).toEqual([]);
  });

  it("supports the larger 44 px touch proximity radius for mobile taps", () => {
    const project = makeLinearProjector({
      mid: { sx: 440, sy: 300 }, // 40 px away: excluded on mouse (28 px), included on touch (44 px)
    });

    const base = {
      raycastHitIds: [] as string[],
      targets: [{ flowerId: "fl_mid", worldX: 0, worldY: 0, worldZ: 0 }],
      clickX: 400,
      clickY: 300,
      viewportWidth: 800,
      viewportHeight: 600,
      projectToNdc: project,
    };

    expect(collectNearbyPlantIds({ ...base, radiusPx: PLANT_PROXIMITY_RADIUS_PX })).toEqual([]);
    expect(collectNearbyPlantIds({ ...base, radiusPx: PLANT_PROXIMITY_RADIUS_TOUCH_PX })).toEqual([
      "fl_mid",
    ]);
  });

  it("clamps picker menu position inside viewport bounds", () => {
    const menuSize = { width: 256, height: 180 };
    const viewport = { width: 800, height: 600 };

    // Center: places to the right of anchor
    expect(computeClampedMenuPosition({ x: 200, y: 200 }, menuSize, viewport)).toEqual({
      left: 214,
      top: 155,
    });

    // Right edge: flips to the left of anchor and stays clamped
    expect(computeClampedMenuPosition({ x: 780, y: 200 }, menuSize, viewport)).toEqual({
      left: 510,
      top: 155,
    });

    // Bottom-right corner: clamps top so menu fits above bottom margin
    expect(computeClampedMenuPosition({ x: 790, y: 590 }, menuSize, viewport)).toEqual({
      left: 520,
      top: 408,
    });

    // Top-left corner: clamps to minimum margin
    expect(computeClampedMenuPosition({ x: 5, y: 5 }, menuSize, viewport)).toEqual({
      left: 19,
      top: 12,
    });
  });
});
