import type { Flower } from "../../api/types";

export type DeepLinkDrawerTab = "overview" | "photos" | "setup";

export interface PlantDeepLink {
  flowerId: string;
  tab?: DeepLinkDrawerTab;
}

const VALID_TABS = new Set<DeepLinkDrawerTab>(["overview", "photos", "setup"]);

/**
 * Parse a URL search string (e.g. "?flower=flower_monstera&tab=setup") into
 * a typed deep-link target, or return null when no valid flower ID is present.
 */
export function parsePlantDeepLink(search: string): PlantDeepLink | null {
  if (!search || typeof search !== "string") {
    return null;
  }
  const params = new URLSearchParams(
    search.startsWith("?") ? search.slice(1) : search,
  );
  const rawFlower = params.get("flower")?.trim();
  if (!rawFlower) {
    return null;
  }
  const rawTab = params.get("tab")?.trim().toLowerCase() as
    | DeepLinkDrawerTab
    | undefined;
  if (rawTab && VALID_TABS.has(rawTab)) {
    return { flowerId: rawFlower, tab: rawTab };
  }
  return { flowerId: rawFlower };
}

/**
 * Build a Home Assistant panel deep-link path for a plant.
 */
export function buildPlantDeepLink(
  flowerId: string,
  tab?: DeepLinkDrawerTab,
): string {
  const params = new URLSearchParams({ flower: flowerId });
  if (tab && VALID_TABS.has(tab)) {
    params.set("tab", tab);
  }
  return `/flower-management?${params.toString()}`;
}

/**
 * Return another flower that already binds the given NFC tag ID, or null if unique/empty.
 */
export function findConflictingNfcTagFlower(
  flowers: readonly Pick<Flower, "id" | "name" | "nfc_tag_id">[],
  currentFlowerId: string,
  tagId: string,
): Pick<Flower, "id" | "name" | "nfc_tag_id"> | null {
  const trimmed = tagId.trim();
  if (!trimmed) {
    return null;
  }
  for (const candidate of flowers) {
    if (
      candidate.id !== currentFlowerId &&
      candidate.nfc_tag_id?.trim() === trimmed
    ) {
      return candidate;
    }
  }
  return null;
}
