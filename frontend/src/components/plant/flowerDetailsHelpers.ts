import type {
  ClimateReading,
  ComputedFlowerStatus,
  Floor,
  Flower,
  RoomClimateReadings,
  ZoneClimateReadings,
} from "../../api/types";
import type { Translator } from "../../i18n";

/**
 * Resolves the human-readable location subtitle for a plant:
 * - "Zone · Room" when inside a zone that is nested in a room
 * - "Zone" when inside a standalone/outdoor zone
 * - "Room" when inside a room without a zone
 * - unassignedLabel otherwise
 */
export function resolveFlowerLocationSubtitle(
  flower: Pick<Flower, "zone_id" | "room_id">,
  floor: Pick<Floor, "rooms" | "zones"> | null | undefined,
  unassignedLabel: string,
): string {
  const zone =
    flower.zone_id && floor?.zones ? floor.zones[flower.zone_id] : undefined;
  const room =
    flower.room_id && floor?.rooms ? floor.rooms[flower.room_id] : undefined;

  if (zone && room) {
    return `${zone.name} · ${room.name}`;
  }
  if (zone) {
    return zone.name;
  }
  if (room) {
    return room.name;
  }
  return unassignedLabel;
}

/**
 * Resolves live temperature and humidity readings for a plant, preferring its
 * assigned zone's sensors and falling back to its parent room's sensors per metric.
 */
export function resolveFlowerClimate(
  flower: Pick<Flower, "zone_id" | "room_id">,
  roomClimate?: Record<string, RoomClimateReadings>,
  zoneClimate?: Record<string, ZoneClimateReadings>,
): RoomClimateReadings | null {
  const zc = flower.zone_id ? zoneClimate?.[flower.zone_id] : undefined;
  const rc = flower.room_id ? roomClimate?.[flower.room_id] : undefined;

  const pickAvailable = (
    primary?: ClimateReading | null,
    fallback?: ClimateReading | null,
  ): ClimateReading | null => {
    if (primary && primary.available && primary.value !== null) {
      return primary;
    }
    if (fallback && fallback.available && fallback.value !== null) {
      return fallback;
    }
    return null;
  };

  const temperature = pickAvailable(zc?.temperature, rc?.temperature);
  const humidity = pickAvailable(zc?.humidity, rc?.humidity);

  if (!temperature && !humidity) {
    return null;
  }
  return { temperature, humidity };
}

/** Formats a single numeric climate reading with unit (e.g. "22.4 °C", "54 %"). */
export function formatClimateReading(reading: ClimateReading): string {
  const value =
    reading.value === null
      ? ""
      : Number.isInteger(reading.value)
        ? String(reading.value)
        : reading.value.toFixed(1);
  if (!reading.unit) return value;
  return reading.unit === "%" ? `${value}%` : `${value} ${reading.unit}`;
}

/** Formats the live status pill shown in the Sticky Hero Header. */
export function formatDrawerStatusPill(
  t: Translator,
  status: ComputedFlowerStatus | undefined,
  language: "en" | "de" = "en",
): string {
  if (status?.is_snoozed) {
    if (status.snoozed_until) {
      const date = new Date(status.snoozed_until);
      if (!Number.isNaN(date.getTime())) {
        const formatted = new Intl.DateTimeFormat(
          language === "de" ? "de-DE" : "en-US",
          { month: "short", day: "numeric" },
        ).format(date);
        return t("plant.snoozedUntil", { date: formatted });
      }
    }
    return t("care.snoozedBadge");
  }
  const state = status?.state ?? "unknown";
  if (state === "overdue") {
    if (status?.reason === "low_moisture") {
      return t("status.lowMoisture");
    }
    if (
      status?.hours_until_water !== null &&
      status?.hours_until_water !== undefined
    ) {
      const overdueHours = Math.max(
        1,
        Math.round(Math.abs(status.hours_until_water)),
      );
      if (overdueHours >= 24) {
        return t("care.overdueDays", { days: Math.round(overdueHours / 24) });
      }
      return t("care.overdueHours", { hours: overdueHours });
    }
    return t("status.overdue");
  }
  if (state === "due_soon") {
    if (
      status?.hours_until_water !== null &&
      status?.hours_until_water !== undefined
    ) {
      const hours = Math.max(1, Math.round(status.hours_until_water));
      return t("plant.statusDueSoonHours", { hours });
    }
    return t("status.due_soon");
  }
  if (state === "ok") {
    if (
      status?.hours_until_water !== null &&
      status?.hours_until_water !== undefined
    ) {
      if (status.hours_until_water >= 24) {
        return t("plant.statusOkDays", {
          days: Math.round(status.hours_until_water / 24),
        });
      }
      return t("plant.statusOkHours", {
        hours: Math.max(1, Math.round(status.hours_until_water)),
      });
    }
    return t("status.ok");
  }
  return t("status.unknown");
}

/**
 * Computes percentage widths (0..100) for stacked direct + indirect sunlight bars
 * relative to a daily scale (default 8h = 480 min).
 */
export function computeSunlightBarPercents(
  directMin: number,
  indirectMin?: number,
  maxMinutes = 480,
): { directPct: number; indirectPct: number } {
  const scale = Math.max(1, maxMinutes);
  const safeDirect = Math.max(0, Number.isFinite(directMin) ? directMin : 0);
  const safeIndirect =
    typeof indirectMin === "number" && Number.isFinite(indirectMin)
      ? Math.max(0, indirectMin)
      : 0;
  const directPct = Math.min(100, (safeDirect / scale) * 100);
  const indirectPct = Math.min(
    Math.max(0, 100 - directPct),
    (safeIndirect / scale) * 100,
  );
  return {
    directPct: Math.round(directPct * 10) / 10,
    indirectPct: Math.round(indirectPct * 10) / 10,
  };
}
