import { describe, expect, it } from "vitest";
import {
  buildPlantDeepLink,
  findConflictingNfcTagFlower,
  parsePlantDeepLink,
} from "../components/plant/plantDeepLink";

describe("plantDeepLink helpers", () => {
  it("parses flower ID and optional valid tab from query string", () => {
    expect(parsePlantDeepLink("?flower=flower_monstera")).toEqual({
      flowerId: "flower_monstera",
    });
    expect(parsePlantDeepLink("?flower=flower_fern&tab=setup")).toEqual({
      flowerId: "flower_fern",
      tab: "setup",
    });
    expect(parsePlantDeepLink("?flower=flower_ficus&tab=appearance")).toEqual({
      flowerId: "flower_ficus",
      tab: "appearance",
    });
    expect(parsePlantDeepLink("?flower=flower_ficus&tab=APPEARANCE")).toEqual({
      flowerId: "flower_ficus",
      tab: "appearance",
    });
    expect(parsePlantDeepLink("flower=flower_pothos&tab=PHOTOS")).toEqual({
      flowerId: "flower_pothos",
      tab: "photos",
    });
  });

  it("ignores missing flower IDs and unknown tab names gracefully", () => {
    expect(parsePlantDeepLink("")).toBeNull();
    expect(parsePlantDeepLink("?tab=setup")).toBeNull();
    expect(parsePlantDeepLink("?flower=   ")).toBeNull();
    expect(parsePlantDeepLink("?flower=f1&tab=invalid")).toEqual({
      flowerId: "f1",
    });
  });

  it("builds valid Home Assistant deep-link paths", () => {
    expect(buildPlantDeepLink("flower_monstera")).toBe("/flower-management?flower=flower_monstera");
    expect(buildPlantDeepLink("flower_monstera", "setup")).toBe(
      "/flower-management?flower=flower_monstera&tab=setup",
    );
    expect(buildPlantDeepLink("flower_monstera", "appearance")).toBe(
      "/flower-management?flower=flower_monstera&tab=appearance",
    );
  });

  it("detects conflicting NFC tag assignments across flowers", () => {
    const flowers = [
      { id: "f1", name: "Monstera", nfc_tag_id: "tag-001" },
      { id: "f2", name: "Fern", nfc_tag_id: "tag-002" },
      { id: "f3", name: "Cactus", nfc_tag_id: null },
    ];
    expect(findConflictingNfcTagFlower(flowers, "f1", "tag-001")).toBeNull();
    expect(findConflictingNfcTagFlower(flowers, "f1", "   ")).toBeNull();
    expect(findConflictingNfcTagFlower(flowers, "f1", "tag-003")).toBeNull();
    expect(findConflictingNfcTagFlower(flowers, "f1", " tag-002 ")).toEqual(flowers[1]);
  });
});
