/**
 * Mock backup export/import helpers mirroring custom_components/flower_management/backup.py.
 */

import { formatIsoUtc } from "../status";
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

export function buildMockBackupEnvelope(
  data: FlowerManagementData,
  backupKind: BackupKind = "full",
  floorId?: string | null,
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
      if (matched.length === 0) {
        throw new Error(`Unknown floor_id: ${floorId}`);
      }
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
    app_version: "0.7.5",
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
    for (const wall of floorWalls) {
      openings += wall.openings?.length ?? 0;
    }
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

function validateEnvelope(
  rawBackup: Record<string, unknown>,
  errors: BackupValidationError[],
): {
  backupKind: BackupKind | null;
  schemaVersion: number | null;
  exportedAt: string | null;
  appVersion: string | null;
  payload: Record<string, unknown> | null;
} {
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
  for (let i = 0; i < raw.length; i++) {
    const floor = raw[i];
    if (!isPlainObject(floor) || typeof floor.id !== "string" || !SAFE_ID_RE.test(floor.id)) {
      errors.push({
        code: "invalid_id",
        path: `payload.floors[${i}].id`,
        message: "Invalid floor id",
      });
    }
  }
  return errors.length === 0 ? structuredClone(raw as Floor[]) : [];
}

function validateIdMap<T>(
  raw: unknown,
  path: string,
  optional: boolean,
  errors: BackupValidationError[],
): Record<string, T> {
  if (optional && raw === undefined) return {};
  if (!isPlainObject(raw)) {
    errors.push({ code: "invalid_type", path, message: `Expected object at ${path}` });
    return {};
  }
  for (const id of Object.keys(raw)) {
    if (!SAFE_ID_RE.test(id)) {
      errors.push({ code: "invalid_id", path: `${path}.${id}`, message: "Invalid id" });
    }
  }
  return errors.length === 0 ? structuredClone(raw as Record<string, T>) : {};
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
): {
  nextFloors: Floor[];
  nextPlaceables: Record<string, PlaceableItem>;
  nextFlowers: Record<string, Flower>;
  conflicts: BackupConflicts;
  writtenFloorIds: Set<string>;
  writtenFlowerIds: Set<string>;
} {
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
      ? validateIdMap<PlaceableItem>(env.payload.placeables, "payload.placeables", true, errors)
      : {};
  const flowers =
    env.backupKind === "full" || env.backupKind === "inventory"
      ? validateIdMap<Flower>(env.payload.flowers, "payload.flowers", false, errors)
      : {};
  if (errors.length > 0) {
    return invalidResult(mode, conflictStrategy, env, errors);
  }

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
