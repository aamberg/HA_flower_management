import { describe, expect, it } from "vitest";
import type { ComputedFlowerStatus, Flower } from "../api/types";
import { computeCareForecast, forecastDropletCount } from "../components/care/careForecast";

function makeFlower(
  id: string,
  name: string,
  floor_id: string,
  watering_interval_days: number | null,
): Flower {
  return {
    id,
    data_version: 1,
    floor_id,
    room_id: null,
    zone_id: null,
    name,
    x: 0,
    y: 0,
    z: 0,
    diameter_m: 0.3,
    watering_interval_days,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function makeStatus(
  state: ComputedFlowerStatus["state"],
  next_water_at: string | null,
  reason: ComputedFlowerStatus["reason"] = "schedule",
): ComputedFlowerStatus {
  return {
    state,
    reason,
    last_watered_at: null,
    next_water_at,
    hours_until_water: null,
    moisture_value: null,
    is_snoozed: false,
    snoozed_until: null,
  };
}

describe("careForecast", () => {
  const now = new Date(2026, 11, 24, 12, 0, 0); // Dec 24, 2026 local noon

  it("rolls overdue and low-moisture plants into Today and projects recurring intervals", () => {
    const flowers = [
      makeFlower("p1", "Basil", "f1", 3), // overdue -> Today, +3, +6
      makeFlower("p2", "Fern", "f1", null), // low_moisture overdue -> Today only
      makeFlower("p3", "Monstera", "f1", 7), // due in 2 days -> day 2
      makeFlower("p4", "Cactus", "f1", 14), // due in 10 days -> outside window
      makeFlower("p5", "Upper Ivy", "f2", 2), // different floor
    ];

    const statuses: Record<string, ComputedFlowerStatus> = {
      p1: makeStatus("overdue", new Date(2026, 11, 22, 12, 0, 0).toISOString()),
      p2: makeStatus("overdue", null, "low_moisture"),
      p3: makeStatus("ok", new Date(2026, 11, 26, 10, 0, 0).toISOString()),
      p4: makeStatus("ok", new Date(2027, 0, 3, 10, 0, 0).toISOString()),
      p5: makeStatus("ok", new Date(2026, 11, 25, 10, 0, 0).toISOString()),
    };

    const days = computeCareForecast({
      flowers,
      flowerStatuses: statuses,
      selectedFloorId: "f1",
      now,
    });

    expect(days).toHaveLength(7);
    expect(days[0]?.isToday).toBe(true);
    expect(days[0]?.flowers.map((f) => f.id)).toEqual(["p1", "p2"]);
    expect(days[1]?.flowers).toEqual([]); // p5 filtered out by floor
    expect(days[2]?.flowers.map((f) => f.id)).toEqual(["p3"]);
    expect(days[3]?.flowers.map((f) => f.id)).toEqual(["p1"]);
    expect(days[6]?.flowers.map((f) => f.id)).toEqual(["p1"]);
  });

  it("includes all floors when selectedFloorId is null", () => {
    const flowers = [makeFlower("p1", "Alpha", "f1", 7), makeFlower("p2", "Beta", "f2", 7)];
    const statuses: Record<string, ComputedFlowerStatus> = {
      p1: makeStatus("ok", new Date(2026, 11, 25, 9, 0, 0).toISOString()),
      p2: makeStatus("ok", new Date(2026, 11, 25, 18, 0, 0).toISOString()),
    };

    const days = computeCareForecast({
      flowers,
      flowerStatuses: statuses,
      selectedFloorId: null,
      now,
    });
    expect(days[1]?.flowers.map((f) => f.id)).toEqual(["p1", "p2"]);
  });

  it("maps load counts to 0..3 droplet indicators", () => {
    expect(forecastDropletCount(0)).toBe(0);
    expect(forecastDropletCount(1)).toBe(1);
    expect(forecastDropletCount(2)).toBe(1);
    expect(forecastDropletCount(3)).toBe(2);
    expect(forecastDropletCount(5)).toBe(2);
    expect(forecastDropletCount(6)).toBe(3);
  });

  it("uses effective_interval_days for recurring forecast entries when adaptive watering is active", () => {
    const now = new Date(2026, 6, 15, 9, 0, 0);
    const adaptivePlant: Flower = {
      ...makeFlower("f_adapt", "Adaptive Fern", "floor_1", 5),
      adaptive_watering_enabled: true,
    };
    const days = computeCareForecast({
      flowers: [adaptivePlant],
      flowerStatuses: {
        f_adapt: {
          ...makeStatus("due_soon", new Date(2026, 6, 15, 14, 0, 0).toISOString()),
          effective_interval_days: 3.0,
        },
      },
      now,
    });
    // Day 0 (Today) + recurring at day 3 and day 6 using effective_interval_days=3 instead of base 5
    expect(days[0]!.flowers.map((f) => f.id)).toEqual(["f_adapt"]);
    expect(days[3]!.flowers.map((f) => f.id)).toEqual(["f_adapt"]);
    expect(days[5]!.flowers.map((f) => f.id)).toEqual([]);
    expect(days[6]!.flowers.map((f) => f.id)).toEqual(["f_adapt"]);
  });
});
