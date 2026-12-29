import { normalizeHexColor, normalizeNorthAngleDeg, roundMeters } from "../status";
import type {
  Floor,
  Flower,
  FlowerManagementData,
  PlaceableItem,
  PlantPhoto,
  Room,
  WallSegment,
  Zone,
} from "../types";
import { normalizeFloorBlueprint } from "./blueprint";
import { SEED_MONSTERA_PHOTOS } from "./seedData";

const STORAGE_KEY = "ha_flower_management_mock_v1";
const PHOTO_STORAGE_KEY = "ha_flower_management_mock_photos_v1";
const BLUEPRINT_STORAGE_KEY = "ha_flower_management_mock_blueprints_v1";

export const MAX_WATERING_HISTORY_PER_FLOWER = 10;
export const MAX_PHOTOS_PER_FLOWER = 5;
export const MAX_MILESTONE_PHOTOS_PER_FLOWER = 12;
export const MAX_MILESTONE_LABEL_LENGTH = 60;

const VALID_WATERING_SOURCES = new Set(["manual", "auto", "nfc"]);

export function hasLocalStorage(): boolean {
  try {
    return typeof globalThis !== "undefined" && "localStorage" in globalThis;
  } catch {
    return false;
  }
}

export function normalizeOptionalEntityId(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeClimateFields(target: {
  floor_color?: string;
  temperature_entity_id?: string | null;
  humidity_entity_id?: string | null;
}): void {
  const normColor = normalizeHexColor(target.floor_color);
  if (normColor !== null) {
    target.floor_color = normColor;
  } else {
    delete target.floor_color;
  }
  const normTemp = normalizeOptionalEntityId(target.temperature_entity_id);
  if (normTemp !== undefined) {
    target.temperature_entity_id = normTemp;
  } else {
    delete target.temperature_entity_id;
  }
  const normHum = normalizeOptionalEntityId(target.humidity_entity_id);
  if (normHum !== undefined) {
    target.humidity_entity_id = normHum;
  } else {
    delete target.humidity_entity_id;
  }
}

export function normalizeWallSegment(wall: WallSegment): WallSegment {
  const cloned = structuredClone(wall);
  const normColor = normalizeHexColor(cloned.color);
  if (normColor !== null) {
    cloned.color = normColor;
  } else {
    delete cloned.color;
  }
  if (Array.isArray(cloned.openings)) {
    cloned.openings = cloned.openings.map((op) => {
      const normContact = normalizeOptionalEntityId(op.contact_entity_id);
      if (normContact !== undefined && normContact.startsWith("binary_sensor.")) {
        return { ...op, contact_entity_id: normContact };
      }
      const next = { ...op };
      delete next.contact_entity_id;
      return next;
    });
  }
  return cloned;
}

export function normalizeRoomRecord(room: Room): Room {
  const cloned = structuredClone(room);
  normalizeClimateFields(cloned);
  return cloned;
}

export function normalizeZoneRecord(id: string, zone: Zone): Zone {
  const cloned = structuredClone(zone);
  normalizeClimateFields(cloned);
  return {
    ...cloned,
    id: cloned.id || id,
    points: cloned.points.map((pt) => ({
      x: roundMeters(pt.x),
      y: roundMeters(pt.y),
    })),
  };
}

function normalizeFloorInPlace(floor: Floor): void {
  floor.north_angle_deg = normalizeNorthAngleDeg(floor.north_angle_deg);
  if (!floor.zones || typeof floor.zones !== "object") {
    floor.zones = {};
  }
  for (const wall of Object.values(floor.walls ?? {})) {
    const normColor = normalizeHexColor(wall.color);
    if (normColor !== null) {
      wall.color = normColor;
    } else {
      delete wall.color;
    }
  }
  for (const room of Object.values(floor.rooms ?? {})) {
    normalizeClimateFields(room);
  }
  for (const zone of Object.values(floor.zones ?? {})) {
    normalizeClimateFields(zone);
  }
  const normalizedBlueprint = normalizeFloorBlueprint(floor.blueprint);
  if (normalizedBlueprint) {
    floor.blueprint = normalizedBlueprint;
  } else {
    delete floor.blueprint;
  }
}

function normalizePhotoInPlace(photo: PlantPhoto): void {
  const isMilestone = Boolean(photo.is_milestone);
  photo.is_milestone = isMilestone;
  if (!isMilestone || typeof photo.milestone_label !== "string") {
    delete photo.milestone_label;
    return;
  }
  const trimmed = photo.milestone_label.trim().slice(0, MAX_MILESTONE_LABEL_LENGTH);
  if (trimmed) {
    photo.milestone_label = trimmed;
  } else {
    delete photo.milestone_label;
  }
}

function normalizeFlowerInPlace(flower: Flower): void {
  if (typeof flower.z !== "number" || !Number.isFinite(flower.z)) {
    flower.z = 0.0;
  }
  if (flower.zone_id === undefined) {
    flower.zone_id = null;
  }
  flower.auto_water_detection_enabled = Boolean(flower.auto_water_detection_enabled);
  if (Array.isArray(flower.watering_history)) {
    for (const ev of flower.watering_history) {
      if (!ev.source || !VALID_WATERING_SOURCES.has(ev.source)) {
        ev.source = "manual";
      }
    }
  }
  if (Array.isArray(flower.photos)) {
    for (const photo of flower.photos) {
      normalizePhotoInPlace(photo);
    }
  }
}

function normalizePlaceableInPlace(item: PlaceableItem): void {
  if (typeof item.z !== "number" || !Number.isFinite(item.z)) {
    item.z = 0;
  }
  if (typeof item.height_m !== "number" || !Number.isFinite(item.height_m) || item.height_m <= 0) {
    item.height_m = 0.75;
  }
  if (typeof item.can_place_flowers !== "boolean") {
    item.can_place_flowers = false;
  }
  if (typeof item.can_wall_mount !== "boolean") {
    item.can_wall_mount = false;
  }
  const normColor = normalizeHexColor(item.color);
  if (normColor !== null) {
    item.color = normColor;
  } else {
    delete item.color;
  }
}

export function loadMockDataFromStorage(persistToStorage: boolean): FlowerManagementData | null {
  if (!persistToStorage || !hasLocalStorage()) {
    return null;
  }
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FlowerManagementData;
    if (parsed?.schema_version !== 1 || !Array.isArray(parsed.floors)) {
      return null;
    }
    for (const floor of parsed.floors) {
      normalizeFloorInPlace(floor);
    }
    for (const flower of Object.values(parsed.flowers ?? {})) {
      normalizeFlowerInPlace(flower);
    }
    if (!parsed.placeables || typeof parsed.placeables !== "object") {
      parsed.placeables = {};
    } else {
      for (const item of Object.values(parsed.placeables)) {
        normalizePlaceableInPlace(item);
      }
    }
    return parsed;
  } catch {
    // Ignore corrupt dev storage and re-seed.
    return null;
  }
}

export function loadMockPhotosFromStorage(persistToStorage: boolean): Record<string, string> {
  if (!persistToStorage || !hasLocalStorage()) {
    return { ...SEED_MONSTERA_PHOTOS };
  }
  try {
    const raw = globalThis.localStorage.getItem(PHOTO_STORAGE_KEY);
    if (raw) {
      return {
        ...SEED_MONSTERA_PHOTOS,
        ...(JSON.parse(raw) as Record<string, string>),
      };
    }
  } catch {
    // Ignore corrupt dev storage.
  }
  return { ...SEED_MONSTERA_PHOTOS };
}

export function loadMockBlueprintsFromStorage(persistToStorage: boolean): Record<string, string> {
  if (!persistToStorage || !hasLocalStorage()) {
    return {};
  }
  try {
    const raw = globalThis.localStorage.getItem(BLUEPRINT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return { ...(parsed as Record<string, string>) };
      }
    }
  } catch {
    // Ignore corrupt dev storage.
  }
  return {};
}

export function saveMockToStorage(
  persistToStorage: boolean,
  data: FlowerManagementData,
  photoDataUrls: Record<string, string>,
  blueprintDataUrls?: Record<string, string>,
): void {
  if (!persistToStorage || !hasLocalStorage()) {
    return;
  }
  try {
    globalThis.localStorage.setItem(PHOTO_STORAGE_KEY, JSON.stringify(photoDataUrls));
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors in dev mode.
  }
  if (blueprintDataUrls !== undefined) {
    try {
      globalThis.localStorage.setItem(BLUEPRINT_STORAGE_KEY, JSON.stringify(blueprintDataUrls));
    } catch {
      // Oversized blueprint data URLs must not block persisting core mock state.
    }
  }
}
