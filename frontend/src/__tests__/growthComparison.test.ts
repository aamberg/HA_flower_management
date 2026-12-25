import { describe, expect, it } from "vitest";
import type { PlantPhoto } from "../api/types";
import {
  clampComparePercent,
  formatPhotoOptionLabel,
  getDefaultComparePhotoIds,
  getMilestonePhotos,
} from "../components/plant/growthComparison";

function makePhoto(overrides: Partial<PlantPhoto> & { id: string }): PlantPhoto {
  return {
    timestamp: "2026-11-01T10:00:00.000Z",
    filename: `${overrides.id}.webp`,
    thumb_filename: `${overrides.id}_thumb.webp`,
    ...overrides,
  };
}

describe("growthComparison helpers", () => {
  it("filters pinned milestone photos in chronological order", () => {
    const photos: PlantPhoto[] = [
      makePhoto({ id: "p1", is_milestone: false }),
      makePhoto({ id: "p2", is_milestone: true, milestone_label: "Repotted" }),
      makePhoto({ id: "p3" }),
      makePhoto({ id: "p4", is_milestone: true }),
    ];
    expect(getMilestonePhotos(photos).map((p) => p.id)).toEqual(["p2", "p4"]);
  });

  it("returns nulls when fewer than 2 photos exist", () => {
    expect(getDefaultComparePhotoIds([])).toEqual({
      beforeId: null,
      afterId: null,
    });
    expect(getDefaultComparePhotoIds([makePhoto({ id: "p1" })])).toEqual({
      beforeId: null,
      afterId: null,
    });
  });

  it("defaults Before to earliest pinned milestone and After to latest photo", () => {
    const photos: PlantPhoto[] = [
      makePhoto({ id: "p1" }),
      makePhoto({ id: "p2", is_milestone: true, milestone_label: "First leaf" }),
      makePhoto({ id: "p3", is_milestone: true, milestone_label: "New pot" }),
      makePhoto({ id: "p4" }),
    ];
    expect(getDefaultComparePhotoIds(photos)).toEqual({
      beforeId: "p2",
      afterId: "p4",
    });
  });

  it("falls back to oldest photo when no milestones are pinned", () => {
    const photos: PlantPhoto[] = [
      makePhoto({ id: "p1" }),
      makePhoto({ id: "p2" }),
      makePhoto({ id: "p3" }),
    ];
    expect(getDefaultComparePhotoIds(photos)).toEqual({
      beforeId: "p1",
      afterId: "p3",
    });
  });

  it("avoids comparing a photo with itself when only the latest photo is pinned", () => {
    const photos: PlantPhoto[] = [
      makePhoto({ id: "p1" }),
      makePhoto({ id: "p2", is_milestone: true }),
    ];
    expect(getDefaultComparePhotoIds(photos)).toEqual({
      beforeId: "p1",
      afterId: "p2",
    });
  });

  it("clamps slider percentages and handles non-finite numbers", () => {
    expect(clampComparePercent(-10)).toBe(0);
    expect(clampComparePercent(42.5)).toBe(42.5);
    expect(clampComparePercent(150)).toBe(100);
    expect(clampComparePercent(Number.NaN)).toBe(50);
  });

  it("formats picker labels with optional milestone label", () => {
    const withLabel = makePhoto({
      id: "p1",
      timestamp: "2026-11-10T10:00:00.000Z",
      is_milestone: true,
      milestone_label: "  First bloom ",
    });
    const withoutLabel = makePhoto({
      id: "p2",
      timestamp: "2026-12-20T10:00:00.000Z",
    });
    expect(formatPhotoOptionLabel(withLabel, "en")).toContain("First bloom");
    expect(formatPhotoOptionLabel(withoutLabel, "en")).not.toContain("·");
  });
});
