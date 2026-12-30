import { getLastCareEvent, getMeteorologicalSeason, parseIsoDate } from "../../api/status";
import type {
  CareEventType,
  ComputedFlowerStatus,
  Floor,
  Flower,
  PlaceableItem,
} from "../../api/types";
import type { CareGroupKind } from "../care/careGrouping";
import type {
  SitterFloorGroup,
  SitterFloorSection,
  SitterGuideModel,
  SitterGuideOptions,
  SitterPlantEntry,
  SitterProjectedTask,
  SitterTaskKind,
} from "./sitterTypes";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_OCCURRENCES_PER_TASK = 60;
const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toLocalStartOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addLocalDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Format a local Date as YYYY-MM-DD. */
export function formatLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Parse a YYYY-MM-DD string as local midnight (avoids UTC off-by-one shifts). */
export function parseLocalDateKey(value: string | null | undefined): Date | null {
  if (!value) return null;
  const match = ISO_DATE_ONLY_RE.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    Number.isNaN(date.getTime()) ||
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function getPositiveRawIntervalDays(raw: number | null | undefined): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) {
    return null;
  }
  return raw;
}

function getPositiveIntervalDays(raw: number | null | undefined): number | null {
  const positive = getPositiveRawIntervalDays(raw);
  if (positive === null) return null;
  return Math.max(1, Math.round(positive));
}

function dateToUtcNoon(localDate: Date): Date {
  return new Date(Date.UTC(localDate.getFullYear(), localDate.getMonth(), localDate.getDate(), 12));
}

function taskOrder(kind: SitterTaskKind): number {
  switch (kind) {
    case "water":
      return 0;
    case "fertilize":
      return 1;
    case "rotate":
      return 2;
  }
}

function groupKindOrder(kind: CareGroupKind): number {
  switch (kind) {
    case "zone":
      return 0;
    case "room":
      return 1;
    case "unassigned":
      return 2;
  }
}

function isWinterForLocalDate(localDate: Date, latitude?: number | null): boolean {
  return getMeteorologicalSeason(dateToUtcNoon(localDate), latitude) === "winter";
}

function advanceCursorToStart(
  initial: Date,
  startDay: Date,
  intervalDays: number,
  maxSteps = 500,
): Date {
  const diffDays = Math.floor((startDay.getTime() - initial.getTime()) / MS_PER_DAY);
  if (diffDays <= 0) return initial;
  const jumps = Math.min(maxSteps, Math.ceil(diffDays / intervalDays));
  return addLocalDays(initial, jumps * intervalDays);
}

function projectWateringTasks(
  flower: Flower,
  status: ComputedFlowerStatus | undefined,
  startDay: Date,
  endDay: Date,
  today: Date,
): SitterProjectedTask[] {
  const tasks: SitterProjectedTask[] = [];
  const rawInterval = getPositiveRawIntervalDays(
    status?.effective_interval_days ?? flower.watering_interval_days,
  );
  const isSnoozed = Boolean(status?.is_snoozed);
  const isCurrentlyOverdue = !isSnoozed && status?.state === "overdue";

  let anchorDay: Date | null = null;
  let firstOverdue = false;

  if (isCurrentlyOverdue) {
    anchorDay = today.getTime() < startDay.getTime() ? startDay : today;
    firstOverdue = true;
  } else if (status?.next_water_at) {
    const parsed = parseIsoDate(status.next_water_at);
    if (parsed) {
      const nextDay = toLocalStartOfDay(parsed);
      anchorDay = nextDay;
      firstOverdue = !isSnoozed && nextDay.getTime() < today.getTime();
    }
  }

  if (!anchorDay) return tasks;

  if (rawInterval === null) {
    if (anchorDay.getTime() >= startDay.getTime() && anchorDay.getTime() <= endDay.getTime()) {
      tasks.push({
        kind: "water",
        dateKey: formatLocalDateKey(anchorDay),
        date: anchorDay,
        overdue: firstOverdue,
      });
    }
    return tasks;
  }

  // Step cumulatively from anchorDay using the exact fractional interval so adaptive
  // intervals (e.g. 3.5 days) do not drift by whole days over long vacation windows.
  const effectiveStep = Math.max(1, rawInterval);
  const startStep =
    anchorDay.getTime() < startDay.getTime()
      ? Math.max(
          0,
          Math.floor((startDay.getTime() - anchorDay.getTime()) / (effectiveStep * MS_PER_DAY)) - 1,
        )
      : 0;
  let emitted = 0;
  let guard = 0;
  for (let step = startStep; guard < MAX_OCCURRENCES_PER_TASK * 2; step += 1) {
    guard += 1;
    const dayOffset = Math.round(step * effectiveStep);
    const cursor = addLocalDays(anchorDay, dayOffset);
    if (cursor.getTime() > endDay.getTime()) break;
    if (cursor.getTime() < startDay.getTime()) continue;
    const dateKey = formatLocalDateKey(cursor);
    if (tasks.some((t) => t.dateKey === dateKey)) continue;
    tasks.push({
      kind: "water",
      dateKey,
      date: cursor,
      overdue: emitted === 0 && firstOverdue,
    });
    emitted += 1;
    if (emitted >= MAX_OCCURRENCES_PER_TASK) break;
  }

  return tasks;
}

function projectPeriodicCareTasks(params: {
  flower: Flower;
  taskKind: "fertilize" | "rotate";
  intervalRaw: number | null | undefined;
  nextAtIso: string | null | undefined;
  state: string | undefined;
  pauseInWinter: boolean;
  startDay: Date;
  endDay: Date;
  today: Date;
  latitude?: number | null;
}): SitterProjectedTask[] {
  const {
    flower,
    taskKind,
    intervalRaw,
    nextAtIso,
    state,
    pauseInWinter,
    startDay,
    endDay,
    today,
    latitude,
  } = params;

  const intervalDays = getPositiveIntervalDays(intervalRaw);
  if (intervalDays === null) return [];

  let anchorDay: Date | null = null;
  let isInitialOverdue = false;
  const isPausedRightNow = pauseInWinter && state === "paused_winter";

  if (nextAtIso) {
    const parsed = parseIsoDate(nextAtIso);
    if (parsed) {
      anchorDay = toLocalStartOfDay(parsed);
      isInitialOverdue = state === "overdue";
    }
  } else {
    const { date: lastDate } = getLastCareEvent(flower.care_history, taskKind as CareEventType);
    if (lastDate) {
      anchorDay = addLocalDays(toLocalStartOfDay(lastDate), intervalDays);
      isInitialOverdue =
        !isPausedRightNow &&
        !(pauseInWinter && isWinterForLocalDate(anchorDay, latitude)) &&
        anchorDay.getTime() <= today.getTime();
    }
  }

  if (!anchorDay) return [];

  let cursor = anchorDay;
  if (isInitialOverdue && !isPausedRightNow && cursor.getTime() < startDay.getTime()) {
    cursor = startDay;
  } else if (cursor.getTime() < startDay.getTime()) {
    cursor = advanceCursorToStart(cursor, startDay, intervalDays);
  }

  const tasks: SitterProjectedTask[] = [];
  let emitted = 0;
  let guard = 0;
  while (cursor.getTime() <= endDay.getTime() && guard < MAX_OCCURRENCES_PER_TASK) {
    guard += 1;
    const skippedForWinter = pauseInWinter && isWinterForLocalDate(cursor, latitude);
    if (cursor.getTime() >= startDay.getTime() && !skippedForWinter) {
      tasks.push({
        kind: taskKind,
        dateKey: formatLocalDateKey(cursor),
        date: cursor,
        overdue: emitted === 0 && isInitialOverdue,
      });
      emitted += 1;
    } else if (cursor.getTime() >= startDay.getTime() && skippedForWinter && isInitialOverdue) {
      // Clear initial overdue flag once we stepped past the overdue date during dormancy
      isInitialOverdue = false;
    }
    cursor = addLocalDays(cursor, intervalDays);
  }

  return tasks;
}

/**
 * Project expected watering, fertilize (respecting winter dormancy), and rotate
 * tasks occurring inside the inclusive local window [startDate, endDate].
 */
export function projectVacationTasks(params: {
  flower: Flower;
  status: ComputedFlowerStatus | undefined;
  startDate: string | null;
  endDate: string | null;
  now: Date;
  latitude?: number | null;
}): SitterProjectedTask[] {
  const startDay = parseLocalDateKey(params.startDate);
  const endDay = parseLocalDateKey(params.endDate);
  if (!startDay || !endDay || endDay.getTime() < startDay.getTime()) {
    return [];
  }

  const today = toLocalStartOfDay(params.now);
  const waterTasks = projectWateringTasks(params.flower, params.status, startDay, endDay, today);
  const fertilizeTasks = projectPeriodicCareTasks({
    flower: params.flower,
    taskKind: "fertilize",
    intervalRaw: params.flower.fertilize_interval_days,
    nextAtIso: params.status?.fertilize_status?.next_at,
    state: params.status?.fertilize_status?.state,
    pauseInWinter: params.flower.fertilize_winter_pause !== false,
    startDay,
    endDay,
    today,
    latitude: params.latitude,
  });
  const rotateTasks = projectPeriodicCareTasks({
    flower: params.flower,
    taskKind: "rotate",
    intervalRaw: params.flower.rotate_interval_days,
    nextAtIso: params.status?.rotate_status?.next_at,
    state: params.status?.rotate_status?.state,
    pauseInWinter: false,
    startDay,
    endDay,
    today,
    latitude: params.latitude,
  });

  const all = [...waterTasks, ...fertilizeTasks, ...rotateTasks];
  all.sort((a, b) => {
    if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
    return taskOrder(a.kind) - taskOrder(b.kind);
  });
  return all;
}

function resolvePlantGroupMeta(
  floor: Floor,
  flower: Flower,
  unassignedLabel: string,
): {
  key: string;
  kind: CareGroupKind;
  title: string;
  subtitle: string | null;
  roomName: string | null;
  zoneName: string | null;
  locationLabel: string;
} {
  const zone = flower.zone_id ? (floor.zones?.[flower.zone_id] ?? null) : null;
  const room = flower.room_id ? (floor.rooms?.[flower.room_id] ?? null) : null;

  if (zone) {
    const locationLabel = room ? `${zone.name} · ${room.name}` : zone.name;
    return {
      key: `zone:${floor.id}:${zone.id}`,
      kind: "zone",
      title: zone.name,
      subtitle: room?.name ?? null,
      roomName: room?.name ?? null,
      zoneName: zone.name,
      locationLabel,
    };
  }
  if (room) {
    return {
      key: `room:${floor.id}:${room.id}`,
      kind: "room",
      title: room.name,
      subtitle: null,
      roomName: room.name,
      zoneName: null,
      locationLabel: room.name,
    };
  }
  return {
    key: `unassigned:${floor.id}`,
    kind: "unassigned",
    title: unassignedLabel,
    subtitle: null,
    roomName: null,
    zoneName: null,
    locationLabel: unassignedLabel,
  };
}

export interface BuildSitterGuideModelInput {
  floors: Floor[];
  flowers: Flower[];
  placeables: PlaceableItem[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  options: SitterGuideOptions;
  allFloorsLabel: string;
  unassignedLabel: string;
}

/**
 * Assemble the complete Plant Sitter Guide model following the mutually exclusive
 * Zone -> Room -> Unassigned grouping invariant and unique sequential pin numbering.
 */
export function buildSitterGuideModel({
  floors,
  flowers,
  placeables,
  flowerStatuses,
  options,
  allFloorsLabel,
  unassignedLabel,
}: BuildSitterGuideModelInput): SitterGuideModel {
  const sortedFloors = [...floors].sort(
    (a, b) => a.order - b.order || a.name.localeCompare(b.name),
  );
  const includedFloors =
    options.floorId !== null ? sortedFloors.filter((f) => f.id === options.floorId) : sortedFloors;

  const startParsed = parseLocalDateKey(options.startDate);
  const endParsed = parseLocalDateKey(options.endDate);
  const hasAnyDate = Boolean(options.startDate || options.endDate);
  const dateRangeInvalid =
    hasAnyDate && (!startParsed || !endParsed || endParsed.getTime() < startParsed.getTime());
  const hasDateRange = Boolean(startParsed && endParsed && !dateRangeInvalid);

  const scopeLabel =
    options.floorId !== null && includedFloors[0] ? includedFloors[0].name : allFloorsLabel;

  const floorSections: SitterFloorSection[] = [];
  const allEntries: SitterPlantEntry[] = [];
  let nextPin = 1;

  for (const floor of includedFloors) {
    const floorFlowers = flowers.filter((flower) => flower.floor_id === floor.id);
    const floorPlaceables = placeables.filter((item) => item.floor_id === floor.id);

    const groupMap = new Map<
      string,
      {
        key: string;
        kind: CareGroupKind;
        title: string;
        subtitle: string | null;
        pending: Array<{
          flower: Flower;
          status: ComputedFlowerStatus | undefined;
          roomName: string | null;
          zoneName: string | null;
          locationLabel: string;
          groupKind: CareGroupKind;
        }>;
      }
    >();

    for (const flower of floorFlowers) {
      const meta = resolvePlantGroupMeta(floor, flower, unassignedLabel);
      let group = groupMap.get(meta.key);
      if (!group) {
        group = {
          key: meta.key,
          kind: meta.kind,
          title: meta.title,
          subtitle: meta.subtitle,
          pending: [],
        };
        groupMap.set(meta.key, group);
      }
      group.pending.push({
        flower,
        status: flowerStatuses[flower.id],
        roomName: meta.roomName,
        zoneName: meta.zoneName,
        locationLabel: meta.locationLabel,
        groupKind: meta.kind,
      });
    }

    const sortedGroups = Array.from(groupMap.values()).sort((a, b) => {
      const kindDiff = groupKindOrder(a.kind) - groupKindOrder(b.kind);
      if (kindDiff !== 0) return kindDiff;
      return a.title.localeCompare(b.title);
    });

    const groups: SitterFloorGroup[] = [];
    const floorEntries: SitterPlantEntry[] = [];

    for (const rawGroup of sortedGroups) {
      rawGroup.pending.sort((a, b) => a.flower.name.localeCompare(b.flower.name));
      const entries: SitterPlantEntry[] = rawGroup.pending.map((item) => {
        const pin = nextPin;
        nextPin += 1;
        const tasks = hasDateRange
          ? projectVacationTasks({
              flower: item.flower,
              status: item.status,
              startDate: options.startDate,
              endDate: options.endDate,
              now: options.generatedAt,
              latitude: options.latitude,
            })
          : [];
        const entry: SitterPlantEntry = {
          pin,
          flower: item.flower,
          status: item.status,
          floor,
          roomName: item.roomName,
          zoneName: item.zoneName,
          locationLabel: item.locationLabel,
          groupKind: item.groupKind,
          tasks,
        };
        floorEntries.push(entry);
        allEntries.push(entry);
        return entry;
      });
      groups.push({
        key: rawGroup.key,
        kind: rawGroup.kind,
        title: rawGroup.title,
        subtitle: rawGroup.subtitle,
        entries,
      });
    }

    floorSections.push({
      floor,
      placeables: floorPlaceables,
      groups,
      entries: floorEntries,
    });
  }

  return {
    scopeLabel,
    floors: floorSections,
    allEntries,
    totalPlants: allEntries.length,
    hasDateRange,
    dateRangeInvalid,
    startDate: hasDateRange ? options.startDate : null,
    endDate: hasDateRange ? options.endDate : null,
    notes: options.notes.trim(),
    generatedAt: options.generatedAt,
  };
}
