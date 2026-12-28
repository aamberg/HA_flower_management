import type { Floor, Flower, WateringEvent } from "../../api/types";

export interface AutoWateredTodayItem {
  flower: Flower;
  event: WateringEvent;
  locationLabel: string;
  floorName: string | null;
}

export interface GetAutoWateredTodayInput {
  floors: Floor[];
  selectedFloorId: string | null;
  flowers: Flower[];
  unassignedLabel: string;
  now?: Date;
}

export function isSameLocalDay(date: Date, reference: Date): boolean {
  return (
    date.getFullYear() === reference.getFullYear() &&
    date.getMonth() === reference.getMonth() &&
    date.getDate() === reference.getDate()
  );
}

function findLatestAutoEventToday(
  history: readonly WateringEvent[],
  now: Date,
): { event: WateringEvent; timestampMs: number } | null {
  let latestEvent: WateringEvent | null = null;
  let latestMs = Number.NEGATIVE_INFINITY;

  for (const ev of history) {
    if (ev.source !== "auto") continue;
    const parsed = new Date(ev.timestamp);
    const ms = parsed.getTime();
    if (Number.isNaN(ms) || !isSameLocalDay(parsed, now)) continue;
    if (ms >= latestMs) {
      latestMs = ms;
      latestEvent = ev;
    }
  }

  return latestEvent ? { event: latestEvent, timestampMs: latestMs } : null;
}

function resolveAutoWateredLocation(
  flower: Flower,
  floor: Floor | null,
  unassignedLabel: string,
): string {
  const zone = floor && flower.zone_id ? (floor.zones?.[flower.zone_id] ?? null) : null;
  const room = floor && flower.room_id ? (floor.rooms?.[flower.room_id] ?? null) : null;

  if (zone && room) return `${zone.name} · ${room.name}`;
  if (zone) return zone.name;
  if (room) return room.name;
  return unassignedLabel;
}

/**
 * Returns plants within the active floor scope that have at least one
 * `source === "auto"` watering event logged on the current local calendar day.
 *
 * Each matching plant appears once with its latest auto-detected event from
 * today, sorted newest-first.
 */
export function getAutoWateredTodayItems({
  floors,
  selectedFloorId,
  flowers,
  unassignedLabel,
  now = new Date(),
}: GetAutoWateredTodayInput): AutoWateredTodayItem[] {
  const floorById = new Map(floors.map((floor) => [floor.id, floor]));
  const showFloorName = selectedFloorId === null && floors.length > 1;
  const items: Array<AutoWateredTodayItem & { timestampMs: number }> = [];

  for (const flower of flowers) {
    if (selectedFloorId !== null && flower.floor_id !== selectedFloorId) {
      continue;
    }
    const match = findLatestAutoEventToday(flower.watering_history, now);
    if (!match) continue;

    const floor = floorById.get(flower.floor_id) ?? null;
    items.push({
      flower,
      event: match.event,
      locationLabel: resolveAutoWateredLocation(flower, floor, unassignedLabel),
      floorName: showFloorName && floor ? floor.name : null,
      timestampMs: match.timestampMs,
    });
  }

  items.sort((a, b) =>
    a.timestampMs !== b.timestampMs
      ? b.timestampMs - a.timestampMs
      : a.flower.name.localeCompare(b.flower.name),
  );

  return items.map(({ timestampMs: _ts, ...item }) => item);
}
