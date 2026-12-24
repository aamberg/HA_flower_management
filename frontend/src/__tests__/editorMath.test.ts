import { describe, expect, it } from "vitest";
import type { Floor } from "../api/types";
import {
  BASE_PX_PER_METER,
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  computeFitViewport,
  computeGridLines,
  findNearestWallForOpening,
  resolveSnappedPointOnFloor,
  snapCoord,
  statusStrokeVar,
} from "../components/editor/editorMath";

function makeFloor(): Floor {
  return {
    id: "floor_1",
    name: "Ground",
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    vertices: {
      v1: { id: "v1", x: 0, y: 0 },
      v2: { id: "v2", x: 4, y: 0 },
      v3: { id: "v3", x: 4, y: 3 },
      v4: { id: "v4", x: 0, y: 3 },
    },
    walls: {
      w1: { id: "w1", start_vertex_id: "v1", end_vertex_id: "v2" },
    },
    rooms: {},
    zones: {},
  };
}

describe("editorMath helpers", () => {
  it("clamps zoom within [MIN_ZOOM, MAX_ZOOM]", () => {
    expect(clampZoom(0.01)).toBe(MIN_ZOOM);
    expect(clampZoom(10)).toBe(MAX_ZOOM);
    expect(clampZoom(1.5)).toBe(1.5);
  });

  it("snaps coordinates to 0.1m default, 0.01m fine, or raw rounded when disabled", () => {
    expect(snapCoord(1.26, true, false)).toBe(1.3);
    expect(snapCoord(1.264, true, true)).toBe(1.26);
    expect(snapCoord(1.2649, false, false)).toBe(1.265);
  });

  it("maps flower status states to CSS variables", () => {
    expect(statusStrokeVar("overdue")).toBe("var(--fm-status-overdue)");
    expect(statusStrokeVar("due_soon")).toBe("var(--fm-status-due)");
    expect(statusStrokeVar("ok")).toBe("var(--fm-status-ok)");
    expect(statusStrokeVar("unknown")).toBe("var(--fm-status-unknown)");
    expect(statusStrokeVar(undefined)).toBe("var(--fm-status-unknown)");
  });

  it("computes fit viewport centered on floor vertices and handles empty floors", () => {
    const emptyFit = computeFitViewport({}, { width: 1000, height: 800 });
    expect(emptyFit.zoom).toBe(1.0);
    expect(emptyFit.pan).toEqual({ x: 200, y: 160 });

    const floor = makeFloor();
    const fit = computeFitViewport(floor.vertices, { width: 1000, height: 800 });
    expect(fit.zoom).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(fit.zoom).toBeLessThanOrEqual(1.35);
    const scale = BASE_PX_PER_METER * fit.zoom;
    // Center of (0..4, 0..3) is (2, 1.5), which should map to (500, 400)
    expect(2 * scale + fit.pan.x).toBeCloseTo(500, 4);
    expect(1.5 * scale + fit.pan.y).toBeCloseTo(400, 4);
  });

  it("computes adaptive grid lines with 0.2m minor step at zoom >= 0.7 and 0.5m below", () => {
    const screenToWorld = (sx: number, sy: number) => ({
      x: sx / 80,
      y: sy / 80,
    });
    const fineGrid = computeGridLines(
      { width: 240, height: 160 },
      1.0,
      80,
      { x: 0, y: 0 },
      screenToWorld,
    );
    const coarseGrid = computeGridLines(
      { width: 240, height: 160 },
      0.5,
      40,
      { x: 0, y: 0 },
      (sx, sy) => ({ x: sx / 40, y: sy / 40 }),
    );
    const fineStep = fineGrid.verticals[1]!.x - fineGrid.verticals[0]!.x;
    const coarseStep = coarseGrid.verticals[1]!.x - coarseGrid.verticals[0]!.x;
    expect(fineStep).toBeCloseTo(0.2, 4);
    expect(coarseStep).toBeCloseTo(0.5, 4);
  });

  it("snaps pointer to existing vertex within 12px unless ignored", () => {
    const floor = makeFloor();
    const scale = 80;
    const worldToScreen = (wx: number, wy: number) => ({
      x: wx * scale,
      y: wy * scale,
    });
    const screenToWorld = (sx: number, sy: number) => ({
      x: sx / scale,
      y: sy / scale,
    });

    // Near v2 (4, 0) -> screen (320, 0); pointer at (325, 4) is ~6.4px away
    const snapped = resolveSnappedPointOnFloor({
      sx: 325,
      sy: 4,
      shiftKey: false,
      gridSnap: true,
      vertices: floor.vertices,
      screenToWorld,
      worldToScreen,
    });
    expect(snapped).toEqual({ x: 4, y: 0 });

    // Ignoring v2 falls back to grid snap
    const ignored = resolveSnappedPointOnFloor({
      sx: 325,
      sy: 4,
      shiftKey: true,
      gridSnap: true,
      vertices: floor.vertices,
      screenToWorld,
      worldToScreen,
      ignoreVertexId: "v2",
    });
    expect(ignored).toEqual({ x: 4.06, y: 0.05 });
  });

  it("finds nearest wall for opening placement within hit radius", () => {
    const floor = makeFloor();
    const scale = 80;
    const screenToWorld = (sx: number, sy: number) => ({
      x: sx / scale,
      y: sy / scale,
    });

    const hit = findNearestWallForOpening({
      sx: 160, // x = 2.0m along wall w1 (0..4, y=0)
      sy: 8, // 8px off wall
      fine: false,
      gridSnap: true,
      floor,
      scale,
      screenToWorld,
    });
    expect(hit).not.toBeNull();
    expect(hit?.wall.id).toBe("w1");
    expect(hit?.offsetM).toBe(2);

    const miss = findNearestWallForOpening({
      sx: 160,
      sy: 100, // far from wall
      fine: false,
      gridSnap: true,
      floor,
      scale,
      screenToWorld,
    });
    expect(miss).toBeNull();
  });
});
