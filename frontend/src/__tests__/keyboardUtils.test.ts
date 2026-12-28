import { describe, expect, it } from "vitest";
import { isEditableKeyboardEvent } from "../utils/keyboard";

function fakeEvent(
  target: unknown,
  composedPathNodes?: unknown[],
): KeyboardEvent {
  return {
    target,
    composedPath: () => composedPathNodes ?? (target ? [target] : []),
  } as unknown as KeyboardEvent;
}

describe("isEditableKeyboardEvent", () => {
  it("detects direct INPUT, TEXTAREA, SELECT, and contenteditable targets", () => {
    expect(isEditableKeyboardEvent(fakeEvent({ tagName: "INPUT" }))).toBe(true);
    expect(isEditableKeyboardEvent(fakeEvent({ tagName: "TEXTAREA" }))).toBe(
      true,
    );
    expect(isEditableKeyboardEvent(fakeEvent({ tagName: "SELECT" }))).toBe(
      true,
    );
    expect(
      isEditableKeyboardEvent(
        fakeEvent({ tagName: "DIV", isContentEditable: true }),
      ),
    ).toBe(true);
  });

  it("detects INPUT inside Shadow DOM even when event.target is retargeted to host", () => {
    const shadowHost = { tagName: "FLOWER-MANAGEMENT-PANEL" };
    const innerInput = { tagName: "INPUT" };
    const event = fakeEvent(shadowHost, [innerInput, { tagName: "DIV" }, shadowHost]);
    expect(isEditableKeyboardEvent(event)).toBe(true);
  });

  it("returns false for non-editable targets inside or outside Shadow DOM", () => {
    const shadowHost = { tagName: "FLOWER-MANAGEMENT-PANEL" };
    const svgCanvas = { tagName: "SVG" };
    expect(
      isEditableKeyboardEvent(fakeEvent(shadowHost, [svgCanvas, shadowHost])),
    ).toBe(false);
    expect(isEditableKeyboardEvent(fakeEvent({ tagName: "BUTTON" }))).toBe(
      false,
    );
    expect(isEditableKeyboardEvent(fakeEvent(null, []))).toBe(false);
  });
});
