import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HaApiClient } from "../api/HaApiClient";
import { MockApiClient } from "../api/MockApiClient";
import { FLOWER_DATA_VERSION, type HomeAssistant, type PlantCareInfo } from "../api/types";

function makeTinyPngFile(name = "leaf.png"): File {
  // Valid minimal 1x1 PNG bytes
  const bytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
    0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41, 0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
    0x00, 0x00, 0x03, 0x00, 0x01, 0x00, 0x05, 0xfe, 0xd4, 0xef, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45,
    0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
  return new File([bytes], name, { type: "image/png" });
}

const SAMPLE_CARE: PlantCareInfo = {
  summary: "Bright indirect light; keep lightly moist.",
  light_needs: "Bright indirect light",
  light_level: "bright_indirect",
  temp_min_c: 18,
  temp_max_c: 26,
  humidity_min_pct: 45,
  humidity_max_pct: 70,
  watering_notes: "Water when top 2 cm are dry.",
  soil_needs: "Well-draining mix.",
  suggested_watering_interval_days: 7,
  language: "en",
  updated_at: "2026-12-30T10:00:00Z",
  source: "ai",
};

describe("AI hints, analyzed_photo_id, and applyAiResult API", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "FileReader",
      class MockFileReader {
        result: string | null = null;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        readAsDataURL(file: File): void {
          this.result = `data:${file.type || "image/png"};base64,AA==`;
          this.onload?.();
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("MockApiClient.askAi reflects hints, returns analyzed_photo_id, and respects apply_care_info=false", async () => {
    const client = new MockApiClient({ persist: false, aiDelayMs: 0 });
    const initial = await client.getState();
    const floorId = initial.data.floors[0]!.id;

    const { flower: noPhoto } = await client.upsertFlower({
      floor_id: floorId,
      name: "Mystery Plant",
      species: "Original species",
      x: 1,
      y: 1,
      diameter_m: 0.3,
    });

    const dryNoPhoto = await client.askAi({
      flower_id: noPhoto.id,
      language: "en",
      apply_care_info: false,
      hint_name: "  Kitchen Basil  ",
      hint_species: "  Ocimum basilicum  ",
    });
    expect(dryNoPhoto.analyzed_photo_id).toBeUndefined();
    expect(dryNoPhoto.photo_health_assessment).toBeUndefined();
    expect(dryNoPhoto.suggested_name).toBe("Kitchen Basil");
    expect(dryNoPhoto.identified_species).toBe("Ocimum basilicum");
    expect(dryNoPhoto.suggested_archetype).toBe("bushy_herb");

    // Flower was never mutated
    const afterDry = (await client.getState()).data.flowers[noPhoto.id]!;
    expect(afterDry.name).toBe("Mystery Plant");
    expect(afterDry.species).toBe("Original species");
    expect(afterDry.care_info).toBeNull();

    // Uploading a photo yields analyzed_photo_id matching the photo
    const photo = await client.uploadPhoto(noPhoto.id, makeTinyPngFile());
    const withPhotoRes = await client.askAi({
      flower_id: noPhoto.id,
      language: "de",
      apply_care_info: false,
    });
    expect(withPhotoRes.analyzed_photo_id).toBe(photo.id);
    expect(withPhotoRes.photo_health_assessment).toBeTruthy();
  });

  it("MockApiClient.askAi waits for simulated latency and targets original analyzed_photo_id on concurrent upload", async () => {
    vi.useFakeTimers();
    try {
      const client = new MockApiClient({ persist: false, aiDelayMs: 30 });
      const floorId = (await client.getState()).data.floors[0]!.id;
      const { flower } = await client.upsertFlower({
        floor_id: floorId,
        name: "Monstera",
        x: 1,
        y: 1,
        diameter_m: 0.4,
      });
      const oldPhoto = await client.uploadPhoto(flower.id, makeTinyPngFile("old.png"));

      let resolved = false;
      const askPromise = client
        .askAi({
          flower_id: flower.id,
          language: "en",
          apply_care_info: true,
        })
        .then((res) => {
          resolved = true;
          return res;
        });
      // Simulate a newer photo uploaded while AI call is in flight
      const newPhoto = await client.uploadPhoto(flower.id, makeTinyPngFile("new.png"));
      await vi.advanceTimersByTimeAsync(29);
      expect(resolved).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const result = await askPromise;
      expect(resolved).toBe(true);
      expect(result.analyzed_photo_id).toBe(oldPhoto.id);

      const updated = (await client.getState()).data.flowers[flower.id]!;
      const oldEntry = updated.photos.find((p) => p.id === oldPhoto.id)!;
      const newEntry = updated.photos.find((p) => p.id === newPhoto.id)!;
      expect(oldEntry.ai_health_note).toBe(result.photo_health_assessment);
      expect(newEntry.ai_health_note).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it("MockApiClient.applyAiResult targets analyzed_photo_id strictly and applies only explicit fields", async () => {
    const client = new MockApiClient({ persist: false, aiDelayMs: 0 });
    const floorId = (await client.getState()).data.floors[0]!.id;
    const { flower } = await client.upsertFlower({
      floor_id: floorId,
      name: "Original Name",
      species: "Original Species",
      x: 1,
      y: 1,
      diameter_m: 0.35,
      watering_interval_days: 10,
      plant_archetype: "broadleaf",
    });
    const oldPhoto = await client.uploadPhoto(flower.id, makeTinyPngFile("old.png"));
    const newPhoto = await client.uploadPhoto(flower.id, makeTinyPngFile("new.png"));

    // Care info + targeted photo note only; optional plant fields untouched
    const { flower: saved1 } = await client.applyAiResult({
      flower_id: flower.id,
      care_info: SAMPLE_CARE,
      ai_health_note: "Note for old photo only.",
      analyzed_photo_id: oldPhoto.id,
    });
    expect(saved1.name).toBe("Original Name");
    expect(saved1.species).toBe("Original Species");
    expect(saved1.watering_interval_days).toBe(10);
    expect(saved1.plant_archetype).toBe("broadleaf");
    expect(saved1.care_info?.summary).toBe(SAMPLE_CARE.summary);
    expect(saved1.photos.find((p) => p.id === oldPhoto.id)?.ai_health_note).toBe(
      "Note for old photo only.",
    );
    expect(saved1.photos.find((p) => p.id === newPhoto.id)?.ai_health_note).toBeUndefined();

    // Deleted or omitted analyzed_photo_id never falls back to latest photo
    const { flower: saved2 } = await client.applyAiResult({
      flower_id: flower.id,
      care_info: SAMPLE_CARE,
      ai_health_note: "Should not attach.",
      analyzed_photo_id: "photo_deleted",
    });
    expect(saved2.photos.find((p) => p.id === newPhoto.id)?.ai_health_note).toBeUndefined();
    const { flower: saved3 } = await client.applyAiResult({
      flower_id: flower.id,
      care_info: SAMPLE_CARE,
      ai_health_note: "Should also not attach.",
    });
    expect(saved3.photos.find((p) => p.id === newPhoto.id)?.ai_health_note).toBeUndefined();

    // Blank ai_health_note leaves existing note intact
    const { flower: saved4 } = await client.applyAiResult({
      flower_id: flower.id,
      care_info: SAMPLE_CARE,
      ai_health_note: "   ",
      analyzed_photo_id: oldPhoto.id,
    });
    expect(saved4.photos.find((p) => p.id === oldPhoto.id)?.ai_health_note).toBe(
      "Note for old photo only.",
    );

    // Explicitly opted-in fields apply together
    const { flower: saved5 } = await client.applyAiResult({
      flower_id: flower.id,
      care_info: SAMPLE_CARE,
      name: "  Swiss Cheese  ",
      species: "Monstera adansonii",
      watering_interval_days: 6.5,
      plant_archetype: "trailing",
    });
    expect(saved5.name).toBe("Swiss Cheese");
    expect(saved5.species).toBe("Monstera adansonii");
    expect(saved5.watering_interval_days).toBe(6.5);
    expect(saved5.plant_archetype).toBe("trailing");

    // species: null and blank string clear species
    const { flower: cleared1 } = await client.applyAiResult({
      flower_id: flower.id,
      care_info: SAMPLE_CARE,
      species: null,
    });
    expect(cleared1.species).toBeUndefined();
    await client.applyAiResult({
      flower_id: flower.id,
      care_info: SAMPLE_CARE,
      species: "Monstera deliciosa",
    });
    const { flower: cleared2 } = await client.applyAiResult({
      flower_id: flower.id,
      care_info: SAMPLE_CARE,
      species: "   ",
    });
    expect(cleared2.species).toBeUndefined();
  });

  it("MockApiClient.applyAiResult rejects invalid inputs with zero partial mutation", async () => {
    const client = new MockApiClient({ persist: false, aiDelayMs: 0 });
    const floorId = (await client.getState()).data.floors[0]!.id;
    const { flower } = await client.upsertFlower({
      floor_id: floorId,
      name: "Safe Name",
      species: "Safe Species",
      x: 1,
      y: 1,
      diameter_m: 0.3,
      watering_interval_days: 9,
      plant_archetype: "palm_fern",
    });

    await expect(
      client.applyAiResult({ flower_id: "missing_id", care_info: SAMPLE_CARE }),
    ).rejects.toThrow(/Unknown flower_id/);
    await expect(
      client.applyAiResult({
        flower_id: flower.id,
        care_info: SAMPLE_CARE,
        name: "   ",
        watering_interval_days: 4,
      }),
    ).rejects.toThrow(/name/);
    await expect(
      client.applyAiResult({
        flower_id: flower.id,
        care_info: SAMPLE_CARE,
        name: "New",
        watering_interval_days: Number.NaN,
      }),
    ).rejects.toThrow(/watering_interval_days/);
    await expect(
      client.applyAiResult({
        flower_id: flower.id,
        care_info: SAMPLE_CARE,
        plant_archetype: "invalid_shape" as never,
      }),
    ).rejects.toThrow(/plant_archetype/);
    await expect(
      client.applyAiResult({
        flower_id: flower.id,
        care_info: SAMPLE_CARE,
        analyzed_photo_id: "",
      }),
    ).rejects.toThrow(/analyzed_photo_id/);
    await expect(
      client.applyAiResult({
        flower_id: flower.id,
        care_info: SAMPLE_CARE,
        ai_health_note: "n".repeat(501),
      }),
    ).rejects.toThrow(/ai_health_note/);

    const after = (await client.getState()).data.flowers[flower.id]!;
    expect(after.care_info).toBeNull();
    expect(after.name).toBe("Safe Name");
    expect(after.species).toBe("Safe Species");
    expect(after.watering_interval_days).toBe(9);
    expect(after.plant_archetype).toBe("palm_fern");
  });

  it("HaApiClient.askAi forwards non-empty hints and applyAiResult calls the WS command", async () => {
    const mockFlower = { id: "f1", name: "Basil" };
    const wsResult = { flower: mockFlower, data: { floors: [] } };
    const callWS = vi.fn().mockResolvedValue(wsResult);
    const hass = { callWS } as unknown as HomeAssistant;
    const client = new HaApiClient(hass);

    await client.askAi({
      flower_id: "f1",
      language: "de",
      apply_care_info: false,
      hint_name: "  Kitchen Basil  ",
      hint_species: "   ",
    });
    expect(callWS).toHaveBeenCalledWith({
      type: "flower_management/flower/ask_ai",
      flower_id: "f1",
      language: "de",
      apply_care_info: false,
      hint_name: "Kitchen Basil",
    });

    callWS.mockClear();
    await client.askAi({
      flower_id: "f1",
      language: "en",
      hint_name: null,
      hint_species: "Ocimum basilicum",
    });
    expect(callWS).toHaveBeenCalledWith({
      type: "flower_management/flower/ask_ai",
      flower_id: "f1",
      language: "en",
      apply_care_info: true,
      hint_species: "Ocimum basilicum",
    });

    callWS.mockClear();
    const returned = await client.applyAiResult({
      flower_id: "f1",
      care_info: SAMPLE_CARE,
      ai_health_note: "Healthy.",
      analyzed_photo_id: "p1",
      name: "Kitchen Basil",
      species: null,
      watering_interval_days: 5,
      plant_archetype: "bushy_herb",
    });
    expect(callWS).toHaveBeenCalledWith({
      type: "flower_management/flower/apply_ai_result",
      flower_id: "f1",
      care_info: SAMPLE_CARE,
      ai_health_note: "Healthy.",
      analyzed_photo_id: "p1",
      name: "Kitchen Basil",
      species: null,
      watering_interval_days: 5,
      plant_archetype: "bushy_herb",
    });
    expect(returned).toEqual(wsResult);
  });

  it("tracks FLOWER_DATA_VERSION on create, preserves on normal update, and stamps on AI-apply", async () => {
    const client = new MockApiClient({ persist: false, aiDelayMs: 0 });
    const created = await client.upsertFlower({
      floor_id: "floor_1",
      name: "Test Fern",
      x: 1.5,
      y: 1.5,
      diameter_m: 0.35,
    });
    expect(created.flower.data_version).toBe(FLOWER_DATA_VERSION);

    // Seed a legacy flower without data_version and a v2 flower into backup import
    const exported = await client.exportBackup({ backup_kind: "full" });
    const fid = created.flower.id;
    const rawFlower = exported.backup.payload.flowers?.[fid];
    expect(rawFlower).toBeDefined();
    if (!rawFlower) return;

    const backupMissing = structuredClone(exported.backup);
    const missingFlowers = backupMissing.payload.flowers;
    if (!missingFlowers?.[fid]) throw new Error("Expected cloned flower");
    delete (missingFlowers[fid] as unknown as Record<string, unknown>).data_version;
    const importMissing = await client.importBackup({
      backup: backupMissing as unknown as Record<string, unknown>,
      mode: "replace",
      dry_run: false,
    });
    expect(importMissing.valid).toBe(true);
    expect(importMissing.data?.flowers[fid]?.data_version).toBe(1);

    for (const badVersion of [null, true, "1", 0, -1, 1.5]) {
      const backupInvalid = structuredClone(exported.backup);
      const invalidFlowers = backupInvalid.payload.flowers;
      if (!invalidFlowers?.[fid]) throw new Error("Expected cloned flower");
      (invalidFlowers[fid] as unknown as Record<string, unknown>).data_version = badVersion;
      const importInvalid = await client.importBackup({
        backup: backupInvalid as unknown as Record<string, unknown>,
        mode: "replace",
        dry_run: true,
      });
      expect(importInvalid.valid).toBe(false);
      expect(
        importInvalid.errors.some(
          (e) => e.code === "invalid_number" && e.path === `payload.flowers.${fid}.data_version`,
        ),
      ).toBe(true);
    }

    // Import v3 flower and verify normal update preserves version 3
    const backupV3 = structuredClone(exported.backup);
    const v3Flowers = backupV3.payload.flowers;
    if (!v3Flowers?.[fid]) throw new Error("Expected cloned flower");
    (v3Flowers[fid] as unknown as Record<string, unknown>).data_version = 3;
    const importV3 = await client.importBackup({
      backup: backupV3 as unknown as Record<string, unknown>,
      mode: "replace",
      dry_run: false,
    });
    expect(importV3.valid).toBe(true);
    expect(importV3.data?.flowers[fid]?.data_version).toBe(3);

    const updated = await client.upsertFlower({
      flower_id: fid,
      floor_id: "floor_1",
      name: "Test Fern Renamed",
      x: 1.5,
      y: 1.5,
      diameter_m: 0.4,
      height_m: 0.85,
    });
    expect(updated.flower.data_version).toBe(3);

    // Dry-run askAi (apply_care_info: false) preserves existing version 3
    await client.askAi({
      flower_id: fid,
      language: "en",
      apply_care_info: false,
    });
    expect((await client.getState()).data.flowers[fid]?.data_version).toBe(3);

    // AI-apply via askAi (apply_care_info: true) stamps current FLOWER_DATA_VERSION (1)
    await client.askAi({
      flower_id: fid,
      language: "en",
      apply_care_info: true,
    });
    expect((await client.getState()).data.flowers[fid]?.data_version).toBe(FLOWER_DATA_VERSION);

    // Reset back to version 3 and verify applyAiResult also stamps current FLOWER_DATA_VERSION
    const importV3Again = await client.importBackup({
      backup: backupV3 as unknown as Record<string, unknown>,
      mode: "replace",
      dry_run: false,
    });
    expect(importV3Again.data?.flowers[fid]?.data_version).toBe(3);

    const applied = await client.applyAiResult({
      flower_id: fid,
      care_info: SAMPLE_CARE,
    });
    expect(applied.flower.data_version).toBe(FLOWER_DATA_VERSION);
  });
});
