import type { ComputedFlowerStatus, Flower } from "../../api/types";

export interface CareForecastDay {
  /** Offset from today: 0 = Today, 1 = Tomorrow, ..., 6 = Today + 6 days. */
  index: number;
  /** Local midnight Date for this day. */
  date: Date;
  /** Local YYYY-MM-DD key. */
  dateKey: string;
  isToday: boolean;
  flowers: Flower[];
}

export interface ComputeCareForecastInput {
  flowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  selectedFloorId?: string | null;
  /** Optional anchor date (defaults to current local time). Useful for deterministic tests. */
  now?: Date;
  /** Number of days to project (defaults to 7). */
  days?: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toLocalStartOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dayDiffFromStart(target: Date, startOfToday: Date): number {
  const targetStart = toLocalStartOfDay(target);
  return Math.round((targetStart.getTime() - startOfToday.getTime()) / MS_PER_DAY);
}

/**
 * Pure 7-day watering load forecast starting from Today.
 *
 * - Overdue plants (including low-moisture overdue) roll into Today (day 0).
 * - Scheduled plants (`next_water_at`) appear on their due day within [0, days - 1].
 * - Recurring plants (`watering_interval_days >= 1`) also project subsequent
 *   occurrences inside the window.
 * - Each flower appears at most once per day bucket.
 */
export function computeCareForecast({
  flowers,
  flowerStatuses,
  selectedFloorId = null,
  now = new Date(),
  days = 7,
}: ComputeCareForecastInput): CareForecastDay[] {
  const startOfToday = toLocalStartOfDay(now);
  const buckets: Array<{ day: CareForecastDay; seen: Set<string> }> = [];

  for (let i = 0; i < days; i += 1) {
    const date = new Date(
      startOfToday.getFullYear(),
      startOfToday.getMonth(),
      startOfToday.getDate() + i,
    );
    buckets.push({
      day: {
        index: i,
        date,
        dateKey: formatDateKey(date),
        isToday: i === 0,
        flowers: [],
      },
      seen: new Set<string>(),
    });
  }

  const addToDay = (dayIndex: number, flower: Flower) => {
    if (dayIndex < 0 || dayIndex >= buckets.length) return;
    const bucket = buckets[dayIndex];
    if (!bucket || bucket.seen.has(flower.id)) return;
    bucket.seen.add(flower.id);
    bucket.day.flowers.push(flower);
  };

  for (const flower of flowers) {
    if (selectedFloorId !== null && flower.floor_id !== selectedFloorId) {
      continue;
    }
    const status = flowerStatuses[flower.id];
    const effectiveInterval = status?.effective_interval_days ?? flower.watering_interval_days;
    const interval =
      effectiveInterval !== null && effectiveInterval >= 1
        ? Math.max(1, Math.round(effectiveInterval))
        : null;

    let firstDayIndex: number | null = null;

    if (status?.state === "overdue") {
      firstDayIndex = 0;
      addToDay(0, flower);
    } else if (status?.next_water_at) {
      const nextDate = new Date(status.next_water_at);
      if (!Number.isNaN(nextDate.getTime())) {
        const diff = dayDiffFromStart(nextDate, startOfToday);
        if (diff <= 0) {
          firstDayIndex = 0;
          addToDay(0, flower);
        } else if (diff < days) {
          firstDayIndex = diff;
          addToDay(diff, flower);
        }
      }
    }

    if (firstDayIndex !== null && interval !== null) {
      for (let idx = firstDayIndex + interval; idx < days; idx += interval) {
        addToDay(idx, flower);
      }
    }
  }

  return buckets.map(({ day }) => ({
    ...day,
    flowers: day.flowers.sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

/**
 * Returns 0..3 droplet dots proportional to daily watering load.
 */
export function forecastDropletCount(flowerCount: number): 0 | 1 | 2 | 3 {
  if (flowerCount <= 0) return 0;
  if (flowerCount <= 2) return 1;
  if (flowerCount <= 5) return 2;
  return 3;
}
