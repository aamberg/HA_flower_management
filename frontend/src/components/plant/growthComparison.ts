import type { Language, PlantPhoto } from "../../api/types";

/**
 * Return all pinned milestone photos in chronological order (oldest first).
 */
export function getMilestonePhotos(
  photos: readonly PlantPhoto[],
): PlantPhoto[] {
  return photos.filter((photo) => Boolean(photo.is_milestone));
}

/**
 * Pick default Before / After photo IDs for the growth comparison slider.
 *
 * Defaults:
 * - After: latest photo
 * - Before: earliest pinned milestone (distinct from After), or oldest photo
 */
export function getDefaultComparePhotoIds(
  photos: readonly PlantPhoto[],
): { beforeId: string | null; afterId: string | null } {
  if (photos.length < 2) {
    return { beforeId: null, afterId: null };
  }

  const after = photos[photos.length - 1]!;
  const earliestMilestone = photos.find(
    (photo) => Boolean(photo.is_milestone) && photo.id !== after.id,
  );
  if (earliestMilestone) {
    return { beforeId: earliestMilestone.id, afterId: after.id };
  }

  const oldest = photos[0]!;
  if (oldest.id !== after.id) {
    return { beforeId: oldest.id, afterId: after.id };
  }

  return { beforeId: photos[photos.length - 2]!.id, afterId: after.id };
}

/**
 * Clamp growth comparison split percentage to [0, 100].
 */
export function clampComparePercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(0, Math.min(100, value));
}

/**
 * Format a compact photo date label for comparison badges and pickers.
 */
export function formatShortPhotoDate(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(language === "de" ? "de-DE" : "en-US", {
    month: "short",
    day: "numeric",
  }).format(date);
}

/**
 * Format an option label for the Before / After photo selector dropdowns.
 */
export function formatPhotoOptionLabel(
  photo: PlantPhoto,
  language: Language,
): string {
  const dateLabel = formatShortPhotoDate(photo.timestamp, language);
  const milestoneLabel = photo.milestone_label?.trim();
  if (milestoneLabel) {
    return `${dateLabel} · ${milestoneLabel}`;
  }
  return dateLabel;
}
