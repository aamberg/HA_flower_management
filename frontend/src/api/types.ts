/**
 * Canonical TypeScript data schema for HA Flower Management (schema_version: 1).
 *
 * Strictly mirrors custom_components/flower_management/storage.py, status.py,
 * and websocket_api.py. All spatial coordinates and dimensions are in meters
 * (rounded to 0.001 m).
 */

export type ViewMode = "3d" | "care" | "editor";
export type Language = "en" | "de";
export type ThemeMode = "light" | "dark";

export interface FlowerManagementData {
  schema_version: 1;
  floors: Floor[];
  flowers: Record<string, Flower>;
  /** Reserved for future iterations (decorations, furniture, HA light/climate entities). */
  placeables: Record<string, PlaceableItem>;
}

export type BlueprintRotationDeg = 0 | 90 | 180 | 270;

export interface FloorBlueprint {
  id: string;
  filename: string;
  width_px: number;
  height_px: number;
  meters_per_px: number;
  offset_x_m: number;
  offset_y_m: number;
  rotation_deg: BlueprintRotationDeg;
  opacity: number;
  visible: boolean;
  locked: boolean;
  calibrated: boolean;
  uploaded_at: string;
}

export interface Floor {
  id: string;
  name: string;
  order: number;
  wall_height_m: number;
  wall_thickness_m: number;
  /** Clockwise degrees from top of 2D canvas (-Y / 3D -Z), normalized to [0, 360). */
  north_angle_deg?: number;
  vertices: Record<string, Vertex2D>;
  walls: Record<string, WallSegment>;
  rooms: Record<string, Room>;
  zones: Record<string, Zone>;
  blueprint?: FloorBlueprint | null;
}

export interface Vertex2D {
  id: string;
  x: number;
  y: number;
}

export type WallOpeningKind = "window" | "door" | "terrace_single" | "terrace_double";

export type WallOpeningSwingSide = "left" | "right";
export type WallOpeningHinge = "start" | "end";

export interface WallOpening {
  id: string;
  kind: WallOpeningKind;
  /** Center distance along wall from start_vertex_id in meters (0.001 m). */
  offset_m: number;
  /** Opening width in meters (0.001 m). */
  width_m: number;
  /** Optional opening height override in meters. */
  height_m?: number;
  /** Optional sill elevation override in meters. */
  sill_height_m?: number;
  /** Optional 2D door/terrace/hinged-window swing direction relative to wall tangent. */
  swing_side?: WallOpeningSwingSide;
  /** Optional 2D door/terrace/hinged-window hinge end along the wall. */
  hinge?: WallOpeningHinge;
  /** Optional linked Home Assistant binary_sensor entity_id driving open/closed state. */
  contact_entity_id?: string | null;
}

export interface OpeningStateReading {
  is_open: boolean;
  source: "sensor" | "default";
  entity_id: string | null;
  available: boolean;
}

export interface BinarySensorOption {
  entity_id: string;
  friendly_name: string;
  state: string;
  device_class?: string;
}

export interface WallSegment {
  id: string;
  start_vertex_id: string;
  end_vertex_id: string;
  thickness_m?: number;
  /** Optional wall color in normalized hex format (#rrggbb). */
  color?: string;
  openings?: WallOpening[];
}

export interface Room {
  id: string;
  name: string;
  /** CCW ordered polygon vertex IDs. */
  vertex_ids: string[];
  /** Boundary WallSegment IDs. */
  wall_ids: string[];
  /** Optional floor tint color in normalized hex format (#rrggbb). */
  floor_color?: string;
  /** Optional linked Home Assistant temperature sensor entity_id. */
  temperature_entity_id?: string | null;
  /** Optional linked Home Assistant humidity sensor entity_id. */
  humidity_entity_id?: string | null;
}

export interface ZonePoint {
  x: number;
  y: number;
}

export interface Zone {
  id: string;
  name: string;
  /** Ordered polygon vertices in meters (rounded to 0.001 m). */
  points: ZonePoint[];
  /** Optional floor tint color in normalized hex format (#rrggbb). */
  floor_color?: string;
  /** Optional linked Home Assistant temperature sensor entity_id. */
  temperature_entity_id?: string | null;
  /** Optional linked Home Assistant humidity sensor entity_id. */
  humidity_entity_id?: string | null;
}

export const PLANT_ARCHETYPES = [
  "broadleaf",
  "trailing",
  "tree",
  "palm_fern",
  "succulent",
  "orchid",
  "bushy_herb",
] as const;

export type PlantArchetype = (typeof PLANT_ARCHETYPES)[number];

export const POT_STYLES = ["classic", "cylinder", "ribbed", "raised_stand"] as const;

export type PotStyle = (typeof POT_STYLES)[number];

export const CARE_EVENT_TYPES = [
  "fertilize",
  "rotate",
  "repot",
  "prune",
  "pest_treatment",
] as const;

export type CareEventType = (typeof CARE_EVENT_TYPES)[number];

export interface CareEvent {
  id: string;
  type: CareEventType;
  timestamp: string;
  note?: string;
}

export interface PestQuarantine {
  active: boolean;
  note?: string;
  flagged_at?: string;
}

export type CareTaskStatusState = "ok" | "due_soon" | "overdue" | "paused_winter" | "unconfigured";

export interface ComputedCareTaskStatus {
  state: CareTaskStatusState;
  last_at: string | null;
  next_at: string | null;
  hours_until: number | null;
}

/**
 * Independent per-flower schema version (do NOT tie to package/integration version).
 * Bump whenever Flower fields or AI-populated flower data change.
 */
export const FLOWER_DATA_VERSION = 1;

export interface Flower {
  id: string;
  /** Per-flower data schema version (defaults to 1; stamped on create and AI-apply). */
  data_version: number;
  floor_id: string;
  room_id: string | null;
  zone_id: string | null;
  name: string;
  species?: string;
  x: number;
  y: number;
  z: number;
  diameter_m: number;
  /** Optional explicit total plant height in meters (0.05–4.00 m). */
  height_m?: number;
  /** Optional 3D plant morphology archetype (auto-inferred when omitted). */
  plant_archetype?: PlantArchetype;
  /** Optional 3D pot style (defaults to classic when omitted). */
  pot_style?: PotStyle;
  /** Optional pot color in normalized hex format (#rrggbb). */
  pot_color?: string;
  watering_interval_days: number | null;
  adaptive_watering_enabled?: boolean;
  auto_water_detection_enabled?: boolean;
  due_soon_hours: number;
  moisture_entity_id: string | null;
  moisture_low_threshold: number | null;
  watering_history: WateringEvent[];
  photos: PlantPhoto[];
  care_info: PlantCareInfo | null;
  sunlight_estimate?: PlantSunlightEstimate | null;
  /** Optional ISO 8601 UTC timestamp until which due/low-moisture alerts are snoozed. */
  snoozed_until?: string | null;
  /** Optional Home Assistant NFC tag ID bound to this flower. */
  nfc_tag_id?: string | null;
  /** Optional fertilizing interval in days (1..365). */
  fertilize_interval_days?: number | null;
  /** Pause fertilizing schedule during meteorological winter (default true). */
  fertilize_winter_pause?: boolean;
  /** Optional rotation interval in days (1..365). */
  rotate_interval_days?: number | null;
  /** Chronological non-watering care log (capped at latest 20 events). */
  care_history?: CareEvent[];
  /** Optional active Pest/Quarantine flag and note. */
  pest_quarantine?: PestQuarantine | null;
  created_at: string;
  updated_at: string;
}

export type WateringEventSource = "manual" | "auto" | "nfc";

export interface WateringEvent {
  id: string;
  timestamp: string;
  note?: string;
  source?: WateringEventSource;
}

export interface PlantPhoto {
  id: string;
  timestamp: string;
  filename: string;
  thumb_filename: string;
  ai_health_note?: string;
  is_milestone?: boolean;
  milestone_label?: string;
}

export interface PlantCareInfo {
  summary: string;
  light_needs?: string;
  light_level?: PlantLightLevel;
  temp_min_c?: number;
  temp_max_c?: number;
  humidity_min_pct?: number;
  humidity_max_pct?: number;
  watering_notes?: string;
  soil_needs?: string;
  suggested_watering_interval_days?: number;
  language: Language;
  updated_at: string;
  source: "ai" | "manual";
}

export type PlantLightLevel = "full_sun" | "bright_indirect" | "medium_indirect" | "low_light";

export interface PlantSunlightEstimate {
  spring_min: number;
  summer_min: number;
  autumn_min: number;
  winter_min: number;
  spring_indirect_min?: number;
  summer_indirect_min?: number;
  autumn_indirect_min?: number;
  winter_indirect_min?: number;
  light_level?: PlantLightLevel;
  computed_at: string;
}

export type PlaceableKind = "furniture" | "decoration" | "ha_entity";

export interface PlaceableItem {
  id: string;
  kind: PlaceableKind;
  floor_id: string;
  room_id: string | null;
  catalog_id?: string;
  x: number;
  y: number;
  /** Elevation above floor in meters (default: 0.0; used for wall-mounted items). */
  z?: number;
  rotation_rad: number;
  width_m: number;
  depth_m: number;
  height_m: number;
  /** Optional primary surface color in normalized hex format (#rrggbb). */
  color?: string;
  can_place_flowers: boolean;
  can_wall_mount: boolean;
  /** Optional user-defined display label. */
  label?: string;
  metadata: Record<string, unknown>;
}

export type FlowerStatusState = "ok" | "due_soon" | "overdue" | "unknown";
export type FlowerStatusReason = "schedule" | "low_moisture" | "snoozed" | "unconfigured";
export type AdaptiveSeason = "spring" | "summer" | "autumn" | "winter";

export interface ComputedFlowerStatus {
  state: FlowerStatusState;
  reason: FlowerStatusReason;
  last_watered_at: string | null;
  next_water_at: string | null;
  hours_until_water: number | null;
  moisture_value: number | null;
  is_snoozed: boolean;
  snoozed_until: string | null;
  effective_interval_days?: number | null;
  adaptive_factor?: number | null;
  adaptive_season?: AdaptiveSeason | null;
  adaptive_climate_applied?: boolean;
  fertilize_status?: ComputedCareTaskStatus;
  rotate_status?: ComputedCareTaskStatus;
  is_quarantined?: boolean;
  quarantine_note?: string | null;
}

export type RoomStatusState = "ok" | "due_soon" | "overdue" | "unknown" | "empty";

export interface ComputedRoomStatus {
  state: RoomStatusState;
  total_flowers: number;
  overdue_count: number;
  due_soon_count: number;
  ok_count: number;
  unknown_count: number;
  flower_ids: string[];
}

export type ComputedZoneStatus = ComputedRoomStatus;

export interface ClimateReading {
  entity_id: string;
  value: number | null;
  unit: string | null;
  available: boolean;
}

export interface RoomClimateReadings {
  temperature: ClimateReading | null;
  humidity: ClimateReading | null;
}

export type ZoneClimateReadings = RoomClimateReadings;

export interface HomeLocation {
  latitude: number;
  longitude: number;
  time_zone: string;
  configured: boolean;
}

export interface LastScannedTag {
  tag_id: string;
  scanned_at: string;
}

export type PanelTheme = "auto" | "emerald_dark" | "emerald_light";

export interface FlowerManagementStatePayload {
  data: FlowerManagementData;
  flower_statuses: Record<string, ComputedFlowerStatus>;
  room_statuses: Record<string, ComputedRoomStatus>;
  zone_statuses: Record<string, ComputedZoneStatus>;
  room_climate: Record<string, RoomClimateReadings>;
  zone_climate: Record<string, ZoneClimateReadings>;
  opening_states: Record<string, OpeningStateReading>;
  ai_available: boolean;
  panel_theme?: PanelTheme;
  location?: HomeLocation;
  last_scanned_tag?: LastScannedTag | null;
}

export interface SaveFloorplanInput {
  floor_id: string;
  vertices: Record<string, Vertex2D>;
  walls: Record<string, WallSegment>;
  rooms: Record<string, Room>;
  zones?: Record<string, Zone>;
  north_angle_deg?: number;
}

export interface UpsertFloorInput {
  floor_id?: string;
  name: string;
  order?: number;
  wall_height_m?: number;
  wall_thickness_m?: number;
  north_angle_deg?: number;
}

export interface UpsertFlowerInput {
  flower_id?: string;
  floor_id: string;
  name: string;
  species?: string | null;
  x: number;
  y: number;
  z?: number;
  diameter_m: number;
  height_m?: number | null;
  watering_interval_days?: number | null;
  adaptive_watering_enabled?: boolean;
  auto_water_detection_enabled?: boolean;
  due_soon_hours?: number | null;
  moisture_entity_id?: string | null;
  moisture_low_threshold?: number | null;
  care_info?: PlantCareInfo | null;
  sunlight_estimate?: PlantSunlightEstimate | null;
  nfc_tag_id?: string | null;
  plant_archetype?: PlantArchetype | null;
  pot_style?: PotStyle | null;
  pot_color?: string | null;
  fertilize_interval_days?: number | null;
  fertilize_winter_pause?: boolean;
  rotate_interval_days?: number | null;
  pest_quarantine?: PestQuarantine | null;
}

export interface UpsertPlaceableInput {
  placeable_id?: string;
  kind?: PlaceableKind;
  floor_id: string;
  catalog_id?: string | null;
  x: number;
  y: number;
  z?: number;
  rotation_rad?: number;
  width_m?: number;
  depth_m?: number;
  height_m?: number;
  color?: string | null;
  can_place_flowers?: boolean;
  can_wall_mount?: boolean;
  label?: string | null;
  metadata?: Record<string, unknown>;
}

export interface WaterFlowerInput {
  flower_id: string;
  timestamp?: string;
  note?: string;
}

export interface LogCareEventInput {
  flower_id: string;
  care_type: CareEventType;
  timestamp?: string;
  note?: string;
}

export interface SnoozeFlowerInput {
  flower_id: string;
  days?: number;
  clear?: boolean;
}

export interface WaterBatchEventRef {
  flower_id: string;
  event_id: string;
}

export interface WaterFlowersBatchInput {
  flower_ids: string[];
  timestamp?: string;
  note?: string;
}

export interface UpdatePhotoInput {
  photo_id: string;
  is_milestone?: boolean;
  milestone_label?: string | null;
}

export interface UpdateBlueprintInput {
  floor_id: string;
  meters_per_px?: number;
  offset_x_m?: number;
  offset_y_m?: number;
  rotation_deg?: BlueprintRotationDeg;
  opacity?: number;
  visible?: boolean;
  locked?: boolean;
  calibrated?: boolean;
}

export interface AiPlantResult {
  identified_species?: string;
  suggested_name?: string;
  care_summary: string;
  light_needs?: string;
  light_level?: PlantLightLevel;
  temp_min_c?: number;
  temp_max_c?: number;
  humidity_min_pct?: number;
  humidity_max_pct?: number;
  watering_notes?: string;
  soil_needs?: string;
  suggested_watering_interval_days?: number;
  suggested_archetype?: PlantArchetype;
  photo_health_assessment?: string;
  analyzed_photo_id?: string;
}

export interface AskAiInput {
  flower_id: string;
  language?: Language;
  apply_care_info?: boolean;
  hint_name?: string | null;
  hint_species?: string | null;
}

export interface ApplyAiResultInput {
  flower_id: string;
  care_info: PlantCareInfo;
  ai_health_note?: string | null;
  analyzed_photo_id?: string | null;
  name?: string;
  species?: string | null;
  watering_interval_days?: number;
  plant_archetype?: PlantArchetype;
}

export interface MoistureSensorOption {
  entity_id: string;
  friendly_name: string;
  state: string;
  unit_of_measurement?: string;
}

export type ClimateSensorKind = "temperature" | "humidity";

export interface ClimateSensorOption {
  entity_id: string;
  friendly_name: string;
  state: string;
  unit_of_measurement?: string;
}

/** Minimal typed slice of the Home Assistant frontend `hass` object. */
export interface HomeAssistant {
  language?: string;
  locale?: {
    language?: string;
  };
  themes?: {
    darkMode?: boolean;
  };
  auth?: {
    data?: {
      access_token?: string;
    };
  };
  states?: Record<
    string,
    {
      entity_id: string;
      state: string;
      attributes: Record<string, unknown>;
    }
  >;
  callWS<T = unknown>(msg: Record<string, unknown>): Promise<T>;
  fetchWithAuth?(input: string, init?: RequestInit): Promise<Response>;
  connection?: {
    subscribeMessage<T = unknown>(
      callback: (msg: T) => void,
      subscribeMessage: Record<string, unknown>,
    ): Promise<() => void>;
  };
}

export type BackupKind = "full" | "floorplan" | "inventory";
export type BackupImportMode = "replace" | "merge";
export type BackupConflictStrategy = "keep" | "overwrite";

export interface BackupPayload {
  floors?: Floor[];
  placeables?: Record<string, PlaceableItem>;
  flowers?: Record<string, Flower>;
}

export interface BackupEnvelope {
  format: "ha_flower_management_backup";
  backup_kind: BackupKind;
  schema_version: 1;
  app_version: string;
  exported_at: string;
  payload: BackupPayload;
}

export interface BackupValidationError {
  code: string;
  path: string;
  message: string;
}

export interface BackupWarning {
  code: string;
  message: string;
  count: number;
}

export interface BackupCounts {
  floors: number;
  rooms: number;
  zones: number;
  walls: number;
  openings: number;
  placeables: number;
  flowers: number;
}

export interface BackupConflicts {
  floors: number;
  placeables: number;
  flowers: number;
}

export interface ExportBackupInput {
  backup_kind?: BackupKind;
  floor_id?: string | null;
}

export interface ImportBackupInput {
  backup: Record<string, unknown>;
  mode?: BackupImportMode;
  conflict_strategy?: BackupConflictStrategy;
  dry_run?: boolean;
}

export interface ImportBackupResult {
  valid: boolean;
  applied: boolean;
  backup_kind: BackupKind | null;
  schema_version: number | null;
  exported_at: string | null;
  app_version: string | null;
  mode: BackupImportMode;
  conflict_strategy: BackupConflictStrategy;
  counts: BackupCounts;
  conflicts: BackupConflicts;
  warnings: BackupWarning[];
  errors: BackupValidationError[];
  missing_photos_stripped: number;
  missing_blueprints_stripped: number;
}
