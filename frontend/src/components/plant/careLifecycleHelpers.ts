import { parseIsoDate } from "../../api/status";
import type {
  CareEvent,
  CareEventType,
  ComputedCareTaskStatus,
  Language,
  WateringEvent,
  WateringEventSource,
} from "../../api/types";
import type { TranslationKey, Translator } from "../../i18n";

export const CARE_LOG_NOTE_TYPES = ["repot", "prune", "pest_treatment"] as const;
export type CareLogNoteType = (typeof CARE_LOG_NOTE_TYPES)[number];

export const MAX_CARE_NOTE_LEN = 500;
export const MAX_QUARANTINE_NOTE_LEN = 300;
export const MIN_CARE_INTERVAL_DAYS = 1;
export const MAX_CARE_INTERVAL_DAYS = 365;

export type UnifiedCareLogEntry =
  | {
      kind: "water";
      id: string;
      timestamp: string;
      sortMs: number;
      note?: string;
      source?: WateringEventSource;
    }
  | {
      kind: "care";
      id: string;
      type: CareEventType;
      timestamp: string;
      sortMs: number;
      note?: string;
    };

const CARE_EVENT_LABEL_KEYS: Record<CareEventType, TranslationKey> = {
  fertilize: "plant.careEvent.fertilize",
  rotate: "plant.careEvent.rotate",
  repot: "plant.careEvent.repot",
  prune: "plant.careEvent.prune",
  pest_treatment: "plant.careEvent.pest_treatment",
};

export function getCareEventLabelKey(type: CareEventType): TranslationKey {
  return CARE_EVENT_LABEL_KEYS[type];
}

/**
 * Merges watering events and non-watering care history into a single
 * newest-first chronological list with deterministic tie-breaking.
 */
export function mergeCareLogEntries(
  wateringHistory: readonly WateringEvent[] | null | undefined,
  careHistory: readonly CareEvent[] | null | undefined,
): UnifiedCareLogEntry[] {
  const entries: UnifiedCareLogEntry[] = [];

  if (wateringHistory) {
    for (const ev of wateringHistory) {
      const parsed = parseIsoDate(ev.timestamp);
      entries.push({
        kind: "water",
        id: ev.id,
        timestamp: ev.timestamp,
        sortMs: parsed ? parsed.getTime() : 0,
        note: ev.note,
        source: ev.source,
      });
    }
  }

  if (careHistory) {
    for (const ev of careHistory) {
      const parsed = parseIsoDate(ev.timestamp);
      entries.push({
        kind: "care",
        id: ev.id,
        type: ev.type,
        timestamp: ev.timestamp,
        sortMs: parsed ? parsed.getTime() : 0,
        note: ev.note,
      });
    }
  }

  entries.sort((a, b) => {
    if (b.sortMs !== a.sortMs) {
      return b.sortMs - a.sortMs;
    }
    if (a.kind !== b.kind) {
      return a.kind === "water" ? -1 : 1;
    }
    return b.id.localeCompare(a.id);
  });

  return entries;
}

/** Formats a single fertilize/rotate task status badge label. */
export function formatCareTaskStatusLabel(
  t: Translator,
  taskStatus: ComputedCareTaskStatus | undefined,
  intervalDays: number | null | undefined,
): string {
  const hasInterval =
    typeof intervalDays === "number" && Number.isFinite(intervalDays) && intervalDays > 0;
  if (!hasInterval) {
    return t("plant.careTaskNotSet");
  }
  const state = taskStatus?.state ?? "unconfigured";
  if (state === "paused_winter") {
    return t("plant.careTaskPausedWinter");
  }
  if (state === "unconfigured") {
    return t("plant.careTaskNeverLogged");
  }
  const hours = taskStatus?.hours_until;
  if (state === "overdue") {
    if (hours !== null && hours !== undefined) {
      const overdueHours = Math.max(1, Math.round(Math.abs(hours)));
      if (overdueHours >= 24) {
        return t("care.overdueDays", { days: Math.round(overdueHours / 24) });
      }
      return t("care.overdueHours", { hours: overdueHours });
    }
    return t("status.overdue");
  }
  if (state === "due_soon") {
    if (hours !== null && hours !== undefined) {
      if (hours >= 24) {
        return t("plant.careTaskDueSoonDays", { days: Math.max(1, Math.round(hours / 24)) });
      }
      return t("plant.careTaskDueSoonHours", { hours: Math.max(1, Math.round(hours)) });
    }
    return t("status.due_soon");
  }
  if (hours !== null && hours !== undefined) {
    if (hours >= 24) {
      return t("plant.careTaskOkDays", { days: Math.round(hours / 24) });
    }
    return t("plant.careTaskOkHours", { hours: Math.max(1, Math.round(hours)) });
  }
  return t("plant.careTaskOk");
}

/** Formats an ISO timestamp as a concise localized date for task rows. */
export function formatShortCareDate(
  iso: string | null | undefined,
  language: Language,
): string | null {
  const parsed = parseIsoDate(iso);
  if (!parsed) return null;
  return new Intl.DateTimeFormat(language === "de" ? "de-DE" : "en-US", {
    month: "short",
    day: "numeric",
  }).format(parsed);
}

/** Formats an ISO timestamp as localized date + short time for the unified Care Log. */
export function formatCareLogDateTime(iso: string, language: Language): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) return iso;
  return new Intl.DateTimeFormat(language === "de" ? "de-DE" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

/** Parses an optional positive care interval input clamped to backend bounds [1, 365]. */
export function parseOptionalCareInterval(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number.parseFloat(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return Math.max(MIN_CARE_INTERVAL_DAYS, Math.min(MAX_CARE_INTERVAL_DAYS, Math.round(parsed)));
}

/** Normalizes a quarantine draft into the persisted upsert payload. */
export function buildPestQuarantinePayload(
  active: boolean,
  note: string,
  existingFlaggedAt?: string | null,
): { active: boolean; note?: string; flagged_at?: string } | null {
  if (!active) return null;
  const trimmed = note.trim().slice(0, MAX_QUARANTINE_NOTE_LEN);
  const payload: { active: boolean; note?: string; flagged_at?: string } = { active: true };
  if (trimmed) {
    payload.note = trimmed;
  }
  if (existingFlaggedAt) {
    payload.flagged_at = existingFlaggedAt;
  }
  return payload;
}
