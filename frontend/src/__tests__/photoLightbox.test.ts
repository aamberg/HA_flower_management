import { describe, expect, it } from "vitest";
import {
  formatPhotoDateTime,
  formatPhotoTimelineLabel,
  getAdjacentPhotoId,
} from "../components/plant/PhotoLightbox";

describe("PhotoLightbox helpers", () => {
  const photos = [
    { id: "p-new" },
    { id: "p-mid" },
    { id: "p-old" },
  ];

  it("returns null when fewer than 2 photos exist", () => {
    expect(getAdjacentPhotoId([], "p-1", 1)).toBeNull();
    expect(getAdjacentPhotoId([{ id: "p-1" }], "p-1", 1)).toBeNull();
    expect(getAdjacentPhotoId([{ id: "p-1" }], "p-1", -1)).toBeNull();
  });

  it("steps forward and backward with wrap-around", () => {
    expect(getAdjacentPhotoId(photos, "p-new", 1)).toBe("p-mid");
    expect(getAdjacentPhotoId(photos, "p-mid", 1)).toBe("p-old");
    expect(getAdjacentPhotoId(photos, "p-old", 1)).toBe("p-new");

    expect(getAdjacentPhotoId(photos, "p-new", -1)).toBe("p-old");
    expect(getAdjacentPhotoId(photos, "p-old", -1)).toBe("p-mid");
    expect(getAdjacentPhotoId(photos, "p-mid", -1)).toBe("p-new");
  });

  it("falls back to first photo when active ID is missing", () => {
    expect(getAdjacentPhotoId(photos, "missing", 1)).toBe("p-new");
  });

  it("formats valid ISO dates and returns raw string for invalid values", () => {
    const iso = "2026-12-20T14:30:00Z";
    expect(formatPhotoDateTime(iso, "en")).toContain("2026");
    expect(formatPhotoDateTime(iso, "de")).toContain("2026");
    expect(formatPhotoTimelineLabel(iso, "en").length).toBeGreaterThan(0);
    expect(formatPhotoTimelineLabel(iso, "de").length).toBeGreaterThan(0);

    expect(formatPhotoDateTime("not-a-date", "en")).toBe("not-a-date");
    expect(formatPhotoTimelineLabel("not-a-date", "de")).toBe("not-a-date");
  });
});
