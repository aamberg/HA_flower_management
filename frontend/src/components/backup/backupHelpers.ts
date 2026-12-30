import type {
  BackupConflicts,
  BackupCounts,
  BackupKind,
  ComputedFlowerStatus,
  Floor,
  FlowerManagementData,
} from "../../api/types";

export const BACKUP_MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export type BackupExportTarget = "full" | "floorplan" | "inventory" | "inventory_csv";

export type BackupFileParseResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; reason: "invalid_json" | "not_object" };

export type BackupFileSizeResult = { ok: true } | { ok: false; reason: "too_large" };

const CSV_FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const CSV_NEEDS_QUOTE_RE = /[",\r\n]/;

/** Return YYYY-MM-DD in local time for exported filenames. */
export function formatBackupDateSuffix(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function slugifyFilenamePart(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

/** Build a predictable export filename with ISO date suffix. */
export function buildBackupFilename(
  target: BackupExportTarget,
  date: Date = new Date(),
  floorName?: string | null,
): string {
  const suffix = formatBackupDateSuffix(date);
  switch (target) {
    case "full":
      return `ha-flower-backup-${suffix}.json`;
    case "floorplan": {
      const slug = floorName ? slugifyFilenamePart(floorName) : "";
      return slug
        ? `ha-flower-floorplan-${slug}-${suffix}.json`
        : `ha-flower-floorplan-${suffix}.json`;
    }
    case "inventory":
      return `ha-flower-inventory-${suffix}.json`;
    case "inventory_csv":
      return `ha-flower-inventory-${suffix}.csv`;
  }
}

/** Neutralize spreadsheet formula injection by prefixing risky leading chars with `'`. */
export function neutralizeCsvFormula(value: string): string {
  if (CSV_FORMULA_PREFIX_RE.test(value)) {
    return `'${value}`;
  }
  return value;
}

/** Format a single CSV cell per RFC 4180 with formula-injection neutralization for strings. */
export function escapeCsvCell(raw: string | number | boolean | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "boolean") return raw ? "true" : "false";
  if (typeof raw === "number") return Number.isFinite(raw) ? String(raw) : "";
  const neutralized = neutralizeCsvFormula(raw);
  if (CSV_NEEDS_QUOTE_RE.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

const INVENTORY_CSV_HEADERS = [
  "id",
  "name",
  "species",
  "floor",
  "room",
  "zone",
  "status",
  "watering_interval_days",
  "fertilize_interval_days",
  "rotate_interval_days",
  "last_watered_at",
  "next_due_at",
  "light_level",
  "archetype",
  "pot_style",
  "pot_color",
  "diameter_m",
  "height_m",
  "moisture_sensor_entity",
  "nfc_tag_id",
  "quarantined",
  "quarantine_note",
  "care_notes",
] as const;

function buildRoomZoneLookups(floors: Floor[]): {
  floorNames: Map<string, string>;
  roomNames: Map<string, string>;
  zoneNames: Map<string, string>;
} {
  const floorNames = new Map<string, string>();
  const roomNames = new Map<string, string>();
  const zoneNames = new Map<string, string>();
  for (const floor of floors) {
    floorNames.set(floor.id, floor.name);
    for (const room of Object.values(floor.rooms)) {
      roomNames.set(room.id, room.name);
    }
    for (const zone of Object.values(floor.zones)) {
      zoneNames.set(zone.id, zone.name);
    }
  }
  return { floorNames, roomNames, zoneNames };
}

/**
 * Serialize plant inventory to UTF-8 CSV with BOM (`\uFEFF`) for Excel compatibility,
 * RFC 4180 quoting/escaping, and formula-injection neutralization.
 */
export function serializeInventoryCsv(
  data: Pick<FlowerManagementData, "floors" | "flowers">,
  flowerStatuses: Record<string, ComputedFlowerStatus> = {},
): string {
  const { floorNames, roomNames, zoneNames } = buildRoomZoneLookups(data.floors);
  const flowers = Object.values(data.flowers).sort((a, b) => {
    const floorCmp = (floorNames.get(a.floor_id) ?? "").localeCompare(
      floorNames.get(b.floor_id) ?? "",
    );
    if (floorCmp !== 0) return floorCmp;
    const roomCmp = (roomNames.get(a.room_id ?? "") ?? "").localeCompare(
      roomNames.get(b.room_id ?? "") ?? "",
    );
    if (roomCmp !== 0) return roomCmp;
    return a.name.localeCompare(b.name);
  });

  const lines: string[] = [INVENTORY_CSV_HEADERS.join(",")];
  for (const flower of flowers) {
    const status = flowerStatuses[flower.id];
    const row: Array<string | number | boolean | null | undefined> = [
      flower.id,
      flower.name,
      flower.species ?? "",
      floorNames.get(flower.floor_id) ?? flower.floor_id,
      flower.room_id ? (roomNames.get(flower.room_id) ?? flower.room_id) : "",
      flower.zone_id ? (zoneNames.get(flower.zone_id) ?? flower.zone_id) : "",
      status?.state ?? "",
      flower.watering_interval_days,
      flower.fertilize_interval_days ?? "",
      flower.rotate_interval_days ?? "",
      status?.last_watered_at ?? "",
      status?.next_water_at ?? "",
      flower.care_info?.light_level ?? flower.sunlight_estimate?.light_level ?? "",
      flower.plant_archetype ?? "",
      flower.pot_style ?? "",
      flower.pot_color ?? "",
      flower.diameter_m,
      flower.height_m ?? "",
      flower.moisture_entity_id ?? "",
      flower.nfc_tag_id ?? "",
      Boolean(flower.pest_quarantine?.active),
      flower.pest_quarantine?.note ?? "",
      flower.care_info?.summary ?? "",
    ];
    lines.push(row.map(escapeCsvCell).join(","));
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

export function validateImportFileSize(byteLength: number): BackupFileSizeResult {
  if (byteLength > BACKUP_MAX_IMPORT_BYTES) {
    return { ok: false, reason: "too_large" };
  }
  return { ok: true };
}

export function parseBackupJsonText(text: string): BackupFileParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "not_object" };
  }
  return { ok: true, data: parsed as Record<string, unknown> };
}

export function getTotalConflicts(conflicts: BackupConflicts): number {
  return conflicts.floors + conflicts.placeables + conflicts.flowers;
}

export function getTotalCounts(counts: BackupCounts): number {
  return (
    counts.floors +
    counts.rooms +
    counts.zones +
    counts.walls +
    counts.openings +
    counts.placeables +
    counts.flowers
  );
}

export function mapExportTargetToBackupKind(
  target: Exclude<BackupExportTarget, "inventory_csv">,
): BackupKind {
  return target;
}

/** Trigger a client-side file download for a generated text payload. */
export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
