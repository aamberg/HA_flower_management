/**
 * Pure helpers for the 3D Watering Run lens (shared with TopBar multi-floor jump).
 */

import type { ComputedFlowerStatus, Floor, Flower } from "../api/types";

export function isDueForWateringRun(
  status: ComputedFlowerStatus | undefined,
): boolean {
  if (!status) return false;
  if (status.is_snoozed || status.snoozed_until) return false;
  return status.state === "overdue" || status.state === "due_soon";
}

export function getDueFlowersOnFloor(
  flowers: readonly Flower[],
  statuses: Record<string, ComputedFlowerStatus>,
): Flower[] {
  return flowers.filter((flower) => isDueForWateringRun(statuses[flower.id]));
}

export interface NextDueFloorInfo {
  floor: Floor;
  dueCount: number;
}

/**
 * Find the next floor (in `floors` order, wrapping around from `currentFloorId`)
 * that has at least one due or overdue (non-snoozed) plant.
 */
export function findNextFloorWithDuePlants(
  floors: readonly Floor[],
  allFlowers: readonly Flower[],
  statuses: Record<string, ComputedFlowerStatus>,
  currentFloorId: string | null,
): NextDueFloorInfo | null {
  if (floors.length === 0) return null;

  const dueByFloor = new Map<string, number>();
  for (const flower of allFlowers) {
    if (isDueForWateringRun(statuses[flower.id])) {
      dueByFloor.set(flower.floor_id, (dueByFloor.get(flower.floor_id) ?? 0) + 1);
    }
  }

  const startIdx = currentFloorId
    ? floors.findIndex((f) => f.id === currentFloorId)
    : -1;

  for (let offset = 1; offset <= floors.length; offset++) {
    const idx = (startIdx + offset + floors.length) % floors.length;
    const candidate = floors[idx]!;
    if (currentFloorId && candidate.id === currentFloorId) continue;
    const dueCount = dueByFloor.get(candidate.id) ?? 0;
    if (dueCount > 0) {
      return { floor: candidate, dueCount };
    }
  }

  return null;
}

export function computeWateringRunProgress(
  totalDueSnapshot: number,
  wateredIdsCount: number,
  _remainingDueOnFloor: number,
): { completed: number; total: number; ratio: number } {
  const total = Math.max(totalDueSnapshot, wateredIdsCount);
  const completed = Math.min(total, wateredIdsCount);
  const ratio = total > 0 ? completed / total : 1;
  return { completed, total, ratio };
}
