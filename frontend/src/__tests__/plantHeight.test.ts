import { describe, expect, it } from "vitest";
import {
  buildPlantsMeshes,
  clampPlantHeight,
  getDefaultPlantHeightM,
  getEffectivePlantHeightM,
  MAX_PLANT_HEIGHT_M,
  MIN_PLANT_HEIGHT_M,
} from "../components/three/ProceduralPlantBuilder";
import type { Flower } from "../api/types";

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower_test",
    floor_id: "floor_1",
    room_id: "room_1",
    zone_id: null,
    name: "Monstera",
    species: "Monstera deliciosa",
    x: 1,
    y: 2,
    z: 0,
    diameter_m: 0.5,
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

describe("Plant height helpers & 3D scaling", () => {
  it("clamps plant height to [0.05, 4.00] rounded to 0.001 m", () => {
    expect(clampPlantHeight(0.01)).toBe(MIN_PLANT_HEIGHT_M);
    expect(clampPlantHeight(9.5)).toBe(MAX_PLANT_HEIGHT_M);
    expect(clampPlantHeight(1.23456)).toBe(1.235);
  });

  it("derives realistic default heights by archetype when height_m is unset", () => {
    const succulent = makeFlower({
      id: "succ_1",
      name: "Aloe Vera",
      diameter_m: 0.3,
    });
    const tall = makeFlower({
      id: "tall_1",
      name: "Fiddle Leaf Fig",
      diameter_m: 0.5,
    });

    const succH = getDefaultPlantHeightM(succulent);
    const tallH = getDefaultPlantHeightM(tall);
    expect(succH).toBeGreaterThanOrEqual(MIN_PLANT_HEIGHT_M);
    expect(tallH).toBeGreaterThan(succH);
    expect(getEffectivePlantHeightM(succulent)).toBe(succH);
  });

  it("prefers explicit height_m and clamps out-of-range values", () => {
    const f = makeFlower({ height_m: 1.65 });
    expect(getEffectivePlantHeightM(f)).toBe(1.65);

    const tooTall = makeFlower({ height_m: 10 });
    expect(getEffectivePlantHeightM(tooTall)).toBe(MAX_PLANT_HEIGHT_M);
  });

  it("scales 3D badge elevation and hit cylinder accurately to explicit height_m", () => {
    const fShort = makeFlower({ id: "p_short", z: 0.4, height_m: 0.3 });
    const fTall = makeFlower({ id: "p_tall", z: 0.4, height_m: 1.8 });

    const scene = buildPlantsMeshes([fShort, fTall], {}, "light");
    const hShort = scene.handles.get("p_short")!;
    const hTall = scene.handles.get("p_tall")!;

    expect(hShort.badgeWorldY).toBeCloseTo(0.4 + 0.3 + 0.14, 3);
    expect(hTall.badgeWorldY).toBeCloseTo(0.4 + 1.8 + 0.14, 3);
    expect(hTall.hitMesh.scale.y).toBeCloseTo(1.8 + 0.08, 3);
    expect(hShort.hitMesh.scale.y).toBeCloseTo(0.45, 3); // min hit height 0.45

    scene.dispose();
  });
});
