/**
 * Pure wall-opening dimension, clamping, overlap, and wall-split helpers.
 *
 * Strictly pure TypeScript with zero DOM or Three.js imports.
 * All measurements are in meters (rounded to 0.001 m).
 */

import type {
  OpeningStateReading,
  WallOpening,
  WallOpeningKind,
} from "../api/types";

export const OPENING_END_MARGIN_M = 0.05;
export const MIN_OPENING_GAP_M = 0.05;
export const MIN_OPENING_WIDTH_M = 0.2;
export const MAX_OPENING_WIDTH_M = 10.0;

export interface OpeningDefaultDimensions {
  width_m: number;
  height_m: number;
  sill_height_m: number;
}

export const DEFAULT_OPENING_DIMENSIONS: Record<
  WallOpeningKind,
  OpeningDefaultDimensions
> = {
  window: {
    width_m: 1.2,
    height_m: 1.2,
    sill_height_m: 0.9,
  },
  door: {
    width_m: 0.9,
    height_m: 2.1,
    sill_height_m: 0.0,
  },
  terrace_single: {
    width_m: 1.0,
    height_m: 2.1,
    sill_height_m: 0.0,
  },
  terrace_double: {
    width_m: 1.8,
    height_m: 2.1,
    sill_height_m: 0.0,
  },
};

export interface ResolvedOpeningDimensions {
  width_m: number;
  height_m: number;
  sill_height_m: number;
}

export interface OpeningRange {
  start_m: number;
  end_m: number;
}

function roundM(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Resolve effective meter dimensions for an opening, applying smart defaults and optional wall-height clamping. */
export function resolveOpeningDimensions(
  opening: Pick<
    WallOpening,
    "kind" | "width_m" | "height_m" | "sill_height_m"
  >,
  wallHeightM?: number,
): ResolvedOpeningDimensions {
  const defaults = DEFAULT_OPENING_DIMENSIONS[opening.kind];
  const width_m = roundM(
    Number.isFinite(opening.width_m) && opening.width_m > 0
      ? opening.width_m
      : defaults.width_m,
  );
  let sill_height_m = roundM(
    opening.sill_height_m !== undefined &&
      Number.isFinite(opening.sill_height_m) &&
      opening.sill_height_m >= 0
      ? opening.sill_height_m
      : defaults.sill_height_m,
  );
  let height_m = roundM(
    opening.height_m !== undefined &&
      Number.isFinite(opening.height_m) &&
      opening.height_m > 0
      ? opening.height_m
      : defaults.height_m,
  );

  if (wallHeightM !== undefined && Number.isFinite(wallHeightM) && wallHeightM > 0) {
    const maxSill = Math.max(0, roundM(wallHeightM - 0.1));
    if (sill_height_m > maxSill) {
      sill_height_m = maxSill;
    }
    const maxHeight = Math.max(0.1, roundM(wallHeightM - sill_height_m));
    if (height_m > maxHeight) {
      height_m = maxHeight;
    }
  }

  return { width_m, height_m, sill_height_m };
}

/** Resolve effective open/closed state for an opening from live state readings or defaults. */
export function resolveOpeningIsOpen(
  opening: Pick<WallOpening, "id" | "kind">,
  openingStates?: Record<string, OpeningStateReading>,
): boolean {
  const reading = openingStates?.[opening.id];
  if (reading !== undefined) {
    return reading.is_open;
  }
  return opening.kind === "door";
}

/** Return true when a window opening is configured with an optional hinge/swing. */
export function isOpeningHingedWindow(
  opening: Pick<WallOpening, "kind" | "hinge" | "swing_side">,
): boolean {
  return (
    opening.kind === "window" &&
    (opening.hinge !== undefined || opening.swing_side !== undefined)
  );
}

/** Return the [start_m, end_m] span along a wall for an opening. */
export function getOpeningRange(
  opening: Pick<WallOpening, "offset_m" | "width_m">,
): OpeningRange {
  const half = opening.width_m / 2;
  return {
    start_m: roundM(opening.offset_m - half),
    end_m: roundM(opening.offset_m + half),
  };
}

/** Check whether a candidate opening span overlaps any sibling opening on the same wall. */
export function openingOverlapsSibling(
  candidate: Pick<WallOpening, "offset_m" | "width_m">,
  siblings: ReadonlyArray<WallOpening>,
  excludeId?: string,
  minGapM: number = MIN_OPENING_GAP_M,
): boolean {
  const candStart = candidate.offset_m - candidate.width_m / 2;
  const candEnd = candidate.offset_m + candidate.width_m / 2;
  for (const sib of siblings) {
    if (excludeId !== undefined && sib.id === excludeId) continue;
    const sibStart = sib.offset_m - sib.width_m / 2;
    const sibEnd = sib.offset_m + sib.width_m / 2;
    if (candStart < sibEnd + minGapM - 1e-6 && candEnd > sibStart - minGapM + 1e-6) {
      return true;
    }
  }
  return false;
}

/**
 * Clamp an opening's center offset so it fits cleanly within a wall of `wallLengthM`.
 * Returns `null` if the opening is too wide to fit with the requested end margins.
 */
export function clampOpeningOffset(
  offsetM: number,
  widthM: number,
  wallLengthM: number,
  endMarginM: number = OPENING_END_MARGIN_M,
): number | null {
  if (
    !Number.isFinite(offsetM) ||
    !Number.isFinite(widthM) ||
    !Number.isFinite(wallLengthM) ||
    widthM <= 0 ||
    wallLengthM <= 0
  ) {
    return null;
  }
  const minOffset = widthM / 2 + endMarginM;
  const maxOffset = wallLengthM - widthM / 2 - endMarginM;
  if (minOffset > maxOffset + 1e-6) {
    return null;
  }
  if (Math.abs(maxOffset - minOffset) <= 1e-6) {
    return roundM((minOffset + maxOffset) / 2);
  }
  return roundM(Math.min(maxOffset, Math.max(minOffset, offsetM)));
}

/**
 * Find the nearest valid non-overlapping center offset along a wall for an opening.
 * Returns `null` if no valid gap exists.
 */
export function findValidOpeningOffset(
  desiredOffsetM: number,
  widthM: number,
  wallLengthM: number,
  siblings: ReadonlyArray<WallOpening>,
  excludeId?: string,
  options?: { endMarginM?: number; minGapM?: number },
): number | null {
  const endMarginM = options?.endMarginM ?? OPENING_END_MARGIN_M;
  const minGapM = options?.minGapM ?? MIN_OPENING_GAP_M;

  const clamped = clampOpeningOffset(desiredOffsetM, widthM, wallLengthM, endMarginM);
  if (clamped === null) {
    return null;
  }

  const others = siblings
    .filter((s) => excludeId === undefined || s.id !== excludeId)
    .slice()
    .sort((a, b) => a.offset_m - b.offset_m);

  // Build free intervals [freeStart, freeEnd] where an opening span can sit
  const minWallX = endMarginM;
  const maxWallX = wallLengthM - endMarginM;
  const freeIntervals: Array<[number, number]> = [];
  let cursor = minWallX;

  for (const sib of others) {
    const sibStart = sib.offset_m - sib.width_m / 2 - minGapM;
    const sibEnd = sib.offset_m + sib.width_m / 2 + minGapM;
    if (sibStart > cursor) {
      freeIntervals.push([cursor, Math.min(sibStart, maxWallX)]);
    }
    cursor = Math.max(cursor, sibEnd);
  }
  if (cursor < maxWallX) {
    freeIntervals.push([cursor, maxWallX]);
  }

  let bestOffset: number | null = null;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const [freeStart, freeEnd] of freeIntervals) {
    const minCenter = freeStart + widthM / 2;
    const maxCenter = freeEnd - widthM / 2;
    if (minCenter > maxCenter + 1e-6) {
      continue;
    }
    const candidate = Math.min(maxCenter, Math.max(minCenter, clamped));
    const dist = Math.abs(candidate - clamped);
    if (dist < bestDist) {
      bestDist = dist;
      bestOffset = roundM(candidate);
    }
  }

  return bestOffset;
}

/**
 * Create a new WallOpening with smart defaults for the specified kind.
 */
export function createDefaultOpening(
  id: string,
  kind: WallOpeningKind,
  offsetM: number,
  overrides?: Partial<Omit<WallOpening, "id" | "kind" | "offset_m">>,
): WallOpening {
  const defaults = DEFAULT_OPENING_DIMENSIONS[kind];
  const opening: WallOpening = {
    id,
    kind,
    offset_m: roundM(offsetM),
    width_m: roundM(overrides?.width_m ?? defaults.width_m),
  };
  if (overrides?.height_m !== undefined) {
    opening.height_m = roundM(overrides.height_m);
  }
  if (overrides?.sill_height_m !== undefined) {
    opening.sill_height_m = roundM(overrides.sill_height_m);
  }
  if (kind !== "window") {
    opening.swing_side = overrides?.swing_side ?? "left";
    opening.hinge = overrides?.hinge ?? "start";
  } else {
    if (overrides?.swing_side !== undefined) {
      opening.swing_side = overrides.swing_side;
    }
    if (overrides?.hinge !== undefined) {
      opening.hinge = overrides.hinge;
    }
  }
  return opening;
}

/**
 * Transfer openings from a parent wall onto a child segment spanning
 * `[childStartM, childEndM]` along the parent wall (in meters).
 * Any opening that straddles a split boundary or doesn't fit with end margins is dropped.
 */
export function splitOpeningsForWallSegment(
  openings: ReadonlyArray<WallOpening> | undefined,
  childStartM: number,
  childEndM: number,
  endMarginM: number = OPENING_END_MARGIN_M,
): WallOpening[] {
  if (!openings || openings.length === 0) {
    return [];
  }
  const segLen = childEndM - childStartM;
  if (segLen <= 0) {
    return [];
  }
  const transferred: WallOpening[] = [];
  for (const op of openings) {
    const start = op.offset_m - op.width_m / 2;
    const end = op.offset_m + op.width_m / 2;
    // Drop if opening straddles either split point or does not respect end margin
    if (
      start >= childStartM + endMarginM - 1e-6 &&
      end <= childEndM - endMarginM + 1e-6
    ) {
      transferred.push({
        ...op,
        offset_m: roundM(op.offset_m - childStartM),
        width_m: roundM(op.width_m),
      });
    }
  }
  return transferred;
}

/**
 * Clamp existing openings to fit a resized wall of `newWallLengthM`.
 * Drops openings that no longer fit or cannot avoid overlap after clamping.
 */
export function clampOpeningsToWallLength(
  openings: ReadonlyArray<WallOpening> | undefined,
  newWallLengthM: number,
  options?: { endMarginM?: number; minGapM?: number },
): WallOpening[] {
  if (!openings || openings.length === 0) {
    return [];
  }
  const endMarginM = options?.endMarginM ?? OPENING_END_MARGIN_M;
  const minGapM = options?.minGapM ?? MIN_OPENING_GAP_M;

  const sorted = openings.slice().sort((a, b) => a.offset_m - b.offset_m);
  const kept: WallOpening[] = [];

  for (const op of sorted) {
    const validOffset = findValidOpeningOffset(
      op.offset_m,
      op.width_m,
      newWallLengthM,
      kept,
      undefined,
      { endMarginM, minGapM },
    );
    if (validOffset !== null) {
      kept.push({
        ...op,
        offset_m: validOffset,
        width_m: roundM(op.width_m),
      });
    }
  }

  return kept;
}
