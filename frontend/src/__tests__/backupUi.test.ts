import { describe, expect, it } from "vitest";
import type { ComputedFlowerStatus, Floor, Flower } from "../api/types";
import {
  BACKUP_MAX_IMPORT_BYTES,
  buildBackupFilename,
  escapeCsvCell,
  formatBackupDateSuffix,
  getTotalConflicts,
  neutralizeCsvFormula,
  parseBackupJsonText,
  serializeInventoryCsv,
  validateImportFileSize,
} from "../components/backup/backupHelpers";

function makeFloor(id: string, name: string): Floor {
  return {
    id,
    name,
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    vertices: {},
    walls: {},
    rooms: {
      r1: {
        id: "r1",
        name: "Living Room",
        vertex_ids: [],
        wall_ids: [],
        temperature_entity_id: null,
        humidity_entity_id: null,
      },
    },
    zones: {
      z1: {
        id: "z1",
        name: "Window Sill",
        points: [],
        temperature_entity_id: null,
        humidity_entity_id: null,
      },
    },
  };
}

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "f1",
    data_version: 1,
    floor_id: "fl1",
    room_id: "r1",
    zone_id: "z1",
    name: "Monstera",
    species: "Monstera deliciosa",
    x: 1,
    y: 2,
    z: 0,
    diameter_m: 0.4,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("backupHelpers", () => {
  it("formats filenames with ISO date suffix", () => {
    const fixedDate = new Date(2026, 11, 30); // Dec 30, 2026
    expect(formatBackupDateSuffix(fixedDate)).toBe("2026-12-30");
    expect(buildBackupFilename("full", fixedDate)).toBe("ha-flower-backup-2026-12-30.json");
    expect(buildBackupFilename("floorplan", fixedDate)).toBe("ha-flower-floorplan-2026-12-30.json");
    expect(buildBackupFilename("floorplan", fixedDate, "Ground Floor!")).toBe(
      "ha-flower-floorplan-ground-floor-2026-12-30.json",
    );
    expect(buildBackupFilename("inventory", fixedDate)).toBe("ha-flower-inventory-2026-12-30.json");
    expect(buildBackupFilename("inventory_csv", fixedDate)).toBe(
      "ha-flower-inventory-2026-12-30.csv",
    );
  });

  it("neutralizes spreadsheet formula injection prefixes", () => {
    expect(neutralizeCsvFormula("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(neutralizeCsvFormula("+1+1")).toBe("'+1+1");
    expect(neutralizeCsvFormula("-2+3")).toBe("'-2+3");
    expect(neutralizeCsvFormula("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(neutralizeCsvFormula("\t=1")).toBe("'\t=1");
    expect(neutralizeCsvFormula("\r=1")).toBe("'\r=1");
    expect(neutralizeCsvFormula("Safe Plant")).toBe("Safe Plant");
  });

  it("escapes CSV cells per RFC 4180 and handles primitives", () => {
    expect(escapeCsvCell(null)).toBe("");
    expect(escapeCsvCell(undefined)).toBe("");
    expect(escapeCsvCell(true)).toBe("true");
    expect(escapeCsvCell(false)).toBe("false");
    expect(escapeCsvCell(0.45)).toBe("0.45");
    expect(escapeCsvCell("Plain")).toBe("Plain");
    expect(escapeCsvCell('Plant, "Big"')).toBe('"Plant, ""Big"""');
    expect(escapeCsvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
    expect(escapeCsvCell("=SUM(1,2)")).toBe('"\'=SUM(1,2)"');
  });

  it("serializes inventory CSV with UTF-8 BOM, headers, and safe row values", () => {
    const floor = makeFloor("fl1", "Ground Floor");
    const flower = makeFlower({
      name: '=HYPERLINK("https://evil.example")',
      species: 'Ficus "Audrey", Tree',
      pest_quarantine: { active: true, note: "Spider mites\nTreat weekly" },
    });
    const status: ComputedFlowerStatus = {
      state: "due_soon",
      reason: "schedule",
      last_watered_at: "2026-12-25T10:00:00Z",
      next_water_at: "2027-01-01T10:00:00Z",
      hours_until_water: 18,
      moisture_value: null,
      is_snoozed: false,
      snoozed_until: null,
    };

    const csv = serializeInventoryCsv(
      { floors: [floor], flowers: { [flower.id]: flower } },
      { [flower.id]: status },
    );

    expect(csv.startsWith("\uFEFF")).toBe(true);
    const body = csv.slice(1);
    const header = body.split("\r\n")[0];
    expect(header).toContain("id,name,species,floor,room,zone,status");
    expect(body).toContain('"\'=HYPERLINK(""https://evil.example"")"');
    expect(body).toContain('"Ficus ""Audrey"", Tree"');
    expect(body).toContain('"Spider mites\nTreat weekly"');
    expect(body).toContain(",Ground Floor,Living Room,Window Sill,due_soon,");
  });

  it("validates import file size cap and JSON parsing", () => {
    expect(validateImportFileSize(BACKUP_MAX_IMPORT_BYTES)).toEqual({ ok: true });
    expect(validateImportFileSize(BACKUP_MAX_IMPORT_BYTES + 1)).toEqual({
      ok: false,
      reason: "too_large",
    });

    expect(parseBackupJsonText("{invalid")).toEqual({ ok: false, reason: "invalid_json" });
    expect(parseBackupJsonText("[1,2,3]")).toEqual({ ok: false, reason: "not_object" });
    expect(parseBackupJsonText('"hello"')).toEqual({ ok: false, reason: "not_object" });
    expect(parseBackupJsonText('{"format":"ha_flower_management_backup"}')).toEqual({
      ok: true,
      data: { format: "ha_flower_management_backup" },
    });
  });

  it("computes total conflicts across entities", () => {
    expect(getTotalConflicts({ floors: 1, placeables: 2, flowers: 3 })).toBe(6);
    expect(getTotalConflicts({ floors: 0, placeables: 0, flowers: 0 })).toBe(0);
  });
});
