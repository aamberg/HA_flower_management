import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FloorBlueprint } from "../api/types";
import { BlueprintPopover, nextBlueprintRotation } from "../components/editor/BlueprintPopover";
import { StarterChecklistCard } from "../components/editor/StarterChecklistCard";
import {
  createEditorInteractionMachine,
  formatBlueprintNodeTransform,
  restoreBlueprintNodeTransform,
} from "../components/editor/editorInteractionMachine";
import {
  getInteractionPointerId,
  isPointerDragInteraction,
  shouldRenderInteraction,
} from "../components/editor/editorInteractionTypes";
import { computeBlueprintDisplayMetrics } from "../components/editor/layers/EditorBlueprintLayer";
import { createTranslator } from "../i18n";

function makeBlueprint(overrides: Partial<FloorBlueprint> = {}): FloorBlueprint {
  return {
    id: "bp-1",
    filename: "bp-1.webp",
    width_px: 1000,
    height_px: 800,
    meters_per_px: 0.01,
    offset_x_m: 1.5,
    offset_y_m: -0.5,
    rotation_deg: 0,
    opacity: 0.45,
    visible: true,
    locked: true,
    calibrated: false,
    uploaded_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("blueprint overlay geometry and rotation helpers", () => {
  it("computes world-meter dimensions and canvas pixel size accurately", () => {
    const bp = makeBlueprint({ width_px: 1200, height_px: 600, meters_per_px: 0.01 });
    const metrics = computeBlueprintDisplayMetrics(bp, 80);

    expect(metrics.widthM).toBeCloseTo(12, 6);
    expect(metrics.heightM).toBeCloseTo(6, 6);
    expect(metrics.widthPx).toBeCloseTo(960, 6);
    expect(metrics.heightPx).toBeCloseTo(480, 6);
    expect(metrics.rotationTransform).toBeUndefined();
  });

  it("rotates around the blueprint center when rotation_deg is non-zero", () => {
    const bp = makeBlueprint({
      width_px: 1000,
      height_px: 500,
      meters_per_px: 0.01,
      rotation_deg: 90,
    });
    const metrics = computeBlueprintDisplayMetrics(bp, 80);
    expect(metrics.rotationTransform).toBe("rotate(90, 400, 200)");
  });

  it("cycles blueprint rotation in 90-degree increments", () => {
    expect(nextBlueprintRotation(0)).toBe(90);
    expect(nextBlueprintRotation(90)).toBe(180);
    expect(nextBlueprintRotation(180)).toBe(270);
    expect(nextBlueprintRotation(270)).toBe(0);
  });

  it("formats and restores imperative blueprint SVG node transforms", () => {
    expect(formatBlueprintNodeTransform(1.5, -0.5, 80)).toBe("translate(120, -40)");
    const setAttribute = vi.fn();
    restoreBlueprintNodeTransform({ setAttribute }, makeBlueprint(), 80);
    expect(setAttribute).toHaveBeenCalledWith("transform", "translate(120, -40)");
  });
});

describe("editorInteractionMachine dragBlueprint lifecycle", () => {
  it("treats dragBlueprint as an imperative pointer drag and restores transform on cancel", () => {
    const captured: number[] = [];
    const released: number[] = [];
    const setAttribute = vi.fn();
    const onRenderStateChange = vi.fn();

    const machine = createEditorInteractionMachine({
      onRenderStateChange,
      getLiveScale: () => 80,
      capturePointer: (id) => captured.push(id),
      releasePointer: (id) => released.push(id),
      restorePan: vi.fn(),
      restorePinchViewport: vi.fn(),
    });

    const bp = makeBlueprint({ offset_x_m: 2.0, offset_y_m: 1.25 });
    const dragState = {
      kind: "dragBlueprint" as const,
      pointerId: 7,
      node: { setAttribute },
      started: false,
      pointerType: "mouse",
      blueprint: bp,
      offsetX: bp.offset_x_m,
      offsetY: bp.offset_y_m,
      grabOffsetX: 0.5,
      grabOffsetY: 0.25,
      startClientX: 100,
      startClientY: 100,
    };

    expect(isPointerDragInteraction(dragState)).toBe(true);
    expect(getInteractionPointerId(dragState)).toBe(7);
    expect(shouldRenderInteraction(dragState)).toBe(false);

    machine.beginInteraction(dragState);
    expect(captured).toEqual([7]);
    expect(onRenderStateChange).not.toHaveBeenCalled();

    machine.updateInteraction({ ...dragState, started: true, offsetX: 3.5, offsetY: 2.5 });
    expect(machine.getState()).toMatchObject({
      kind: "dragBlueprint",
      started: true,
      offsetX: 3.5,
      offsetY: 2.5,
    });

    machine.cancelInteraction();
    expect(released).toEqual([7]);
    expect(setAttribute).toHaveBeenCalledWith("transform", "translate(160, 100)");
    expect(machine.getState().kind).toBe("idle");
  });
});

describe("BlueprintPopover and StarterChecklistCard rendering", () => {
  const tEn = createTranslator("en");
  const tDe = createTranslator("de");

  it("renders Upload Blueprint CTA when no blueprint is loaded", () => {
    const html = renderToStaticMarkup(
      createElement(BlueprintPopover, {
        t: tEn,
        floorId: "floor-1",
        blueprint: null,
        onClose: vi.fn(),
        onUploadBlueprint: vi.fn(),
        onUpdateBlueprint: vi.fn(),
        onDeleteBlueprint: vi.fn(),
      }),
    );

    expect(html).toContain("Upload Blueprint");
    expect(html).toContain("image/png,image/jpeg,image/webp");
    expect(html).not.toContain("Calibrate Scale");
  });

  it("renders full controls and uncalibrated badge when an uncalibrated blueprint is loaded", () => {
    const html = renderToStaticMarkup(
      createElement(BlueprintPopover, {
        t: tEn,
        floorId: "floor-1",
        blueprint: makeBlueprint({ calibrated: false, locked: false, visible: true, opacity: 0.6 }),
        onClose: vi.fn(),
        onUploadBlueprint: vi.fn(),
        onUpdateBlueprint: vi.fn(),
        onDeleteBlueprint: vi.fn(),
      }),
    );

    expect(html).toContain("Uncalibrated");
    expect(html).toContain("Shown");
    expect(html).toContain("Unlocked");
    expect(html).toContain("60%");
    expect(html).toContain("Calibrate Scale");
    expect(html).toContain("Replace");
    expect(html).toContain("Remove");
    expect(html).toContain("Drag the blueprint on the canvas to reposition it.");
  });

  it("renders German labels cleanly", () => {
    const html = renderToStaticMarkup(
      createElement(BlueprintPopover, {
        t: tDe,
        floorId: "floor-1",
        blueprint: makeBlueprint({ calibrated: true, locked: true, visible: false }),
        onClose: vi.fn(),
        onUploadBlueprint: vi.fn(),
        onUpdateBlueprint: vi.fn(),
        onDeleteBlueprint: vi.fn(),
      }),
    );

    expect(html).toContain("Grundriss");
    expect(html).toContain("Verborgen");
    expect(html).toContain("Gesperrt");
    expect(html).toContain("Maßstab kalibrieren");
    expect(html).not.toContain("Nicht kalibriert");
  });

  it("renders Import Blueprint shortcut on StarterChecklistCard when no blueprint exists", () => {
    const htmlWithShortcut = renderToStaticMarkup(
      createElement(StarterChecklistCard, {
        t: tEn,
        hasRoom: false,
        hasOpening: false,
        hasPlant: false,
        hasBlueprint: false,
        onImportBlueprint: vi.fn(),
        onDismiss: vi.fn(),
      }),
    );
    expect(htmlWithShortcut).toContain("Import Blueprint");

    const htmlAlreadyHasBlueprint = renderToStaticMarkup(
      createElement(StarterChecklistCard, {
        t: tEn,
        hasRoom: false,
        hasOpening: false,
        hasPlant: false,
        hasBlueprint: true,
        onImportBlueprint: vi.fn(),
        onDismiss: vi.fn(),
      }),
    );
    expect(htmlAlreadyHasBlueprint).not.toContain("Import Blueprint");
  });
});
