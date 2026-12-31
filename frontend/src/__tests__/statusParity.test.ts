import { describe, expect, it } from "vitest";
import { MockApiClient, createSeededMockData } from "../api/MockApiClient";
import {
  computeAdaptiveInterval,
  computeFlowerStatus,
  computeRoomStatus,
  computeZoneStatus,
  findRoomForPoint,
  findZoneForPoint,
  getMeteorologicalSeason,
  pointInPolygon,
  resolveFlowerClimateMetrics,
  roundMeters,
} from "../api/status";
import {
  getRoomsContainingZones,
  hasPolygonSelfIntersection,
  polygonsOverlap,
} from "../geometry/pointInPolygon";
import type { Flower } from "../api/types";

const BASE_NOW = new Date("2026-06-15T12:00:00.000Z");

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower_1",
    data_version: 1,
    floor_id: "floor_1",
    room_id: "room_1",
    zone_id: null,
    name: "Test Plant",
    x: 1.0,
    y: 1.0,
    z: 0.0,
    diameter_m: 0.35,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [
      {
        id: "evt_1",
        timestamp: "2026-06-12T12:00:00.000Z", // 3 days ago -> 4 days left
      },
    ],
    photos: [],
    care_info: null,
    created_at: "2026-06-01T00:00:00.000Z",
    updated_at: "2026-06-12T12:00:00.000Z",
    ...overrides,
  };
}

describe("status parity with custom_components/flower_management/status.py", () => {
  it("computes ok when well within schedule", () => {
    const status = computeFlowerStatus(makeFlower(), null, BASE_NOW);
    expect(status.state).toBe("ok");
    expect(status.reason).toBe("schedule");
    expect(status.hours_until_water).toBe(96);
    expect(status.next_water_at).toBe("2026-06-19T12:00:00.000Z");
  });

  it("computes due_soon when within due_soon_hours", () => {
    const flower = makeFlower({
      watering_history: [
        { id: "evt_1", timestamp: "2026-06-09T00:00:00.000Z" }, // 12h remaining
      ],
    });
    const status = computeFlowerStatus(flower, null, BASE_NOW);
    expect(status.state).toBe("due_soon");
    expect(status.reason).toBe("schedule");
    expect(status.hours_until_water).toBe(12);
  });

  it("computes overdue when hours_until_water <= 0", () => {
    const flower = makeFlower({
      watering_history: [
        { id: "evt_1", timestamp: "2026-06-08T12:00:00.000Z" }, // exactly 0h
      ],
    });
    const status = computeFlowerStatus(flower, null, BASE_NOW);
    expect(status.state).toBe("overdue");
    expect(status.reason).toBe("schedule");
    expect(status.hours_until_water).toBe(0);
  });

  it("prioritizes low_moisture over healthy schedule", () => {
    const flower = makeFlower({
      moisture_entity_id: "sensor.soil",
      moisture_low_threshold: 25,
    });
    const status = computeFlowerStatus(flower, 20, BASE_NOW);
    expect(status.state).toBe("overdue");
    expect(status.reason).toBe("low_moisture");
    expect(status.moisture_value).toBe(20);
  });

  it("suppresses low_moisture for 1 hour after watering", () => {
    const recent = makeFlower({
      moisture_entity_id: "sensor.soil",
      moisture_low_threshold: 25,
      watering_history: [{ id: "evt_recent", timestamp: "2026-06-15T11:30:00.000Z" }],
    });
    const statusRecent = computeFlowerStatus(recent, 18, BASE_NOW);
    expect(statusRecent.state).toBe("ok");
    expect(statusRecent.reason).toBe("schedule");

    const expired = makeFlower({
      moisture_entity_id: "sensor.soil",
      moisture_low_threshold: 25,
      watering_history: [{ id: "evt_expired", timestamp: "2026-06-15T11:00:00.000Z" }],
    });
    const statusExpired = computeFlowerStatus(expired, 18, BASE_NOW);
    expect(statusExpired.state).toBe("overdue");
    expect(statusExpired.reason).toBe("low_moisture");
  });

  it("falls back to schedule when moisture is at or above threshold", () => {
    const flower = makeFlower({
      moisture_entity_id: "sensor.soil",
      moisture_low_threshold: 25,
    });
    const status = computeFlowerStatus(flower, 25, BASE_NOW);
    expect(status.state).toBe("ok");
    expect(status.reason).toBe("schedule");
  });

  it("returns unknown when interval or watering history is missing", () => {
    const noHistory = makeFlower({ watering_history: [] });
    expect(computeFlowerStatus(noHistory, null, BASE_NOW)).toMatchObject({
      state: "unknown",
      reason: "unconfigured",
      hours_until_water: null,
    });

    const noInterval = makeFlower({ watering_interval_days: null });
    expect(computeFlowerStatus(noInterval, null, BASE_NOW)).toMatchObject({
      state: "unknown",
      reason: "unconfigured",
    });
  });

  it("aggregates room status using worst severity", () => {
    const flowers: Record<string, Flower> = {
      f1: makeFlower({ id: "f1", room_id: "r1" }),
      f2: makeFlower({ id: "f2", room_id: "r1" }),
    };
    const statuses = {
      f1: computeFlowerStatus(flowers.f1!, null, BASE_NOW),
      f2: computeFlowerStatus(
        makeFlower({
          id: "f2",
          watering_history: [{ id: "e", timestamp: "2026-06-01T00:00:00.000Z" }],
        }),
        null,
        BASE_NOW,
      ),
    };

    expect(computeRoomStatus("r1", flowers, statuses)).toMatchObject({
      state: "overdue",
      total_flowers: 2,
      overdue_count: 1,
      ok_count: 1,
    });

    expect(computeRoomStatus("r_empty", flowers, statuses)).toMatchObject({
      state: "empty",
      total_flowers: 0,
    });

    const unknownFlowers: Record<string, Flower> = {
      u1: makeFlower({
        id: "u1",
        room_id: "r_unknown",
        zone_id: "z_unknown",
        watering_history: [],
      }),
      u2: makeFlower({ id: "u2", room_id: "r_mixed", zone_id: "z_mixed", watering_history: [] }),
      ok1: makeFlower({ id: "ok1", room_id: "r_mixed", zone_id: "z_mixed" }),
    };
    const unknownStatuses = {
      u1: computeFlowerStatus(unknownFlowers.u1!, null, BASE_NOW),
      u2: computeFlowerStatus(unknownFlowers.u2!, null, BASE_NOW),
      ok1: computeFlowerStatus(unknownFlowers.ok1!, null, BASE_NOW),
    };
    expect(computeRoomStatus("r_unknown", unknownFlowers, unknownStatuses)).toMatchObject({
      state: "unknown",
      total_flowers: 1,
      unknown_count: 1,
    });
    expect(computeZoneStatus("z_unknown", unknownFlowers, unknownStatuses)).toMatchObject({
      state: "unknown",
      total_flowers: 1,
      unknown_count: 1,
    });
    expect(computeRoomStatus("r_mixed", unknownFlowers, unknownStatuses).state).toBe("ok");
    expect(computeZoneStatus("z_mixed", unknownFlowers, unknownStatuses).state).toBe("ok");
  });

  it("checks point-in-polygon and room containment accurately", () => {
    const square: [number, number][] = [
      [0, 0],
      [4, 0],
      [4, 3],
      [0, 3],
    ];
    expect(pointInPolygon(2, 1.5, square)).toBe(true);
    expect(pointInPolygon(5, 1.5, square)).toBe(false);

    const seeded = createSeededMockData(BASE_NOW);
    const floor = seeded.floors[0]!;
    expect(findRoomForPoint(2.0, 2.0, floor)).toBe("room_living");
    expect(findRoomForPoint(6.5, 2.0, floor)).toBe("room_kitchen");
    expect(findRoomForPoint(2.0, 6.0, floor)).toBe("room_bedroom");
    expect(findRoomForPoint(7.0, 6.0, floor)).toBeNull();
    expect(findZoneForPoint(1.2, 1.3, floor)).toBe("zone_window_nook");
    expect(findZoneForPoint(6.5, 5.5, floor)).toBe("zone_balcony");
    expect(findZoneForPoint(3.9, 2.8, floor)).toBeNull();
    expect(roundMeters(1.23456)).toBe(1.235);
  });

  it("aggregates zone status and detects self-intersection and overlap", () => {
    const flowers: Record<string, Flower> = {
      f1: makeFlower({ id: "f1", zone_id: "z1" }),
      f2: makeFlower({ id: "f2", zone_id: "z1" }),
    };
    const statuses = {
      f1: computeFlowerStatus(flowers.f1!, null, BASE_NOW),
      f2: computeFlowerStatus(
        makeFlower({
          id: "f2",
          watering_history: [{ id: "e", timestamp: "2026-06-01T00:00:00.000Z" }],
        }),
        null,
        BASE_NOW,
      ),
    };
    expect(computeZoneStatus("z1", flowers, statuses)).toMatchObject({
      state: "overdue",
      total_flowers: 2,
      overdue_count: 1,
      ok_count: 1,
    });
    expect(computeZoneStatus("z_empty", flowers, statuses)).toMatchObject({
      state: "empty",
      total_flowers: 0,
    });

    const rectA = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 2 },
      { x: 0, y: 2 },
    ];
    const rectAdjacent = [
      { x: 2, y: 0 },
      { x: 4, y: 0 },
      { x: 4, y: 2 },
      { x: 2, y: 2 },
    ];
    const rectOverlap = [
      { x: 1, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 3 },
      { x: 1, y: 3 },
    ];
    const rectInside = [
      { x: 0.5, y: 0.5 },
      { x: 1.5, y: 0.5 },
      { x: 1.5, y: 1.5 },
      { x: 0.5, y: 1.5 },
    ];
    const bowtie = [
      { x: 0, y: 0 },
      { x: 2, y: 2 },
      { x: 2, y: 0 },
      { x: 0, y: 2 },
    ];

    expect(hasPolygonSelfIntersection(rectA)).toBe(false);
    expect(hasPolygonSelfIntersection(bowtie)).toBe(true);
    expect(polygonsOverlap(rectA, rectAdjacent)).toBe(false);
    expect(polygonsOverlap(rectA, rectOverlap)).toBe(true);
    expect(polygonsOverlap(rectA, rectInside)).toBe(true);
    expect(polygonsOverlap(rectA, rectA)).toBe(true);

    const seeded = createSeededMockData(BASE_NOW);
    const hiddenRooms = getRoomsContainingZones(seeded.floors[0]!);
    expect(hiddenRooms.has("room_living")).toBe(true);
    expect(hiddenRooms.has("room_kitchen")).toBe(false);
    expect(hiddenRooms.has("room_bedroom")).toBe(false);
  });
});

describe("MockApiClient", () => {
  it("seeds apartment floorplan and supports watering, unwatering, and floor CRUD", async () => {
    const client = new MockApiClient({ persist: false });
    const initial = await client.getState();

    expect(initial.data.schema_version).toBe(1);
    expect(initial.data.floors.length).toBe(2);
    expect(Object.keys(initial.data.floors[0]!.zones).length).toBe(2);
    expect(initial.data.flowers.flower_monstera?.zone_id).toBe("zone_window_nook");
    expect(initial.zone_statuses.zone_window_nook?.state).toBe("ok");
    expect(initial.zone_statuses.zone_balcony?.state).toBe("empty");
    const floor1Flowers = Object.values(initial.data.flowers).filter(
      (f) => f.floor_id === "floor_1",
    );
    expect(floor1Flowers.length).toBe(4);
    expect(Object.keys(initial.data.flowers).length).toBe(49);
    expect(initial.flower_statuses.flower_monstera?.state).toBe("ok");
    expect(initial.flower_statuses.flower_fiddle?.state).toBe("due_soon");
    expect(initial.flower_statuses.flower_basil?.reason).toBe("low_moisture");
    expect(initial.flower_statuses.flower_fern?.state).toBe("overdue");

    const watered = await client.waterFlower({ flower_id: "flower_fern" });
    expect(watered.flower_statuses.flower_fern?.state).toBe("ok");

    const undone = await client.unwaterFlower("flower_fern", watered.event.id);
    expect(undone.flower_statuses.flower_fern?.state).toBe("overdue");

    const withUpperFloor = await client.upsertFloor({ name: "Upper Floor" });
    expect(withUpperFloor.data.floors.length).toBe(3);
    const upperFloor = withUpperFloor.data.floors.find((f) => f.name === "Upper Floor")!;

    const afterDeleteUpper = await client.deleteFloor(upperFloor.id);
    expect(afterDeleteUpper.data.floors.length).toBe(2);

    const afterDeleteLarge = await client.deleteFloor("floor_large");
    expect(afterDeleteLarge.data.floors.length).toBe(1);

    await expect(client.deleteFloor("floor_1")).rejects.toThrow();
  });

  it("seeds climate sensors, reports room/zone climate, and handles unavailable states", async () => {
    const client = new MockApiClient({ persist: false });
    const initial = await client.getState();

    expect(initial.room_climate.room_living?.temperature).toEqual({
      entity_id: "sensor.living_room_temperature",
      value: 21.4,
      unit: "°C",
      available: true,
    });
    expect(initial.room_climate.room_living?.humidity).toEqual({
      entity_id: "sensor.living_room_humidity",
      value: 48,
      unit: "%",
      available: true,
    });
    expect(initial.zone_climate.zone_window_nook?.temperature).toEqual({
      entity_id: "sensor.window_nook_temperature",
      value: 23.2,
      unit: "°C",
      available: true,
    });

    const tempSensors = client.listClimateSensors("temperature");
    const humSensors = client.listClimateSensors("humidity");
    expect(tempSensors.length).toBeGreaterThanOrEqual(5);
    expect(humSensors.length).toBeGreaterThanOrEqual(5);
    expect(tempSensors.some((s) => s.entity_id === "sensor.hallway_temperature")).toBe(true);

    const floor = initial.data.floors[0]!;
    floor.rooms.room_living!.temperature_entity_id = "sensor.hallway_temperature";
    floor.rooms.room_living!.humidity_entity_id = "   ";
    const saved = await client.saveFloorplan({
      floor_id: floor.id,
      vertices: floor.vertices,
      walls: floor.walls,
      rooms: floor.rooms,
      zones: floor.zones,
    });
    expect(saved.data.floors[0]!.rooms.room_living!.humidity_entity_id).toBe(undefined);
    expect(saved.room_climate.room_living?.temperature).toEqual({
      entity_id: "sensor.hallway_temperature",
      value: null,
      unit: "°C",
      available: false,
    });
    expect(saved.room_climate.room_living?.humidity).toBeNull();
  });

  it("retains only the latest 10 watering events and latest 5 photos per flower", async () => {
    const client = new MockApiClient({ persist: false });
    const addedEventIds: string[] = [];

    for (let i = 1; i <= 12; i++) {
      const res = await client.waterFlower({
        flower_id: "flower_fern",
        note: `Water #${i}`,
      });
      addedEventIds.push(res.event.id);
    }

    const afterWatering = await client.getState();
    const history = afterWatering.data.flowers.flower_fern!.watering_history;
    expect(history).toHaveLength(10);
    expect(history.map((e) => e.id)).toEqual(addedEventIds.slice(-10));

    const prevFileReader = globalThis.FileReader;
    class FakeFileReader {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL(file: File) {
        this.result = `data:image/webp;base64,${file.name}`;
        this.onload?.();
      }
    }
    globalThis.FileReader = FakeFileReader as unknown as typeof FileReader;
    try {
      const uploadedIds: string[] = [];
      for (let i = 1; i <= 7; i++) {
        const photo = await client.uploadPhoto(
          "flower_fern",
          new File(["x"], `p${i}.webp`, { type: "image/webp" }),
        );
        uploadedIds.push(photo.id);
      }

      const afterPhotos = await client.getState();
      const photos = afterPhotos.data.flowers.flower_fern!.photos;
      expect(photos).toHaveLength(5);
      expect(photos.map((p) => p.id)).toEqual(uploadedIds.slice(-5));
      expect(await client.getPhotoUrl(uploadedIds[0]!)).toBe("");
      expect(await client.getPhotoUrl(uploadedIds[1]!)).toBe("");
      expect(await client.getPhotoUrl(uploadedIds[6]!)).toContain("p7.webp");
    } finally {
      globalThis.FileReader = prevFileReader;
    }
  });

  it("sorts opening binary_sensors with opening device_classes first and resolves opening_states", async () => {
    const client = new MockApiClient({ persist: false });
    const sensors = client.listOpeningSensors();
    expect(sensors.length).toBeGreaterThanOrEqual(5);

    const priorityClasses = new Set(["door", "window", "opening", "garage_door"]);
    const motionIdx = sensors.findIndex((s) => s.entity_id === "binary_sensor.hallway_motion");
    expect(motionIdx).toBeGreaterThan(0);
    for (let i = 0; i < motionIdx; i++) {
      expect(priorityClasses.has(sensors[i]!.device_class ?? "")).toBe(true);
    }

    const initial = await client.getState();
    const floor = initial.data.floors[0]!;
    const targetWall = Object.values(floor.walls).find((w) => (w.openings ?? []).length > 0)!;
    const windowOp = targetWall.openings!.find((o) => o.kind === "window")!;
    windowOp.contact_entity_id = "binary_sensor.kitchen_window"; // state: "on"

    const saved = await client.saveFloorplan({
      floor_id: floor.id,
      vertices: floor.vertices,
      walls: floor.walls,
      rooms: floor.rooms,
      zones: floor.zones,
    });
    expect(saved.opening_states[windowOp.id]).toEqual({
      is_open: true,
      source: "sensor",
      entity_id: "binary_sensor.kitchen_window",
      available: true,
    });

    // Clearing entity falls back to default (closed for window)
    windowOp.contact_entity_id = "   ";
    const cleared = await client.saveFloorplan({
      floor_id: floor.id,
      vertices: floor.vertices,
      walls: floor.walls,
      rooms: floor.rooms,
      zones: floor.zones,
    });
    expect(cleared.opening_states[windowOp.id]).toEqual({
      is_open: false,
      source: "default",
      entity_id: null,
      available: false,
    });
  });

  it("persists sunlight_estimate and automatically resets it when a plant moves", async () => {
    const client = new MockApiClient({ persist: false });
    const initial = await client.getState();
    const monstera = initial.data.flowers.flower_monstera!;

    const estimate = {
      spring_min: 180,
      summer_min: 240,
      autumn_min: 120,
      winter_min: 30,
      computed_at: "2026-06-21T12:00:00.000Z",
    };
    const saved = await client.upsertFlower({
      flower_id: monstera.id,
      floor_id: monstera.floor_id,
      name: monstera.name,
      x: monstera.x,
      y: monstera.y,
      z: monstera.z,
      diameter_m: monstera.diameter_m,
      sunlight_estimate: estimate,
    });
    expect(saved.flower.sunlight_estimate).toEqual(estimate);

    // Rename without moving -> kept
    const renamed = await client.upsertFlower({
      flower_id: monstera.id,
      floor_id: monstera.floor_id,
      name: "Big Monstera",
      x: monstera.x,
      y: monstera.y,
      z: monstera.z,
      diameter_m: monstera.diameter_m,
    });
    expect(renamed.flower.sunlight_estimate).toEqual(estimate);

    // Move plant -> cleared automatically
    const moved = await client.upsertFlower({
      flower_id: monstera.id,
      floor_id: monstera.floor_id,
      name: "Big Monstera",
      x: monstera.x + 1.0,
      y: monstera.y,
      z: monstera.z,
      diameter_m: monstera.diameter_m,
    });
    expect(moved.flower.sunlight_estimate).toBeUndefined();
  });

  it("handles snooze status parity, moisture suppression, clear on water, and batch watering", async () => {
    const snoozedFlower = makeFlower({
      moisture_entity_id: "sensor.soil",
      moisture_low_threshold: 25,
      watering_history: [{ id: "evt_old", timestamp: "2026-06-01T12:00:00.000Z" }],
      snoozed_until: "2026-06-17T12:00:00.000Z", // +48h from BASE_NOW
    });
    const snoozedStatus = computeFlowerStatus(snoozedFlower, 10, BASE_NOW);
    expect(snoozedStatus).toMatchObject({
      state: "ok",
      reason: "snoozed",
      is_snoozed: true,
      snoozed_until: "2026-06-17T12:00:00.000Z",
      next_water_at: "2026-06-17T12:00:00.000Z",
      hours_until_water: 48,
      moisture_value: 10,
    });

    const expiredStatus = computeFlowerStatus(
      makeFlower({
        moisture_entity_id: "sensor.soil",
        moisture_low_threshold: 25,
        snoozed_until: "2026-06-15T11:59:59.000Z",
      }),
      10,
      BASE_NOW,
    );
    expect(expiredStatus).toMatchObject({
      state: "overdue",
      reason: "low_moisture",
      is_snoozed: false,
      snoozed_until: null,
    });

    const client = new MockApiClient({ persist: false });
    const sn = await client.snoozeFlower({
      flower_id: "flower_fern",
      days: 2,
    });
    expect(sn.flower_statuses.flower_fern?.state).toBe("ok");
    expect(sn.flower_statuses.flower_fern?.is_snoozed).toBe(true);
    expect(sn.flower_statuses.flower_fern?.reason).toBe("snoozed");

    const cleared = await client.snoozeFlower({
      flower_id: "flower_fern",
      clear: true,
    });
    expect(cleared.flower_statuses.flower_fern?.is_snoozed).toBe(false);
    expect(cleared.flower_statuses.flower_fern?.state).toBe("overdue");

    // Batch watering clears snooze and supports atomic undo
    await client.snoozeFlower({ flower_id: "flower_fern", days: 3 });
    const batched = await client.waterFlowersBatch({
      flower_ids: ["flower_fern", "flower_fiddle", "flower_fern"],
    });
    expect(batched.watered).toHaveLength(2);
    expect(batched.flower_statuses.flower_fern?.is_snoozed).toBe(false);
    expect(batched.flower_statuses.flower_fern?.reason).toBe("schedule");
    expect(batched.flower_statuses.flower_fiddle?.state).toBe("ok");

    const undone = await client.unwaterFlowersBatch(batched.watered);
    expect(undone.removed_count).toBe(2);
    expect(undone.flower_statuses.flower_fern?.state).toBe("overdue");
    expect(undone.flower_statuses.flower_fiddle?.state).toBe("due_soon");
  });

  it("supports milestone photo pinning, label sanitization, cap enforcement, and rolling eviction exemption", async () => {
    const client = new MockApiClient({ persist: false });
    const prevFileReader = globalThis.FileReader;
    class FakeFileReader {
      result: string | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL(file: File) {
        this.result = `data:image/webp;base64,${file.name}`;
        this.onload?.();
      }
    }
    globalThis.FileReader = FakeFileReader as unknown as typeof FileReader;
    try {
      const upload = (name: string) =>
        client.uploadPhoto("flower_fern", new File(["x"], name, { type: "image/webp" }));

      const first = await upload("m1.webp");
      const pinned = await client.updatePhoto({
        photo_id: first.id,
        is_milestone: true,
        milestone_label: "  New leaf  ",
      });
      expect(pinned.photo.is_milestone).toBe(true);
      expect(pinned.photo.milestone_label).toBe("New leaf");

      // Upload 7 unpinned photos -> pinned milestone is preserved, oldest 2 unpinned evicted
      const unpinnedIds: string[] = [];
      for (let i = 1; i <= 7; i++) {
        unpinnedIds.push((await upload(`u${i}.webp`)).id);
      }

      let photos = (await client.getState()).data.flowers.flower_fern!.photos;
      expect(photos.map((p) => p.id)).toEqual([first.id, ...unpinnedIds.slice(-5)]);
      expect(await client.getPhotoUrl(first.id)).toContain("m1.webp");
      expect(await client.getPhotoUrl(unpinnedIds[0]!)).toBe("");

      // Reject label > 60 chars
      await expect(
        client.updatePhoto({
          photo_id: first.id,
          milestone_label: "x".repeat(61),
        }),
      ).rejects.toThrow();

      // Pin 11 more milestones (total 12) by uploading & pinning one by one
      const extraPinnedIds: string[] = [];
      for (let i = 2; i <= 12; i++) {
        const p = await upload(`m${i}.webp`);
        await client.updatePhoto({ photo_id: p.id, is_milestone: true });
        extraPinnedIds.push(p.id);
      }
      const thirteenth = await upload("m13.webp");
      await expect(
        client.updatePhoto({ photo_id: thirteenth.id, is_milestone: true }),
      ).rejects.toThrow();

      // Unpinning does NOT immediately delete photos even if unpinned count exceeds 5
      const countBeforeUnpin = (await client.getState()).data.flowers.flower_fern!.photos.length;
      for (const id of extraPinnedIds.slice(0, 6)) {
        const res = await client.updatePhoto({
          photo_id: id,
          is_milestone: false,
        });
        expect(res.photo.is_milestone).toBe(false);
        expect(res.photo.milestone_label).toBeUndefined();
      }
      photos = (await client.getState()).data.flowers.flower_fern!.photos;
      expect(photos).toHaveLength(countBeforeUnpin);
    } finally {
      globalThis.FileReader = prevFileReader;
    }
  });

  it("persists unique nfc_tag_id on flowers and supports simulated tag scans", async () => {
    const client = new MockApiClient({ persist: false });
    const initial = await client.getState();
    const monstera = initial.data.flowers.flower_monstera!;
    const fern = initial.data.flowers.flower_fern!;

    expect(initial.last_scanned_tag).toBeNull();

    // Bind trimmed tag ID to Monstera
    const updated = await client.upsertFlower({
      flower_id: monstera.id,
      floor_id: monstera.floor_id,
      name: monstera.name,
      x: monstera.x,
      y: monstera.y,
      diameter_m: monstera.diameter_m,
      nfc_tag_id: "  tag-monstera-01  ",
    });
    expect(updated.flower.nfc_tag_id).toBe("tag-monstera-01");

    // Duplicate tag on another flower throws
    await expect(
      client.upsertFlower({
        flower_id: fern.id,
        floor_id: fern.floor_id,
        name: fern.name,
        x: fern.x,
        y: fern.y,
        diameter_m: fern.diameter_m,
        nfc_tag_id: "tag-monstera-01",
      }),
    ).rejects.toThrow();

    // Simulate a live scan capture
    const scanned = client.simulateTagScan("  tag-fern-02  ");
    expect(scanned.last_scanned_tag?.tag_id).toBe("tag-fern-02");
    expect(scanned.last_scanned_tag?.scanned_at).toBeTruthy();

    // Clear binding with empty string
    const cleared = await client.upsertFlower({
      flower_id: monstera.id,
      floor_id: monstera.floor_id,
      name: monstera.name,
      x: monstera.x,
      y: monstera.y,
      diameter_m: monstera.diameter_m,
      nfc_tag_id: "   ",
    });
    expect(cleared.flower.nfc_tag_id).toBeUndefined();
  });

  it("matches backend adaptive seasonal watering across hemispheres, climate, and clamping", async () => {
    const summerNow = new Date("2026-07-15T12:00:00.000Z");
    const winterNow = new Date("2026-12-21T12:00:00.000Z");

    expect(getMeteorologicalSeason(summerNow, 52.5)).toBe("summer");
    expect(getMeteorologicalSeason(winterNow, 52.5)).toBe("winter");
    expect(getMeteorologicalSeason(winterNow, -33.8)).toBe("summer");
    expect(getMeteorologicalSeason(summerNow, -33.8)).toBe("winter");
    expect(getMeteorologicalSeason(summerNow, null)).toBe("summer");

    const baseFlower = makeFlower({
      watering_interval_days: 10,
      adaptive_watering_enabled: false,
      watering_history: [{ id: "w1", timestamp: "2026-07-10T12:00:00.000Z" }],
    });
    const offStatus = computeFlowerStatus(baseFlower, null, summerNow, { latitude: 52.5 });
    expect(offStatus.effective_interval_days).toBe(10);
    expect(offStatus.adaptive_factor).toBeNull();
    expect(offStatus.adaptive_season).toBeNull();
    expect(offStatus.adaptive_climate_applied).toBe(false);

    const onFlower = makeFlower({
      watering_interval_days: 10,
      adaptive_watering_enabled: true,
      watering_history: [{ id: "w1", timestamp: "2026-07-10T12:00:00.000Z" }],
    });
    const onStatus = computeFlowerStatus(onFlower, null, summerNow, { latitude: 52.5 });
    expect(onStatus.effective_interval_days).toBe(8);
    expect(onStatus.adaptive_factor).toBe(0.8);
    expect(onStatus.adaptive_season).toBe("summer");
    expect(onStatus.adaptive_climate_applied).toBe(false);
    expect(onStatus.next_water_at).toBe("2026-07-18T12:00:00.000Z");

    // Matches Python test vector: 28°C + 25% RH in Summer -> factor 0.644, 6.44 days
    const climateStatus = computeFlowerStatus(onFlower, null, summerNow, {
      latitude: 52.5,
      temperatureC: 28,
      humidityPct: 25,
    });
    expect(climateStatus.adaptive_factor).toBe(0.644);
    expect(climateStatus.effective_interval_days).toBe(6.44);
    expect(climateStatus.adaptive_climate_applied).toBe(true);

    // Clamping: min 1.0 day & factor >= 0.5
    const clamped = computeAdaptiveInterval(1, summerNow, {
      latitude: 52.5,
      temperatureC: 40,
      humidityPct: 5,
    });
    expect(clamped.adaptiveFactor).toBeGreaterThanOrEqual(0.5);
    expect(clamped.effectiveIntervalDays).toBe(1);

    // Zone climate preferred over room climate, Fahrenheit converted to °C
    const resolved = resolveFlowerClimateMetrics(
      { room_id: "r1", zone_id: "z1" },
      {
        r1: {
          temperature: { entity_id: "s.rt", value: 20, unit: "°C", available: true },
          humidity: { entity_id: "s.rh", value: 60, unit: "%", available: true },
        },
      },
      {
        z1: {
          temperature: { entity_id: "s.zt", value: 77, unit: "°F", available: true },
          humidity: { entity_id: "s.zh", value: null, unit: "%", available: false },
        },
      },
    );
    expect(resolved.temperatureC).toBe(25);
    expect(resolved.humidityPct).toBe(60);

    // MockApiClient persists adaptive_watering_enabled and computes adaptive status
    const client = new MockApiClient({ persist: false });
    const state = await client.getState();
    const monstera = state.data.flowers.flower_monstera!;
    expect(monstera.adaptive_watering_enabled ?? false).toBe(false);

    const enabled = await client.upsertFlower({
      flower_id: monstera.id,
      floor_id: monstera.floor_id,
      name: monstera.name,
      x: monstera.x,
      y: monstera.y,
      diameter_m: monstera.diameter_m,
      adaptive_watering_enabled: true,
    });
    expect(enabled.flower.adaptive_watering_enabled).toBe(true);
    expect(enabled.flower_statuses[monstera.id]?.adaptive_season).toBeTruthy();
    expect(enabled.flower_statuses[monstera.id]?.adaptive_climate_applied).toBe(true);
  });

  it("persists auto_water_detection_enabled and watering event sources in MockApiClient", async () => {
    const client = new MockApiClient({ persist: false });
    const initial = await client.getState();

    // Seeded Monstera has auto-water detection enabled and a seeded 'auto' event for today
    const monstera = initial.data.flowers.flower_monstera!;
    expect(monstera.auto_water_detection_enabled).toBe(true);
    const autoEvent = monstera.watering_history.find((ev) => ev.source === "auto");
    expect(autoEvent).toBeDefined();
    expect(new Date(autoEvent!.timestamp).toDateString()).toBe(new Date().toDateString());

    // Newly created flower defaults auto_water_detection_enabled to false
    const created = await client.upsertFlower({
      floor_id: "floor_1",
      name: "Pothos",
      x: 2.0,
      y: 2.0,
      diameter_m: 0.3,
      watering_interval_days: 7,
      moisture_entity_id: "sensor.living_room_monstera_moisture",
    });
    expect(created.flower.auto_water_detection_enabled).toBe(false);

    // Toggling auto_water_detection_enabled persists via upsertFlower
    const toggled = await client.upsertFlower({
      flower_id: created.flower.id,
      floor_id: "floor_1",
      name: "Pothos",
      x: 2.0,
      y: 2.0,
      diameter_m: 0.3,
      watering_interval_days: 7,
      moisture_entity_id: "sensor.living_room_monstera_moisture",
      auto_water_detection_enabled: true,
    });
    expect(toggled.flower.auto_water_detection_enabled).toBe(true);

    // Manual watering tags source: "manual"
    const manual = await client.waterFlower({ flower_id: created.flower.id, note: "Manual" });
    expect(manual.event.source).toBe("manual");

    // Snoozing then simulating auto-water tags source: "auto" and clears snoozed_until
    await client.snoozeFlower({ flower_id: created.flower.id, days: 2 });
    const simulated = client.simulateAutoWater(created.flower.id);
    expect(simulated.event.source).toBe("auto");
    expect(simulated.data.flowers[created.flower.id]?.snoozed_until).toBeUndefined();

    // Unwatering cleanly removes the auto-detected event
    const afterUndo = await client.unwaterFlower(created.flower.id, simulated.event.id);
    const remainingIds = afterUndo.data.flowers[created.flower.id]!.watering_history.map(
      (ev) => ev.id,
    );
    expect(remainingIds).not.toContain(simulated.event.id);
  });
});
