import { describe, expect, it } from "vitest";
import type { ComputedFlowerStatus, Floor, Flower } from "../api/types";
import {
  computeWateringRunProgress,
  findNextFloorWithDuePlants,
  getDueFlowersOnFloor,
  isDueForWateringRun,
} from "../geometry/wateringRun";

function makeFloor(id: string, name: string, order: number): Floor {
  return {
    id,
    name,
    order,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    vertices: {},
    walls: {},
    rooms: {},
    zones: {},
  };
}

function makeFlower(id: string, floorId: string, name: string): Flower {
  return {
    id,
    floor_id: floorId,
    room_id: null,
    zone_id: null,
    name,
    x: 0,
    y: 0,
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
  };
}

function makeStatus(
  state: ComputedFlowerStatus["state"],
  snoozedUntil: string | null = null,
): ComputedFlowerStatus {
  const isSnoozed = snoozedUntil !== null;
  const reason: ComputedFlowerStatus["reason"] = isSnoozed
    ? "snoozed"
    : state === "unknown"
      ? "unconfigured"
      : "schedule";
  return {
    state,
    reason,
    last_watered_at: null,
    next_water_at: null,
    hours_until_water: null,
    moisture_value: null,
    is_snoozed: isSnoozed,
    snoozed_until: snoozedUntil,
  };
}

describe("wateringRun helpers", () => {
  it("treats only non-snoozed overdue and due_soon plants as due", () => {
    expect(isDueForWateringRun(undefined)).toBe(false);
    expect(isDueForWateringRun(makeStatus("ok"))).toBe(false);
    expect(isDueForWateringRun(makeStatus("unknown"))).toBe(false);
    expect(isDueForWateringRun(makeStatus("overdue"))).toBe(true);
    expect(isDueForWateringRun(makeStatus("due_soon"))).toBe(true);
    expect(
      isDueForWateringRun(makeStatus("overdue", "2026-12-30T00:00:00Z")),
    ).toBe(false);
  });

  it("filters due flowers on a floor", () => {
    const flowers = [
      makeFlower("a", "f1", "Monstera"),
      makeFlower("b", "f1", "Fern"),
      makeFlower("c", "f1", "Cactus"),
      makeFlower("d", "f1", "Pothos"),
    ];
    const statuses: Record<string, ComputedFlowerStatus> = {
      a: makeStatus("overdue"),
      b: makeStatus("due_soon"),
      c: makeStatus("ok"),
      d: makeStatus("overdue", "2026-12-30T00:00:00Z"),
    };
    expect(getDueFlowersOnFloor(flowers, statuses).map((f) => f.id)).toEqual([
      "a",
      "b",
    ]);
  });

  it("finds next floor with due plants wrapping around", () => {
    const floors = [
      makeFloor("f1", "Ground", 0),
      makeFloor("f2", "Upper", 1),
      makeFloor("f3", "Attic", 2),
    ];
    const flowers = [
      makeFlower("a", "f1", "Monstera"),
      makeFlower("b", "f3", "Ivy"),
      makeFlower("c", "f3", "Basil"),
    ];
    const statuses: Record<string, ComputedFlowerStatus> = {
      a: makeStatus("overdue"),
      b: makeStatus("due_soon"),
      c: makeStatus("overdue"),
    };

    const nextFromF1 = findNextFloorWithDuePlants(
      floors,
      flowers,
      statuses,
      "f1",
    );
    expect(nextFromF1?.floor.id).toBe("f3");
    expect(nextFromF1?.dueCount).toBe(2);

    const nextFromF3 = findNextFloorWithDuePlants(
      floors,
      flowers,
      statuses,
      "f3",
    );
    expect(nextFromF3?.floor.id).toBe("f1");
    expect(nextFromF3?.dueCount).toBe(1);

    const onlyCurrentDue = findNextFloorWithDuePlants(
      [floors[0]!],
      [flowers[0]!],
      statuses,
      "f1",
    );
    expect(onlyCurrentDue).toBeNull();
  });

  it("computes stable session progress and clamps at 100%", () => {
    expect(computeWateringRunProgress(4, 1, 3)).toEqual({
      completed: 1,
      total: 4,
      ratio: 0.25,
    });
    expect(computeWateringRunProgress(2, 2, 0)).toEqual({
      completed: 2,
      total: 2,
      ratio: 1,
    });
    expect(computeWateringRunProgress(3, 3, 1)).toEqual({
      completed: 3,
      total: 3,
      ratio: 1,
    });
    expect(computeWateringRunProgress(0, 0, 0)).toEqual({
      completed: 0,
      total: 0,
      ratio: 1,
    });
  });
});
