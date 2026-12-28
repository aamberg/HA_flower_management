import { describe, expect, it } from "vitest";
import { extractErrorMessage } from "../api/errors";

describe("extractErrorMessage", () => {
  it("extracts message from Error instances", () => {
    expect(extractErrorMessage(new Error("Boom"))).toBe("Boom");
  });

  it("extracts message from Home Assistant WebSocket error objects", () => {
    expect(
      extractErrorMessage({
        code: "ai_error",
        message: "AI provider returned HTTP 404: Not Found",
      }),
    ).toBe("AI provider returned HTTP 404: Not Found");
  });

  it("extracts nested error.message or falls back to code", () => {
    expect(
      extractErrorMessage({ error: { message: "Nested failure" } }),
    ).toBe("Nested failure");
    expect(extractErrorMessage({ code: "ai_not_configured" })).toBe(
      "ai_not_configured",
    );
  });

  it("handles strings and unknown objects without [object Object]", () => {
    expect(extractErrorMessage("Plain string")).toBe("Plain string");
    expect(extractErrorMessage({ status: 502 })).toBe('{"status":502}');
  });
});
