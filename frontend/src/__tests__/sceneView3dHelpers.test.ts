import { describe, expect, it } from "vitest";
import type { ComputedFlowerStatus, Flower } from "../api/types";
import {
  buildSceneBadgeEntries,
  buildSpotPinAnchors,
  CURRENT_SPOT_PIN_ID,
  extractActiveLabelClimate,
  formatClimateChipValue,
} from "../components/three/sceneView3dHelpers";

function makeFlower(id: string, overrides: Partial<Flower> = {}): Flower {
  return {
    id,
    data_version: 1,
    floor_id: "floor-1",
    room_id: "room-1",
    zone_id: null,
    name: `Plant ${id}`,
    x: 1,
    y: 2,
    z: 0,
    diameter_m: 0.4,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    care_info: null,
    photos: [],
    watering_history: [],
    care_history: [],
    created_at: "2026-11-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

function makeStatus(overrides: Partial<ComputedFlowerStatus> = {}): ComputedFlowerStatus {
  return {
    state: "ok",
    reason: "schedule",
    last_watered_at: null,
    next_water_at: null,
    hours_until_water: null,
    moisture_value: null,
    is_snoozed: false,
    snoozed_until: null,
    is_quarantined: false,
    ...overrides,
  };
}

describe("sceneView3dHelpers", () => {
  it("formatClimateChipValue formats integers, decimals, and missing units", () => {
    expect(
      formatClimateChipValue({ entity_id: "t1", value: 22, unit: "°C", available: true }),
    ).toBe("22 °C");
    expect(
      formatClimateChipValue({ entity_id: "t2", value: 22.46, unit: "°C", available: true }),
    ).toBe("22.5 °C");
    expect(
      formatClimateChipValue({ entity_id: "h1", value: 55, unit: null, available: true }),
    ).toBe("55");
  });

  it("extractActiveLabelClimate ignores unavailable and null readings", () => {
    expect(extractActiveLabelClimate(undefined)).toBeNull();
    expect(
      extractActiveLabelClimate({
        temperature: { entity_id: "t", value: 21, unit: "°C", available: false },
        humidity: { entity_id: "h", value: null, unit: "%", available: true },
      }),
    ).toBeNull();

    const active = extractActiveLabelClimate({
      temperature: { entity_id: "t", value: 21.5, unit: "°C", available: true },
      humidity: { entity_id: "h", value: 48, unit: "%", available: true },
    });
    expect(active?.temp?.value).toBe(21.5);
    expect(active?.hum?.value).toBe(48);
  });

  it("buildSceneBadgeEntries shows quarantine badges only in overview and avoids duplicates", () => {
    const dueAndQuarantined = makeFlower("a");
    const onlyQuarantined = makeFlower("b");
    const healthy = makeFlower("c");
    const flowers = [dueAndQuarantined, onlyQuarantined, healthy];
    const statuses: Record<string, ComputedFlowerStatus> = {
      a: makeStatus({ state: "overdue", is_quarantined: true }),
      b: makeStatus({ state: "ok", is_quarantined: true }),
      c: makeStatus({ state: "ok", is_quarantined: false }),
    };

    const overviewEntries = buildSceneBadgeEntries(
      "overview",
      flowers,
      [dueAndQuarantined],
      statuses,
    );
    expect(overviewEntries).toHaveLength(2);
    expect(overviewEntries[0]).toMatchObject({
      flower: dueAndQuarantined,
      showDroplet: true,
      showQuarantine: true,
    });
    expect(overviewEntries[1]).toMatchObject({
      flower: onlyQuarantined,
      showDroplet: false,
      showQuarantine: true,
    });

    const wateringEntries = buildSceneBadgeEntries(
      "watering",
      flowers,
      [dueAndQuarantined],
      statuses,
    );
    expect(wateringEntries).toHaveLength(1);
    expect(wateringEntries[0]).toMatchObject({
      flower: dueAndQuarantined,
      showDroplet: true,
      showQuarantine: false,
    });
  });

  it("buildSpotPinAnchors maps 2D (x, y, z) to Three.js (x, z, y) and adds current spot marker", () => {
    const spot = { sample: { id: "pin-1", x: 1.2, y: 3.4, z: 0.75 } };
    const shortFlower = makeFlower("f1", { x: 2, y: 4, z: 0.5, height_m: 0.2 });
    const tallFlower = makeFlower("f2", { x: 2, y: 4, z: 0.5, height_m: 1.4 });

    const anchorsShort = buildSpotPinAnchors([spot], shortFlower);
    expect(anchorsShort).toEqual([
      { id: "pin-1", x: 1.2, y: 0.75, z: 3.4 },
      { id: CURRENT_SPOT_PIN_ID, x: 2, y: 0.85, z: 4 },
    ]);

    const anchorsTall = buildSpotPinAnchors([], tallFlower);
    expect(anchorsTall).toEqual([{ id: CURRENT_SPOT_PIN_ID, x: 2, y: 1.9, z: 4 }]);

    const defaultFlower = makeFlower("f3", { x: 1, y: 2, z: undefined, height_m: undefined });
    expect(buildSpotPinAnchors([], defaultFlower)).toEqual([
      { id: CURRENT_SPOT_PIN_ID, x: 1, y: 0.45, z: 2 },
    ]);
  });
});
