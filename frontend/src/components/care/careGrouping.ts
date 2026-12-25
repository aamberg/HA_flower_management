import type {
  ComputedFlowerStatus,
  Floor,
  Flower,
  FlowerStatusState,
} from "../../api/types";

export type CareFilter =
  | "all_due"
  | "overdue"
  | "due_soon"
  | "ok"
  | "snoozed"
  | "unknown";
export type CareGroupKind = "zone" | "room" | "unassigned";

export interface CareFilterCounts {
  all_due: number;
  overdue: number;
  due_soon: number;
  ok: number;
  snoozed: number;
  unknown: number;
}

export interface CareFlowerItem {
  flower: Flower;
  status: ComputedFlowerStatus | undefined;
  state: FlowerStatusState;
  isSnoozed: boolean;
  floor: Floor | null;
  roomName: string | null;
  zoneName: string | null;
}

export interface CareGroup {
  key: string;
  kind: CareGroupKind;
  title: string;
  subtitle: string | null;
  floorName: string | null;
  overdueCount: number;
  dueSoonCount: number;
  items: CareFlowerItem[];
}

export interface GroupFlowersForCareInput {
  floors: Floor[];
  selectedFloorId: string | null;
  flowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  filter: CareFilter;
  unassignedLabel: string;
}

export function getFlowerState(
  flowerId: string,
  flowerStatuses: Record<string, ComputedFlowerStatus>,
): FlowerStatusState {
  return flowerStatuses[flowerId]?.state ?? "unknown";
}

export function isFlowerSnoozed(
  flowerId: string,
  flowerStatuses: Record<string, ComputedFlowerStatus>,
): boolean {
  return Boolean(flowerStatuses[flowerId]?.is_snoozed);
}

export function computeCareFilterCounts(
  flowers: Flower[],
  flowerStatuses: Record<string, ComputedFlowerStatus>,
): CareFilterCounts {
  const counts: CareFilterCounts = {
    all_due: 0,
    overdue: 0,
    due_soon: 0,
    ok: 0,
    snoozed: 0,
    unknown: 0,
  };
  for (const flower of flowers) {
    if (isFlowerSnoozed(flower.id, flowerStatuses)) {
      counts.snoozed += 1;
      continue;
    }
    const state = getFlowerState(flower.id, flowerStatuses);
    if (state === "overdue") {
      counts.overdue += 1;
      counts.all_due += 1;
    } else if (state === "due_soon") {
      counts.due_soon += 1;
      counts.all_due += 1;
    } else if (state === "ok") {
      counts.ok += 1;
    } else {
      counts.unknown += 1;
    }
  }
  return counts;
}

export function matchesCareFilter(
  state: FlowerStatusState,
  filter: CareFilter,
  isSnoozed = false,
): boolean {
  if (filter === "snoozed") {
    return isSnoozed;
  }
  if (isSnoozed) {
    return false;
  }
  if (filter === "all_due") {
    return state === "overdue" || state === "due_soon";
  }
  return state === filter;
}

function stateRank(state: FlowerStatusState): number {
  switch (state) {
    case "overdue":
      return 0;
    case "due_soon":
      return 1;
    case "ok":
      return 2;
    case "unknown":
      return 3;
  }
}

function kindRank(kind: CareGroupKind): number {
  switch (kind) {
    case "zone":
      return 0;
    case "room":
      return 1;
    case "unassigned":
      return 2;
  }
}

/**
 * Mutually exclusive Care grouping (Zone -> Room -> Unassigned).
 *
 * Invariant: every scoped flower matching `filter` appears in exactly one group.
 * Groups sort by urgency first (Overdue -> Due Soon -> Healthy/Unconfigured),
 * then Zones -> Rooms -> Unassigned alphabetically.
 */
export function groupFlowersForCare({
  floors,
  selectedFloorId,
  flowers,
  flowerStatuses,
  filter,
  unassignedLabel,
}: GroupFlowersForCareInput): CareGroup[] {
  const floorById = new Map(floors.map((floor) => [floor.id, floor]));
  const showFloorSubtitle = selectedFloorId === null && floors.length > 1;
  const groupMap = new Map<string, CareGroup>();

  for (const flower of flowers) {
    if (selectedFloorId !== null && flower.floor_id !== selectedFloorId) {
      continue;
    }
    const status = flowerStatuses[flower.id];
    const state = status?.state ?? "unknown";
    const isSnoozed = Boolean(status?.is_snoozed);
    if (!matchesCareFilter(state, filter, isSnoozed)) {
      continue;
    }

    const floor = floorById.get(flower.floor_id) ?? null;
    const zone =
      floor && flower.zone_id ? floor.zones?.[flower.zone_id] ?? null : null;
    const room =
      floor && flower.room_id ? floor.rooms?.[flower.room_id] ?? null : null;

    let key: string;
    let kind: CareGroupKind;
    let title: string;
    let subtitle: string | null = null;

    if (zone && floor) {
      key = `zone:${floor.id}:${zone.id}`;
      kind = "zone";
      title = zone.name;
      subtitle = room?.name ?? null;
    } else if (room && floor) {
      key = `room:${floor.id}:${room.id}`;
      kind = "room";
      title = room.name;
    } else {
      key = `unassigned:${floor ? floor.id : "unknown"}`;
      kind = "unassigned";
      title = unassignedLabel;
    }

    let group = groupMap.get(key);
    if (!group) {
      group = {
        key,
        kind,
        title,
        subtitle,
        floorName: showFloorSubtitle && floor ? floor.name : null,
        overdueCount: 0,
        dueSoonCount: 0,
        items: [],
      };
      groupMap.set(key, group);
    }

    if (!isSnoozed && state === "overdue") group.overdueCount += 1;
    if (!isSnoozed && state === "due_soon") group.dueSoonCount += 1;

    group.items.push({
      flower,
      status,
      state,
      isSnoozed,
      floor,
      roomName: room?.name ?? null,
      zoneName: zone?.name ?? null,
    });
  }

  const groups = Array.from(groupMap.values());

  for (const group of groups) {
    group.items.sort((a, b) => {
      if (a.isSnoozed !== b.isSnoozed) {
        return a.isSnoozed ? 1 : -1;
      }
      if (a.isSnoozed && b.isSnoozed) {
        const untilA = a.status?.snoozed_until ?? "";
        const untilB = b.status?.snoozed_until ?? "";
        if (untilA !== untilB) return untilA.localeCompare(untilB);
        return a.flower.name.localeCompare(b.flower.name);
      }
      const rankDiff = stateRank(a.state) - stateRank(b.state);
      if (rankDiff !== 0) return rankDiff;
      const hoursA = a.status?.hours_until_water ?? Number.POSITIVE_INFINITY;
      const hoursB = b.status?.hours_until_water ?? Number.POSITIVE_INFINITY;
      if (hoursA !== hoursB) return hoursA - hoursB;
      return a.flower.name.localeCompare(b.flower.name);
    });
  }

  groups.sort((a, b) => {
    const urgencyA = a.overdueCount > 0 ? 0 : a.dueSoonCount > 0 ? 1 : 2;
    const urgencyB = b.overdueCount > 0 ? 0 : b.dueSoonCount > 0 ? 1 : 2;
    if (urgencyA !== urgencyB) return urgencyA - urgencyB;

    const kindDiff = kindRank(a.kind) - kindRank(b.kind);
    if (kindDiff !== 0) return kindDiff;

    const titleDiff = a.title.localeCompare(b.title);
    if (titleDiff !== 0) return titleDiff;

    return (a.floorName ?? "").localeCompare(b.floorName ?? "");
  });

  return groups;
}
