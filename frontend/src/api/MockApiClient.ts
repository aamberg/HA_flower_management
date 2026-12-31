import type { ApiClient } from "./ApiClient";
import { applyMockAiAdvice, applyMockAiResult, buildMockAiAdvice } from "./mock/ai";
import { buildMockBackupEnvelope, prepareMockBackupImport } from "./mock/backup";
import { applyBlueprintUpdate, createMockBlueprint, readBlueprintFile } from "./mock/blueprint";
import { buildMockStatePayload } from "./mock/payload";
import {
  appendPhotoWithEviction,
  applyPhotoMilestoneUpdate,
  readFileAsDataUrl,
} from "./mock/photos";
import { SEED_MONSTERA_PHOTOS, createSeededMockData } from "./mock/seedData";
import {
  listMockClimateSensors,
  listMockMoistureSensors,
  listMockOpeningSensors,
} from "./mock/sensors";
import {
  MAX_WATERING_HISTORY_PER_FLOWER,
  appendMockCareEvent,
  hasLocalStorage,
  loadMockBlueprintsFromStorage,
  loadMockDataFromStorage,
  loadMockPhotosFromStorage,
  normalizeRoomRecord,
  normalizeWallSegment,
  normalizeZoneRecord,
  removeMockCareEvent,
  resolveFlowerAppearance,
  resolveFlowerCareLifecycle,
  resolveValidatedNfcTag,
  saveMockToStorage,
} from "./mock/storage";
import {
  DEFAULT_DUE_SOON_HOURS,
  DEFAULT_NORTH_ANGLE_DEG,
  DEFAULT_WALL_HEIGHT_M,
  DEFAULT_WALL_THICKNESS_M,
  findRoomForPoint,
  findZoneForPoint,
  formatIsoUtc,
  normalizeHexColor,
  normalizeNorthAngleDeg,
  roundMeters,
} from "./status";
import { FLOWER_DATA_VERSION } from "./types";
import type {
  AiPlantResult,
  ApplyAiResultInput,
  AskAiInput,
  BackupEnvelope,
  BinarySensorOption,
  CareEvent,
  ClimateSensorKind,
  ClimateSensorOption,
  ExportBackupInput,
  Floor,
  FloorBlueprint,
  Flower,
  FlowerManagementData,
  FlowerManagementStatePayload,
  ImportBackupInput,
  ImportBackupResult,
  LastScannedTag,
  LogCareEventInput,
  MoistureSensorOption,
  PlaceableItem,
  PlantPhoto,
  SaveFloorplanInput,
  SnoozeFlowerInput,
  UpdateBlueprintInput,
  UpdatePhotoInput,
  UpsertFloorInput,
  UpsertFlowerInput,
  UpsertPlaceableInput,
  WaterBatchEventRef,
  WaterFlowerInput,
  WaterFlowersBatchInput,
  WateringEvent,
} from "./types";

export { createSeededMockData } from "./mock/seedData";
export {
  MAX_MILESTONE_LABEL_LENGTH,
  MAX_MILESTONE_PHOTOS_PER_FLOWER,
  MAX_PHOTOS_PER_FLOWER,
  MAX_WATERING_HISTORY_PER_FLOWER,
} from "./mock/storage";

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rand}`;
}

export class MockApiClient implements ApiClient {
  private data: FlowerManagementData;
  private photoDataUrls: Record<string, string> = {};
  private blueprintDataUrls: Record<string, string> = {};
  private lastScannedTag: LastScannedTag | null = null;
  private listeners = new Set<(state: FlowerManagementStatePayload) => void>();
  private persistToStorage: boolean;
  private aiDelayMs: number;

  constructor(options?: {
    initialData?: FlowerManagementData;
    persist?: boolean;
    aiDelayMs?: number;
  }) {
    this.persistToStorage = options?.persist ?? hasLocalStorage();
    this.aiDelayMs = options?.aiDelayMs ?? 800;
    if (options?.initialData) {
      this.data = structuredClone(options.initialData);
    } else {
      this.data = loadMockDataFromStorage(this.persistToStorage) ?? createSeededMockData();
    }
    this.photoDataUrls = loadMockPhotosFromStorage(this.persistToStorage);
    this.blueprintDataUrls = loadMockBlueprintsFromStorage(this.persistToStorage);
  }

  private saveToStorage(): void {
    saveMockToStorage(this.persistToStorage, this.data, this.photoDataUrls, this.blueprintDataUrls);
  }

  public resetDemo(): FlowerManagementStatePayload {
    this.data = createSeededMockData();
    this.photoDataUrls = { ...SEED_MONSTERA_PHOTOS };
    this.blueprintDataUrls = {};
    this.lastScannedTag = null;
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return payload;
  }

  /** Simulate an HA `tag_scanned` event for dev/test NFC capture flows. */
  public simulateTagScan(tagId: string): FlowerManagementStatePayload {
    const trimmed = tagId.trim().slice(0, 128);
    if (!trimmed) {
      return this.buildPayload();
    }
    this.lastScannedTag = {
      tag_id: trimmed,
      scanned_at: formatIsoUtc(new Date()),
    };
    const payload = this.buildPayload();
    this.notify(payload);
    return payload;
  }

  private appendWateringEvent(
    flower: Flower,
    timestamp: string,
    source: WateringEvent["source"],
    note?: string,
  ): WateringEvent {
    const event: WateringEvent = {
      id: generateId("evt"),
      timestamp,
      source,
      ...(note ? { note } : {}),
    };
    flower.watering_history.push(event);
    if (flower.watering_history.length > MAX_WATERING_HISTORY_PER_FLOWER) {
      flower.watering_history.splice(
        0,
        flower.watering_history.length - MAX_WATERING_HISTORY_PER_FLOWER,
      );
    }
    delete flower.snoozed_until;
    return event;
  }

  /** Simulate an auto-detected watering event from a moisture sensor jump. */
  public simulateAutoWater(
    flowerId: string,
    options?: { timestamp?: string; note?: string },
  ): { event: WateringEvent } & FlowerManagementStatePayload {
    const flower = this.data.flowers[flowerId];
    if (!flower) {
      throw new Error(`Unknown flower_id: ${flowerId}`);
    }
    const nowIso = options?.timestamp ?? formatIsoUtc(new Date());
    const event = this.appendWateringEvent(
      flower,
      nowIso,
      "auto",
      options?.note ?? "Auto-detected from moisture sensor",
    );
    flower.updated_at = nowIso;
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return { event, ...payload };
  }

  private buildPayload(): FlowerManagementStatePayload {
    return buildMockStatePayload(this.data, this.lastScannedTag);
  }

  private notify(payload: FlowerManagementStatePayload): void {
    for (const listener of this.listeners) {
      listener(structuredClone(payload));
    }
  }

  private getFloorOrThrow(floorId: string): Floor {
    const floor = this.data.floors.find((f) => f.id === floorId);
    if (!floor) {
      throw new Error(`Unknown floor_id: ${floorId}`);
    }
    return floor;
  }

  private recomputeFlowerRooms(floor: Floor): void {
    for (const flower of Object.values(this.data.flowers)) {
      if (flower.floor_id === floor.id) {
        flower.room_id = findRoomForPoint(flower.x, flower.y, floor);
        flower.zone_id = findZoneForPoint(flower.x, flower.y, floor);
      }
    }
    for (const item of Object.values(this.data.placeables ?? {})) {
      if (item.floor_id === floor.id) {
        item.room_id = findRoomForPoint(item.x, item.y, floor);
      }
    }
  }

  async getState(): Promise<FlowerManagementStatePayload> {
    return this.buildPayload();
  }

  async subscribe(onUpdate: (state: FlowerManagementStatePayload) => void): Promise<() => void> {
    this.listeners.add(onUpdate);
    return () => {
      this.listeners.delete(onUpdate);
    };
  }

  async saveFloorplan(input: SaveFloorplanInput): Promise<FlowerManagementStatePayload> {
    const floor = this.getFloorOrThrow(input.floor_id);
    floor.vertices = Object.fromEntries(
      Object.entries(input.vertices).map(([id, v]) => [
        id,
        { id, x: roundMeters(v.x), y: roundMeters(v.y) },
      ]),
    );
    floor.walls = Object.fromEntries(
      Object.entries(input.walls).map(([id, w]) => [id, normalizeWallSegment(w)]),
    );
    floor.rooms = Object.fromEntries(
      Object.entries(input.rooms).map(([id, r]) => [id, normalizeRoomRecord(r)]),
    );
    if (input.zones !== undefined) {
      floor.zones = Object.fromEntries(
        Object.entries(input.zones).map(([id, z]) => [id, normalizeZoneRecord(id, z)]),
      );
    } else if (!floor.zones) {
      floor.zones = {};
    }
    if (input.north_angle_deg !== undefined) {
      floor.north_angle_deg = normalizeNorthAngleDeg(input.north_angle_deg);
    } else if (floor.north_angle_deg === undefined) {
      floor.north_angle_deg = DEFAULT_NORTH_ANGLE_DEG;
    }
    this.recomputeFlowerRooms(floor);
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return payload;
  }

  async upsertFloor(input: UpsertFloorInput): Promise<FlowerManagementStatePayload> {
    const existing = input.floor_id
      ? this.data.floors.find((f) => f.id === input.floor_id)
      : undefined;

    if (existing) {
      existing.name = input.name.trim();
      if (input.order !== undefined) existing.order = input.order;
      if (input.wall_height_m !== undefined) {
        existing.wall_height_m = roundMeters(input.wall_height_m);
      }
      if (input.wall_thickness_m !== undefined) {
        existing.wall_thickness_m = roundMeters(input.wall_thickness_m);
      }
      if (input.north_angle_deg !== undefined) {
        existing.north_angle_deg = normalizeNorthAngleDeg(input.north_angle_deg);
      }
    } else {
      const floorId = input.floor_id ?? generateId("floor");
      const nextOrder =
        input.order ??
        (this.data.floors.length > 0 ? Math.max(...this.data.floors.map((f) => f.order)) + 1 : 0);
      this.data.floors.push({
        id: floorId,
        name: input.name.trim(),
        order: nextOrder,
        wall_height_m: roundMeters(input.wall_height_m ?? DEFAULT_WALL_HEIGHT_M),
        wall_thickness_m: roundMeters(input.wall_thickness_m ?? DEFAULT_WALL_THICKNESS_M),
        north_angle_deg: normalizeNorthAngleDeg(input.north_angle_deg),
        vertices: {},
        walls: {},
        rooms: {},
        zones: {},
      });
    }

    this.data.floors.sort((a, b) => a.order - b.order);
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return payload;
  }

  async deleteFloor(floorId: string): Promise<FlowerManagementStatePayload> {
    if (this.data.floors.length <= 1) {
      throw new Error("Cannot delete the last remaining floor");
    }
    const idx = this.data.floors.findIndex((f) => f.id === floorId);
    if (idx === -1) {
      throw new Error(`Unknown floor_id: ${floorId}`);
    }
    const [removedFloor] = this.data.floors.splice(idx, 1);
    if (removedFloor?.blueprint?.id) {
      delete this.blueprintDataUrls[removedFloor.blueprint.id];
    }
    for (const [fid, flower] of Object.entries(this.data.flowers)) {
      if (flower.floor_id === floorId) {
        delete this.data.flowers[fid];
      }
    }
    for (const [pid, item] of Object.entries(this.data.placeables ?? {})) {
      if (item.floor_id === floorId) {
        delete this.data.placeables[pid];
      }
    }
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return payload;
  }

  async upsertFlower(
    input: UpsertFlowerInput,
  ): Promise<{ flower: Flower } & FlowerManagementStatePayload> {
    const floor = this.getFloorOrThrow(input.floor_id);
    const nowIso = formatIsoUtc(new Date());
    const flowerId = input.flower_id ?? generateId("flower");
    const existing = this.data.flowers[flowerId];
    const x = roundMeters(input.x);
    const y = roundMeters(input.y);
    const roomId = findRoomForPoint(x, y, floor);
    const zoneId = findZoneForPoint(x, y, floor);

    const nextNfcTagId = resolveValidatedNfcTag(
      input.nfc_tag_id,
      flowerId,
      this.data.flowers,
      existing?.nfc_tag_id,
    );

    const nextZ = roundMeters(
      Math.max(0, Math.min(20, input.z !== undefined ? input.z : (existing?.z ?? 0.0))),
    );
    const moved =
      existing !== undefined &&
      (existing.floor_id !== input.floor_id ||
        roundMeters(existing.x) !== x ||
        roundMeters(existing.y) !== y ||
        roundMeters(existing.z ?? 0.0) !== nextZ);

    const sunlightEstimate =
      input.sunlight_estimate !== undefined
        ? input.sunlight_estimate
        : moved
          ? undefined
          : existing?.sunlight_estimate;

    const flower: Flower = {
      id: flowerId,
      data_version: existing ? existing.data_version : FLOWER_DATA_VERSION,
      floor_id: input.floor_id,
      room_id: roomId,
      zone_id: zoneId,
      name: input.name.trim(),
      species: input.species !== undefined ? (input.species ?? undefined) : existing?.species,
      x,
      y,
      z: nextZ,
      diameter_m: roundMeters(input.diameter_m),
      ...(input.height_m !== undefined
        ? input.height_m !== null
          ? {
              height_m: roundMeters(Math.max(0.05, Math.min(4.0, input.height_m))),
            }
          : {}
        : existing?.height_m !== undefined
          ? { height_m: existing.height_m }
          : {}),
      watering_interval_days:
        input.watering_interval_days !== undefined
          ? input.watering_interval_days
          : (existing?.watering_interval_days ?? null),
      adaptive_watering_enabled:
        input.adaptive_watering_enabled !== undefined
          ? Boolean(input.adaptive_watering_enabled)
          : Boolean(existing?.adaptive_watering_enabled ?? false),
      auto_water_detection_enabled:
        input.auto_water_detection_enabled !== undefined
          ? Boolean(input.auto_water_detection_enabled)
          : Boolean(existing?.auto_water_detection_enabled ?? false),
      due_soon_hours:
        input.due_soon_hours !== undefined && input.due_soon_hours !== null
          ? input.due_soon_hours
          : (existing?.due_soon_hours ?? DEFAULT_DUE_SOON_HOURS),
      moisture_entity_id:
        input.moisture_entity_id !== undefined
          ? input.moisture_entity_id
          : (existing?.moisture_entity_id ?? null),
      moisture_low_threshold:
        input.moisture_low_threshold !== undefined
          ? input.moisture_low_threshold
          : (existing?.moisture_low_threshold ?? null),
      watering_history: existing ? [...existing.watering_history] : [],
      photos: existing ? [...existing.photos] : [],
      care_info: input.care_info !== undefined ? input.care_info : (existing?.care_info ?? null),
      ...(sunlightEstimate ? { sunlight_estimate: sunlightEstimate } : {}),
      ...(nextNfcTagId ? { nfc_tag_id: nextNfcTagId } : {}),
      ...resolveFlowerAppearance(input, existing),
      ...resolveFlowerCareLifecycle(input, existing, nowIso),
      created_at: existing?.created_at ?? nowIso,
      updated_at: nowIso,
    };

    this.data.flowers[flowerId] = flower;
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return { flower: structuredClone(flower), ...payload };
  }

  async deleteFlower(flowerId: string): Promise<FlowerManagementStatePayload> {
    if (!this.data.flowers[flowerId]) {
      throw new Error(`Unknown flower_id: ${flowerId}`);
    }
    delete this.data.flowers[flowerId];
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return payload;
  }

  async upsertPlaceable(
    input: UpsertPlaceableInput,
  ): Promise<{ placeable: PlaceableItem } & FlowerManagementStatePayload> {
    const floor = this.getFloorOrThrow(input.floor_id);
    if (!this.data.placeables) {
      this.data.placeables = {};
    }
    const placeableId = input.placeable_id ?? generateId("place");
    const existing = this.data.placeables[placeableId];
    const x = roundMeters(input.x);
    const y = roundMeters(input.y);
    const roomId = findRoomForPoint(x, y, floor);
    const rotationRad = Number(
      (
        (input.rotation_rad !== undefined
          ? input.rotation_rad
          : (existing?.rotation_rad ?? 0)) as number
      ).toFixed(4),
    );
    const widthM = roundMeters(Math.max(0.05, input.width_m ?? existing?.width_m ?? 0.5));
    const depthM = roundMeters(Math.max(0.05, input.depth_m ?? existing?.depth_m ?? 0.5));
    const heightM = roundMeters(Math.max(0.01, input.height_m ?? existing?.height_m ?? 0.75));

    const placeable: PlaceableItem = {
      id: placeableId,
      kind: input.kind ?? existing?.kind ?? "furniture",
      floor_id: input.floor_id,
      room_id: roomId,
      x,
      y,
      z: roundMeters(
        Math.max(0, Math.min(20, input.z !== undefined ? input.z : (existing?.z ?? 0))),
      ),
      rotation_rad: rotationRad,
      width_m: widthM,
      depth_m: depthM,
      height_m: heightM,
      can_place_flowers: input.can_place_flowers ?? existing?.can_place_flowers ?? false,
      can_wall_mount: input.can_wall_mount ?? existing?.can_wall_mount ?? false,
      metadata:
        input.metadata !== undefined
          ? structuredClone(input.metadata)
          : existing
            ? structuredClone(existing.metadata)
            : {},
    };

    const rawCatalogId = input.catalog_id !== undefined ? input.catalog_id : existing?.catalog_id;
    if (typeof rawCatalogId === "string" && rawCatalogId.trim().length > 0) {
      placeable.catalog_id = rawCatalogId.trim();
    }

    const rawColor = input.color !== undefined ? input.color : existing?.color;
    const normColor = normalizeHexColor(rawColor);
    if (normColor !== null) {
      placeable.color = normColor;
    }

    const rawLabel = input.label !== undefined ? input.label : existing?.label;
    if (typeof rawLabel === "string" && rawLabel.trim().length > 0) {
      placeable.label = rawLabel.trim();
    }

    this.data.placeables[placeableId] = placeable;
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return { placeable: structuredClone(placeable), ...payload };
  }

  async deletePlaceable(placeableId: string): Promise<FlowerManagementStatePayload> {
    if (!this.data.placeables?.[placeableId]) {
      throw new Error(`Unknown placeable_id: ${placeableId}`);
    }
    delete this.data.placeables[placeableId];
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return payload;
  }

  async waterFlower(
    input: WaterFlowerInput,
  ): Promise<{ event: WateringEvent } & FlowerManagementStatePayload> {
    const flower = this.data.flowers[input.flower_id];
    if (!flower) {
      throw new Error(`Unknown flower_id: ${input.flower_id}`);
    }
    const nowIso = input.timestamp ?? formatIsoUtc(new Date());
    const event = this.appendWateringEvent(flower, nowIso, "manual", input.note);
    flower.updated_at = nowIso;
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return { event, ...payload };
  }

  async unwaterFlower(flowerId: string, eventId: string): Promise<FlowerManagementStatePayload> {
    const flower = this.data.flowers[flowerId];
    if (!flower) {
      throw new Error(`Unknown flower_id: ${flowerId}`);
    }
    const idx = flower.watering_history.findIndex((e) => e.id === eventId);
    if (idx === -1) {
      throw new Error(`Unknown event_id: ${eventId}`);
    }
    flower.watering_history.splice(idx, 1);
    flower.updated_at = formatIsoUtc(new Date());
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return payload;
  }

  async logCareEvent(
    input: LogCareEventInput,
  ): Promise<{ event: CareEvent } & FlowerManagementStatePayload> {
    const flower = this.data.flowers[input.flower_id];
    if (!flower) throw new Error(`Unknown flower_id: ${input.flower_id}`);
    const event = appendMockCareEvent(flower, input, generateId("care"));
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return { event, ...payload };
  }

  async deleteCareEvent(flowerId: string, eventId: string): Promise<FlowerManagementStatePayload> {
    const flower = this.data.flowers[flowerId];
    if (!flower) throw new Error(`Unknown flower_id: ${flowerId}`);
    removeMockCareEvent(flower, eventId);
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return payload;
  }

  async snoozeFlower(
    input: SnoozeFlowerInput,
  ): Promise<{ flower: Flower } & FlowerManagementStatePayload> {
    const flower = this.data.flowers[input.flower_id];
    if (!flower) {
      throw new Error(`Unknown flower_id: ${input.flower_id}`);
    }
    const now = new Date();
    if (input.clear) {
      delete flower.snoozed_until;
    } else {
      const days = input.days;
      if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 30) {
        throw new Error("days must be an integer between 1 and 30");
      }
      flower.snoozed_until = formatIsoUtc(new Date(now.getTime() + days * 86_400_000));
    }
    flower.updated_at = formatIsoUtc(now);
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return { flower: structuredClone(flower), ...payload };
  }

  async waterFlowersBatch(
    input: WaterFlowersBatchInput,
  ): Promise<{ watered: WaterBatchEventRef[] } & FlowerManagementStatePayload> {
    const now = new Date();
    const tsIso = input.timestamp ?? formatIsoUtc(now);
    const updatedIso = formatIsoUtc(now);
    const seen = new Set<string>();
    const watered: WaterBatchEventRef[] = [];

    for (const flowerId of input.flower_ids) {
      if (seen.has(flowerId)) continue;
      seen.add(flowerId);
      const flower = this.data.flowers[flowerId];
      if (!flower) continue;
      const event = this.appendWateringEvent(flower, tsIso, "manual", input.note);
      flower.updated_at = updatedIso;
      watered.push({ flower_id: flowerId, event_id: event.id });
    }

    if (watered.length > 0) {
      this.saveToStorage();
      const payload = this.buildPayload();
      this.notify(payload);
      return { watered, ...payload };
    }
    return { watered, ...this.buildPayload() };
  }

  async unwaterFlowersBatch(
    events: WaterBatchEventRef[],
  ): Promise<{ removed_count: number } & FlowerManagementStatePayload> {
    const byFlower = new Map<string, Set<string>>();
    for (const ref of events) {
      let set = byFlower.get(ref.flower_id);
      if (!set) {
        set = new Set<string>();
        byFlower.set(ref.flower_id, set);
      }
      set.add(ref.event_id);
    }

    let removedCount = 0;
    const updatedIso = formatIsoUtc(new Date());
    for (const [flowerId, eventIds] of byFlower.entries()) {
      const flower = this.data.flowers[flowerId];
      if (!flower) continue;
      const before = flower.watering_history.length;
      flower.watering_history = flower.watering_history.filter((ev) => !eventIds.has(ev.id));
      const delta = before - flower.watering_history.length;
      if (delta > 0) {
        flower.updated_at = updatedIso;
        removedCount += delta;
      }
    }

    if (removedCount > 0) {
      this.saveToStorage();
      const payload = this.buildPayload();
      this.notify(payload);
      return { removed_count: removedCount, ...payload };
    }
    return { removed_count: removedCount, ...this.buildPayload() };
  }

  async uploadPhoto(flowerId: string, file: File): Promise<PlantPhoto> {
    const flower = this.data.flowers[flowerId];
    if (!flower) {
      throw new Error(`Unknown flower_id: ${flowerId}`);
    }
    const dataUrl = await readFileAsDataUrl(file);
    const photoId = generateId("photo");
    const nowIso = formatIsoUtc(new Date());
    const photo: PlantPhoto = {
      id: photoId,
      timestamp: nowIso,
      filename: `${photoId}.webp`,
      thumb_filename: `${photoId}_thumb.webp`,
      is_milestone: false,
    };
    this.photoDataUrls[photoId] = dataUrl;
    appendPhotoWithEviction(flower, photo, this.photoDataUrls);
    flower.updated_at = nowIso;
    this.saveToStorage();
    this.notify(this.buildPayload());
    return structuredClone(photo);
  }

  async updatePhoto(
    input: UpdatePhotoInput,
  ): Promise<{ photo: PlantPhoto } & FlowerManagementStatePayload> {
    for (const flower of Object.values(this.data.flowers)) {
      const photo = flower.photos.find((p) => p.id === input.photo_id);
      if (!photo) {
        continue;
      }
      applyPhotoMilestoneUpdate(flower, photo, input);
      flower.updated_at = formatIsoUtc(new Date());
      this.saveToStorage();
      const payload = this.buildPayload();
      this.notify(payload);
      return { photo: structuredClone(photo), ...payload };
    }
    throw new Error(`Unknown photo_id: ${input.photo_id}`);
  }

  async deletePhoto(photoId: string): Promise<void> {
    delete this.photoDataUrls[photoId];
    for (const flower of Object.values(this.data.flowers)) {
      const idx = flower.photos.findIndex((p) => p.id === photoId);
      if (idx !== -1) {
        flower.photos.splice(idx, 1);
        flower.updated_at = formatIsoUtc(new Date());
        break;
      }
    }
    this.saveToStorage();
    this.notify(this.buildPayload());
  }

  async getPhotoUrl(photoId: string): Promise<string> {
    return this.photoDataUrls[photoId] ?? "";
  }

  async uploadBlueprint(floorId: string, file: File): Promise<FloorBlueprint> {
    this.getFloorOrThrow(floorId);
    const { dataUrl, width_px, height_px } = await readBlueprintFile(file);
    const floor = this.getFloorOrThrow(floorId);
    if (floor.blueprint?.id) delete this.blueprintDataUrls[floor.blueprint.id];
    const blueprintId = generateId("bp");
    const blueprint = createMockBlueprint(
      blueprintId,
      width_px,
      height_px,
      formatIsoUtc(new Date()),
    );
    this.blueprintDataUrls[blueprintId] = dataUrl;
    floor.blueprint = blueprint;
    this.saveToStorage();
    this.notify(this.buildPayload());
    return structuredClone(blueprint);
  }

  async getBlueprintUrl(blueprintId: string): Promise<string> {
    return this.blueprintDataUrls[blueprintId] ?? "";
  }

  async updateBlueprint(
    input: UpdateBlueprintInput,
  ): Promise<{ blueprint: FloorBlueprint } & FlowerManagementStatePayload> {
    const floor = this.getFloorOrThrow(input.floor_id);
    if (!floor.blueprint) {
      throw new Error(`Floor ${input.floor_id} has no blueprint`);
    }
    const updated = applyBlueprintUpdate(floor.blueprint, input);
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return { blueprint: structuredClone(updated), ...payload };
  }

  async deleteBlueprint(floorId: string): Promise<void> {
    const floor = this.getFloorOrThrow(floorId);
    if (floor.blueprint?.id) {
      delete this.blueprintDataUrls[floor.blueprint.id];
      delete floor.blueprint;
      this.saveToStorage();
      this.notify(this.buildPayload());
    }
  }

  async askAi(input: AskAiInput): Promise<AiPlantResult> {
    const flower = this.data.flowers[input.flower_id];
    if (!flower) {
      throw new Error(`Unknown flower_id: ${input.flower_id}`);
    }
    const snapshot = structuredClone(flower);
    if (this.aiDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.aiDelayMs));
    }
    const currentFlower = this.data.flowers[input.flower_id];
    if (!currentFlower) {
      throw new Error(`Unknown flower_id: ${input.flower_id}`);
    }
    const lang = input.language ?? "en";
    const result = buildMockAiAdvice(snapshot, lang, {
      hintName: input.hint_name,
      hintSpecies: input.hint_species,
    });
    if (input.apply_care_info !== false) {
      applyMockAiAdvice(currentFlower, result, lang, formatIsoUtc(new Date()));
      this.saveToStorage();
      this.notify(this.buildPayload());
    }
    return result;
  }

  async applyAiResult(
    input: ApplyAiResultInput,
  ): Promise<{ flower: Flower } & FlowerManagementStatePayload> {
    const flower = this.data.flowers[input.flower_id];
    if (!flower) {
      throw new Error(`Unknown flower_id: ${input.flower_id}`);
    }
    applyMockAiResult(flower, input, formatIsoUtc(new Date()));
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return { flower: structuredClone(flower), ...payload };
  }

  async exportBackup(input: ExportBackupInput = {}): Promise<{ backup: BackupEnvelope }> {
    return { backup: buildMockBackupEnvelope(this.data, input.backup_kind, input.floor_id) };
  }

  async importBackup(
    input: ImportBackupInput,
  ): Promise<ImportBackupResult & Partial<FlowerManagementStatePayload>> {
    const { result, nextData } = prepareMockBackupImport(this.data, input.backup, {
      mode: input.mode,
      conflictStrategy: input.conflict_strategy,
      photoExists: (id) => id in this.photoDataUrls,
      blueprintExists: (id) => id in this.blueprintDataUrls,
    });
    if (input.dry_run !== false || !result.valid || !nextData) {
      return { ...result, applied: false };
    }
    this.data = nextData;
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return { ...result, applied: true, ...payload };
  }

  listMoistureSensors(): MoistureSensorOption[] {
    return listMockMoistureSensors();
  }
  listClimateSensors(kind: ClimateSensorKind): ClimateSensorOption[] {
    return listMockClimateSensors(kind);
  }
  listOpeningSensors(): BinarySensorOption[] {
    return listMockOpeningSensors();
  }
}
