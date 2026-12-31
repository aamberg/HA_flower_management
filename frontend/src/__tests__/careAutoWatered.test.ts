import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MockApiClient } from "../api/MockApiClient";
import type { Floor, Flower, WateringEvent } from "../api/types";
import { AutoWateredTodayBar } from "../components/care/AutoWateredTodayBar";
import { getAutoWateredTodayItems, isSameLocalDay } from "../components/care/careAutoWatered";
import { computeCareFilterCounts } from "../components/care/careGrouping";
import { createTranslator } from "../i18n";

function makeFloor(
  id: string,
  name: string,
  rooms: Record<string, string>,
  zones: Record<string, string> = {},
): Floor {
  return {
    id,
    name,
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    vertices: {},
    walls: {},
    rooms: Object.fromEntries(
      Object.entries(rooms).map(([roomId, roomName]) => [
        roomId,
        { id: roomId, name: roomName, vertex_ids: [], wall_ids: [] },
      ]),
    ),
    zones: Object.fromEntries(
      Object.entries(zones).map(([zoneId, zoneName]) => [
        zoneId,
        { id: zoneId, name: zoneName, points: [] },
      ]),
    ),
  };
}

function makeFlower(
  id: string,
  name: string,
  floor_id: string,
  room_id: string | null,
  zone_id: string | null,
  watering_history: WateringEvent[],
): Flower {
  return {
    id,
    data_version: 1,
    floor_id,
    room_id,
    zone_id,
    name,
    x: 0,
    y: 0,
    z: 0,
    diameter_m: 0.3,
    watering_interval_days: 7,
    auto_water_detection_enabled: true,
    due_soon_hours: 24,
    moisture_entity_id: "sensor.test_moisture",
    moisture_low_threshold: 25,
    watering_history,
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

describe("careAutoWatered", () => {
  const ground = makeFloor(
    "f1",
    "Ground Floor",
    { r_living: "Living Room", r_kitchen: "Kitchen" },
    { z_window: "Window Nook", z_balcony: "Balcony" },
  );
  const upper = makeFloor("f2", "Upper Floor", { r_bedroom: "Bedroom" }, {});
  const now = new Date(2026, 11, 28, 15, 30, 0);
  const earlierToday = new Date(2026, 11, 28, 9, 15, 0).toISOString();
  const laterToday = new Date(2026, 11, 28, 13, 45, 0).toISOString();
  const yesterday = new Date(2026, 11, 27, 22, 0, 0).toISOString();

  it("identifies same local calendar day accurately", () => {
    expect(isSameLocalDay(new Date(2026, 11, 28, 0, 1, 0), now)).toBe(true);
    expect(isSameLocalDay(new Date(2026, 11, 27, 23, 59, 59), now)).toBe(false);
    expect(isSameLocalDay(new Date(2026, 11, 29, 0, 0, 0), now)).toBe(false);
  });

  it("filters only source === 'auto' events from today, picks latest per plant, and respects floor scope", () => {
    const flowers = [
      makeFlower("p1", "Monstera", "f1", "r_living", "z_window", [
        { id: "e1", timestamp: earlierToday, source: "auto" },
        { id: "e2", timestamp: laterToday, source: "auto" },
      ]),
      makeFlower("p2", "Basil", "f1", "r_kitchen", null, [
        { id: "e3", timestamp: laterToday, source: "manual" },
      ]),
      makeFlower("p3", "Rosemary", "f1", null, "z_balcony", [
        { id: "e4", timestamp: laterToday, source: "nfc" },
      ]),
      makeFlower("p4", "Old Auto", "f1", null, null, [
        { id: "e5", timestamp: yesterday, source: "auto" },
        { id: "e6", timestamp: "not-a-date", source: "auto" },
      ]),
      makeFlower("p5", "Calathea", "f2", "r_bedroom", null, [
        { id: "e7", timestamp: earlierToday, source: "auto" },
      ]),
    ];

    const allFloors = getAutoWateredTodayItems({
      floors: [ground, upper],
      selectedFloorId: null,
      flowers,
      unassignedLabel: "Unassigned",
      now,
    });

    expect(allFloors.map((i) => i.flower.id)).toEqual(["p1", "p5"]);
    expect(allFloors[0]?.event.id).toBe("e2");
    expect(allFloors[0]?.locationLabel).toBe("Window Nook · Living Room");
    expect(allFloors[0]?.floorName).toBe("Ground Floor");
    expect(allFloors[1]?.locationLabel).toBe("Bedroom");
    expect(allFloors[1]?.floorName).toBe("Upper Floor");

    const groundOnly = getAutoWateredTodayItems({
      floors: [ground, upper],
      selectedFloorId: "f1",
      flowers,
      unassignedLabel: "Unassigned",
      now,
    });

    expect(groundOnly.map((i) => i.flower.id)).toEqual(["p1"]);
    expect(groundOnly[0]?.floorName).toBeNull();
  });

  it("renders collapsed by default, expands to show items with Undo, and returns empty markup when 0 items", () => {
    const t = createTranslator("en");
    const emptyHtml = renderToStaticMarkup(
      createElement(AutoWateredTodayBar, {
        t,
        language: "en",
        items: [],
        onOpenFlowerDetails: vi.fn(),
        onUnwaterFlower: vi.fn(async () => undefined),
      }),
    );
    expect(emptyHtml).toBe("");

    const flowers = [
      makeFlower("p1", "Monstera", "f1", "r_living", "z_window", [
        { id: "e1", timestamp: earlierToday, source: "auto" },
      ]),
    ];
    const items = getAutoWateredTodayItems({
      floors: [ground],
      selectedFloorId: null,
      flowers,
      unassignedLabel: "Unassigned",
      now,
    });

    const collapsedHtml = renderToStaticMarkup(
      createElement(AutoWateredTodayBar, {
        t,
        language: "en",
        items,
        onOpenFlowerDetails: vi.fn(),
        onUnwaterFlower: vi.fn(async () => undefined),
      }),
    );
    expect(collapsedHtml).toContain("Auto-watered today (1)");
    expect(collapsedHtml).toContain('aria-expanded="false"');
    expect(collapsedHtml).not.toContain("<ul");
    expect(collapsedHtml).not.toContain("Monstera");

    const expandedHtml = renderToStaticMarkup(
      createElement(AutoWateredTodayBar, {
        t,
        language: "en",
        items,
        defaultExpanded: true,
        onOpenFlowerDetails: vi.fn(),
        onUnwaterFlower: vi.fn(async () => undefined),
      }),
    );
    expect(expandedHtml).toContain('aria-expanded="true"');
    expect(expandedHtml).toContain("fm-care-autowatered-list");
    expect(expandedHtml).toContain("Monstera");
    expect(expandedHtml).toContain("Window Nook · Living Room");
    expect(expandedHtml).toContain("Undo");
  });

  it("reverts an auto-watered event via unwaterFlower and immediately recomputes Care counts", async () => {
    const client = new MockApiClient();
    const initial = await client.getState();

    const beforeItems = getAutoWateredTodayItems({
      floors: initial.data.floors,
      selectedFloorId: null,
      flowers: Object.values(initial.data.flowers),
      unassignedLabel: "Unassigned",
    });
    expect(beforeItems.length).toBeGreaterThanOrEqual(1);
    const target = beforeItems[0]!;
    const beforeCounts = computeCareFilterCounts(
      Object.values(initial.data.flowers),
      initial.flower_statuses,
    );

    const after = await client.unwaterFlower(target.flower.id, target.event.id);
    const afterItems = getAutoWateredTodayItems({
      floors: after.data.floors,
      selectedFloorId: null,
      flowers: Object.values(after.data.flowers),
      unassignedLabel: "Unassigned",
    });
    const afterCounts = computeCareFilterCounts(
      Object.values(after.data.flowers),
      after.flower_statuses,
    );

    expect(afterItems.some((item) => item.event.id === target.event.id)).toBe(false);
    // Reverting Monstera's auto-detected watering from today makes it watering-overdue again
    // (all_due may already include Monstera if its rotate/fertilize task was due).
    expect(afterCounts.overdue).toBeGreaterThan(beforeCounts.overdue);
  });
});
