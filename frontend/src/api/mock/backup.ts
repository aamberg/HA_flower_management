/**
 * Mock backup export/import helpers mirroring custom_components/flower_management/backup.py
 * and backup_validation.py.
 */

import pkg from "../../../package.json";
import { findRoomForPoint, findZoneForPoint, formatIsoUtc, normalizeHexColor } from "../status";
import { normalizeFlowerDataVersion } from "./storage";
import type {
  BackupConflictStrategy,
  BackupConflicts,
  BackupCounts,
  BackupEnvelope,
  BackupImportMode,
  BackupKind,
  BackupPayload,
  BackupValidationError,
  BackupWarning,
  Floor,
  Flower,
  FlowerManagementData,
  ImportBackupResult,
  PlaceableItem,
} from "../types";

export const BACKUP_FORMAT = "ha_flower_management_backup";
export const BACKUP_MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const VALID_KINDS: ReadonlySet<string> = new Set(["full", "floorplan", "inventory"]);
const VALID_MODES: ReadonlySet<string> = new Set(["replace", "merge"]);
const VALID_STRATEGIES: ReadonlySet<string> = new Set(["keep", "overwrite"]);
const VALID_OPENING_KINDS: ReadonlySet<string> = new Set([
  "window",
  "door",
  "terrace_single",
  "terrace_double",
]);
const VALID_PLACEABLE_KINDS: ReadonlySet<string> = new Set([
  "furniture",
  "decoration",
  "ha_entity",
]);
const VALID_ARCHETYPES: ReadonlySet<string> = new Set([
  "broadleaf",
  "trailing",
  "tree",
  "palm_fern",
  "succulent",
  "orchid",
  "bushy_herb",
]);
const VALID_POT_STYLES: ReadonlySet<string> = new Set([
  "classic",
  "cylinder",
  "ribbed",
  "raised_stand",
]);
const VALID_LIGHT_LEVELS: ReadonlySet<string> = new Set([
  "full_sun",
  "bright_indirect",
  "medium_indirect",
  "low_light",
]);
const VALID_ROTATIONS: ReadonlySet<number> = new Set([0, 90, 180, 270]);

export function buildMockBackupEnvelope(
  data: FlowerManagementData,
  backupKind: BackupKind = "full",
  floorId?: string | null,
  appVersion: string = pkg.version,
): BackupEnvelope {
  let floors = structuredClone(data.floors);
  let placeables = structuredClone(data.placeables ?? {});
  const flowers = structuredClone(data.flowers);

  let payload: BackupPayload;
  if (backupKind === "full") {
    payload = { floors, placeables, flowers };
  } else if (backupKind === "floorplan") {
    if (floorId) {
      const matched = floors.filter((f) => f.id === floorId);
      if (matched.length === 0) throw new Error(`Unknown floor_id: ${floorId}`);
      floors = matched;
      placeables = Object.fromEntries(
        Object.entries(placeables).filter(([, p]) => p.floor_id === floorId),
      );
    }
    payload = { floors, placeables };
  } else {
    payload = { flowers };
  }

  return {
    format: BACKUP_FORMAT,
    backup_kind: backupKind,
    schema_version: 1,
    app_version: appVersion,
    exported_at: formatIsoUtc(new Date()),
    payload,
  };
}

function emptyCounts(): BackupCounts {
  return { floors: 0, rooms: 0, zones: 0, walls: 0, openings: 0, placeables: 0, flowers: 0 };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNum(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function checkInnerId(
  obj: Record<string, unknown>,
  key: string,
  path: string,
  errors: BackupValidationError[],
): void {
  if (obj.id === undefined || obj.id === null) return;
  if (typeof obj.id !== "string" || !SAFE_ID_RE.test(obj.id)) {
    errors.push({ code: "invalid_id", path: `${path}.id`, message: "Invalid id" });
  } else if (obj.id !== key) {
    errors.push({ code: "id_mismatch", path: `${path}.id`, message: "Inner id must match key" });
  }
}

function checkHex(value: unknown, path: string, errors: BackupValidationError[]): void {
  if (value === undefined || value === null || value === "") return;
  if (typeof value !== "string" || normalizeHexColor(value) === null) {
    errors.push({ code: "invalid_color", path, message: "Expected hex color #RGB or #RRGGBB" });
  }
}

function checkFiniteFields(
  obj: Record<string, unknown>,
  fields: readonly string[],
  path: string,
  errors: BackupValidationError[],
): void {
  for (const key of fields) {
    const val = obj[key];
    if (val !== undefined && val !== null && !isFiniteNum(val)) {
      errors.push({
        code: "invalid_number",
        path: `${path}.${key}`,
        message: "Expected finite number",
      });
    }
  }
}

function checkEnum(
  val: unknown,
  allowed: ReadonlySet<string>,
  path: string,
  errors: BackupValidationError[],
): void {
  if (val === undefined || val === null) return;
  if (typeof val !== "string" || !allowed.has(val)) {
    errors.push({ code: "invalid_enum", path, message: "Invalid enum value" });
  }
}

function checkOptionalList(val: unknown, path: string, errors: BackupValidationError[]): void {
  if (val !== undefined && val !== null && !Array.isArray(val)) {
    errors.push({ code: "invalid_type", path, message: "Expected list" });
  }
}

function invalidResult(
  mode: BackupImportMode,
  conflictStrategy: BackupConflictStrategy,
  meta: {
    backupKind: BackupKind | null;
    schemaVersion: number | null;
    exportedAt: string | null;
    appVersion: string | null;
  },
  errors: BackupValidationError[],
): { result: ImportBackupResult; nextData: null } {
  return {
    result: {
      valid: false,
      applied: false,
      backup_kind: meta.backupKind,
      schema_version: meta.schemaVersion,
      exported_at: meta.exportedAt,
      app_version: meta.appVersion,
      mode,
      conflict_strategy: conflictStrategy,
      counts: emptyCounts(),
      conflicts: { floors: 0, placeables: 0, flowers: 0 },
      warnings: [],
      errors,
      missing_photos_stripped: 0,
      missing_blueprints_stripped: 0,
    },
    nextData: null,
  };
}

function computeCounts(
  floors: Floor[],
  placeables: Record<string, PlaceableItem>,
  flowers: Record<string, Flower>,
): BackupCounts {
  let rooms = 0;
  let zones = 0;
  let walls = 0;
  let openings = 0;
  for (const floor of floors) {
    rooms += Object.keys(floor.rooms ?? {}).length;
    zones += Object.keys(floor.zones ?? {}).length;
    const floorWalls = Object.values(floor.walls ?? {});
    walls += floorWalls.length;
    for (const wall of floorWalls) openings += wall.openings?.length ?? 0;
  }
  return {
    floors: floors.length,
    rooms,
    zones,
    walls,
    openings,
    placeables: Object.keys(placeables).length,
    flowers: Object.keys(flowers).length,
  };
}

function validateEnvelope(rawBackup: Record<string, unknown>, errors: BackupValidationError[]) {
  const nullMeta = {
    backupKind: null,
    schemaVersion: null,
    exportedAt: null,
    appVersion: null,
    payload: null,
  };
  let encodedLen = 0;
  try {
    encodedLen = new TextEncoder().encode(JSON.stringify(rawBackup)).length;
  } catch {
    errors.push({ code: "invalid_json", path: "$", message: "Backup is not valid JSON" });
    return nullMeta;
  }
  if (encodedLen > BACKUP_MAX_IMPORT_BYTES) {
    errors.push({ code: "payload_too_large", path: "$", message: "Backup exceeds 2 MB limit" });
    return nullMeta;
  }
  if (rawBackup.format !== BACKUP_FORMAT) {
    errors.push({
      code: "invalid_format",
      path: "format",
      message: `Expected format '${BACKUP_FORMAT}'`,
    });
  }
  const kind =
    typeof rawBackup.backup_kind === "string" && VALID_KINDS.has(rawBackup.backup_kind)
      ? (rawBackup.backup_kind as BackupKind)
      : null;
  if (!kind) {
    errors.push({
      code: "invalid_backup_kind",
      path: "backup_kind",
      message: "Expected one of: full, floorplan, inventory",
    });
  }
  const schemaVersion =
    typeof rawBackup.schema_version === "number" ? rawBackup.schema_version : null;
  if (schemaVersion !== 1) {
    errors.push({
      code: "unsupported_schema_version",
      path: "schema_version",
      message: "Expected schema_version 1",
    });
  }
  const payload = isPlainObject(rawBackup.payload) ? rawBackup.payload : null;
  if (!payload) {
    errors.push({ code: "invalid_type", path: "payload", message: "Expected payload object" });
  }
  return {
    backupKind: kind,
    schemaVersion,
    exportedAt: typeof rawBackup.exported_at === "string" ? rawBackup.exported_at : null,
    appVersion: typeof rawBackup.app_version === "string" ? rawBackup.app_version : null,
    payload,
  };
}

function validateVertices(
  raw: unknown,
  path: string,
  errors: BackupValidationError[],
): Set<string> {
  const validIds = new Set<string>();
  if (!isPlainObject(raw)) {
    errors.push({ code: "invalid_type", path, message: "Expected vertices object" });
    return validIds;
  }
  for (const [vid, vtx] of Object.entries(raw)) {
    const vp = `${path}.${vid}`;
    if (!SAFE_ID_RE.test(vid) || !isPlainObject(vtx)) {
      errors.push({ code: "invalid_id", path: vp, message: "Invalid vertex entry" });
      continue;
    }
    checkInnerId(vtx, vid, vp, errors);
    if (!isFiniteNum(vtx.x) || !isFiniteNum(vtx.y)) {
      errors.push({ code: "invalid_number", path: vp, message: "Vertex x/y must be finite" });
      continue;
    }
    validIds.add(vid);
  }
  return validIds;
}

function validateWalls(
  raw: unknown,
  vertexIds: Set<string>,
  path: string,
  errors: BackupValidationError[],
): void {
  if (!isPlainObject(raw)) {
    errors.push({ code: "invalid_type", path, message: "Expected walls object" });
    return;
  }
  for (const [wid, wall] of Object.entries(raw)) {
    const wp = `${path}.${wid}`;
    if (!SAFE_ID_RE.test(wid) || !isPlainObject(wall)) {
      errors.push({ code: "invalid_id", path: wp, message: "Invalid wall entry" });
      continue;
    }
    checkInnerId(wall, wid, wp, errors);
    if (
      typeof wall.start_vertex_id !== "string" ||
      typeof wall.end_vertex_id !== "string" ||
      !vertexIds.has(wall.start_vertex_id) ||
      !vertexIds.has(wall.end_vertex_id)
    ) {
      errors.push({
        code: "invalid_reference",
        path: wp,
        message: "Unknown wall vertex reference",
      });
    }
    checkFiniteFields(wall, ["thickness_m"], wp, errors);
    checkHex(wall.color, `${wp}.color`, errors);
    if (wall.openings !== undefined && wall.openings !== null) {
      if (!Array.isArray(wall.openings)) {
        errors.push({ code: "invalid_type", path: `${wp}.openings`, message: "Expected list" });
      } else {
        wall.openings.forEach((op, idx) => {
          const opp = `${wp}.openings[${idx}]`;
          if (!isPlainObject(op) || typeof op.id !== "string" || !SAFE_ID_RE.test(op.id)) {
            errors.push({ code: "invalid_id", path: opp, message: "Invalid opening" });
            return;
          }
          checkEnum(op.kind, VALID_OPENING_KINDS, `${opp}.kind`, errors);
          checkFiniteFields(op, ["offset_m", "width_m", "height_m", "sill_height_m"], opp, errors);
          if (isFiniteNum(op.width_m) && op.width_m <= 0) {
            errors.push({
              code: "invalid_number",
              path: `${opp}.width_m`,
              message: "Opening width must be > 0",
            });
          }
        });
      }
    }
  }
}

function validateRoomsAndZones(
  floor: Record<string, unknown>,
  path: string,
  errors: BackupValidationError[],
): void {
  if (floor.rooms !== undefined && !isPlainObject(floor.rooms)) {
    errors.push({ code: "invalid_type", path: `${path}.rooms`, message: "Expected rooms object" });
  } else if (isPlainObject(floor.rooms)) {
    for (const [rid, room] of Object.entries(floor.rooms)) {
      const rp = `${path}.rooms.${rid}`;
      if (!SAFE_ID_RE.test(rid) || !isPlainObject(room)) {
        errors.push({ code: "invalid_room", path: rp, message: "Invalid room entry" });
        continue;
      }
      checkInnerId(room, rid, rp, errors);
      checkOptionalList(room.vertex_ids, `${rp}.vertex_ids`, errors);
      checkOptionalList(room.wall_ids, `${rp}.wall_ids`, errors);
      checkHex(room.floor_color, `${rp}.floor_color`, errors);
    }
  }
  if (floor.zones !== undefined && !isPlainObject(floor.zones)) {
    errors.push({ code: "invalid_type", path: `${path}.zones`, message: "Expected zones object" });
  } else if (isPlainObject(floor.zones)) {
    for (const [zid, zone] of Object.entries(floor.zones)) {
      const zp = `${path}.zones.${zid}`;
      if (!SAFE_ID_RE.test(zid) || !isPlainObject(zone)) {
        errors.push({ code: "invalid_zone", path: zp, message: "Invalid zone entry" });
        continue;
      }
      checkInnerId(zone, zid, zp, errors);
      checkHex(zone.floor_color, `${zp}.floor_color`, errors);
      if (!Array.isArray(zone.points) || zone.points.length < 3) {
        errors.push({ code: "invalid_zone", path: `${zp}.points`, message: "Need >= 3 points" });
      }
    }
  }
}

function validateSingleFloor(
  floor: unknown,
  idx: number,
  seen: Set<string>,
  errors: BackupValidationError[],
): void {
  const path = `payload.floors[${idx}]`;
  if (!isPlainObject(floor) || typeof floor.id !== "string" || !SAFE_ID_RE.test(floor.id)) {
    errors.push({ code: "invalid_id", path: `${path}.id`, message: "Invalid floor id" });
    return;
  }
  if (seen.has(floor.id)) {
    errors.push({ code: "duplicate_id", path: `${path}.id`, message: "Duplicate floor id" });
  } else {
    seen.add(floor.id);
  }
  if (floor.order !== undefined && floor.order !== null && !Number.isInteger(floor.order)) {
    errors.push({ code: "invalid_number", path: `${path}.order`, message: "Expected integer" });
  }
  checkFiniteFields(floor, ["wall_height_m", "wall_thickness_m", "north_angle_deg"], path, errors);
  if (floor.blueprint !== undefined && floor.blueprint !== null) {
    const bp = floor.blueprint;
    if (
      !isPlainObject(bp) ||
      typeof bp.id !== "string" ||
      !SAFE_ID_RE.test(bp.id) ||
      !isPositiveInt(bp.width_px) ||
      !isPositiveInt(bp.height_px)
    ) {
      errors.push({
        code: "invalid_blueprint",
        path: `${path}.blueprint`,
        message: "Invalid blueprint",
      });
    } else if (
      bp.rotation_deg !== undefined &&
      (typeof bp.rotation_deg !== "number" || !VALID_ROTATIONS.has(bp.rotation_deg))
    ) {
      errors.push({
        code: "invalid_enum",
        path: `${path}.blueprint.rotation_deg`,
        message: "Expected 0, 90, 180, or 270",
      });
    }
  }
  const vertexIds = validateVertices(floor.vertices ?? {}, `${path}.vertices`, errors);
  validateWalls(floor.walls ?? {}, vertexIds, `${path}.walls`, errors);
  validateRoomsAndZones(floor, path, errors);
}

function validateFloors(
  raw: unknown,
  mode: BackupImportMode,
  errors: BackupValidationError[],
): Floor[] {
  if (!Array.isArray(raw)) {
    errors.push({ code: "invalid_type", path: "payload.floors", message: "Expected floors list" });
    return [];
  }
  if (mode === "replace" && raw.length === 0) {
    errors.push({
      code: "empty_floors",
      path: "payload.floors",
      message: "Replace mode requires at least one floor",
    });
    return [];
  }
  const seen = new Set<string>();
  raw.forEach((f, i) => {
    validateSingleFloor(f, i, seen, errors);
  });
  return errors.length === 0 ? structuredClone(raw as Floor[]) : [];
}

function validatePlaceables(
  raw: unknown,
  errors: BackupValidationError[],
): Record<string, PlaceableItem> {
  if (raw === undefined) return {};
  if (!isPlainObject(raw)) {
    errors.push({ code: "invalid_type", path: "payload.placeables", message: "Expected object" });
    return {};
  }
  for (const [pid, item] of Object.entries(raw)) {
    const pp = `payload.placeables.${pid}`;
    if (!SAFE_ID_RE.test(pid) || !isPlainObject(item)) {
      errors.push({ code: "invalid_id", path: pp, message: "Invalid placeable" });
      continue;
    }
    checkInnerId(item, pid, pp, errors);
    if (
      item.floor_id !== undefined &&
      (typeof item.floor_id !== "string" || !SAFE_ID_RE.test(item.floor_id))
    ) {
      errors.push({ code: "invalid_id", path: `${pp}.floor_id`, message: "Invalid floor_id" });
    }
    checkEnum(item.kind, VALID_PLACEABLE_KINDS, `${pp}.kind`, errors);
    checkHex(item.color, `${pp}.color`, errors);
    checkFiniteFields(
      item,
      ["x", "y", "z", "rotation_rad", "width_m", "depth_m", "height_m"],
      pp,
      errors,
    );
  }
  return errors.length === 0 ? structuredClone(raw as Record<string, PlaceableItem>) : {};
}

function validateFlowers(raw: unknown, errors: BackupValidationError[]): Record<string, Flower> {
  if (!isPlainObject(raw)) {
    errors.push({ code: "invalid_type", path: "payload.flowers", message: "Expected object" });
    return {};
  }
  for (const [fid, flower] of Object.entries(raw)) {
    const fp = `payload.flowers.${fid}`;
    if (!SAFE_ID_RE.test(fid) || !isPlainObject(flower)) {
      errors.push({ code: "invalid_id", path: fp, message: "Invalid flower" });
      continue;
    }
    checkInnerId(flower, fid, fp, errors);
    if (
      flower.data_version !== undefined &&
      flower.data_version !== null &&
      (typeof flower.data_version !== "number" ||
        !Number.isInteger(flower.data_version) ||
        flower.data_version < 1)
    ) {
      errors.push({
        code: "invalid_number",
        path: `${fp}.data_version`,
        message: "Expected integer >= 1",
      });
    }
    if (
      flower.floor_id !== undefined &&
      (typeof flower.floor_id !== "string" || !SAFE_ID_RE.test(flower.floor_id))
    ) {
      errors.push({ code: "invalid_id", path: `${fp}.floor_id`, message: "Invalid floor_id" });
    }
    checkOptionalList(flower.photos, `${fp}.photos`, errors);
    checkOptionalList(flower.watering_history, `${fp}.watering_history`, errors);
    checkOptionalList(flower.care_history, `${fp}.care_history`, errors);
    checkFiniteFields(
      flower,
      [
        "x",
        "y",
        "z",
        "diameter_m",
        "height_m",
        "watering_interval_days",
        "due_soon_hours",
        "moisture_low_threshold",
        "fertilize_interval_days",
        "rotate_interval_days",
      ],
      fp,
      errors,
    );
    checkEnum(flower.plant_archetype, VALID_ARCHETYPES, `${fp}.plant_archetype`, errors);
    checkEnum(flower.pot_style, VALID_POT_STYLES, `${fp}.pot_style`, errors);
    checkHex(flower.pot_color, `${fp}.pot_color`, errors);
    if (isPlainObject(flower.care_info)) {
      checkEnum(
        flower.care_info.light_level,
        VALID_LIGHT_LEVELS,
        `${fp}.care_info.light_level`,
        errors,
      );
    }
  }
  if (errors.length !== 0) return {};
  const cloned = structuredClone(raw as Record<string, Flower>);
  for (const flower of Object.values(cloned)) {
    flower.data_version = normalizeFlowerDataVersion(flower.data_version);
  }
  return cloned;
}

function mergeDict<T>(
  target: Record<string, T>,
  incoming: Record<string, T>,
  strategy: BackupConflictStrategy,
): { merged: Record<string, T>; conflicts: number; writtenIds: Set<string> } {
  const merged = structuredClone(target);
  const writtenIds = new Set<string>();
  let conflicts = 0;
  for (const [id, value] of Object.entries(incoming)) {
    if (id in merged) {
      conflicts += 1;
      if (strategy === "overwrite") {
        merged[id] = value;
        writtenIds.add(id);
      }
    } else {
      merged[id] = value;
      writtenIds.add(id);
    }
  }
  return { merged, conflicts, writtenIds };
}

function applyBackupData(
  current: FlowerManagementData,
  backupKind: BackupKind,
  incoming: {
    floors: Floor[];
    placeables: Record<string, PlaceableItem>;
    flowers: Record<string, Flower>;
  },
  mode: BackupImportMode,
  strategy: BackupConflictStrategy,
) {
  const conflicts: BackupConflicts = { floors: 0, placeables: 0, flowers: 0 };
  const includeFloorplan = backupKind === "full" || backupKind === "floorplan";
  const includeInventory = backupKind === "full" || backupKind === "inventory";

  let nextFloors = structuredClone(current.floors);
  let nextPlaceables = structuredClone(current.placeables ?? {});
  let nextFlowers = structuredClone(current.flowers);
  let writtenFloorIds = new Set<string>();
  let writtenFlowerIds = new Set<string>();

  if (mode === "replace") {
    if (includeFloorplan) {
      nextFloors = incoming.floors;
      nextPlaceables = incoming.placeables;
      writtenFloorIds = new Set(incoming.floors.map((f) => f.id));
    }
    if (includeInventory) {
      nextFlowers = incoming.flowers;
      writtenFlowerIds = new Set(Object.keys(incoming.flowers));
    }
  } else {
    if (includeFloorplan) {
      const floorRes = mergeDict(
        Object.fromEntries(nextFloors.map((f) => [f.id, f])),
        Object.fromEntries(incoming.floors.map((f) => [f.id, f])),
        strategy,
      );
      nextFloors = Object.values(floorRes.merged);
      conflicts.floors = floorRes.conflicts;
      writtenFloorIds = floorRes.writtenIds;

      const placeRes = mergeDict(nextPlaceables, incoming.placeables, strategy);
      nextPlaceables = placeRes.merged;
      conflicts.placeables = placeRes.conflicts;
    }
    if (includeInventory) {
      const flowerRes = mergeDict(nextFlowers, incoming.flowers, strategy);
      nextFlowers = flowerRes.merged;
      conflicts.flowers = flowerRes.conflicts;
      writtenFlowerIds = flowerRes.writtenIds;
    }
  }
  nextFloors.sort((a, b) => a.order - b.order);
  return { nextFloors, nextPlaceables, nextFlowers, conflicts, writtenFloorIds, writtenFlowerIds };
}

function relinkFlowers(flowers: Record<string, Flower>, floors: Floor[]): number {
  const floorMap = new Map(floors.map((f) => [f.id, f]));
  let orphaned = 0;
  for (const flower of Object.values(flowers)) {
    const floor = floorMap.get(flower.floor_id);
    if (!floor) {
      flower.room_id = null;
      flower.zone_id = null;
      orphaned += 1;
      continue;
    }
    flower.room_id = findRoomForPoint(flower.x, flower.y, floor);
    flower.zone_id = findZoneForPoint(flower.x, flower.y, floor);
  }
  return orphaned;
}

function stripMissingAssets(
  floors: Floor[],
  flowers: Record<string, Flower>,
  writtenFloorIds: Set<string>,
  writtenFlowerIds: Set<string>,
  photoExists: (photoId: string) => boolean,
  blueprintExists: (blueprintId: string) => boolean,
): { missingBlueprints: number; missingPhotos: number; warnings: BackupWarning[] } {
  let missingBlueprints = 0;
  let missingPhotos = 0;
  for (const floor of floors) {
    if (writtenFloorIds.has(floor.id) && floor.blueprint && !blueprintExists(floor.blueprint.id)) {
      delete floor.blueprint;
      missingBlueprints += 1;
    }
  }
  for (const [fid, flower] of Object.entries(flowers)) {
    if (writtenFlowerIds.has(fid) && Array.isArray(flower.photos)) {
      flower.photos = flower.photos.filter((photo) => {
        if (photo?.id && photoExists(photo.id)) return true;
        missingPhotos += 1;
        return false;
      });
    }
  }
  const warnings: BackupWarning[] = [];
  if (missingBlueprints > 0) {
    warnings.push({
      code: "missing_blueprints_stripped",
      message: `${missingBlueprints} blueprint reference(s) not found on disk and will be unlinked`,
      count: missingBlueprints,
    });
  }
  if (missingPhotos > 0) {
    warnings.push({
      code: "missing_photos_stripped",
      message: `${missingPhotos} photo reference(s) not found on disk and will be unlinked`,
      count: missingPhotos,
    });
  }
  return { missingBlueprints, missingPhotos, warnings };
}

export function prepareMockBackupImport(
  current: FlowerManagementData,
  rawBackup: Record<string, unknown>,
  options: {
    mode?: BackupImportMode;
    conflictStrategy?: BackupConflictStrategy;
    photoExists: (photoId: string) => boolean;
    blueprintExists: (blueprintId: string) => boolean;
  },
): { result: ImportBackupResult; nextData: FlowerManagementData | null } {
  const mode = options.mode ?? "merge";
  const conflictStrategy = options.conflictStrategy ?? "keep";
  if (!VALID_MODES.has(mode)) throw new Error(`Unsupported import mode: ${mode}`);
  if (!VALID_STRATEGIES.has(conflictStrategy)) {
    throw new Error(`Unsupported conflict_strategy: ${conflictStrategy}`);
  }

  const errors: BackupValidationError[] = [];
  const env = validateEnvelope(rawBackup, errors);
  if (errors.length > 0 || !env.backupKind || !env.payload) {
    return invalidResult(mode, conflictStrategy, env, errors);
  }

  const floors =
    env.backupKind === "full" || env.backupKind === "floorplan"
      ? validateFloors(env.payload.floors, mode, errors)
      : [];
  const placeables =
    env.backupKind === "full" || env.backupKind === "floorplan"
      ? validatePlaceables(env.payload.placeables, errors)
      : {};
  const flowers =
    env.backupKind === "full" || env.backupKind === "inventory"
      ? validateFlowers(env.payload.flowers, errors)
      : {};
  if (errors.length > 0) return invalidResult(mode, conflictStrategy, env, errors);

  const applied = applyBackupData(
    current,
    env.backupKind,
    { floors, placeables, flowers },
    mode,
    conflictStrategy,
  );
  const assets = stripMissingAssets(
    applied.nextFloors,
    applied.nextFlowers,
    applied.writtenFloorIds,
    applied.writtenFlowerIds,
    options.photoExists,
    options.blueprintExists,
  );
  const orphaned = relinkFlowers(applied.nextFlowers, applied.nextFloors);
  if (orphaned > 0) {
    assets.warnings.push({
      code: "orphaned_flower_floors",
      message: `${orphaned} plant(s) reference a floor missing from the floorplan`,
      count: orphaned,
    });
  }

  return {
    result: {
      valid: true,
      applied: false,
      backup_kind: env.backupKind,
      schema_version: env.schemaVersion,
      exported_at: env.exportedAt,
      app_version: env.appVersion,
      mode,
      conflict_strategy: conflictStrategy,
      counts: computeCounts(floors, placeables, flowers),
      conflicts: applied.conflicts,
      warnings: assets.warnings,
      errors: [],
      missing_photos_stripped: assets.missingPhotos,
      missing_blueprints_stripped: assets.missingBlueprints,
    },
    nextData: {
      schema_version: 1,
      floors: applied.nextFloors,
      placeables: applied.nextPlaceables,
      flowers: applied.nextFlowers,
    },
  };
}
