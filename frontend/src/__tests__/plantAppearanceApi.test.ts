import { describe, expect, it, vi } from "vitest";
import { HaApiClient } from "../api/HaApiClient";
import { MockApiClient } from "../api/MockApiClient";
import { resolveFlowerAppearance } from "../api/mock/storage";
import { type Flower, type HomeAssistant, PLANT_ARCHETYPES, POT_STYLES } from "../api/types";
import { flowerToUpsertInput } from "../state/editorHistory";

describe("Plant appearance schema, API, and AskAI parity", () => {
  it("MockApiClient persists, preserves, clears, and validates appearance fields", async () => {
    const client = new MockApiClient({ persist: false });
    const initial = await client.getState();
    const floorId = initial.data.floors[0]!.id;

    const created = await client.upsertFlower({
      floor_id: floorId,
      name: "Styled Monstera",
      species: "Monstera deliciosa",
      x: 1.2,
      y: 1.4,
      diameter_m: 0.4,
      plant_archetype: "broadleaf",
      pot_style: "ribbed",
      pot_color: "#aBc",
    });
    expect(created.flower.plant_archetype).toBe("broadleaf");
    expect(created.flower.pot_style).toBe("ribbed");
    expect(created.flower.pot_color).toBe("#aabbcc");

    // Partial update omits appearance fields -> existing values preserved
    const updated = await client.upsertFlower({
      flower_id: created.flower.id,
      floor_id: floorId,
      name: "Styled Monstera 2",
      x: 1.2,
      y: 1.4,
      diameter_m: 0.4,
    });
    expect(updated.flower.plant_archetype).toBe("broadleaf");
    expect(updated.flower.pot_style).toBe("ribbed");
    expect(updated.flower.pot_color).toBe("#aabbcc");

    // Clearing via null / empty string removes keys
    const cleared = await client.upsertFlower({
      flower_id: created.flower.id,
      floor_id: floorId,
      name: "Styled Monstera 2",
      x: 1.2,
      y: 1.4,
      diameter_m: 0.4,
      plant_archetype: null,
      pot_style: null,
      pot_color: "",
    });
    expect(cleared.flower.plant_archetype).toBeUndefined();
    expect(cleared.flower.pot_style).toBeUndefined();
    expect(cleared.flower.pot_color).toBeUndefined();

    expect(() =>
      resolveFlowerAppearance({
        plant_archetype: "invalid_shape" as never,
      }),
    ).toThrow(/Invalid plant_archetype/);
    expect(() =>
      resolveFlowerAppearance({
        pot_style: "invalid_pot" as never,
      }),
    ).toThrow(/Invalid pot_style/);
    expect(() =>
      resolveFlowerAppearance({
        pot_color: "green",
      }),
    ).toThrow(/pot_color/);
  });

  it("MockApiClient.askAi returns suggested_archetype and auto-applies only when unset", async () => {
    const client = new MockApiClient({ persist: false, aiDelayMs: 0 });
    const initial = await client.getState();
    const floorId = initial.data.floors[0]!.id;

    const { flower: autoFlower } = await client.upsertFlower({
      floor_id: floorId,
      name: "Golden Pothos",
      species: "Epipremnum aureum",
      x: 1.0,
      y: 1.0,
      diameter_m: 0.3,
    });
    const { flower: manualFlower } = await client.upsertFlower({
      floor_id: floorId,
      name: "Kitchen Basil",
      species: "Ocimum basilicum",
      x: 2.0,
      y: 1.0,
      diameter_m: 0.25,
      plant_archetype: "orchid",
    });

    // apply_care_info: false returns suggestion without mutating flower
    const dryRes = await client.askAi({
      flower_id: autoFlower.id,
      language: "en",
      apply_care_info: false,
    });
    expect(dryRes.suggested_archetype).toBe("trailing");
    const afterDry = await client.getState();
    expect(afterDry.data.flowers[autoFlower.id]?.plant_archetype).toBeUndefined();

    // apply_care_info: true auto-applies when unset
    const autoRes = await client.askAi({
      flower_id: autoFlower.id,
      language: "de",
      apply_care_info: true,
    });
    expect(autoRes.suggested_archetype).toBe("trailing");
    const afterAuto = await client.getState();
    expect(afterAuto.data.flowers[autoFlower.id]?.plant_archetype).toBe("trailing");

    // Manual archetype is preserved while suggested_archetype is returned
    const manualRes = await client.askAi({
      flower_id: manualFlower.id,
      language: "en",
      apply_care_info: true,
    });
    expect(manualRes.suggested_archetype).toBe("bushy_herb");
    const afterManual = await client.getState();
    expect(afterManual.data.flowers[manualFlower.id]?.plant_archetype).toBe("orchid");
  });

  it("HaApiClient.upsertFlower forwards appearance fields including explicit nulls", async () => {
    const callWS = vi.fn().mockResolvedValue({ flower: {}, data: { floors: [] } });
    const hass = { callWS } as unknown as HomeAssistant;
    const client = new HaApiClient(hass);

    await client.upsertFlower({
      flower_id: "f1",
      floor_id: "floor_1",
      name: "Orchid",
      x: 1,
      y: 2,
      diameter_m: 0.3,
      plant_archetype: "orchid",
      pot_style: "cylinder",
      pot_color: "#e6dfd5",
    });
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "flower_management/flower/upsert",
        plant_archetype: "orchid",
        pot_style: "cylinder",
        pot_color: "#e6dfd5",
      }),
    );

    callWS.mockClear();
    await client.upsertFlower({
      flower_id: "f1",
      floor_id: "floor_1",
      name: "Orchid",
      x: 1,
      y: 2,
      diameter_m: 0.3,
      plant_archetype: null,
      pot_style: null,
      pot_color: null,
    });
    expect(callWS).toHaveBeenCalledWith(
      expect.objectContaining({
        plant_archetype: null,
        pot_style: null,
        pot_color: null,
      }),
    );
  });

  it("flowerToUpsertInput preserves appearance fields for undo/redo snapshots", () => {
    expect(PLANT_ARCHETYPES).toHaveLength(7);
    expect(POT_STYLES).toHaveLength(4);

    const flower: Flower = {
      id: "f_hist",
      data_version: 1,
      floor_id: "floor_1",
      room_id: null,
      zone_id: null,
      name: "Aloe",
      x: 1,
      y: 2,
      z: 0,
      diameter_m: 0.3,
      plant_archetype: "succulent",
      pot_style: "raised_stand",
      pot_color: "#8ea18f",
      watering_interval_days: 14,
      due_soon_hours: 24,
      moisture_entity_id: null,
      moisture_low_threshold: null,
      watering_history: [],
      photos: [],
      care_info: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };

    const snapshot = flowerToUpsertInput(flower);
    expect(snapshot.plant_archetype).toBe("succulent");
    expect(snapshot.pot_style).toBe("raised_stand");
    expect(snapshot.pot_color).toBe("#8ea18f");
  });
});
