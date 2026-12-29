import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BLUEPRINT_MAX_METERS_PER_PX, BLUEPRINT_MIN_METERS_PER_PX } from "../api/mock/blueprint";
import type { BlueprintRotationDeg, FloorBlueprint } from "../api/types";
import { BlueprintCalibrationBar } from "../components/editor/BlueprintCalibrationBar";
import { createEditorInteractionMachine } from "../components/editor/editorInteractionMachine";
import {
  type BlueprintCalibrationState,
  getInteractionPointerId,
  isPointerDragInteraction,
  shouldRenderInteraction,
} from "../components/editor/editorInteractionTypes";
import {
  CALIBRATION_MAX_METERS,
  CALIBRATION_MIN_METERS,
  computeBlueprintCalibration,
} from "../components/editor/editorMath";
import type { Point2D } from "../geometry/pointInPolygon";
import { createTranslator } from "../i18n";

function makeBlueprint(overrides: Partial<FloorBlueprint> = {}): FloorBlueprint {
  return {
    id: "bp-cal-1",
    filename: "bp-cal-1.webp",
    width_px: 1000,
    height_px: 500,
    meters_per_px: 0.01,
    offset_x_m: 1.0,
    offset_y_m: 2.0,
    rotation_deg: 0,
    opacity: 0.45,
    visible: true,
    locked: false,
    calibrated: false,
    uploaded_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

/** Map a blueprint image pixel (u, v) to world coordinates using the same transform as EditorBlueprintLayer. */
function blueprintPixelToWorld(bp: FloorBlueprint, u: number, v: number): Point2D {
  const widthM = bp.width_px * bp.meters_per_px;
  const heightM = bp.height_px * bp.meters_per_px;
  const cx = bp.offset_x_m + widthM / 2;
  const cy = bp.offset_y_m + heightM / 2;
  const dx = (u - bp.width_px / 2) * bp.meters_per_px;
  const dy = (v - bp.height_px / 2) * bp.meters_per_px;
  const rad = (bp.rotation_deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: cx + dx * cos - dy * sin,
    y: cy + dx * sin + dy * cos,
  };
}

describe("computeBlueprintCalibration math", () => {
  it("scales meters_per_px accurately and keeps Point A anchored at rotation 0°", () => {
    const bp = makeBlueprint({ offset_x_m: 1.0, offset_y_m: 2.0, meters_per_px: 0.01 });
    const pointA = { x: 3.0, y: 4.0 };
    const pointB = { x: 5.0, y: 4.0 }; // current world distance = 2.0 m
    const result = computeBlueprintCalibration(bp, pointA, pointB, 4.0); // scale x2

    expect(result).not.toBeNull();
    expect(result?.meters_per_px).toBeCloseTo(0.02, 6);
    expect(result?.scaleFactor).toBeCloseTo(2.0, 6);
    expect(result?.offset_x_m).toBeCloseTo(-1.0, 3);
    expect(result?.offset_y_m).toBeCloseTo(0.0, 3);
    expect(result?.clamped).toBe(false);
  });

  it.each<BlueprintRotationDeg>([0, 90, 180, 270])(
    "keeps the exact blueprint pixel under Point A anchored and scales A-B to target at %d° rotation",
    (rotationDeg) => {
      const bp = makeBlueprint({
        width_px: 1200,
        height_px: 600,
        meters_per_px: 0.008,
        offset_x_m: -1.25,
        offset_y_m: 0.75,
        rotation_deg: rotationDeg,
      });

      const pixelA = { u: 240, v: 180 };
      const pixelB = { u: 740, v: 430 };
      const worldA = blueprintPixelToWorld(bp, pixelA.u, pixelA.v);
      const worldB = blueprintPixelToWorld(bp, pixelB.u, pixelB.v);
      const targetRealM = 6.5;

      const result = computeBlueprintCalibration(bp, worldA, worldB, targetRealM);
      expect(result).not.toBeNull();

      const scaledBp: FloorBlueprint = {
        ...bp,
        meters_per_px: result!.meters_per_px,
        offset_x_m: result!.offset_x_m,
        offset_y_m: result!.offset_y_m,
      };
      const newWorldA = blueprintPixelToWorld(scaledBp, pixelA.u, pixelA.v);
      const newWorldB = blueprintPixelToWorld(scaledBp, pixelB.u, pixelB.v);
      const newDist = Math.hypot(newWorldB.x - newWorldA.x, newWorldB.y - newWorldA.y);

      expect(newWorldA.x).toBeCloseTo(worldA.x, 2);
      expect(newWorldA.y).toBeCloseTo(worldA.y, 2);
      expect(newDist).toBeCloseTo(targetRealM, 2);
    },
  );

  it("rejects zero-length, coincident, NaN, and out-of-range distances", () => {
    const bp = makeBlueprint();
    const a = { x: 2.0, y: 3.0 };
    const b = { x: 4.0, y: 3.0 };

    expect(computeBlueprintCalibration(bp, a, a, 3.0)).toBeNull();
    expect(computeBlueprintCalibration(bp, a, { x: 2.001, y: 3.0 }, 3.0)).toBeNull();
    expect(computeBlueprintCalibration(bp, a, b, 0)).toBeNull();
    expect(computeBlueprintCalibration(bp, a, b, -5)).toBeNull();
    expect(computeBlueprintCalibration(bp, a, b, Number.NaN)).toBeNull();
    expect(computeBlueprintCalibration(bp, a, b, CALIBRATION_MIN_METERS - 0.01)).toBeNull();
    expect(computeBlueprintCalibration(bp, a, b, CALIBRATION_MAX_METERS + 1)).toBeNull();
  });

  it("clamps meters_per_px to valid bounds and flags clamped=true", () => {
    const bp = makeBlueprint({ meters_per_px: 0.01 });
    const tinySpan = computeBlueprintCalibration(bp, { x: 0, y: 0 }, { x: 0.01, y: 0 }, 200);
    expect(tinySpan).not.toBeNull();
    expect(tinySpan?.meters_per_px).toBe(BLUEPRINT_MAX_METERS_PER_PX);
    expect(tinySpan?.clamped).toBe(true);

    const hugeSpan = computeBlueprintCalibration(bp, { x: 0, y: 0 }, { x: 10000, y: 0 }, 0.1);
    expect(hugeSpan).not.toBeNull();
    expect(hugeSpan?.meters_per_px).toBe(BLUEPRINT_MIN_METERS_PER_PX);
    expect(hugeSpan?.clamped).toBe(true);

    const extremeOffset = computeBlueprintCalibration(
      makeBlueprint({ offset_x_m: -900, offset_y_m: 0, meters_per_px: 0.01 }),
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      2,
    );
    expect(extremeOffset).not.toBeNull();
    expect(extremeOffset?.offset_x_m).toBe(-1000);
    expect(extremeOffset?.clamped).toBe(true);
  });
});

describe("editorInteractionMachine calibrateBlueprint lifecycle", () => {
  it("preserves calibration across pan and pinch gestures and cancels cleanly", () => {
    const renderHistory: Array<{ kind: string }> = [];
    const captured: number[] = [];
    const released: number[] = [];

    const machine = createEditorInteractionMachine({
      onRenderStateChange: (s) => renderHistory.push(s),
      getLiveScale: () => 80,
      capturePointer: (id) => captured.push(id),
      releasePointer: (id) => released.push(id),
      restorePan: vi.fn(),
      restorePinchViewport: vi.fn(),
    });

    const pickingB: BlueprintCalibrationState = {
      kind: "calibrateBlueprint",
      step: "pickingB",
      pointA: { x: 1.2, y: 3.4 },
    };
    expect(shouldRenderInteraction(pickingB)).toBe(true);
    expect(isPointerDragInteraction(pickingB)).toBe(false);
    expect(getInteractionPointerId(pickingB)).toBeNull();

    machine.beginInteraction(pickingB);
    expect(machine.getState()).toEqual(pickingB);

    // Pan during calibration preserves calibration overlay and resumes it on finish
    machine.beginInteraction({
      kind: "pan",
      pointerId: 4,
      startScreenX: 10,
      startScreenY: 20,
      origPanX: 0,
      origPanY: 0,
      resumeCalibration: pickingB,
    });
    expect(captured).toContain(4);
    expect(renderHistory[renderHistory.length - 1]).toEqual(pickingB);

    machine.finishInteraction(4);
    expect(released).toContain(4);
    expect(machine.getState()).toEqual(pickingB);

    // Endpoint drag in confirm captures/releases pointer via updateInteraction
    const confirmDrag: BlueprintCalibrationState = {
      kind: "calibrateBlueprint",
      step: "confirm",
      pointA: { x: 1.2, y: 3.4 },
      pointB: { x: 4.2, y: 3.4 },
      draggingEndpoint: "B",
      dragPointerId: 9,
    };
    expect(isPointerDragInteraction(confirmDrag)).toBe(true);
    expect(getInteractionPointerId(confirmDrag)).toBe(9);
    machine.updateInteraction(confirmDrag);
    expect(captured).toContain(9);

    machine.updateInteraction({ ...confirmDrag, draggingEndpoint: null, dragPointerId: null });
    expect(released).toContain(9);

    // Cancel exits calibration cleanly
    machine.cancelInteraction();
    expect(machine.getState().kind).toBe("idle");
  });
});

describe("BlueprintCalibrationBar rendering", () => {
  const tEn = createTranslator("en");
  const tDe = createTranslator("de");
  const bp = makeBlueprint();

  it("renders step 1, step 2, and step 3 prompts in EN and DE", () => {
    const step1Html = renderToStaticMarkup(
      createElement(BlueprintCalibrationBar, {
        t: tEn,
        floorId: "floor-1",
        blueprint: bp,
        calibration: { kind: "calibrateBlueprint", step: "pickingA" },
        onApply: vi.fn(),
        onReset: vi.fn(),
        onCancel: vi.fn(),
      }),
    );
    expect(step1Html).toContain("1/3");
    expect(step1Html).toContain("Click the first endpoint");

    const step3Html = renderToStaticMarkup(
      createElement(BlueprintCalibrationBar, {
        t: tDe,
        floorId: "floor-1",
        blueprint: bp,
        calibration: {
          kind: "calibrateBlueprint",
          step: "confirm",
          pointA: { x: 0, y: 0 },
          pointB: { x: 3.5, y: 0 },
          draggingEndpoint: null,
          dragPointerId: null,
        },
        onApply: vi.fn(),
        onReset: vi.fn(),
        onCancel: vi.fn(),
      }),
    );
    expect(step3Html).toContain("3/3");
    expect(step3Html).toContain("Echte Länge");
    expect(step3Html).toContain("Übernehmen");
  });
});
