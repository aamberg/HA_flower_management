import {
  type AiPlantResult,
  type ApplyAiResultInput,
  type Flower,
  type Language,
  PLANT_ARCHETYPES,
  type PlantArchetype,
  type PlantCareInfo,
} from "../../api/types";

export const MIN_WATERING_INTERVAL_DAYS = 0.1;
export const MAX_WATERING_INTERVAL_DAYS = 365;
const MAX_TEXT_FIELD_LENGTH = 120;
const MAX_HEALTH_NOTE_LENGTH = 500;
const MAX_CARE_SUMMARY_LENGTH = 2000;

export interface ApplyFieldSelection {
  name: boolean;
  species: boolean;
  wateringIntervalDays: boolean;
  plantArchetype: boolean;
}

export interface FlowerAiHints {
  hintName?: string;
  hintSpecies?: string;
}

export type FlowerAiItemPhase =
  | { status: "queued"; hintName?: string; hintSpecies?: string }
  | { status: "analyzing"; requestId: number; hintName?: string; hintSpecies?: string }
  | {
      status: "finished";
      result: AiPlantResult;
      selection: ApplyFieldSelection;
      hintName?: string;
      hintSpecies?: string;
    }
  | { status: "error"; message: string; hintName?: string; hintSpecies?: string };

export interface FlowerAiItem {
  flowerId: string;
  expanded: boolean;
  phase: FlowerAiItemPhase;
}

export type FlowerAiMode = "single" | "batch";
export type FlowerAiSource = "drawer" | "care";

export interface FlowerAiSession {
  items: FlowerAiItem[];
  queue: string[];
  mode: FlowerAiMode;
  source: FlowerAiSource;
  /** Fixed to initial unique batch size. */
  totalCount: number;
  /** Counts saved or cancelled items that had already settled as "finished" or "error". */
  settledRemovedCount: number;
  anySaved: boolean;
}

export interface FlowerAiProgress {
  done: number;
  total: number;
}

function normalizeTrimmed(value: string | null | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function pickHints(hintName?: string, hintSpecies?: string): FlowerAiHints {
  const hints: FlowerAiHints = {};
  const normalizedName = normalizeTrimmed(hintName);
  const normalizedSpecies = normalizeTrimmed(hintSpecies);
  if (normalizedName !== undefined) hints.hintName = normalizedName;
  if (normalizedSpecies !== undefined) hints.hintSpecies = normalizedSpecies;
  return hints;
}

function isHintChanged(hint: string | undefined, current: string | undefined): boolean {
  const normalizedHint = normalizeTrimmed(hint);
  if (normalizedHint === undefined) return false;
  return normalizedHint !== current;
}

function isValidWateringInterval(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= MIN_WATERING_INTERVAL_DAYS &&
    value <= MAX_WATERING_INTERVAL_DAYS
  );
}

function isValidPlantArchetype(value: unknown): value is PlantArchetype {
  return typeof value === "string" && (PLANT_ARCHETYPES as readonly string[]).includes(value);
}

function isSettledPhase(phase: FlowerAiItemPhase): boolean {
  return phase.status === "finished" || phase.status === "error";
}

/**
 * Compute default selective opt-in checkboxes for a finished AI result.
 *
 * - Never auto-checks a field that would overwrite an existing custom value.
 * - Auto-checks empty fields when the AI returns a valid value.
 * - For `name` / `species`, auto-checks an overwrite only when the user actually
 *   changed that hint relative to the flower's current value (untouched prefills
 *   follow the overwrite-safe rule).
 */
export function computeDefaultSelection(
  flower: Pick<Flower, "name" | "species" | "watering_interval_days" | "plant_archetype">,
  result: AiPlantResult,
  hints?: FlowerAiHints,
): ApplyFieldSelection {
  const suggestedName = normalizeTrimmed(result.suggested_name);
  const currentName = normalizeTrimmed(flower.name);
  const nameHintChanged = isHintChanged(hints?.hintName, currentName);

  const suggestedSpecies = normalizeTrimmed(result.identified_species);
  const currentSpecies = normalizeTrimmed(flower.species);
  const speciesHintChanged = isHintChanged(hints?.hintSpecies, currentSpecies);

  return {
    name: Boolean(
      suggestedName && suggestedName !== currentName && (!currentName || nameHintChanged),
    ),
    species: Boolean(
      suggestedSpecies &&
        suggestedSpecies !== currentSpecies &&
        (!currentSpecies || speciesHintChanged),
    ),
    wateringIntervalDays:
      isValidWateringInterval(result.suggested_watering_interval_days) &&
      flower.watering_interval_days == null,
    plantArchetype: isValidPlantArchetype(result.suggested_archetype) && !flower.plant_archetype,
  };
}

export function getProgressCounts(session: FlowerAiSession): FlowerAiProgress {
  let settledOpen = 0;
  for (const item of session.items) {
    if (isSettledPhase(item.phase)) settledOpen += 1;
  }
  return {
    done: settledOpen + session.settledRemovedCount,
    total: session.totalCount,
  };
}

export function createInitialSession(
  flowerIds: readonly string[],
  source: FlowerAiSource,
): FlowerAiSession {
  const seen = new Set<string>();
  const uniqueIds: string[] = [];
  for (const rawId of flowerIds) {
    if (!rawId || seen.has(rawId)) continue;
    seen.add(rawId);
    uniqueIds.push(rawId);
  }
  return {
    items: uniqueIds.map((flowerId) => ({
      flowerId,
      expanded: false,
      phase: { status: "queued" },
    })),
    queue: [...uniqueIds],
    mode: uniqueIds.length === 1 ? "single" : "batch",
    source,
    totalCount: uniqueIds.length,
    settledRemovedCount: 0,
    anySaved: false,
  };
}

/**
 * Pop the head of the queue and mark it `analyzing` only when no other item is in flight.
 */
export function startNextQueuedItem(
  session: FlowerAiSession,
  nextRequestId: number,
): FlowerAiSession {
  if (session.items.some((item) => item.phase.status === "analyzing")) {
    return session;
  }
  if (session.queue.length === 0) {
    return session;
  }

  let nextQueue = session.queue;
  let targetIndex = -1;
  while (nextQueue.length > 0) {
    const [head, ...rest] = nextQueue;
    nextQueue = rest;
    if (head === undefined) continue;
    const idx = session.items.findIndex(
      (item) => item.flowerId === head && item.phase.status === "queued",
    );
    if (idx !== -1) {
      targetIndex = idx;
      break;
    }
  }

  const target = targetIndex === -1 ? undefined : session.items[targetIndex];
  if (!target) {
    return nextQueue.length === session.queue.length ? session : { ...session, queue: nextQueue };
  }

  const hints = pickHints(target.phase.hintName, target.phase.hintSpecies);
  const nextItems = session.items.map((item, idx) =>
    idx === targetIndex
      ? {
          ...item,
          phase: {
            status: "analyzing" as const,
            requestId: nextRequestId,
            ...hints,
          },
        }
      : item,
  );

  return {
    ...session,
    items: nextItems,
    queue: nextQueue,
  };
}

export function resolveItem(
  session: FlowerAiSession,
  flowerId: string,
  requestId: number,
  flower: Pick<Flower, "name" | "species" | "watering_interval_days" | "plant_archetype">,
  result: AiPlantResult,
): FlowerAiSession {
  const targetIndex = session.items.findIndex((item) => item.flowerId === flowerId);
  const target = targetIndex === -1 ? undefined : session.items[targetIndex];
  if (!target || target.phase.status !== "analyzing" || target.phase.requestId !== requestId) {
    return session;
  }

  const hints = pickHints(target.phase.hintName, target.phase.hintSpecies);
  const selection = computeDefaultSelection(flower, result, hints);
  const expanded = session.mode === "single" ? true : target.expanded;

  const nextItems = session.items.map((item, idx) =>
    idx === targetIndex
      ? {
          ...item,
          expanded,
          phase: {
            status: "finished" as const,
            result,
            selection,
            ...hints,
          },
        }
      : item,
  );

  return { ...session, items: nextItems };
}

export function rejectItem(
  session: FlowerAiSession,
  flowerId: string,
  requestId: number,
  message: string,
): FlowerAiSession {
  const targetIndex = session.items.findIndex((item) => item.flowerId === flowerId);
  const target = targetIndex === -1 ? undefined : session.items[targetIndex];
  if (!target || target.phase.status !== "analyzing" || target.phase.requestId !== requestId) {
    return session;
  }

  const hints = pickHints(target.phase.hintName, target.phase.hintSpecies);
  const expanded = session.mode === "single" ? true : target.expanded;

  const nextItems = session.items.map((item, idx) =>
    idx === targetIndex
      ? {
          ...item,
          expanded,
          phase: {
            status: "error" as const,
            message,
            ...hints,
          },
        }
      : item,
  );

  return { ...session, items: nextItems };
}

/**
 * Re-queue an item at priority-next (index 0) with optional temporary prompt hints.
 * Never interrupts an in-flight `analyzing` item or changes other items' `expanded` state.
 */
export function requeueItemPriorityNext(
  session: FlowerAiSession,
  flowerId: string,
  hintName?: string,
  hintSpecies?: string,
): FlowerAiSession {
  const targetIndex = session.items.findIndex((item) => item.flowerId === flowerId);
  const target = targetIndex === -1 ? undefined : session.items[targetIndex];
  if (!target || target.phase.status === "analyzing") {
    return session;
  }

  const hints = pickHints(hintName, hintSpecies);
  const nextItems = session.items.map((item, idx) =>
    idx === targetIndex
      ? {
          ...item,
          expanded: false,
          phase: {
            status: "queued" as const,
            ...hints,
          },
        }
      : item,
  );
  const nextQueue = [flowerId, ...session.queue.filter((id) => id !== flowerId)];

  return {
    ...session,
    items: nextItems,
    queue: nextQueue,
  };
}

/**
 * Classic single-open accordion toggle.
 * Only `finished` and `error` items may be expanded; `queued`/`analyzing` are no-ops.
 */
export function toggleItemExpanded(session: FlowerAiSession, flowerId: string): FlowerAiSession {
  const target = session.items.find((item) => item.flowerId === flowerId);
  if (!target || !isSettledPhase(target.phase)) {
    return session;
  }

  const nextExpanded = !target.expanded;
  const nextItems = session.items.map((item) => {
    if (item.flowerId === flowerId) {
      return { ...item, expanded: nextExpanded };
    }
    return nextExpanded && item.expanded ? { ...item, expanded: false } : item;
  });

  return { ...session, items: nextItems };
}

export function toggleSelectionField(
  session: FlowerAiSession,
  flowerId: string,
  field: keyof ApplyFieldSelection,
): FlowerAiSession {
  const targetIndex = session.items.findIndex((item) => item.flowerId === flowerId);
  const target = targetIndex === -1 ? undefined : session.items[targetIndex];
  if (!target || target.phase.status !== "finished") return session;

  const nextSelection: ApplyFieldSelection = {
    ...target.phase.selection,
    [field]: !target.phase.selection[field],
  };
  const nextItems = session.items.map((item, idx) =>
    idx === targetIndex && item.phase.status === "finished"
      ? {
          ...item,
          phase: {
            ...item.phase,
            selection: nextSelection,
          },
        }
      : item,
  );

  return { ...session, items: nextItems };
}

export function removeItem(
  session: FlowerAiSession,
  flowerId: string,
  options?: { saved?: boolean },
): FlowerAiSession {
  const target = session.items.find((item) => item.flowerId === flowerId);
  if (!target) return session;

  const wasSettled = isSettledPhase(target.phase);
  const didSave = Boolean(options?.saved) && target.phase.status === "finished";

  return {
    ...session,
    items: session.items.filter((item) => item.flowerId !== flowerId),
    queue: session.queue.filter((id) => id !== flowerId),
    settledRemovedCount: session.settledRemovedCount + (wasSettled ? 1 : 0),
    anySaved: session.anySaved || didSave,
  };
}

export function hasUnsavedOrPendingWork(session: FlowerAiSession): boolean {
  return session.items.some(
    (item) =>
      item.phase.status === "queued" ||
      item.phase.status === "analyzing" ||
      item.phase.status === "finished",
  );
}

function buildCareInfoFromResult(
  result: AiPlantResult,
  language: Language,
  nowIso: string,
): PlantCareInfo {
  const summary = normalizeTrimmed(result.care_summary);
  if (!summary) {
    throw new Error("AI care_summary must be a non-empty string");
  }

  const careInfo: PlantCareInfo = {
    summary: summary.slice(0, MAX_CARE_SUMMARY_LENGTH).trim(),
    language,
    updated_at: nowIso,
    source: "ai",
  };

  if (result.light_needs !== undefined) careInfo.light_needs = result.light_needs;
  if (result.light_level !== undefined) careInfo.light_level = result.light_level;
  if (result.temp_min_c !== undefined) careInfo.temp_min_c = result.temp_min_c;
  if (result.temp_max_c !== undefined) careInfo.temp_max_c = result.temp_max_c;
  if (result.humidity_min_pct !== undefined) careInfo.humidity_min_pct = result.humidity_min_pct;
  if (result.humidity_max_pct !== undefined) careInfo.humidity_max_pct = result.humidity_max_pct;
  if (result.watering_notes !== undefined) careInfo.watering_notes = result.watering_notes;
  if (result.soil_needs !== undefined) careInfo.soil_needs = result.soil_needs;
  if (isValidWateringInterval(result.suggested_watering_interval_days)) {
    careInfo.suggested_watering_interval_days = result.suggested_watering_interval_days;
  }

  return careInfo;
}

/**
 * Build the atomic `flower_management/flower/apply_ai_result` payload for a finished item.
 * Includes `care_info`, strictly photo-scoped `analyzed_photo_id` + `ai_health_note`,
 * and only explicitly checked & valid optional plant fields.
 */
export function buildApplyAiPayload(
  flower: Pick<Flower, "id">,
  item: FlowerAiItem,
  language: Language,
  nowIso: string,
): ApplyAiResultInput {
  if (item.phase.status !== "finished") {
    throw new Error("Cannot build apply AI payload for an item that has not finished");
  }

  const { result, selection } = item.phase;
  const payload: ApplyAiResultInput = {
    flower_id: flower.id,
    care_info: buildCareInfoFromResult(result, language, nowIso),
  };

  const analyzedPhotoId = normalizeTrimmed(result.analyzed_photo_id);
  if (analyzedPhotoId !== undefined) {
    payload.analyzed_photo_id = analyzedPhotoId;
    const healthNote = normalizeTrimmed(result.photo_health_assessment);
    if (healthNote !== undefined) {
      payload.ai_health_note = healthNote.slice(0, MAX_HEALTH_NOTE_LENGTH).trim();
    }
  }

  if (selection.name) {
    const trimmedName = normalizeTrimmed(result.suggested_name);
    if (trimmedName !== undefined) {
      payload.name = trimmedName.slice(0, MAX_TEXT_FIELD_LENGTH).trim();
    }
  }

  if (selection.species) {
    const trimmedSpecies = normalizeTrimmed(result.identified_species);
    if (trimmedSpecies !== undefined) {
      payload.species = trimmedSpecies.slice(0, MAX_TEXT_FIELD_LENGTH).trim();
    }
  }

  if (
    selection.wateringIntervalDays &&
    isValidWateringInterval(result.suggested_watering_interval_days)
  ) {
    payload.watering_interval_days = result.suggested_watering_interval_days;
  }

  if (selection.plantArchetype && isValidPlantArchetype(result.suggested_archetype)) {
    payload.plant_archetype = result.suggested_archetype;
  }

  return payload;
}
