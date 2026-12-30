import type {
  ComputedCareTaskStatus,
  ComputedFlowerStatus,
  Floor,
  Flower,
  FlowerStatusState,
} from "../../api/types";

export type CareFilter =
  "all_due" | "overdue" | "due_soon" | "ok" | "snoozed" | "quarantine" | "unknown" | "mass_ai";
export type CareGroupKind = "zone" | "room" | "unassigned";

export interface CareFilterCounts {
  all_due: number;
  overdue: number;
  due_soon: number;
  ok: number;
  snoozed: number;
  quarantine: number;
  unknown: number;
  mass_ai: number;
}

export interface CareBadgeCounts {
  /** Unique plants with watering (when not snoozed), fertilize, or rotate due/overdue. */
  dueCount: number;
  /** True when any plant has watering (not snoozed), fertilize, or rotate overdue. */
  hasOverdue: boolean;
  /** Strictly watering-due (non-snoozed overdue + due_soon) plants for Watering Run. */
  waterDueCount: number;
  /** Strictly watering-overdue (non-snoozed) plants for Watering Run pill styling. */
  waterOverdueCount: number;
}

export interface CareFlowerItem {
  flower: Flower;
  status: ComputedFlowerStatus | undefined;
  state: FlowerStatusState;
  isSnoozed: boolean;
  isQuarantined: boolean;
  fertilizeDue: boolean;
  rotateDue: boolean;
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
  /** Strictly watering-overdue (non-snoozed) count for Water All Due scoping. */
  overdueCount: number;
  /** Strictly watering-due-soon (non-snoozed) count for Water All Due scoping. */
  dueSoonCount: number;
  /** True when any item in this group has an overdue fertilize or rotate task. */
  hasCareTaskOverdue: boolean;
  /** True when any item in this group has a due_soon fertilize or rotate task. */
  hasCareTaskDueSoon: boolean;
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

export function isCareTaskDue(taskStatus: ComputedCareTaskStatus | undefined): boolean {
  return taskStatus?.state === "overdue" || taskStatus?.state === "due_soon";
}

export function isCareTaskOverdue(taskStatus: ComputedCareTaskStatus | undefined): boolean {
  return taskStatus?.state === "overdue";
}

export function isWateringDue(status: ComputedFlowerStatus | undefined): boolean {
  if (!status || status.is_snoozed) {
    return false;
  }
  return status.state === "overdue" || status.state === "due_soon";
}

export function isFlowerAnyCareDue(status: ComputedFlowerStatus | undefined): boolean {
  if (!status) {
    return false;
  }
  return (
    isWateringDue(status) ||
    isCareTaskDue(status.fertilize_status) ||
    isCareTaskDue(status.rotate_status)
  );
}

export function hasFlowerAnyOverdue(status: ComputedFlowerStatus | undefined): boolean {
  if (!status) {
    return false;
  }
  const waterOverdue = !status.is_snoozed && status.state === "overdue";
  return (
    waterOverdue ||
    isCareTaskOverdue(status.fertilize_status) ||
    isCareTaskOverdue(status.rotate_status)
  );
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

export function computeCareBadgeCounts(
  flowers: readonly Flower[],
  flowerStatuses: Record<string, ComputedFlowerStatus>,
): CareBadgeCounts {
  let dueCount = 0;
  let hasOverdue = false;
  let waterDueCount = 0;
  let waterOverdueCount = 0;

  for (const flower of flowers) {
    const status = flowerStatuses[flower.id];
    if (isFlowerAnyCareDue(status)) {
      dueCount += 1;
    }
    if (hasFlowerAnyOverdue(status)) {
      hasOverdue = true;
    }
    if (isWateringDue(status)) {
      waterDueCount += 1;
      if (status?.state === "overdue") {
        waterOverdueCount += 1;
      }
    }
  }

  return { dueCount, hasOverdue, waterDueCount, waterOverdueCount };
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
    quarantine: 0,
    unknown: 0,
    mass_ai: flowers.length,
  };
  for (const flower of flowers) {
    const status = flowerStatuses[flower.id];
    if (status?.is_quarantined) {
      counts.quarantine += 1;
    }
    if (isFlowerAnyCareDue(status)) {
      counts.all_due += 1;
    }
    if (isFlowerSnoozed(flower.id, flowerStatuses)) {
      counts.snoozed += 1;
      continue;
    }
    const state = getFlowerState(flower.id, flowerStatuses);
    if (state === "overdue") {
      counts.overdue += 1;
    } else if (state === "due_soon") {
      counts.due_soon += 1;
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
  status?: ComputedFlowerStatus,
): boolean {
  if (filter === "mass_ai") {
    return true;
  }
  if (filter === "quarantine") {
    return Boolean(status?.is_quarantined);
  }
  if (filter === "all_due") {
    if (status) {
      return isFlowerAnyCareDue(status);
    }
    return !isSnoozed && (state === "overdue" || state === "due_soon");
  }
  if (filter === "snoozed") {
    return isSnoozed;
  }
  if (isSnoozed) {
    return false;
  }
  return state === filter;
}

function itemUrgencyRank(item: CareFlowerItem): number {
  if (!item.isSnoozed && item.state === "overdue") return 0;
  if (!item.isSnoozed && item.state === "due_soon") return 1;
  if (
    isCareTaskOverdue(item.status?.fertilize_status) ||
    isCareTaskOverdue(item.status?.rotate_status)
  ) {
    return 2;
  }
  if (item.fertilizeDue || item.rotateDue) return 3;
  if (item.isSnoozed) return 6;
  return item.state === "ok" ? 4 : 5;
}

function groupUrgencyRank(group: CareGroup): number {
  if (group.overdueCount > 0) return 0;
  if (group.dueSoonCount > 0) return 1;
  if (group.hasCareTaskOverdue) return 2;
  if (group.hasCareTaskDueSoon) return 3;
  return 4;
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

function resolveGroupMeta(
  floor: Floor | null,
  flower: Flower,
  showFloorSubtitle: boolean,
  unassignedLabel: string,
): {
  key: string;
  kind: CareGroupKind;
  title: string;
  subtitle: string | null;
  floorName: string | null;
  roomName: string | null;
  zoneName: string | null;
} {
  const zone = floor && flower.zone_id ? (floor.zones?.[flower.zone_id] ?? null) : null;
  const room = floor && flower.room_id ? (floor.rooms?.[flower.room_id] ?? null) : null;
  const floorName = showFloorSubtitle && floor ? floor.name : null;

  if (zone && floor) {
    return {
      key: `zone:${floor.id}:${zone.id}`,
      kind: "zone",
      title: zone.name,
      subtitle: room?.name ?? null,
      floorName,
      roomName: room?.name ?? null,
      zoneName: zone.name,
    };
  }
  if (room && floor) {
    return {
      key: `room:${floor.id}:${room.id}`,
      kind: "room",
      title: room.name,
      subtitle: null,
      floorName,
      roomName: room.name,
      zoneName: null,
    };
  }
  return {
    key: `unassigned:${floor ? floor.id : "unknown"}`,
    kind: "unassigned",
    title: unassignedLabel,
    subtitle: null,
    floorName,
    roomName: null,
    zoneName: null,
  };
}

function compareCareItems(a: CareFlowerItem, b: CareFlowerItem): number {
  if (
    a.isSnoozed &&
    b.isSnoozed &&
    !a.fertilizeDue &&
    !a.rotateDue &&
    !b.fertilizeDue &&
    !b.rotateDue
  ) {
    const untilA = a.status?.snoozed_until ?? "";
    const untilB = b.status?.snoozed_until ?? "";
    if (untilA !== untilB) return untilA.localeCompare(untilB);
    return a.flower.name.localeCompare(b.flower.name);
  }
  const rankDiff = itemUrgencyRank(a) - itemUrgencyRank(b);
  if (rankDiff !== 0) return rankDiff;
  const hoursA = a.status?.hours_until_water ?? Number.POSITIVE_INFINITY;
  const hoursB = b.status?.hours_until_water ?? Number.POSITIVE_INFINITY;
  if (hoursA !== hoursB) return hoursA - hoursB;
  return a.flower.name.localeCompare(b.flower.name);
}

/**
 * Mutually exclusive Care grouping (Zone -> Room -> Unassigned).
 *
 * Invariant: every scoped flower matching `filter` appears in exactly one group.
 * Groups sort by urgency first (Water Overdue -> Water Due Soon -> Care Task Overdue
 * -> Care Task Due Soon -> Other), then Zones -> Rooms -> Unassigned alphabetically.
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
    if (!matchesCareFilter(state, filter, isSnoozed, status)) {
      continue;
    }

    const floor = floorById.get(flower.floor_id) ?? null;
    const meta = resolveGroupMeta(floor, flower, showFloorSubtitle, unassignedLabel);

    let group = groupMap.get(meta.key);
    if (!group) {
      group = {
        key: meta.key,
        kind: meta.kind,
        title: meta.title,
        subtitle: meta.subtitle,
        floorName: meta.floorName,
        overdueCount: 0,
        dueSoonCount: 0,
        hasCareTaskOverdue: false,
        hasCareTaskDueSoon: false,
        items: [],
      };
      groupMap.set(meta.key, group);
    }

    const fertilizeDue = isCareTaskDue(status?.fertilize_status);
    const rotateDue = isCareTaskDue(status?.rotate_status);
    const taskOverdue =
      isCareTaskOverdue(status?.fertilize_status) || isCareTaskOverdue(status?.rotate_status);

    if (!isSnoozed && state === "overdue") group.overdueCount += 1;
    if (!isSnoozed && state === "due_soon") group.dueSoonCount += 1;
    if (taskOverdue) group.hasCareTaskOverdue = true;
    else if (fertilizeDue || rotateDue) group.hasCareTaskDueSoon = true;

    group.items.push({
      flower,
      status,
      state,
      isSnoozed,
      isQuarantined: Boolean(status?.is_quarantined),
      fertilizeDue,
      rotateDue,
      floor,
      roomName: meta.roomName,
      zoneName: meta.zoneName,
    });
  }

  const isMassAi = filter === "mass_ai";
  const groups = Array.from(groupMap.values());
  for (const group of groups) {
    if (isMassAi) {
      group.items.sort((a, b) => a.flower.name.localeCompare(b.flower.name));
    } else {
      group.items.sort(compareCareItems);
    }
  }

  groups.sort((a, b) => {
    if (!isMassAi) {
      const urgencyDiff = groupUrgencyRank(a) - groupUrgencyRank(b);
      if (urgencyDiff !== 0) return urgencyDiff;
    }

    const kindDiff = kindRank(a.kind) - kindRank(b.kind);
    if (kindDiff !== 0) return kindDiff;

    const titleDiff = a.title.localeCompare(b.title);
    if (titleDiff !== 0) return titleDiff;

    return (a.floorName ?? "").localeCompare(b.floorName ?? "");
  });

  return groups;
}
