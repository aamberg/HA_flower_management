import type { ApiClient } from "./ApiClient";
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
  FloorBlueprint,
  Flower,
  FlowerManagementStatePayload,
  HomeAssistant,
  ImportBackupInput,
  ImportBackupResult,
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

const DOMAIN = "flower_management";

interface ManagedSubscription {
  onUpdate: (state: FlowerManagementStatePayload) => void;
  connection: NonNullable<HomeAssistant["connection"]> | null;
  unsub: (() => void) | null;
  connecting: boolean;
  cancelled: boolean;
}

export class HaApiClient implements ApiClient {
  private hass: HomeAssistant;
  private photoObjectUrls = new Map<string, string>();
  private inFlightPhotoFetches = new Map<string, Promise<string>>();
  private deletedPhotoIds = new Set<string>();
  private blueprintObjectUrls = new Map<string, string>();
  private inFlightBlueprintFetches = new Map<string, Promise<string>>();
  private deletedBlueprintIds = new Set<string>();
  private floorBlueprintIds = new Map<string, string>();
  private subscriptions = new Set<ManagedSubscription>();
  private disposed = false;

  constructor(hass: HomeAssistant) {
    this.hass = hass;
  }

  public setHass(hass: HomeAssistant): void {
    this.hass = hass;
    if (this.disposed || !hass.connection?.subscribeMessage) {
      return;
    }
    for (const entry of this.subscriptions) {
      if (
        !entry.cancelled &&
        !entry.connecting &&
        (!entry.unsub || entry.connection !== hass.connection)
      ) {
        void this.attachSubscription(entry).catch(() => undefined);
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    for (const entry of this.subscriptions) {
      entry.cancelled = true;
      entry.unsub?.();
      entry.unsub = null;
      entry.connection = null;
    }
    this.subscriptions.clear();
    for (const url of this.photoObjectUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.photoObjectUrls.clear();
    this.inFlightPhotoFetches.clear();
    this.deletedPhotoIds.clear();
    for (const url of this.blueprintObjectUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.blueprintObjectUrls.clear();
    this.inFlightBlueprintFetches.clear();
    this.deletedBlueprintIds.clear();
    this.floorBlueprintIds.clear();
  }

  private syncFloorBlueprints(state: FlowerManagementStatePayload): void {
    const nextFloorBlueprints = new Map<string, string>();
    for (const floor of state.data?.floors ?? []) {
      const bpId = floor.blueprint?.id;
      if (bpId) {
        nextFloorBlueprints.set(floor.id, bpId);
        this.deletedBlueprintIds.delete(bpId);
      }
    }
    for (const [floorId, prevBpId] of this.floorBlueprintIds.entries()) {
      if (nextFloorBlueprints.get(floorId) !== prevBpId) {
        this.revokeBlueprintObjectUrl(prevBpId);
      }
    }
    this.floorBlueprintIds = nextFloorBlueprints;
  }

  private async attachSubscription(entry: ManagedSubscription): Promise<void> {
    if (this.disposed || entry.cancelled || entry.connecting) {
      return;
    }
    const conn = this.hass.connection;
    if (!conn?.subscribeMessage) {
      return;
    }
    if (entry.unsub && entry.connection === conn) {
      return;
    }
    entry.connecting = true;
    try {
      const unsub = await conn.subscribeMessage<FlowerManagementStatePayload>(
        (msg) => {
          if (!this.disposed && !entry.cancelled) {
            this.syncFloorBlueprints(msg);
            entry.onUpdate(msg);
          }
        },
        { type: `${DOMAIN}/subscribe` },
      );
      if (this.disposed || entry.cancelled) {
        unsub();
        return;
      }
      entry.unsub?.();
      entry.connection = conn;
      entry.unsub = unsub;
    } finally {
      entry.connecting = false;
    }
  }

  async getState(): Promise<FlowerManagementStatePayload> {
    const state = await this.hass.callWS<FlowerManagementStatePayload>({
      type: `${DOMAIN}/get_state`,
    });
    this.syncFloorBlueprints(state);
    return state;
  }

  async subscribe(onUpdate: (state: FlowerManagementStatePayload) => void): Promise<() => void> {
    if (this.disposed) {
      return () => undefined;
    }
    const entry: ManagedSubscription = {
      onUpdate,
      connection: null,
      unsub: null,
      connecting: false,
      cancelled: false,
    };
    this.subscriptions.add(entry);
    if (this.hass.connection?.subscribeMessage) {
      await this.attachSubscription(entry);
    }
    return () => {
      entry.cancelled = true;
      this.subscriptions.delete(entry);
      entry.unsub?.();
      entry.unsub = null;
      entry.connection = null;
    };
  }

  async saveFloorplan(input: SaveFloorplanInput): Promise<FlowerManagementStatePayload> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/save_floorplan`,
      floor_id: input.floor_id,
      vertices: input.vertices,
      walls: input.walls,
      rooms: input.rooms,
    };
    if (input.zones !== undefined) {
      payload.zones = input.zones;
    }
    if (input.north_angle_deg !== undefined) {
      payload.north_angle_deg = input.north_angle_deg;
    }
    return this.hass.callWS<FlowerManagementStatePayload>(payload);
  }

  async upsertFloor(input: UpsertFloorInput): Promise<FlowerManagementStatePayload> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/floor/upsert`,
      name: input.name,
    };
    if (input.floor_id !== undefined) payload.floor_id = input.floor_id;
    if (input.order !== undefined) payload.order = input.order;
    if (input.wall_height_m !== undefined) {
      payload.wall_height_m = input.wall_height_m;
    }
    if (input.wall_thickness_m !== undefined) {
      payload.wall_thickness_m = input.wall_thickness_m;
    }
    if (input.north_angle_deg !== undefined) {
      payload.north_angle_deg = input.north_angle_deg;
    }
    return this.hass.callWS<FlowerManagementStatePayload>(payload);
  }

  async deleteFloor(floorId: string): Promise<FlowerManagementStatePayload> {
    const result = await this.hass.callWS<FlowerManagementStatePayload>({
      type: `${DOMAIN}/floor/delete`,
      floor_id: floorId,
    });
    const prevBlueprintId = this.floorBlueprintIds.get(floorId);
    if (prevBlueprintId) {
      this.revokeBlueprintObjectUrl(prevBlueprintId);
      this.floorBlueprintIds.delete(floorId);
    }
    this.syncFloorBlueprints(result);
    return result;
  }

  async upsertFlower(
    input: UpsertFlowerInput,
  ): Promise<{ flower: Flower } & FlowerManagementStatePayload> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/flower/upsert`,
      floor_id: input.floor_id,
      name: input.name,
      x: input.x,
      y: input.y,
      diameter_m: input.diameter_m,
    };
    if (input.z !== undefined) payload.z = input.z;
    if (input.height_m !== undefined) payload.height_m = input.height_m;
    if (input.flower_id !== undefined) payload.flower_id = input.flower_id;
    if (input.species !== undefined) payload.species = input.species;
    if (input.watering_interval_days !== undefined) {
      payload.watering_interval_days = input.watering_interval_days;
    }
    if (input.adaptive_watering_enabled !== undefined) {
      payload.adaptive_watering_enabled = input.adaptive_watering_enabled;
    }
    if (input.auto_water_detection_enabled !== undefined) {
      payload.auto_water_detection_enabled = input.auto_water_detection_enabled;
    }
    if (input.due_soon_hours !== undefined) {
      payload.due_soon_hours = input.due_soon_hours;
    }
    if (input.moisture_entity_id !== undefined) {
      payload.moisture_entity_id = input.moisture_entity_id;
    }
    if (input.moisture_low_threshold !== undefined) {
      payload.moisture_low_threshold = input.moisture_low_threshold;
    }
    if (input.care_info !== undefined) {
      payload.care_info = input.care_info;
    }
    if (input.sunlight_estimate !== undefined) {
      payload.sunlight_estimate = input.sunlight_estimate;
    }
    if (input.nfc_tag_id !== undefined) {
      payload.nfc_tag_id = input.nfc_tag_id;
    }
    if (input.plant_archetype !== undefined) {
      payload.plant_archetype = input.plant_archetype;
    }
    if (input.pot_style !== undefined) {
      payload.pot_style = input.pot_style;
    }
    if (input.pot_color !== undefined) {
      payload.pot_color = input.pot_color;
    }
    if (input.fertilize_interval_days !== undefined) {
      payload.fertilize_interval_days = input.fertilize_interval_days;
    }
    if (input.fertilize_winter_pause !== undefined) {
      payload.fertilize_winter_pause = input.fertilize_winter_pause;
    }
    if (input.rotate_interval_days !== undefined) {
      payload.rotate_interval_days = input.rotate_interval_days;
    }
    if (input.pest_quarantine !== undefined) {
      payload.pest_quarantine = input.pest_quarantine;
    }
    return this.hass.callWS<{ flower: Flower } & FlowerManagementStatePayload>(payload);
  }

  async deleteFlower(flowerId: string): Promise<FlowerManagementStatePayload> {
    return this.hass.callWS<FlowerManagementStatePayload>({
      type: `${DOMAIN}/flower/delete`,
      flower_id: flowerId,
    });
  }

  async upsertPlaceable(
    input: UpsertPlaceableInput,
  ): Promise<{ placeable: PlaceableItem } & FlowerManagementStatePayload> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/placeable/upsert`,
      floor_id: input.floor_id,
      x: input.x,
      y: input.y,
    };
    if (input.placeable_id !== undefined) {
      payload.placeable_id = input.placeable_id;
    }
    if (input.kind !== undefined) payload.kind = input.kind;
    if (input.catalog_id !== undefined) payload.catalog_id = input.catalog_id;
    if (input.z !== undefined) payload.z = input.z;
    if (input.rotation_rad !== undefined) {
      payload.rotation_rad = input.rotation_rad;
    }
    if (input.width_m !== undefined) payload.width_m = input.width_m;
    if (input.depth_m !== undefined) payload.depth_m = input.depth_m;
    if (input.height_m !== undefined) payload.height_m = input.height_m;
    if (input.color !== undefined) payload.color = input.color;
    if (input.can_place_flowers !== undefined) {
      payload.can_place_flowers = input.can_place_flowers;
    }
    if (input.can_wall_mount !== undefined) {
      payload.can_wall_mount = input.can_wall_mount;
    }
    if (input.label !== undefined) payload.label = input.label;
    if (input.metadata !== undefined) payload.metadata = input.metadata;
    return this.hass.callWS<{ placeable: PlaceableItem } & FlowerManagementStatePayload>(payload);
  }

  async deletePlaceable(placeableId: string): Promise<FlowerManagementStatePayload> {
    return this.hass.callWS<FlowerManagementStatePayload>({
      type: `${DOMAIN}/placeable/delete`,
      placeable_id: placeableId,
    });
  }

  async waterFlower(
    input: WaterFlowerInput,
  ): Promise<{ event: WateringEvent } & FlowerManagementStatePayload> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/flower/water`,
      flower_id: input.flower_id,
    };
    if (input.timestamp !== undefined) payload.timestamp = input.timestamp;
    if (input.note !== undefined) payload.note = input.note;
    return this.hass.callWS<{ event: WateringEvent } & FlowerManagementStatePayload>(payload);
  }

  async unwaterFlower(flowerId: string, eventId: string): Promise<FlowerManagementStatePayload> {
    return this.hass.callWS<FlowerManagementStatePayload>({
      type: `${DOMAIN}/flower/unwater`,
      flower_id: flowerId,
      event_id: eventId,
    });
  }

  async logCareEvent(
    input: LogCareEventInput,
  ): Promise<{ event: CareEvent } & FlowerManagementStatePayload> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/flower/log_care`,
      flower_id: input.flower_id,
      care_type: input.care_type,
    };
    if (input.timestamp !== undefined) payload.timestamp = input.timestamp;
    if (input.note !== undefined) payload.note = input.note;
    return this.hass.callWS<{ event: CareEvent } & FlowerManagementStatePayload>(payload);
  }

  async deleteCareEvent(flowerId: string, eventId: string): Promise<FlowerManagementStatePayload> {
    return this.hass.callWS<FlowerManagementStatePayload>({
      type: `${DOMAIN}/flower/delete_care_event`,
      flower_id: flowerId,
      event_id: eventId,
    });
  }

  async snoozeFlower(
    input: SnoozeFlowerInput,
  ): Promise<{ flower: Flower } & FlowerManagementStatePayload> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/flower/snooze`,
      flower_id: input.flower_id,
    };
    if (input.days !== undefined) payload.days = input.days;
    if (input.clear !== undefined) payload.clear = input.clear;
    return this.hass.callWS<{ flower: Flower } & FlowerManagementStatePayload>(payload);
  }

  async waterFlowersBatch(
    input: WaterFlowersBatchInput,
  ): Promise<{ watered: WaterBatchEventRef[] } & FlowerManagementStatePayload> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/flower/water_batch`,
      flower_ids: input.flower_ids,
    };
    if (input.timestamp !== undefined) payload.timestamp = input.timestamp;
    if (input.note !== undefined) payload.note = input.note;
    return this.hass.callWS<{ watered: WaterBatchEventRef[] } & FlowerManagementStatePayload>(
      payload,
    );
  }

  async unwaterFlowersBatch(
    events: WaterBatchEventRef[],
  ): Promise<{ removed_count: number } & FlowerManagementStatePayload> {
    return this.hass.callWS<{ removed_count: number } & FlowerManagementStatePayload>({
      type: `${DOMAIN}/flower/unwater_batch`,
      events,
    });
  }

  private async authenticatedFetch(url: string, init?: RequestInit): Promise<Response> {
    if (this.hass.fetchWithAuth) {
      return this.hass.fetchWithAuth(url, init);
    }
    const headers = new Headers(init?.headers);
    const token = this.hass.auth?.data?.access_token;
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    return fetch(url, { ...init, headers });
  }

  async uploadPhoto(flowerId: string, file: File): Promise<PlantPhoto> {
    const formData = new FormData();
    formData.append("file", file);
    const response = await this.authenticatedFetch(
      `/api/${DOMAIN}/flowers/${encodeURIComponent(flowerId)}/photos`,
      {
        method: "POST",
        body: formData,
      },
    );
    if (!response.ok) {
      throw new Error(`Photo upload failed (${response.status})`);
    }
    const created = (await response.json()) as PlantPhoto;
    this.deletedPhotoIds.delete(created.id);
    return created;
  }

  async updatePhoto(
    input: UpdatePhotoInput,
  ): Promise<{ photo: PlantPhoto } & FlowerManagementStatePayload> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/photo/update`,
      photo_id: input.photo_id,
    };
    if (input.is_milestone !== undefined) {
      payload.is_milestone = input.is_milestone;
    }
    if (input.milestone_label !== undefined) {
      payload.milestone_label = input.milestone_label;
    }
    return this.hass.callWS<{ photo: PlantPhoto } & FlowerManagementStatePayload>(payload);
  }

  async deletePhoto(photoId: string): Promise<void> {
    const response = await this.authenticatedFetch(
      `/api/${DOMAIN}/photos/${encodeURIComponent(photoId)}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      throw new Error(`Photo delete failed (${response.status})`);
    }
    this.deletedPhotoIds.add(photoId);
    for (const size of ["full", "thumb"] as const) {
      const key = `${photoId}:${size}`;
      this.inFlightPhotoFetches.delete(key);
      const existing = this.photoObjectUrls.get(key);
      if (existing) {
        URL.revokeObjectURL(existing);
        this.photoObjectUrls.delete(key);
      }
    }
  }

  async getPhotoUrl(photoId: string, size: "full" | "thumb" = "full"): Promise<string> {
    if (this.disposed || this.deletedPhotoIds.has(photoId)) {
      throw new Error(`Photo ${photoId} is no longer available`);
    }
    const cacheKey = `${photoId}:${size}`;
    const cached = this.photoObjectUrls.get(cacheKey);
    if (cached) {
      return cached;
    }
    const existingFetch = this.inFlightPhotoFetches.get(cacheKey);
    if (existingFetch) {
      return existingFetch;
    }

    const fetchPromise = (async () => {
      const response = await this.authenticatedFetch(
        `/api/${DOMAIN}/photos/${encodeURIComponent(photoId)}?size=${size}`,
      );
      if (!response.ok) {
        throw new Error(`Failed to fetch photo (${response.status})`);
      }
      const blob = await response.blob();
      if (this.disposed || this.deletedPhotoIds.has(photoId)) {
        throw new Error(`Photo ${photoId} was deleted while loading`);
      }
      const objectUrl = URL.createObjectURL(blob);
      if (this.disposed || this.deletedPhotoIds.has(photoId)) {
        URL.revokeObjectURL(objectUrl);
        throw new Error(`Photo ${photoId} was deleted while loading`);
      }
      const previous = this.photoObjectUrls.get(cacheKey);
      if (previous && previous !== objectUrl) {
        URL.revokeObjectURL(previous);
      }
      this.photoObjectUrls.set(cacheKey, objectUrl);
      return objectUrl;
    })();

    this.inFlightPhotoFetches.set(cacheKey, fetchPromise);
    try {
      return await fetchPromise;
    } finally {
      if (this.inFlightPhotoFetches.get(cacheKey) === fetchPromise) {
        this.inFlightPhotoFetches.delete(cacheKey);
      }
    }
  }

  private revokeBlueprintObjectUrl(blueprintId: string): void {
    this.deletedBlueprintIds.add(blueprintId);
    this.inFlightBlueprintFetches.delete(blueprintId);
    const existing = this.blueprintObjectUrls.get(blueprintId);
    if (existing) {
      URL.revokeObjectURL(existing);
      this.blueprintObjectUrls.delete(blueprintId);
    }
  }

  async uploadBlueprint(floorId: string, file: File): Promise<FloorBlueprint> {
    const formData = new FormData();
    formData.append("file", file);
    const response = await this.authenticatedFetch(
      `/api/${DOMAIN}/floors/${encodeURIComponent(floorId)}/blueprint`,
      {
        method: "POST",
        body: formData,
      },
    );
    if (!response.ok) {
      throw new Error(`Blueprint upload failed (${response.status})`);
    }
    const created = (await response.json()) as FloorBlueprint;
    const prevBlueprintId = this.floorBlueprintIds.get(floorId);
    if (prevBlueprintId && prevBlueprintId !== created.id) {
      this.revokeBlueprintObjectUrl(prevBlueprintId);
    }
    this.deletedBlueprintIds.delete(created.id);
    this.floorBlueprintIds.set(floorId, created.id);
    return created;
  }

  async getBlueprintUrl(blueprintId: string): Promise<string> {
    if (this.disposed || this.deletedBlueprintIds.has(blueprintId)) {
      throw new Error(`Blueprint ${blueprintId} is no longer available`);
    }
    const cached = this.blueprintObjectUrls.get(blueprintId);
    if (cached) {
      return cached;
    }
    const existingFetch = this.inFlightBlueprintFetches.get(blueprintId);
    if (existingFetch) {
      return existingFetch;
    }

    const fetchPromise = (async () => {
      const response = await this.authenticatedFetch(
        `/api/${DOMAIN}/blueprints/${encodeURIComponent(blueprintId)}`,
      );
      if (!response.ok) {
        throw new Error(`Failed to fetch blueprint (${response.status})`);
      }
      const blob = await response.blob();
      if (this.disposed || this.deletedBlueprintIds.has(blueprintId)) {
        throw new Error(`Blueprint ${blueprintId} was deleted while loading`);
      }
      const objectUrl = URL.createObjectURL(blob);
      if (this.disposed || this.deletedBlueprintIds.has(blueprintId)) {
        URL.revokeObjectURL(objectUrl);
        throw new Error(`Blueprint ${blueprintId} was deleted while loading`);
      }
      const previous = this.blueprintObjectUrls.get(blueprintId);
      if (previous && previous !== objectUrl) {
        URL.revokeObjectURL(previous);
      }
      this.blueprintObjectUrls.set(blueprintId, objectUrl);
      return objectUrl;
    })();

    this.inFlightBlueprintFetches.set(blueprintId, fetchPromise);
    try {
      return await fetchPromise;
    } finally {
      if (this.inFlightBlueprintFetches.get(blueprintId) === fetchPromise) {
        this.inFlightBlueprintFetches.delete(blueprintId);
      }
    }
  }

  async updateBlueprint(
    input: UpdateBlueprintInput,
  ): Promise<{ blueprint: FloorBlueprint } & FlowerManagementStatePayload> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/update_blueprint`,
      floor_id: input.floor_id,
    };
    if (input.meters_per_px !== undefined) payload.meters_per_px = input.meters_per_px;
    if (input.offset_x_m !== undefined) payload.offset_x_m = input.offset_x_m;
    if (input.offset_y_m !== undefined) payload.offset_y_m = input.offset_y_m;
    if (input.rotation_deg !== undefined) payload.rotation_deg = input.rotation_deg;
    if (input.opacity !== undefined) payload.opacity = input.opacity;
    if (input.visible !== undefined) payload.visible = input.visible;
    if (input.locked !== undefined) payload.locked = input.locked;
    if (input.calibrated !== undefined) payload.calibrated = input.calibrated;
    const result = await this.hass.callWS<
      { blueprint: FloorBlueprint } & FlowerManagementStatePayload
    >(payload);
    this.syncFloorBlueprints(result);
    return result;
  }

  async deleteBlueprint(floorId: string): Promise<void> {
    const response = await this.authenticatedFetch(
      `/api/${DOMAIN}/floors/${encodeURIComponent(floorId)}/blueprint`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      throw new Error(`Blueprint delete failed (${response.status})`);
    }
    const prevBlueprintId = this.floorBlueprintIds.get(floorId);
    if (prevBlueprintId) {
      this.revokeBlueprintObjectUrl(prevBlueprintId);
      this.floorBlueprintIds.delete(floorId);
    }
  }

  async askAi(input: AskAiInput): Promise<AiPlantResult> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/flower/ask_ai`,
      flower_id: input.flower_id,
      language: input.language,
      apply_care_info: input.apply_care_info ?? true,
    };
    const hintName = typeof input.hint_name === "string" ? input.hint_name.trim() : "";
    if (hintName) payload.hint_name = hintName;
    const hintSpecies = typeof input.hint_species === "string" ? input.hint_species.trim() : "";
    if (hintSpecies) payload.hint_species = hintSpecies;
    return this.hass.callWS<AiPlantResult>(payload);
  }

  async applyAiResult(input: ApplyAiResultInput): Promise<Flower> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/flower/apply_ai_result`,
      flower_id: input.flower_id,
      care_info: input.care_info,
    };
    if (input.ai_health_note !== undefined) payload.ai_health_note = input.ai_health_note;
    if (input.analyzed_photo_id !== undefined) {
      payload.analyzed_photo_id = input.analyzed_photo_id;
    }
    if (input.name !== undefined) payload.name = input.name;
    if (input.species !== undefined) payload.species = input.species;
    if (input.watering_interval_days !== undefined) {
      payload.watering_interval_days = input.watering_interval_days;
    }
    if (input.plant_archetype !== undefined) payload.plant_archetype = input.plant_archetype;
    const result = await this.hass.callWS<{ flower: Flower } & FlowerManagementStatePayload>(
      payload,
    );
    return result.flower;
  }

  async exportBackup(input: ExportBackupInput = {}): Promise<{ backup: BackupEnvelope }> {
    const payload: Record<string, unknown> = { type: `${DOMAIN}/export_backup` };
    if (input.backup_kind !== undefined) payload.backup_kind = input.backup_kind;
    if (input.floor_id !== undefined) payload.floor_id = input.floor_id;
    return this.hass.callWS<{ backup: BackupEnvelope }>(payload);
  }

  async importBackup(
    input: ImportBackupInput,
  ): Promise<ImportBackupResult & Partial<FlowerManagementStatePayload>> {
    const payload: Record<string, unknown> = {
      type: `${DOMAIN}/import_backup`,
      backup: input.backup,
    };
    if (input.mode !== undefined) payload.mode = input.mode;
    if (input.conflict_strategy !== undefined) {
      payload.conflict_strategy = input.conflict_strategy;
    }
    if (input.dry_run !== undefined) payload.dry_run = input.dry_run;
    return this.hass.callWS<ImportBackupResult & Partial<FlowerManagementStatePayload>>(payload);
  }

  listMoistureSensors(): MoistureSensorOption[] {
    const states = this.hass.states ?? {};
    const options: MoistureSensorOption[] = [];
    for (const entity of Object.values(states)) {
      if (!entity.entity_id.startsWith("sensor.")) {
        continue;
      }
      const deviceClass = entity.attributes["device_class"];
      const unit = entity.attributes["unit_of_measurement"];
      const isMoistureLike =
        deviceClass === "moisture" ||
        deviceClass === "humidity" ||
        unit === "%" ||
        entity.entity_id.includes("moisture");
      if (!isMoistureLike) {
        continue;
      }
      const friendlyName =
        typeof entity.attributes["friendly_name"] === "string"
          ? entity.attributes["friendly_name"]
          : entity.entity_id;
      options.push({
        entity_id: entity.entity_id,
        friendly_name: friendlyName,
        state: entity.state,
        unit_of_measurement: typeof unit === "string" ? unit : undefined,
      });
    }
    return options.sort((a, b) => a.friendly_name.localeCompare(b.friendly_name));
  }

  listClimateSensors(kind: ClimateSensorKind): ClimateSensorOption[] {
    const states = this.hass.states ?? {};
    const options: ClimateSensorOption[] = [];
    for (const entity of Object.values(states)) {
      if (!entity.entity_id.startsWith("sensor.")) {
        continue;
      }
      const deviceClass = entity.attributes["device_class"];
      const unit = entity.attributes["unit_of_measurement"];
      const entityLower = entity.entity_id.toLowerCase();
      const matches =
        kind === "temperature"
          ? deviceClass === "temperature" ||
            unit === "°C" ||
            unit === "°F" ||
            unit === "K" ||
            entityLower.includes("temperature") ||
            entityLower.includes("temp")
          : deviceClass === "humidity" ||
            (unit === "%" && deviceClass !== "moisture") ||
            entityLower.includes("humidity");
      if (!matches) {
        continue;
      }
      const friendlyName =
        typeof entity.attributes["friendly_name"] === "string"
          ? entity.attributes["friendly_name"]
          : entity.entity_id;
      options.push({
        entity_id: entity.entity_id,
        friendly_name: friendlyName,
        state: entity.state,
        unit_of_measurement: typeof unit === "string" ? unit : undefined,
      });
    }
    return options.sort((a, b) => a.friendly_name.localeCompare(b.friendly_name));
  }

  listOpeningSensors(): BinarySensorOption[] {
    const priorityClasses = new Set(["door", "window", "opening", "garage_door"]);
    const states = this.hass.states ?? {};
    const options: BinarySensorOption[] = [];
    for (const entity of Object.values(states)) {
      if (!entity.entity_id.startsWith("binary_sensor.")) {
        continue;
      }
      const deviceClass =
        typeof entity.attributes["device_class"] === "string"
          ? entity.attributes["device_class"]
          : undefined;
      const friendlyName =
        typeof entity.attributes["friendly_name"] === "string"
          ? entity.attributes["friendly_name"]
          : entity.entity_id;
      options.push({
        entity_id: entity.entity_id,
        friendly_name: friendlyName,
        state: entity.state,
        device_class: deviceClass,
      });
    }
    return options.sort((a, b) => {
      const aPrio = a.device_class && priorityClasses.has(a.device_class) ? 0 : 1;
      const bPrio = b.device_class && priorityClasses.has(b.device_class) ? 0 : 1;
      if (aPrio !== bPrio) return aPrio - bPrio;
      return a.friendly_name.localeCompare(b.friendly_name);
    });
  }
}
