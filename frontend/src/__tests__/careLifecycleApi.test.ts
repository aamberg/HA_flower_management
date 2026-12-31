import { describe, expect, it, vi } from "vitest";
import { HaApiClient } from "../api/HaApiClient";
import { MockApiClient } from "../api/MockApiClient";
import { computeCareTaskStatus, computeFlowerStatus } from "../api/status";
import type { Flower, HomeAssistant } from "../api/types";

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower_test",
    data_version: 1,
    floor_id: "floor_1",
    room_id: "room_living",
    zone_id: null,
    name: "Monstera",
    x: 1,
    y: 1,
    z: 0,
    diameter_m: 0.4,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("Care lifecycle status engine parity", () => {
  it("computes fertilize/rotate states, hemisphere winter dormancy, and keeps water state isolated", () => {
    const janNow = new Date("2026-01-15T12:00:00.000Z");
    const julNow = new Date("2026-07-15T12:00:00.000Z");

    const flower = makeFlower({
      watering_history: [{ id: "w1", timestamp: "2026-01-13T12:00:00.000Z" }],
      fertilize_interval_days: 14,
      fertilize_winter_pause: true,
      rotate_interval_days: 7,
      care_history: [
        { id: "c1", type: "fertilize", timestamp: "2025-12-26T12:00:00.000Z" },
        { id: "c2", type: "rotate", timestamp: "2026-01-07T12:00:00.000Z" },
      ],
      pest_quarantine: { active: true, note: "Spider mites" },
    });

    const northJan = computeFlowerStatus(flower, null, janNow, { latitude: 52.52 });
    expect(northJan.state).toBe("ok");
    expect(northJan.fertilize_status?.state).toBe("paused_winter");
    expect(northJan.fertilize_status?.next_at).toBeNull();
    expect(northJan.rotate_status?.state).toBe("overdue");
    expect(northJan.is_quarantined).toBe(true);
    expect(northJan.quarantine_note).toBe("Spider mites");

    const southJan = computeFlowerStatus(flower, null, janNow, { latitude: -33.86 });
    expect(southJan.fertilize_status?.state).toBe("overdue");

    const southJul = computeCareTaskStatus(
      14,
      [{ id: "c1", type: "fertilize", timestamp: "2026-07-01T12:00:00.000Z" }],
      "fertilize",
      julNow,
      { dueSoonHours: 24, pauseInWinter: true, latitude: -33.86 },
    );
    expect(southJul.state).toBe("paused_winter");

    const northJulDueSoon = computeCareTaskStatus(
      14,
      [{ id: "c1", type: "fertilize", timestamp: "2026-07-02T00:00:00.000Z" }],
      "fertilize",
      julNow,
      { dueSoonHours: 24, pauseInWinter: true, latitude: 52.52 },
    );
    expect(northJulDueSoon.state).toBe("due_soon");
    expect(northJulDueSoon.hours_until).toBe(12);
  });
});

describe("MockApiClient & HaApiClient care lifecycle API", () => {
  it("supports upsertFlower care fields, logCareEvent with cap-20 eviction, and deleteCareEvent", async () => {
    const client = new MockApiClient({ persist: false });
    const created = await client.upsertFlower({
      floor_id: "floor_1",
      name: "Pothos",
      x: 2.0,
      y: 2.0,
      diameter_m: 0.35,
      fertilize_interval_days: 14,
      fertilize_winter_pause: false,
      rotate_interval_days: 7,
      pest_quarantine: { active: true, note: "Fungus gnats" },
    });
    const fid = created.flower.id;
    expect(created.flower.fertilize_interval_days).toBe(14);
    expect(created.flower.fertilize_winter_pause).toBe(false);
    expect(created.flower.rotate_interval_days).toBe(7);
    expect(created.flower.pest_quarantine?.active).toBe(true);
    expect(created.flower.pest_quarantine?.flagged_at).toBeTruthy();
    expect(created.flower_statuses[fid]?.is_quarantined).toBe(true);

    // Log 22 events -> capped at 20 (latest event is 2 days ago, within 14d interval)
    let lastEventId = "";
    const baseMs = Date.now() - 23 * 86_400_000;
    for (let i = 0; i < 22; i++) {
      const res = await client.logCareEvent({
        flower_id: fid,
        care_type: i === 21 ? "fertilize" : "prune",
        timestamp: new Date(baseMs + i * 86_400_000).toISOString(),
        note: `Step ${i}`,
      });
      lastEventId = res.event.id;
    }
    // Backdated event older than all 20 retained entries is evicted and order stays chronological
    await client.logCareEvent({
      flower_id: fid,
      care_type: "repot",
      timestamp: new Date(baseMs - 10 * 86_400_000).toISOString(),
      note: "Too old",
    });
    const afterLog = await client.getState();
    const history = afterLog.data.flowers[fid]?.care_history ?? [];
    expect(history).toHaveLength(20);
    expect(history.every((ev) => ev.note !== "Too old")).toBe(true);
    const tsList = history.map((ev) => ev.timestamp);
    expect(tsList).toEqual([...tsList].sort());
    expect(afterLog.flower_statuses[fid]?.fertilize_status?.state).toBe("ok");

    // Delete the fertilize event
    const afterDel = await client.deleteCareEvent(fid, lastEventId);
    expect(afterDel.data.flowers[fid]?.care_history).toHaveLength(19);
    expect(afterDel.flower_statuses[fid]?.fertilize_status?.state).toBe("unconfigured");

    // Clear quarantine
    const cleared = await client.upsertFlower({
      flower_id: fid,
      floor_id: "floor_1",
      name: "Pothos",
      x: 2.0,
      y: 2.0,
      diameter_m: 0.35,
      pest_quarantine: null,
    });
    expect(cleared.flower.pest_quarantine).toBeUndefined();
    expect(cleared.flower_statuses[fid]?.is_quarantined).toBe(false);
  });

  it("sends expected WS payloads from HaApiClient for care lifecycle methods", async () => {
    const callWS = vi.fn().mockResolvedValue({ data: { floors: [], flowers: {} } });
    const hass: HomeAssistant = { callWS };
    const client = new HaApiClient(hass);

    await client.logCareEvent({
      flower_id: "flower_1",
      care_type: "repot",
      note: "Fresh aroid mix",
    });
    expect(callWS).toHaveBeenCalledWith({
      type: "flower_management/flower/log_care",
      flower_id: "flower_1",
      care_type: "repot",
      note: "Fresh aroid mix",
    });

    await client.deleteCareEvent("flower_1", "care_abc");
    expect(callWS).toHaveBeenCalledWith({
      type: "flower_management/flower/delete_care_event",
      flower_id: "flower_1",
      event_id: "care_abc",
    });
  });
});
