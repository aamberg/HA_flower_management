/**
 * Pure watering, moisture status, and room containment calculations.
 *
 * Strictly mirrors custom_components/flower_management/status.py so live HA
 * and standalone MockApiClient mode behave identically.
 */

import {
  findRoomForPoint,
  findZoneForPoint,
  pointInPolygon,
} from "../geometry/pointInPolygon";
import type {
  ComputedFlowerStatus,
  ComputedRoomStatus,
  ComputedZoneStatus,
  Flower,
  FlowerStatusReason,
  FlowerStatusState,
  RoomStatusState,
  WateringEvent,
} from "./types";

export { findRoomForPoint, findZoneForPoint, pointInPolygon };

export const DEFAULT_DUE_SOON_HOURS = 24;
export const MOISTURE_GRACE_HOURS = 1;
export const DEFAULT_WALL_HEIGHT_M = 2.5;
export const DEFAULT_WALL_THICKNESS_M = 0.15;
export const DEFAULT_NORTH_ANGLE_DEG = 0;
export const DEFAULT_FLOWER_DIAMETER_M = 0.35;

const HEX_COLOR_RE = /^#(?:([0-9a-fA-F]{3})|([0-9a-fA-F]{6}))$/;

export function roundMeters(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Normalize a North orientation angle in degrees to [0, 360).
 * Mirrors custom_components/flower_management/storage.py:normalize_north_angle_deg.
 */
export function normalizeNorthAngleDeg(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_NORTH_ANGLE_DEG;
  }
  const mod = ((value % 360) + 360) % 360;
  const rounded = (Math.round(mod * 10) / 10) % 360;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Validate and normalize a CSS hex color (#RGB or #RRGGBB) to lowercase #rrggbb.
 * Mirrors custom_components/flower_management/storage.py:normalize_hex_color.
 */
export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const match = HEX_COLOR_RE.exec(value.trim());
  if (!match) {
    return null;
  }
  const [, shortHex, fullHex] = match;
  if (shortHex !== undefined) {
    return (
      "#" +
      shortHex
        .toLowerCase()
        .split("")
        .map((ch) => ch + ch)
        .join("")
    );
  }
  return `#${fullHex!.toLowerCase()}`;
}

export function parseIsoDate(value: string | null | undefined): Date | null {
  if (!value || typeof value !== "string") {
    return null;
  }
  const parsed = new Date(value.trim());
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
}

export function formatIsoUtc(date: Date): string {
  return date.toISOString();
}

export function getLastWatered(
  wateringHistory: WateringEvent[] | null | undefined,
): { iso: string | null; date: Date | null } {
  if (!wateringHistory || wateringHistory.length === 0) {
    return { iso: null, date: null };
  }

  let latestDate: Date | null = null;
  for (const event of wateringHistory) {
    const parsed = parseIsoDate(event?.timestamp);
    if (!parsed) {
      continue;
    }
    if (latestDate === null || parsed.getTime() > latestDate.getTime()) {
      latestDate = parsed;
    }
  }

  return {
    iso: latestDate ? formatIsoUtc(latestDate) : null,
    date: latestDate,
  };
}

/**
 * Compute runtime status for a single flower.
 *
 * Priority rules (must match custom_components/flower_management/status.py):
 * 1. Active snoozed_until > now -> ok (snoozed), suppressing low_moisture
 *    and shifting effective next_water_at/hours_until_water to at least snoozed_until.
 * 2. Else if linked moisture sensor numeric value < moisture_low_threshold
 *    AND not within the post-watering grace window (MOISTURE_GRACE_HOURS)
 *    -> overdue (low_moisture).
 * 3. Else if watering_interval_days > 0 and last_watered_at exists:
 *    - hours_until_water <= 0 -> overdue (schedule)
 *    - hours_until_water <= due_soon_hours -> due_soon (schedule)
 *    - else -> ok (schedule)
 * 4. Else -> unknown (unconfigured).
 */
export function computeFlowerStatus(
  flower: Flower,
  moistureValue: number | null = null,
  now: Date = new Date(),
): ComputedFlowerStatus {
  const { iso: lastWateredAt, date: lastWateredDate } = getLastWatered(
    flower.watering_history,
  );

  const intervalDays =
    typeof flower.watering_interval_days === "number" &&
    Number.isFinite(flower.watering_interval_days) &&
    flower.watering_interval_days > 0
      ? flower.watering_interval_days
      : null;

  let nextMs: number | null = null;
  let nextWaterAt: string | null = null;
  let hoursUntilWater: number | null = null;
  if (intervalDays !== null && lastWateredDate !== null) {
    nextMs = lastWateredDate.getTime() + intervalDays * 86_400_000;
    const nextDate = new Date(nextMs);
    nextWaterAt = formatIsoUtc(nextDate);
    hoursUntilWater =
      Math.round(((nextMs - now.getTime()) / 3_600_000) * 100) / 100;
  }

  const snoozedDate = parseIsoDate(flower.snoozed_until);
  const isSnoozed =
    snoozedDate !== null && snoozedDate.getTime() > now.getTime();
  const snoozedUntil = isSnoozed && snoozedDate ? formatIsoUtc(snoozedDate) : null;

  const moistureThreshold =
    typeof flower.moisture_low_threshold === "number" &&
    Number.isFinite(flower.moisture_low_threshold)
      ? flower.moisture_low_threshold
      : null;

  const dueSoonHours =
    typeof flower.due_soon_hours === "number" &&
    Number.isFinite(flower.due_soon_hours)
      ? Math.max(0, flower.due_soon_hours)
      : DEFAULT_DUE_SOON_HOURS;

  const validMoisture =
    typeof moistureValue === "number" && Number.isFinite(moistureValue)
      ? moistureValue
      : null;

  const msSinceWatered =
    lastWateredDate !== null ? now.getTime() - lastWateredDate.getTime() : null;
  const inMoistureGrace =
    msSinceWatered !== null &&
    msSinceWatered >= 0 &&
    msSinceWatered < MOISTURE_GRACE_HOURS * 3_600_000;

  let state: FlowerStatusState;
  let reason: FlowerStatusReason;

  if (isSnoozed && snoozedDate !== null) {
    state = "ok";
    reason = "snoozed";
    if (nextMs === null || snoozedDate.getTime() > nextMs) {
      nextMs = snoozedDate.getTime();
      nextWaterAt = formatIsoUtc(snoozedDate);
      hoursUntilWater =
        Math.round(((nextMs - now.getTime()) / 3_600_000) * 100) / 100;
    }
  } else if (
    !inMoistureGrace &&
    validMoisture !== null &&
    moistureThreshold !== null &&
    validMoisture < moistureThreshold
  ) {
    state = "overdue";
    reason = "low_moisture";
  } else if (hoursUntilWater !== null) {
    reason = "schedule";
    if (hoursUntilWater <= 0) {
      state = "overdue";
    } else if (hoursUntilWater <= dueSoonHours) {
      state = "due_soon";
    } else {
      state = "ok";
    }
  } else {
    state = "unknown";
    reason = "unconfigured";
  }

  return {
    state,
    reason,
    last_watered_at: lastWateredAt,
    next_water_at: nextWaterAt,
    hours_until_water: hoursUntilWater,
    moisture_value: validMoisture,
    is_snoozed: isSnoozed,
    snoozed_until: snoozedUntil,
  };
}

function computeContainerStatus(
  assignmentKey: "room_id" | "zone_id",
  targetId: string,
  flowers: Record<string, Flower>,
  flowerStatuses: Record<string, ComputedFlowerStatus>,
): ComputedRoomStatus {
  const flowerIds: string[] = [];
  let overdueCount = 0;
  let dueSoonCount = 0;
  let okCount = 0;
  let unknownCount = 0;

  for (const [flowerId, flower] of Object.entries(flowers)) {
    if (flower[assignmentKey] !== targetId) {
      continue;
    }
    flowerIds.push(flowerId);
    const statusState = flowerStatuses[flowerId]?.state ?? "unknown";
    if (statusState === "overdue") {
      overdueCount += 1;
    } else if (statusState === "due_soon") {
      dueSoonCount += 1;
    } else if (statusState === "ok") {
      okCount += 1;
    } else {
      unknownCount += 1;
    }
  }

  const totalFlowers = flowerIds.length;
  let state: RoomStatusState;
  if (totalFlowers === 0) {
    state = "empty";
  } else if (overdueCount > 0) {
    state = "overdue";
  } else if (dueSoonCount > 0) {
    state = "due_soon";
  } else {
    state = "ok";
  }

  return {
    state,
    total_flowers: totalFlowers,
    overdue_count: overdueCount,
    due_soon_count: dueSoonCount,
    ok_count: okCount,
    unknown_count: unknownCount,
    flower_ids: flowerIds,
  };
}

export function computeRoomStatus(
  roomId: string,
  flowers: Record<string, Flower>,
  flowerStatuses: Record<string, ComputedFlowerStatus>,
): ComputedRoomStatus {
  return computeContainerStatus("room_id", roomId, flowers, flowerStatuses);
}

export function computeZoneStatus(
  zoneId: string,
  flowers: Record<string, Flower>,
  flowerStatuses: Record<string, ComputedFlowerStatus>,
): ComputedZoneStatus {
  return computeContainerStatus("zone_id", zoneId, flowers, flowerStatuses);
}
