export const PLANT_PROXIMITY_RADIUS_PX = 28;
export const PLANT_PROXIMITY_RADIUS_TOUCH_PX = 44;

export interface PlantProjectionTarget {
  flowerId: string;
  worldX: number;
  worldY: number;
  worldZ: number;
}

export interface PlantPickerAnchor {
  x: number;
  y: number;
}

export interface CollectNearbyPlantIdsParams {
  raycastHitIds: readonly string[];
  targets: Iterable<PlantProjectionTarget>;
  clickX: number;
  clickY: number;
  viewportWidth: number;
  viewportHeight: number;
  projectToNdc: (x: number, y: number, z: number) => { x: number; y: number; z: number };
  radiusPx?: number;
}

/**
 * Combines direct raycast hits (front-to-back, deduplicated) with any remaining
 * plants whose projected 3D center lies within `radiusPx` of the click point
 * (sorted closest-first by screen-space distance).
 */
export function collectNearbyPlantIds({
  raycastHitIds,
  targets,
  clickX,
  clickY,
  viewportWidth,
  viewportHeight,
  projectToNdc,
  radiusPx = PLANT_PROXIMITY_RADIUS_PX,
}: CollectNearbyPlantIdsParams): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();

  for (const id of raycastHitIds) {
    if (!seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }

  const width = Math.max(1, viewportWidth);
  const height = Math.max(1, viewportHeight);
  const proximityMatches: Array<{ flowerId: string; dist: number }> = [];

  for (const target of targets) {
    if (seen.has(target.flowerId)) continue;
    const ndc = projectToNdc(target.worldX, target.worldY, target.worldZ);
    if (ndc.z < -1 || ndc.z > 1) continue;
    const sx = (ndc.x * 0.5 + 0.5) * width;
    const sy = (-ndc.y * 0.5 + 0.5) * height;
    const dist = Math.hypot(sx - clickX, sy - clickY);
    if (dist <= radiusPx) {
      seen.add(target.flowerId);
      proximityMatches.push({ flowerId: target.flowerId, dist });
    }
  }

  proximityMatches.sort((a, b) => a.dist - b.dist || a.flowerId.localeCompare(b.flowerId));
  for (const match of proximityMatches) {
    ordered.push(match.flowerId);
  }

  return ordered;
}

export interface ClampedMenuPosition {
  left: number;
  top: number;
}

/**
 * Computes a viewport-clamped top-left position for the anchored picker menu
 * relative to the 3D container so it never clips off-screen near edges.
 */
export function computeClampedMenuPosition(
  anchor: PlantPickerAnchor,
  menuSize: { width: number; height: number },
  viewportSize: { width: number; height: number },
  margin = 12,
  offset = 14,
): ClampedMenuPosition {
  const vw = Math.max(1, viewportSize.width);
  const vh = Math.max(1, viewportSize.height);
  const mw = Math.min(menuSize.width, Math.max(1, vw - margin * 2));
  const mh = Math.min(menuSize.height, Math.max(1, vh - margin * 2));

  let left = anchor.x + offset;
  if (left + mw > vw - margin) {
    left = anchor.x - offset - mw;
  }
  left = Math.max(margin, Math.min(left, vw - margin - mw));

  let top = anchor.y - Math.round(mh * 0.25);
  top = Math.max(margin, Math.min(top, vh - margin - mh));

  return { left: Math.round(left), top: Math.round(top) };
}
