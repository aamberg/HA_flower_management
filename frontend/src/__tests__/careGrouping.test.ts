import { describe, expect, it } from "vitest";
import type { ComputedFlowerStatus, Floor, Flower } from "../api/types";
import {
  computeCareBadgeCounts,
  computeCareFilterCounts,
  groupFlowersForCare,
} from "../components/care/careGrouping";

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
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  };
}

function makeStatus(
  state: ComputedFlowerStatus["state"],
  hours_until_water: number | null = null,
): ComputedFlowerStatus {
  return {
    state,
    reason: state === "unknown" ? "unconfigured" : "schedule",
    last_watered_at: null,
    next_water_at: null,
    hours_until_water,
    moisture_value: null,
    is_snoozed: false,
    snoozed_until: null,
  };
}

describe("careGrouping", () => {
  const ground = makeFloor(
    "f1",
    "Ground Floor",
    { r_living: "Living Room", r_kitchen: "Kitchen" },
    { z_window: "Window Nook", z_balcony: "Balcony" },
  );
  const upper = makeFloor("f2", "Upper Floor", { r_bedroom: "Bedroom" }, {});

  const flowers = [
    makeFlower("p1", "Monstera", "f1", "r_living", "z_window"),
    makeFlower("p2", "Fiddle Leaf", "f1", "r_living", null),
    makeFlower("p3", "Rosemary", "f1", null, "z_balcony"),
    makeFlower("p4", "Basil", "f1", "r_kitchen", null),
    makeFlower("p5", "Patio Olive", "f1", null, null),
    makeFlower("p6", "Calathea", "f2", "r_bedroom", null),
  ];

  const statuses: Record<string, ComputedFlowerStatus> = {
    p1: makeStatus("due_soon", 6),
    p2: makeStatus("overdue", -12),
    p3: makeStatus("ok", 72),
    p4: makeStatus("overdue", -30),
    p5: makeStatus("unknown", null),
    p6: makeStatus("due_soon", 18),
  };

  it("computes accurate filter counts", () => {
    const counts = computeCareFilterCounts(flowers, statuses);
    expect(counts).toEqual({
      all_due: 4,
      overdue: 2,
      due_soon: 2,
      ok: 1,
      snoozed: 0,
      quarantine: 0,
      unknown: 1,
      mass_ai: 6,
    });
  });

  it("separates snoozed plants cleanly with zero double-counting and sorts by expiry", () => {
    const snoozedStatuses: Record<string, ComputedFlowerStatus> = {
      ...statuses,
      p2: {
        ...makeStatus("ok", 48),
        reason: "snoozed",
        is_snoozed: true,
        snoozed_until: "2026-12-27T12:00:00.000Z",
      },
      p4: {
        ...makeStatus("ok", 24),
        reason: "snoozed",
        is_snoozed: true,
        snoozed_until: "2026-12-26T12:00:00.000Z",
      },
    };
    const counts = computeCareFilterCounts(flowers, snoozedStatuses);
    expect(counts).toEqual({
      all_due: 2,
      overdue: 0,
      due_soon: 2,
      ok: 1,
      snoozed: 2,
      quarantine: 0,
      unknown: 1,
      mass_ai: 6,
    });

    const dueGroups = groupFlowersForCare({
      floors: [ground, upper],
      selectedFloorId: null,
      flowers,
      flowerStatuses: snoozedStatuses,
      filter: "all_due",
      unassignedLabel: "Unassigned",
    });
    const dueIds = dueGroups.flatMap((g) => g.items.map((i) => i.flower.id));
    expect(dueIds.sort()).toEqual(["p1", "p6"]);

    const okGroups = groupFlowersForCare({
      floors: [ground, upper],
      selectedFloorId: null,
      flowers,
      flowerStatuses: snoozedStatuses,
      filter: "ok",
      unassignedLabel: "Unassigned",
    });
    const okIds = okGroups.flatMap((g) => g.items.map((i) => i.flower.id));
    expect(okIds).toEqual(["p3"]);

    const snoozedGroups = groupFlowersForCare({
      floors: [ground, upper],
      selectedFloorId: null,
      flowers,
      flowerStatuses: snoozedStatuses,
      filter: "snoozed",
      unassignedLabel: "Unassigned",
    });
    const snoozedIds = snoozedGroups.flatMap((g) => g.items.map((i) => i.flower.id));
    expect(snoozedIds).toEqual(["p4", "p2"]);
  });

  it("groups flowers mutually exclusively under Zone -> Room -> Unassigned", () => {
    const groups = groupFlowersForCare({
      floors: [ground, upper],
      selectedFloorId: null,
      flowers,
      flowerStatuses: statuses,
      filter: "all_due",
      unassignedLabel: "Unassigned",
    });

    const allIds = groups.flatMap((g) => g.items.map((item) => item.flower.id));
    expect(allIds.sort()).toEqual(["p1", "p2", "p4", "p6"]);

    const windowGroup = groups.find((g) => g.key === "zone:f1:z_window");
    expect(windowGroup?.kind).toBe("zone");
    expect(windowGroup?.title).toBe("Window Nook");
    expect(windowGroup?.subtitle).toBe("Living Room");
    expect(windowGroup?.items.map((i) => i.flower.id)).toEqual(["p1"]);

    const livingGroup = groups.find((g) => g.key === "room:f1:r_living");
    expect(livingGroup?.items.map((i) => i.flower.id)).toEqual(["p2"]);
  });

  it("sorts groups by urgency first, then Zones -> Rooms -> Unassigned alphabetically", () => {
    const groups = groupFlowersForCare({
      floors: [ground, upper],
      selectedFloorId: null,
      flowers,
      flowerStatuses: statuses,
      filter: "all_due",
      unassignedLabel: "Unassigned",
    });

    // Overdue rooms: Kitchen, Living Room (both overdue, room kind, alphabetical)
    // Due soon: Window Nook (zone) before Bedroom (room)
    expect(groups.map((g) => g.title)).toEqual([
      "Kitchen",
      "Living Room",
      "Window Nook",
      "Bedroom",
    ]);
  });

  it("shows floorName subtitle only when All Floors is active and multiple floors exist", () => {
    const allFloorsGroups = groupFlowersForCare({
      floors: [ground, upper],
      selectedFloorId: null,
      flowers,
      flowerStatuses: statuses,
      filter: "all_due",
      unassignedLabel: "Unassigned",
    });
    expect(allFloorsGroups.every((g) => g.floorName !== null)).toBe(true);

    const singleFloorFilter = groupFlowersForCare({
      floors: [ground, upper],
      selectedFloorId: "f1",
      flowers,
      flowerStatuses: statuses,
      filter: "all_due",
      unassignedLabel: "Unassigned",
    });
    expect(singleFloorFilter.every((g) => g.floorName === null)).toBe(true);
    expect(singleFloorFilter.flatMap((g) => g.items.map((i) => i.flower.id)).sort()).toEqual([
      "p1",
      "p2",
      "p4",
    ]);

    const onlyOneFloor = groupFlowersForCare({
      floors: [ground],
      selectedFloorId: null,
      flowers: flowers.filter((f) => f.floor_id === "f1"),
      flowerStatuses: statuses,
      filter: "all_due",
      unassignedLabel: "Unassigned",
    });
    expect(onlyOneFloor.every((g) => g.floorName === null)).toBe(true);
  });

  it("keeps outdoor zone subtitle null and places unroomed plants in Unassigned", () => {
    const okGroups = groupFlowersForCare({
      floors: [ground],
      selectedFloorId: "f1",
      flowers,
      flowerStatuses: statuses,
      filter: "ok",
      unassignedLabel: "Unassigned",
    });
    expect(okGroups).toHaveLength(1);
    expect(okGroups[0]?.kind).toBe("zone");
    expect(okGroups[0]?.title).toBe("Balcony");
    expect(okGroups[0]?.subtitle).toBeNull();

    const unknownGroups = groupFlowersForCare({
      floors: [ground],
      selectedFloorId: "f1",
      flowers,
      flowerStatuses: statuses,
      filter: "unknown",
      unassignedLabel: "Unassigned",
    });
    expect(unknownGroups).toHaveLength(1);
    expect(unknownGroups[0]?.kind).toBe("unassigned");
    expect(unknownGroups[0]?.title).toBe("Unassigned");
  });

  it("counts fertilize/rotate due plants once per plant and keeps Water All Due strictly watering-scoped", () => {
    const lifecycleStatuses: Record<string, ComputedFlowerStatus> = {
      // Water overdue + fertilize overdue + rotate due_soon -> counted ONCE
      p2: {
        ...makeStatus("overdue", -12),
        fertilize_status: { state: "overdue", last_at: null, next_at: null, hours_until: -5 },
        rotate_status: { state: "due_soon", last_at: null, next_at: null, hours_until: 6 },
        is_quarantined: true,
      },
      // Water ok + fertilize due_soon -> included in All Due, NOT in Water All Due
      p3: {
        ...makeStatus("ok", 72),
        fertilize_status: { state: "due_soon", last_at: null, next_at: null, hours_until: 12 },
      },
      // Water snoozed + rotate overdue -> STILL included in All Due & badge (snooze is watering-only)
      p5: {
        ...makeStatus("ok", 48),
        reason: "snoozed",
        is_snoozed: true,
        snoozed_until: "2026-12-31T12:00:00.000Z",
        rotate_status: { state: "overdue", last_at: null, next_at: null, hours_until: -2 },
        is_quarantined: true,
      },
      // Water ok + fertilize paused_winter -> NOT due
      p6: {
        ...makeStatus("ok", 96),
        fertilize_status: {
          state: "paused_winter",
          last_at: null,
          next_at: null,
          hours_until: null,
        },
      },
      p1: makeStatus("ok", 100),
      p4: makeStatus("ok", 100),
    };

    const counts = computeCareFilterCounts(flowers, lifecycleStatuses);
    expect(counts).toEqual({
      all_due: 3, // p2, p3, p5
      overdue: 1, // p2 (watering)
      due_soon: 0,
      ok: 4, // p1, p3, p4, p6
      snoozed: 1, // p5
      quarantine: 2, // p2, p5
      unknown: 0,
      mass_ai: 6,
    });

    const badge = computeCareBadgeCounts(flowers, lifecycleStatuses);
    expect(badge).toEqual({
      dueCount: 3, // p2, p3, p5
      hasOverdue: true,
      waterDueCount: 1, // p2 only
      waterOverdueCount: 1, // p2 only
    });

    // When only fertilize/rotate is overdue (no water overdue), Care badge is red but Watering Run has 0
    const taskOnlyBadge = computeCareBadgeCounts([flowers[4]!], lifecycleStatuses);
    expect(taskOnlyBadge).toEqual({
      dueCount: 1,
      hasOverdue: true,
      waterDueCount: 0,
      waterOverdueCount: 0,
    });

    const dueGroups = groupFlowersForCare({
      floors: [ground, upper],
      selectedFloorId: null,
      flowers,
      flowerStatuses: lifecycleStatuses,
      filter: "all_due",
      unassignedLabel: "Unassigned",
    });

    // Urgency order: Living Room (water overdue), Unassigned (rotate overdue), Balcony (fertilize due_soon)
    expect(dueGroups.map((g) => g.title)).toEqual(["Living Room", "Unassigned", "Balcony"]);
    expect(dueGroups[0]?.overdueCount).toBe(1);
    expect(dueGroups[0]?.dueSoonCount).toBe(0);
    expect(dueGroups[1]?.overdueCount).toBe(0);
    expect(dueGroups[1]?.hasCareTaskOverdue).toBe(true);
    expect(dueGroups[2]?.overdueCount).toBe(0);
    expect(dueGroups[2]?.hasCareTaskDueSoon).toBe(true);

    const quarantineGroups = groupFlowersForCare({
      floors: [ground, upper],
      selectedFloorId: null,
      flowers,
      flowerStatuses: lifecycleStatuses,
      filter: "quarantine",
      unassignedLabel: "Unassigned",
    });
    expect(quarantineGroups.flatMap((g) => g.items.map((i) => i.flower.id)).sort()).toEqual([
      "p2",
      "p5",
    ]);
  });

  it("includes every scoped plant in mass_ai mode sorted by Zone -> Room -> Unassigned then name", () => {
    const extraFlowers = [
      ...flowers,
      makeFlower("p7", "Aloe", "f1", "r_living", null),
      makeFlower("p8", "Snake Plant", "f1", null, null),
    ];
    const mixedStatuses: Record<string, ComputedFlowerStatus> = {
      ...statuses,
      p2: {
        ...makeStatus("ok", 48),
        reason: "snoozed",
        is_snoozed: true,
        snoozed_until: "2026-12-31T12:00:00.000Z",
      },
      p4: {
        ...makeStatus("overdue", -30),
        is_quarantined: true,
      },
      p7: makeStatus("ok", 200),
      p8: makeStatus("unknown", null),
    };

    const allFloorsCounts = computeCareFilterCounts(extraFlowers, mixedStatuses);
    expect(allFloorsCounts.mass_ai).toBe(8);

    const floorOneCounts = computeCareFilterCounts(
      extraFlowers.filter((f) => f.floor_id === "f1"),
      mixedStatuses,
    );
    expect(floorOneCounts.mass_ai).toBe(7);

    const massAiGroups = groupFlowersForCare({
      floors: [ground, upper],
      selectedFloorId: null,
      flowers: extraFlowers,
      flowerStatuses: mixedStatuses,
      filter: "mass_ai",
      unassignedLabel: "Unassigned",
    });

    // Zones alphabetically (Balcony, Window Nook) -> Rooms alphabetically (Bedroom, Kitchen, Living Room) -> Unassigned
    expect(massAiGroups.map((g) => g.title)).toEqual([
      "Balcony",
      "Window Nook",
      "Bedroom",
      "Kitchen",
      "Living Room",
      "Unassigned",
    ]);

    const living = massAiGroups.find((g) => g.key === "room:f1:r_living");
    // Snoozed "Fiddle Leaf" and healthy "Aloe" sorted alphabetically
    expect(living?.items.map((item) => item.flower.name)).toEqual(["Aloe", "Fiddle Leaf"]);

    const unassigned = massAiGroups.find((g) => g.key === "unassigned:f1");
    // Unknown plants included and sorted alphabetically
    expect(unassigned?.items.map((item) => item.flower.name)).toEqual([
      "Patio Olive",
      "Snake Plant",
    ]);

    const singleFloorMassAi = groupFlowersForCare({
      floors: [ground, upper],
      selectedFloorId: "f1",
      flowers: extraFlowers,
      flowerStatuses: mixedStatuses,
      filter: "mass_ai",
      unassignedLabel: "Unassigned",
    });
    expect(singleFloorMassAi.flatMap((g) => g.items)).toHaveLength(7);
    expect(singleFloorMassAi.some((g) => g.title === "Bedroom")).toBe(false);
  });
});
