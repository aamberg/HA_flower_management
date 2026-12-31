import {
  formatIsoUtc,
  normalizeHexColor,
  normalizeNorthAngleDeg,
  parseIsoDate,
  roundMeters,
} from "../status";
import {
  CARE_EVENT_TYPES,
  PLANT_ARCHETYPES,
  POT_STYLES,
  type CareEvent,
  type CareEventType,
  type Floor,
  type Flower,
  type FlowerManagementData,
  type LogCareEventInput,
  type PestQuarantine,
  type PlaceableItem,
  type PlantArchetype,
  type PlantPhoto,
  type PotStyle,
  type Room,
  type UpsertFlowerInput,
  type WallSegment,
  type Zone,
} from "../types";
import { normalizeFloorBlueprint } from "./blueprint";
import { SEED_MONSTERA_PHOTOS } from "./seedData";

const STORAGE_KEY = "ha_flower_management_mock_v1";
const PHOTO_STORAGE_KEY = "ha_flower_management_mock_photos_v1";
const BLUEPRINT_STORAGE_KEY = "ha_flower_management_mock_blueprints_v1";

export const MAX_WATERING_HISTORY_PER_FLOWER = 10;
export const MAX_CARE_HISTORY_PER_FLOWER = 20;
export const MAX_CARE_NOTE_LENGTH = 500;
export const MAX_QUARANTINE_NOTE_LENGTH = 300;
export const MAX_PHOTOS_PER_FLOWER = 5;
export const MAX_MILESTONE_PHOTOS_PER_FLOWER = 12;
export const MAX_MILESTONE_LABEL_LENGTH = 60;

const VALID_WATERING_SOURCES = new Set(["manual", "auto", "nfc"]);
const VALID_CARE_EVENT_TYPES = new Set<string>(CARE_EVENT_TYPES);
const VALID_PLANT_ARCHETYPES = new Set<string>(PLANT_ARCHETYPES);
const VALID_POT_STYLES = new Set<string>(POT_STYLES);

function normalizePositiveInterval(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return Math.round(Math.max(1, Math.min(365, value)) * 100) / 100;
}

export function normalizePestQuarantine(
  value: PestQuarantine | null | undefined,
  fallbackFlaggedAt?: string,
): PestQuarantine | undefined {
  if (!value || !value.active) {
    return undefined;
  }
  const normalized: PestQuarantine = { active: true };
  if (typeof value.note === "string") {
    const trimmed = value.note.trim().slice(0, MAX_QUARANTINE_NOTE_LENGTH);
    if (trimmed) {
      normalized.note = trimmed;
    }
  }
  const parsedFlagged = parseIsoDate(value.flagged_at);
  if (parsedFlagged) {
    normalized.flagged_at = formatIsoUtc(parsedFlagged);
  } else if (fallbackFlaggedAt) {
    normalized.flagged_at = fallbackFlaggedAt;
  }
  return normalized;
}

export function resolveFlowerCareLifecycle(
  input: Pick<
    UpsertFlowerInput,
    | "fertilize_interval_days"
    | "fertilize_winter_pause"
    | "rotate_interval_days"
    | "pest_quarantine"
  >,
  existing: Flower | undefined,
  nowIso: string,
): Pick<
  Flower,
  | "fertilize_interval_days"
  | "fertilize_winter_pause"
  | "rotate_interval_days"
  | "care_history"
  | "pest_quarantine"
> {
  const fertInterval =
    input.fertilize_interval_days !== undefined
      ? normalizePositiveInterval(input.fertilize_interval_days)
      : normalizePositiveInterval(existing?.fertilize_interval_days);
  const fertWinterPause =
    input.fertilize_winter_pause !== undefined
      ? Boolean(input.fertilize_winter_pause)
      : existing?.fertilize_winter_pause !== undefined
        ? Boolean(existing.fertilize_winter_pause)
        : fertInterval !== undefined
          ? true
          : undefined;
  const rotInterval =
    input.rotate_interval_days !== undefined
      ? normalizePositiveInterval(input.rotate_interval_days)
      : normalizePositiveInterval(existing?.rotate_interval_days);
  const quarantine =
    input.pest_quarantine !== undefined
      ? normalizePestQuarantine(
          input.pest_quarantine,
          existing?.pest_quarantine?.active
            ? (existing.pest_quarantine.flagged_at ?? nowIso)
            : nowIso,
        )
      : normalizePestQuarantine(existing?.pest_quarantine);

  return {
    ...(fertInterval !== undefined ? { fertilize_interval_days: fertInterval } : {}),
    ...(fertWinterPause !== undefined ? { fertilize_winter_pause: fertWinterPause } : {}),
    ...(rotInterval !== undefined ? { rotate_interval_days: rotInterval } : {}),
    ...(existing?.care_history?.length ? { care_history: [...existing.care_history] } : {}),
    ...(quarantine ? { pest_quarantine: quarantine } : {}),
  };
}

function normalizeCareEventRecord(ev: unknown): CareEvent | null {
  if (!ev || typeof ev !== "object") {
    return null;
  }
  const raw = ev as Record<string, unknown>;
  const rawId = typeof raw.id === "string" ? raw.id.trim().slice(0, 64) : "";
  const rawType = typeof raw.type === "string" ? raw.type : "";
  const parsedTs = typeof raw.timestamp === "string" ? parseIsoDate(raw.timestamp) : null;
  if (!rawId || !VALID_CARE_EVENT_TYPES.has(rawType) || !parsedTs) {
    return null;
  }
  const normalized: CareEvent = {
    id: rawId,
    type: rawType as CareEventType,
    timestamp: formatIsoUtc(parsedTs),
  };
  if (typeof raw.note === "string") {
    const trimmedNote = raw.note.trim().slice(0, MAX_CARE_NOTE_LENGTH);
    if (trimmedNote) {
      normalized.note = trimmedNote;
    }
  }
  return normalized;
}

function sortAndCapCareHistory(history: CareEvent[]): CareEvent[] {
  return [...history]
    .sort((a, b) => {
      const ta = parseIsoDate(a.timestamp)?.getTime() ?? 0;
      const tb = parseIsoDate(b.timestamp)?.getTime() ?? 0;
      return ta - tb;
    })
    .slice(-MAX_CARE_HISTORY_PER_FLOWER);
}

export function appendMockCareEvent(
  flower: Flower,
  input: LogCareEventInput,
  eventId: string,
): CareEvent {
  if (!VALID_CARE_EVENT_TYPES.has(input.care_type)) {
    throw new Error(`Invalid care_type: ${String(input.care_type)}`);
  }
  const now = new Date();
  const parsed = input.timestamp ? parseIsoDate(input.timestamp) : null;
  const effective = parsed && parsed.getTime() < now.getTime() ? parsed : now;
  const event: CareEvent = {
    id: eventId,
    type: input.care_type as CareEventType,
    timestamp: formatIsoUtc(effective),
  };
  if (typeof input.note === "string") {
    const trimmed = input.note.trim().slice(0, MAX_CARE_NOTE_LENGTH);
    if (trimmed) {
      event.note = trimmed;
    }
  }
  const history = flower.care_history ? [...flower.care_history, event] : [event];
  flower.care_history = sortAndCapCareHistory(history);
  flower.updated_at = formatIsoUtc(now);
  return event;
}

export function removeMockCareEvent(flower: Flower, eventId: string): void {
  const history = flower.care_history ?? [];
  const idx = history.findIndex((ev) => ev.id === eventId);
  if (idx === -1) {
    throw new Error(`Unknown care event_id: ${eventId}`);
  }
  const next = history.filter((_, i) => i !== idx);
  if (next.length > 0) {
    flower.care_history = next;
  } else {
    delete flower.care_history;
  }
  flower.updated_at = formatIsoUtc(new Date());
}

function resolveValidatedEnum<T extends string>(
  fieldName: string,
  incoming: T | null | undefined,
  existing: T | undefined,
  allowed: ReadonlySet<string>,
): T | undefined {
  if (incoming === undefined) {
    return existing && allowed.has(existing) ? existing : undefined;
  }
  if (incoming === null) {
    return undefined;
  }
  if (!allowed.has(incoming)) {
    throw new Error(`Invalid ${fieldName}: ${String(incoming)}`);
  }
  return incoming;
}

function resolveValidatedHexColor(
  fieldName: string,
  incoming: string | null | undefined,
  existing: string | undefined,
): string | undefined {
  if (incoming === undefined) {
    return existing ? (normalizeHexColor(existing) ?? undefined) : undefined;
  }
  if (incoming === null || incoming.trim() === "") {
    return undefined;
  }
  const normalized = normalizeHexColor(incoming);
  if (normalized === null) {
    throw new Error(`${fieldName} must be a valid hex string (#RGB or #RRGGBB)`);
  }
  return normalized;
}

export function resolveFlowerAppearance(
  input: Pick<UpsertFlowerInput, "plant_archetype" | "pot_style" | "pot_color">,
  existing?: Pick<Flower, "plant_archetype" | "pot_style" | "pot_color">,
): Pick<Flower, "plant_archetype" | "pot_style" | "pot_color"> {
  const archetype = resolveValidatedEnum(
    "plant_archetype",
    input.plant_archetype,
    existing?.plant_archetype,
    VALID_PLANT_ARCHETYPES,
  );
  const potStyle = resolveValidatedEnum(
    "pot_style",
    input.pot_style,
    existing?.pot_style,
    VALID_POT_STYLES,
  );
  const potColor = resolveValidatedHexColor("pot_color", input.pot_color, existing?.pot_color);
  return {
    ...(archetype ? { plant_archetype: archetype } : {}),
    ...(potStyle ? { pot_style: potStyle } : {}),
    ...(potColor ? { pot_color: potColor } : {}),
  };
}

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

function normalizeFlowerCareLifecycleInPlace(flower: Flower): void {
  const fertInterval = normalizePositiveInterval(flower.fertilize_interval_days);
  if (fertInterval !== undefined) {
    flower.fertilize_interval_days = fertInterval;
    if (flower.fertilize_winter_pause === undefined) {
      flower.fertilize_winter_pause = true;
    }
  } else {
    delete flower.fertilize_interval_days;
  }
  const rotInterval = normalizePositiveInterval(flower.rotate_interval_days);
  if (rotInterval !== undefined) {
    flower.rotate_interval_days = rotInterval;
  } else {
    delete flower.rotate_interval_days;
  }
  if (Array.isArray(flower.care_history)) {
    const cleaned = sortAndCapCareHistory(
      flower.care_history
        .map((ev) => normalizeCareEventRecord(ev))
        .filter((ev): ev is CareEvent => ev !== null),
    );
    if (cleaned.length > 0) {
      flower.care_history = cleaned;
    } else {
      delete flower.care_history;
    }
  }
  const normQuarantine = normalizePestQuarantine(flower.pest_quarantine);
  if (normQuarantine) {
    flower.pest_quarantine = normQuarantine;
  } else {
    delete flower.pest_quarantine;
  }
}

export function resolveValidatedNfcTag(
  incoming: string | null | undefined,
  flowerId: string,
  flowers: Record<string, Flower>,
  existingTag: string | null | undefined,
): string | undefined {
  if (incoming === undefined) {
    return existingTag ?? undefined;
  }
  const trimmed = (incoming ?? "").trim();
  if (trimmed.length > 128) {
    throw new Error("nfc_tag_id exceeds maximum length of 128");
  }
  if (!trimmed) {
    return undefined;
  }
  for (const [otherId, otherFlower] of Object.entries(flowers)) {
    if (otherId !== flowerId && otherFlower.nfc_tag_id === trimmed) {
      throw new Error(`NFC tag '${trimmed}' is already bound to another flower`);
    }
  }
  return trimmed;
}

export function normalizeFlowerDataVersion(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    return 1;
  }
  return value;
}

function normalizeFlowerInPlace(flower: Flower): void {
  flower.data_version = normalizeFlowerDataVersion(flower.data_version);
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
  if (!flower.plant_archetype || !VALID_PLANT_ARCHETYPES.has(flower.plant_archetype)) {
    delete flower.plant_archetype;
  } else {
    flower.plant_archetype = flower.plant_archetype as PlantArchetype;
  }
  if (!flower.pot_style || !VALID_POT_STYLES.has(flower.pot_style)) {
    delete flower.pot_style;
  } else {
    flower.pot_style = flower.pot_style as PotStyle;
  }
  const normPotColor = normalizeHexColor(flower.pot_color);
  if (normPotColor !== null) {
    flower.pot_color = normPotColor;
  } else {
    delete flower.pot_color;
  }
  normalizeFlowerCareLifecycleInPlace(flower);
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
