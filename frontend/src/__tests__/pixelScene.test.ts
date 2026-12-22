import { describe, expect, it } from "vitest";
import type { Flower } from "../api/types";
import { getPlantSpriteKey } from "../components/three/PixelAssetFactory";
import {
  PIXEL_SCALES,
  computePixelTargetSize,
  nextPixelScale,
} from "../components/three/PixelPass";
import {
  POT_COLORS,
  hashString,
  selectArchetype,
} from "../components/three/ProceduralPlantBuilder";

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower_1",
    floor_id: "floor_1",
    room_id: "room_1",
    zone_id: null,
    name: "Monstera",
    species: "Monstera deliciosa",
    x: 1,
    y: 1,
    z: 0,
    diameter_m: 0.4,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("PixelPass helpers", () => {
  it("computes clamped integer render-target sizes for each pixel scale", () => {
    expect(computePixelTargetSize(1280, 720, 2)).toEqual({
      width: 640,
      height: 360,
    });
    expect(computePixelTargetSize(1280, 720, 3)).toEqual({
      width: 426,
      height: 240,
    });
    expect(computePixelTargetSize(1280, 720, 4)).toEqual({
      width: 320,
      height: 180,
    });
    expect(computePixelTargetSize(0, -10, 4)).toEqual({
      width: 1,
      height: 1,
    });
  });

  it("cycles pixel scales cleanly through 2 -> 3 -> 4 -> 2", () => {
    expect(PIXEL_SCALES).toEqual([2, 3, 4]);
    expect(nextPixelScale(2)).toBe(3);
    expect(nextPixelScale(3)).toBe(4);
    expect(nextPixelScale(4)).toBe(2);
  });
});

describe("PixelAssetFactory & Plant Archetype parity", () => {
  it("selects deterministic archetypes matching 3D ProceduralPlantBuilder", () => {
    expect(selectArchetype(makeFlower({ name: "Fiddle Leaf Fig" }))).toBe(
      "tall",
    );
    expect(selectArchetype(makeFlower({ name: "Aloe Vera" }))).toBe(
      "succulent",
    );
    expect(selectArchetype(makeFlower({ name: "Boston Fern" }))).toBe(
      "trailing",
    );
    expect(selectArchetype(makeFlower({ name: "Monstera" }))).toBe("leafy");
  });

  it("generates stable composite plant sprite keys across pot indices and overdue state", () => {
    const flower = makeFlower({ id: "plant_living_1", name: "Monstera" });
    const potIndex = hashString(flower.id) % POT_COLORS.length;
    const okKey = getPlantSpriteKey({
      archetype: selectArchetype(flower),
      potIndex,
      isOverdue: false,
    });
    const overdueKey = getPlantSpriteKey({
      archetype: selectArchetype(flower),
      potIndex,
      isOverdue: true,
    });
    expect(okKey).toBe(`plant:leafy:pot${potIndex}:ok`);
    expect(overdueKey).toBe(`plant:leafy:pot${potIndex}:overdue`);
    expect(okKey).not.toBe(overdueKey);
  });
});
