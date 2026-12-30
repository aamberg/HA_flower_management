export type GroupSelectionState = "none" | "partial" | "all";

export interface GroupSelectionSummary {
  selectedCount: number;
  totalCount: number;
  state: GroupSelectionState;
}

export function toggleMassAiSelection(
  selectedIds: ReadonlySet<string>,
  flowerId: string,
): Set<string> {
  const next = new Set(selectedIds);
  if (next.has(flowerId)) {
    next.delete(flowerId);
  } else {
    next.add(flowerId);
  }
  return next;
}

/**
 * Returns the same Set reference when every selected ID is still valid
 * so callers inside useEffect avoid redundant state updates.
 */
export function pruneMassAiSelection(
  selectedIds: Set<string>,
  validFlowerIds: ReadonlySet<string>,
): Set<string> {
  let changed = false;
  for (const id of selectedIds) {
    if (!validFlowerIds.has(id)) {
      changed = true;
      break;
    }
  }
  if (!changed) {
    return selectedIds;
  }
  const next = new Set<string>();
  for (const id of selectedIds) {
    if (validFlowerIds.has(id)) {
      next.add(id);
    }
  }
  return next;
}

export function getGroupSelectionSummary(
  groupItemIds: readonly string[],
  selectedIds: ReadonlySet<string>,
): GroupSelectionSummary {
  const totalCount = groupItemIds.length;
  let selectedCount = 0;
  for (const id of groupItemIds) {
    if (selectedIds.has(id)) {
      selectedCount += 1;
    }
  }
  let state: GroupSelectionState = "none";
  if (totalCount > 0 && selectedCount === totalCount) {
    state = "all";
  } else if (selectedCount > 0) {
    state = "partial";
  }
  return { selectedCount, totalCount, state };
}

export function toggleGroupMassAiSelection(
  selectedIds: ReadonlySet<string>,
  groupItemIds: readonly string[],
): Set<string> {
  if (groupItemIds.length === 0) {
    return new Set(selectedIds);
  }
  const { state } = getGroupSelectionSummary(groupItemIds, selectedIds);
  const next = new Set(selectedIds);
  if (state === "all") {
    for (const id of groupItemIds) {
      next.delete(id);
    }
  } else {
    for (const id of groupItemIds) {
      next.add(id);
    }
  }
  return next;
}

/**
 * Keep checkbox selection when FlowerAiPopover closes with no saved changes
 * so the user can tweak or retry; clear selection once at least one save succeeded.
 */
export function resolveMassAiSelectionAfterClose(
  selectedIds: Set<string>,
  anySaved: boolean,
): Set<string> {
  if (anySaved) {
    return new Set();
  }
  return selectedIds;
}

/**
 * Preserve visual group ordering when launching FlowerAiPopover from selected IDs.
 */
export function collectOrderedSelectedIds(
  groups: ReadonlyArray<{ items: ReadonlyArray<{ flower: { id: string } }> }>,
  selectedIds: ReadonlySet<string>,
): string[] {
  const ordered: string[] = [];
  for (const group of groups) {
    for (const item of group.items) {
      if (selectedIds.has(item.flower.id)) {
        ordered.push(item.flower.id);
      }
    }
  }
  return ordered;
}
