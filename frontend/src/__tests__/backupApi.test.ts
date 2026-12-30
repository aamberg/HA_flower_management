import { describe, expect, it } from "vitest";
import { MockApiClient } from "../api/MockApiClient";
import { BACKUP_FORMAT } from "../api/mock/backup";

describe("MockApiClient backup export & import parity", () => {
  it("exports valid full, single-floor floorplan, and inventory envelopes", async () => {
    const client = new MockApiClient();
    const state = await client.getState();
    const firstFloorId = state.data.floors[0]?.id;
    expect(firstFloorId).toBeDefined();

    const { backup: full } = await client.exportBackup({ backup_kind: "full" });
    expect(full.format).toBe(BACKUP_FORMAT);
    expect(full.backup_kind).toBe("full");
    expect(full.schema_version).toBe(1);
    expect(full.payload.floors?.length).toBe(state.data.floors.length);
    expect(Object.keys(full.payload.flowers ?? {}).length).toBe(
      Object.keys(state.data.flowers).length,
    );

    const { backup: fp } = await client.exportBackup({
      backup_kind: "floorplan",
      floor_id: firstFloorId,
    });
    expect(fp.backup_kind).toBe("floorplan");
    expect(fp.payload.floors).toHaveLength(1);
    expect(fp.payload.floors?.[0]?.id).toBe(firstFloorId);
    expect(fp.payload.flowers).toBeUndefined();

    const { backup: inv } = await client.exportBackup({ backup_kind: "inventory" });
    expect(inv.backup_kind).toBe("inventory");
    expect(inv.payload.floors).toBeUndefined();
    expect(Object.keys(inv.payload.flowers ?? {}).length).toBeGreaterThan(0);
  });

  it("supports dry_run preview, merge conflict strategies, and missing-asset stripping", async () => {
    const client = new MockApiClient();
    const { backup } = await client.exportBackup({ backup_kind: "inventory" });
    const flowers = backup.payload.flowers ?? {};
    const firstId = Object.keys(flowers)[0];
    expect(firstId).toBeDefined();
    if (!firstId) return;
    const firstFlower = flowers[firstId];
    expect(firstFlower).toBeDefined();
    if (!firstFlower) return;
    const originalName = firstFlower.name;

    flowers[firstId] = {
      ...firstFlower,
      name: "Renamed Plant",
      photos: [
        {
          id: "missing_photo_id",
          timestamp: "2026-01-01T00:00:00Z",
          filename: "missing.webp",
          thumb_filename: "missing_thumb.webp",
        },
      ],
    };

    const dryRun = await client.importBackup({
      backup: backup as unknown as Record<string, unknown>,
      mode: "merge",
      conflict_strategy: "overwrite",
      dry_run: true,
    });
    expect(dryRun.valid).toBe(true);
    expect(dryRun.applied).toBe(false);
    expect(dryRun.conflicts.flowers).toBeGreaterThan(0);
    expect(dryRun.missing_photos_stripped).toBe(1);
    expect(dryRun.warnings.some((w) => w.code === "missing_photos_stripped")).toBe(true);

    const afterDryRun = await client.getState();
    expect(afterDryRun.data.flowers[firstId]?.name).toBe(originalName);

    const committed = await client.importBackup({
      backup: backup as unknown as Record<string, unknown>,
      mode: "merge",
      conflict_strategy: "overwrite",
      dry_run: false,
    });
    expect(committed.applied).toBe(true);
    expect(committed.data?.flowers[firstId]?.name).toBe("Renamed Plant");
    expect(committed.data?.flowers[firstId]?.photos).toEqual([]);
  });

  it("rejects malformed backup envelopes and traversal IDs", async () => {
    const client = new MockApiClient();
    const badFormat = await client.importBackup({
      backup: { format: "nope", backup_kind: "full", schema_version: 1, payload: {} },
      dry_run: true,
    });
    expect(badFormat.valid).toBe(false);
    expect(badFormat.errors.some((e) => e.code === "invalid_format")).toBe(true);

    const badId = await client.importBackup({
      backup: {
        format: BACKUP_FORMAT,
        backup_kind: "inventory",
        schema_version: 1,
        payload: { flowers: { "../bad": { name: "Bad" } } },
      },
      dry_run: true,
    });
    expect(badId.valid).toBe(false);
    expect(badId.errors.some((e) => e.code === "invalid_id")).toBe(true);

    const badValues = await client.importBackup({
      backup: {
        format: BACKUP_FORMAT,
        backup_kind: "inventory",
        schema_version: 1,
        payload: {
          flowers: {
            f_bad: { id: "other_id", x: Number.NaN, pot_color: "not-a-hex" },
          },
        },
      },
      dry_run: true,
    });
    expect(badValues.valid).toBe(false);
    const codes = new Set(badValues.errors.map((e) => e.code));
    expect(codes.has("id_mismatch")).toBe(true);
    expect(codes.has("invalid_number")).toBe(true);
    expect(codes.has("invalid_color")).toBe(true);

    const orphaned = await client.importBackup({
      backup: {
        format: BACKUP_FORMAT,
        backup_kind: "floorplan",
        schema_version: 1,
        payload: {
          floors: [
            {
              id: "floor_new",
              name: "New",
              order: 0,
              vertices: {},
              walls: {},
              rooms: {},
              zones: {},
            },
          ],
          placeables: {},
        },
      },
      mode: "replace",
      dry_run: true,
    });
    expect(orphaned.valid).toBe(true);
    expect(orphaned.warnings.some((w) => w.code === "orphaned_flower_floors")).toBe(true);
  });
});
