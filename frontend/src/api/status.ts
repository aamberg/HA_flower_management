/**
 * Pure watering, moisture status, and room containment calculations.
 *
 * Strictly mirrors custom_components/flower_management/status.py so live HA
 * and standalone MockApiClient mode behave identically.
 */

import { findRoomForPoint, findZoneForPoint, pointInPolygon } from "../geometry/pointInPolygon";
import type {
  AdaptiveSeason,
  CareEvent,
  CareEventType,
  CareTaskStatusState,
  ComputedCareTaskStatus,
  ComputedFlowerStatus,
  ComputedRoomStatus,
  ComputedZoneStatus,
  Flower,
  FlowerStatusReason,
  FlowerStatusState,
  RoomClimateReadings,
  RoomStatusState,
  WateringEvent,
  ZoneClimateReadings,
} from "./types";

export { findRoomForPoint, findZoneForPoint, pointInPolygon };

export const DEFAULT_DUE_SOON_HOURS = 24;
export const MOISTURE_GRACE_HOURS = 1;
export const DEFAULT_WALL_HEIGHT_M = 2.5;
export const DEFAULT_WALL_THICKNESS_M = 0.15;
export const DEFAULT_NORTH_ANGLE_DEG = 0;
export const DEFAULT_FLOWER_DIAMETER_M = 0.35;

export const ADAPTIVE_SEASON_MULTIPLIERS: Record<AdaptiveSeason, number> = {
  spring: 1.0,
  summer: 0.8,
  autumn: 1.0,
  winter: 1.35,
};
export const ADAPTIVE_FACTOR_MIN = 0.5;
export const ADAPTIVE_FACTOR_MAX = 2.0;
export const ADAPTIVE_MIN_INTERVAL_DAYS = 1.0;
export const ADAPTIVE_BASELINE_TEMP_C = 21.0;
export const ADAPTIVE_TEMP_SLOPE_PER_C = 0.015;
export const ADAPTIVE_TEMP_MAX_DELTA = 0.15;
export const ADAPTIVE_BASELINE_HUMIDITY_PCT = 50.0;
export const ADAPTIVE_HUMIDITY_SLOPE_PER_PCT = 0.004;
export const ADAPTIVE_HUMIDITY_MAX_DELTA = 0.12;

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

export function getMeteorologicalSeason(nowUtc: Date, latitude?: number | null): AdaptiveSeason {
  const isSouthern = typeof latitude === "number" && Number.isFinite(latitude) && latitude < 0;
  let month = nowUtc.getUTCMonth() + 1;
  if (isSouthern) {
    month = ((month + 5) % 12) + 1;
  }
  if (month === 3 || month === 4 || month === 5) return "spring";
  if (month === 6 || month === 7 || month === 8) return "summer";
  if (month === 9 || month === 10 || month === 11) return "autumn";
  return "winter";
}

export function normalizeTemperatureC(
  value: number | null | undefined,
  unit?: string | null,
): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  const normalizedUnit = (unit ?? "").trim().toUpperCase();
  if (normalizedUnit === "°F" || normalizedUnit === "F") {
    return ((value - 32) * 5) / 9;
  }
  return value;
}

export function resolveFlowerClimateMetrics(
  flower: Pick<Flower, "room_id" | "zone_id">,
  roomClimate?: Record<string, RoomClimateReadings> | null,
  zoneClimate?: Record<string, ZoneClimateReadings> | null,
): { temperatureC: number | null; humidityPct: number | null } {
  const zoneEntry = flower.zone_id && zoneClimate ? zoneClimate[flower.zone_id] : undefined;
  const roomEntry = flower.room_id && roomClimate ? roomClimate[flower.room_id] : undefined;

  let temperatureC: number | null = null;
  for (const entry of [zoneEntry, roomEntry]) {
    const reading = entry?.temperature;
    if (reading?.available && reading.value !== null && Number.isFinite(reading.value)) {
      const normalized = normalizeTemperatureC(reading.value, reading.unit);
      if (normalized !== null) {
        temperatureC = normalized;
        break;
      }
    }
  }

  let humidityPct: number | null = null;
  for (const entry of [zoneEntry, roomEntry]) {
    const reading = entry?.humidity;
    if (reading?.available && reading.value !== null && Number.isFinite(reading.value)) {
      humidityPct = reading.value;
      break;
    }
  }

  return { temperatureC, humidityPct };
}

export interface AdaptiveIntervalResult {
  effectiveIntervalDays: number;
  adaptiveFactor: number;
  season: AdaptiveSeason;
  climateApplied: boolean;
}

export function computeAdaptiveInterval(
  baseIntervalDays: number,
  nowUtc: Date,
  options?: {
    latitude?: number | null;
    temperatureC?: number | null;
    humidityPct?: number | null;
  },
): AdaptiveIntervalResult {
  const season = getMeteorologicalSeason(nowUtc, options?.latitude);
  const seasonFactor = ADAPTIVE_SEASON_MULTIPLIERS[season];

  let tempFactor = 1.0;
  let climateApplied = false;
  const tempC = options?.temperatureC;
  if (typeof tempC === "number" && Number.isFinite(tempC)) {
    const tempDelta = clamp(
      (ADAPTIVE_BASELINE_TEMP_C - tempC) * ADAPTIVE_TEMP_SLOPE_PER_C,
      -ADAPTIVE_TEMP_MAX_DELTA,
      ADAPTIVE_TEMP_MAX_DELTA,
    );
    tempFactor = 1.0 + tempDelta;
    climateApplied = true;
  }

  let humidityFactor = 1.0;
  const humPct = options?.humidityPct;
  if (typeof humPct === "number" && Number.isFinite(humPct)) {
    const humDelta = clamp(
      (humPct - ADAPTIVE_BASELINE_HUMIDITY_PCT) * ADAPTIVE_HUMIDITY_SLOPE_PER_PCT,
      -ADAPTIVE_HUMIDITY_MAX_DELTA,
      ADAPTIVE_HUMIDITY_MAX_DELTA,
    );
    humidityFactor = 1.0 + humDelta;
    climateApplied = true;
  }

  const rawFactor = clamp(
    seasonFactor * tempFactor * humidityFactor,
    ADAPTIVE_FACTOR_MIN,
    ADAPTIVE_FACTOR_MAX,
  );
  const adaptiveFactor = Math.round(rawFactor * 1000) / 1000;
  const effectiveIntervalDays =
    Math.round(Math.max(ADAPTIVE_MIN_INTERVAL_DAYS, baseIntervalDays * adaptiveFactor) * 100) / 100;

  return {
    effectiveIntervalDays,
    adaptiveFactor,
    season,
    climateApplied,
  };
}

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

export function getLastWatered(wateringHistory: WateringEvent[] | null | undefined): {
  iso: string | null;
  date: Date | null;
} {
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
export interface ComputeFlowerStatusOptions {
  latitude?: number | null;
  temperatureC?: number | null;
  humidityPct?: number | null;
}

export function getLastCareEvent(
  careHistory: CareEvent[] | null | undefined,
  eventType: CareEventType,
): { iso: string | null; date: Date | null } {
  if (!careHistory || careHistory.length === 0) {
    return { iso: null, date: null };
  }

  let latestDate: Date | null = null;
  for (const event of careHistory) {
    if (!event || event.type !== eventType) {
      continue;
    }
    const parsed = parseIsoDate(event.timestamp);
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

export function computeCareTaskStatus(
  intervalDaysRaw: number | null | undefined,
  careHistory: CareEvent[] | null | undefined,
  eventType: CareEventType,
  now: Date = new Date(),
  options?: {
    dueSoonHours?: number;
    pauseInWinter?: boolean;
    latitude?: number | null;
  },
): ComputedCareTaskStatus {
  const intervalDays =
    typeof intervalDaysRaw === "number" && Number.isFinite(intervalDaysRaw) && intervalDaysRaw > 0
      ? intervalDaysRaw
      : null;
  const { iso: lastAt, date: lastDate } = getLastCareEvent(careHistory, eventType);

  if (intervalDays === null) {
    return { state: "unconfigured", last_at: lastAt, next_at: null, hours_until: null };
  }

  if (options?.pauseInWinter && getMeteorologicalSeason(now, options.latitude) === "winter") {
    return { state: "paused_winter", last_at: lastAt, next_at: null, hours_until: null };
  }

  if (lastDate === null) {
    return { state: "unconfigured", last_at: null, next_at: null, hours_until: null };
  }

  const dueSoonHours =
    typeof options?.dueSoonHours === "number" && Number.isFinite(options.dueSoonHours)
      ? Math.max(0, options.dueSoonHours)
      : DEFAULT_DUE_SOON_HOURS;

  const nextMs = lastDate.getTime() + intervalDays * 86_400_000;
  const hoursUntil = Math.round(((nextMs - now.getTime()) / 3_600_000) * 100) / 100;
  let state: CareTaskStatusState;
  if (hoursUntil <= 0) {
    state = "overdue";
  } else if (hoursUntil <= dueSoonHours) {
    state = "due_soon";
  } else {
    state = "ok";
  }

  return {
    state,
    last_at: lastAt,
    next_at: formatIsoUtc(new Date(nextMs)),
    hours_until: hoursUntil,
  };
}

export function computeFlowerStatus(
  flower: Flower,
  moistureValue: number | null = null,
  now: Date = new Date(),
  options?: ComputeFlowerStatusOptions,
): ComputedFlowerStatus {
  const { iso: lastWateredAt, date: lastWateredDate } = getLastWatered(flower.watering_history);

  const intervalDays =
    typeof flower.watering_interval_days === "number" &&
    Number.isFinite(flower.watering_interval_days) &&
    flower.watering_interval_days > 0
      ? flower.watering_interval_days
      : null;

  const adaptiveEnabled = Boolean(flower.adaptive_watering_enabled);
  let effectiveIntervalDays: number | null = intervalDays;
  let adaptiveFactor: number | null = null;
  let adaptiveSeason: AdaptiveSeason | null = null;
  let adaptiveClimateApplied = false;

  if (adaptiveEnabled && intervalDays !== null) {
    const adaptive = computeAdaptiveInterval(intervalDays, now, options);
    effectiveIntervalDays = adaptive.effectiveIntervalDays;
    adaptiveFactor = adaptive.adaptiveFactor;
    adaptiveSeason = adaptive.season;
    adaptiveClimateApplied = adaptive.climateApplied;
  }

  let nextMs: number | null = null;
  let nextWaterAt: string | null = null;
  let hoursUntilWater: number | null = null;
  if (effectiveIntervalDays !== null && lastWateredDate !== null) {
    nextMs = lastWateredDate.getTime() + effectiveIntervalDays * 86_400_000;
    const nextDate = new Date(nextMs);
    nextWaterAt = formatIsoUtc(nextDate);
    hoursUntilWater = Math.round(((nextMs - now.getTime()) / 3_600_000) * 100) / 100;
  }

  const snoozedDate = parseIsoDate(flower.snoozed_until);
  const isSnoozed = snoozedDate !== null && snoozedDate.getTime() > now.getTime();
  const snoozedUntil = isSnoozed && snoozedDate ? formatIsoUtc(snoozedDate) : null;

  const moistureThreshold =
    typeof flower.moisture_low_threshold === "number" &&
    Number.isFinite(flower.moisture_low_threshold)
      ? flower.moisture_low_threshold
      : null;

  const dueSoonHours =
    typeof flower.due_soon_hours === "number" && Number.isFinite(flower.due_soon_hours)
      ? Math.max(0, flower.due_soon_hours)
      : DEFAULT_DUE_SOON_HOURS;

  const validMoisture =
    typeof moistureValue === "number" && Number.isFinite(moistureValue) ? moistureValue : null;

  const msSinceWatered =
    lastWateredDate !== null ? now.getTime() - lastWateredDate.getTime() : null;
  const inMoistureGrace =
    msSinceWatered !== null && msSinceWatered < MOISTURE_GRACE_HOURS * 3_600_000;

  let state: FlowerStatusState;
  let reason: FlowerStatusReason;

  if (isSnoozed && snoozedDate !== null) {
    state = "ok";
    reason = "snoozed";
    if (nextMs === null || snoozedDate.getTime() > nextMs) {
      nextMs = snoozedDate.getTime();
      nextWaterAt = formatIsoUtc(snoozedDate);
      hoursUntilWater = Math.round(((nextMs - now.getTime()) / 3_600_000) * 100) / 100;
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

  const fertilizeStatus = computeCareTaskStatus(
    flower.fertilize_interval_days,
    flower.care_history,
    "fertilize",
    now,
    {
      dueSoonHours,
      pauseInWinter: flower.fertilize_winter_pause !== false,
      latitude: options?.latitude,
    },
  );
  const rotateStatus = computeCareTaskStatus(
    flower.rotate_interval_days,
    flower.care_history,
    "rotate",
    now,
    {
      dueSoonHours,
      pauseInWinter: false,
      latitude: options?.latitude,
    },
  );
  const isQuarantined = Boolean(flower.pest_quarantine?.active);
  const rawQNote = flower.pest_quarantine?.note;
  const quarantineNote =
    isQuarantined && typeof rawQNote === "string" && rawQNote.trim().length > 0
      ? rawQNote.trim()
      : null;

  return {
    state,
    reason,
    last_watered_at: lastWateredAt,
    next_water_at: nextWaterAt,
    hours_until_water: hoursUntilWater,
    moisture_value: validMoisture,
    is_snoozed: isSnoozed,
    snoozed_until: snoozedUntil,
    effective_interval_days: effectiveIntervalDays,
    adaptive_factor: adaptiveFactor,
    adaptive_season: adaptiveSeason,
    adaptive_climate_applied: adaptiveClimateApplied,
    fertilize_status: fertilizeStatus,
    rotate_status: rotateStatus,
    is_quarantined: isQuarantined,
    quarantine_note: quarantineNote,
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
  } else if (okCount > 0) {
    state = "ok";
  } else {
    state = "unknown";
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
