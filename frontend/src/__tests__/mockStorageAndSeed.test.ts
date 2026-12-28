import { afterEach, describe, expect, it, vi } from "vitest";
import { createSeededMockData } from "../api/mock/seedData";
import { saveMockToStorage } from "../api/mock/storage";

describe("mock seedData and storage invariants", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("persists photos before flower data so a photo quota error does not leave dangling references", () => {
    const calls: string[] = [];
    const storageStub = {
      setItem: vi.fn((key: string) => {
        calls.push(key);
        if (key === "ha_flower_management_mock_photos_v1") {
          throw new Error("QuotaExceededError");
        }
      }),
    };
    vi.stubGlobal("localStorage", storageStub);

    const data = createSeededMockData();
    saveMockToStorage(true, data, { photo_1: "data:image/svg+xml,..." });

    expect(calls).toEqual(["ha_flower_management_mock_photos_v1"]);
  });

  it("never stamps Monstera's seeded earlier-today watering in the future right after local midnight", () => {
    vi.useFakeTimers();
    const justAfterMidnight = new Date(2026, 5, 15, 0, 0, 30, 0);
    vi.setSystemTime(justAfterMidnight);

    const data = createSeededMockData();
    const monstera = data.flowers.flower_monstera;
    expect(monstera).toBeDefined();
    const autoEvent = monstera?.watering_history.find(
      (evt) => evt.id === "evt_monstera_auto_today",
    );

    expect(autoEvent).toBeDefined();
    if (!autoEvent) return;
    expect(new Date(autoEvent.timestamp).getTime()).toBeLessThanOrEqual(
      justAfterMidnight.getTime(),
    );
  });

  it("ensures Monstera's seeded photos do not predate the plant's created_at timestamp", () => {
    const data = createSeededMockData();
    const monstera = data.flowers.flower_monstera;
    expect(monstera).toBeDefined();
    if (!monstera) return;
    const createdAtMs = new Date(monstera.created_at).getTime();

    for (const photo of monstera.photos) {
      expect(new Date(photo.timestamp).getTime()).toBeGreaterThanOrEqual(createdAtMs);
    }
  });
});
