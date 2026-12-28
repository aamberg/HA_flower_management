import type { ApiClient } from "./ApiClient";
import { createLargeDemoFloor } from "./mockLargeFloor";
import {
  DEFAULT_DUE_SOON_HOURS,
  DEFAULT_NORTH_ANGLE_DEG,
  DEFAULT_WALL_HEIGHT_M,
  DEFAULT_WALL_THICKNESS_M,
  computeFlowerStatus,
  computeRoomStatus,
  computeZoneStatus,
  findRoomForPoint,
  findZoneForPoint,
  formatIsoUtc,
  normalizeHexColor,
  normalizeNorthAngleDeg,
  resolveFlowerClimateMetrics,
  roundMeters,
} from "./status";
import type {
  AiPlantResult,
  AskAiInput,
  BinarySensorOption,
  ClimateReading,
  ClimateSensorKind,
  ClimateSensorOption,
  ComputedFlowerStatus,
  ComputedRoomStatus,
  ComputedZoneStatus,
  Floor,
  Flower,
  FlowerManagementData,
  FlowerManagementStatePayload,
  HomeLocation,
  LastScannedTag,
  MoistureSensorOption,
  OpeningStateReading,
  PlaceableItem,
  PlantPhoto,
  RoomClimateReadings,
  SaveFloorplanInput,
  SnoozeFlowerInput,
  UpdatePhotoInput,
  UpsertFloorInput,
  UpsertFlowerInput,
  UpsertPlaceableInput,
  WaterBatchEventRef,
  WaterFlowerInput,
  WaterFlowersBatchInput,
  WateringEvent,
  ZoneClimateReadings,
} from "./types";

const STORAGE_KEY = "ha_flower_management_mock_v1";
const PHOTO_STORAGE_KEY = "ha_flower_management_mock_photos_v1";
export const MAX_WATERING_HISTORY_PER_FLOWER = 10;
export const MAX_PHOTOS_PER_FLOWER = 5;
export const MAX_MILESTONE_PHOTOS_PER_FLOWER = 12;
export const MAX_MILESTONE_LABEL_LENGTH = 60;
const DEFAULT_MOCK_LOCATION: HomeLocation = {
  latitude: 52.52,
  longitude: 13.405,
  time_zone: "Europe/Berlin",
  configured: true,
};

const MOCK_MOISTURE_SENSORS: Record<string, { friendly_name: string; value: number }> = {
  "sensor.living_room_monstera_moisture": {
    friendly_name: "Living Room Monstera Moisture",
    value: 46,
  },
  "sensor.kitchen_basil_moisture": {
    friendly_name: "Kitchen Basil Soil Moisture",
    value: 19,
  },
  "sensor.bedroom_fern_moisture": {
    friendly_name: "Bedroom Fern Soil Moisture",
    value: 58,
  },
};

const MOCK_TEMPERATURE_SENSORS: Record<
  string,
  { friendly_name: string; state: string; unit: string }
> = {
  "sensor.living_room_temperature": {
    friendly_name: "Living Room Temperature",
    state: "21.4",
    unit: "°C",
  },
  "sensor.kitchen_temperature": {
    friendly_name: "Kitchen Temperature",
    state: "22.1",
    unit: "°C",
  },
  "sensor.bedroom_temperature": {
    friendly_name: "Bedroom Temperature",
    state: "18.8",
    unit: "°C",
  },
  "sensor.window_nook_temperature": {
    friendly_name: "Window Nook Temperature",
    state: "23.2",
    unit: "°C",
  },
  "sensor.balcony_temperature": {
    friendly_name: "Balcony Temperature",
    state: "14.6",
    unit: "°C",
  },
  "sensor.hallway_temperature": {
    friendly_name: "Hallway Temperature (Unavailable)",
    state: "unavailable",
    unit: "°C",
  },
};

const MOCK_HUMIDITY_SENSORS: Record<
  string,
  { friendly_name: string; state: string; unit: string }
> = {
  "sensor.living_room_humidity": {
    friendly_name: "Living Room Humidity",
    state: "48",
    unit: "%",
  },
  "sensor.kitchen_humidity": {
    friendly_name: "Kitchen Humidity",
    state: "54",
    unit: "%",
  },
  "sensor.bedroom_humidity": {
    friendly_name: "Bedroom Humidity",
    state: "51",
    unit: "%",
  },
  "sensor.window_nook_humidity": {
    friendly_name: "Window Nook Humidity",
    state: "44",
    unit: "%",
  },
  "sensor.balcony_humidity": {
    friendly_name: "Balcony Humidity",
    state: "67",
    unit: "%",
  },
};

const PRIORITY_OPENING_DEVICE_CLASSES = new Set(["door", "window", "opening", "garage_door"]);

const MOCK_BINARY_SENSORS: Record<
  string,
  { friendly_name: string; state: string; device_class?: string }
> = {
  "binary_sensor.living_room_window": {
    friendly_name: "Living Room Window",
    state: "off",
    device_class: "window",
  },
  "binary_sensor.kitchen_window": {
    friendly_name: "Kitchen Window (Open)",
    state: "on",
    device_class: "window",
  },
  "binary_sensor.bedroom_door": {
    friendly_name: "Bedroom Door (Closed)",
    state: "off",
    device_class: "door",
  },
  "binary_sensor.balcony_terrace_door": {
    friendly_name: "Balcony Terrace Door (Open)",
    state: "on",
    device_class: "door",
  },
  "binary_sensor.hallway_motion": {
    friendly_name: "Hallway Motion",
    state: "off",
    device_class: "motion",
  },
  "binary_sensor.garden_gate_unavailable": {
    friendly_name: "Garden Gate (Unavailable)",
    state: "unavailable",
    device_class: "opening",
  },
};

function readMockOpeningState(
  kind: string,
  entityId: string | null | undefined,
): OpeningStateReading {
  const defaultOpen = kind === "door";
  if (!entityId) {
    return {
      is_open: defaultOpen,
      source: "default",
      entity_id: null,
      available: false,
    };
  }
  const sensor = MOCK_BINARY_SENSORS[entityId];
  if (!sensor || sensor.state === "unknown" || sensor.state === "unavailable") {
    return {
      is_open: defaultOpen,
      source: "default",
      entity_id: entityId,
      available: false,
    };
  }
  if (sensor.state === "on") {
    return {
      is_open: true,
      source: "sensor",
      entity_id: entityId,
      available: true,
    };
  }
  if (sensor.state === "off") {
    return {
      is_open: false,
      source: "sensor",
      entity_id: entityId,
      available: true,
    };
  }
  return {
    is_open: defaultOpen,
    source: "default",
    entity_id: entityId,
    available: false,
  };
}

function normalizeOptionalEntityId(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function readMockClimateSensor(entityId: string | null | undefined): ClimateReading | null {
  if (!entityId) {
    return null;
  }
  const entry = MOCK_TEMPERATURE_SENSORS[entityId] ?? MOCK_HUMIDITY_SENSORS[entityId];
  if (!entry) {
    return {
      entity_id: entityId,
      value: null,
      unit: null,
      available: false,
    };
  }
  const num = Number.parseFloat(entry.state);
  if (!Number.isFinite(num)) {
    return {
      entity_id: entityId,
      value: null,
      unit: entry.unit,
      available: false,
    };
  }
  return {
    entity_id: entityId,
    value: num,
    unit: entry.unit,
    available: true,
  };
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${rand}`;
}

function hoursAgoIso(hours: number, now: Date = new Date()): string {
  return formatIsoUtc(new Date(now.getTime() - hours * 3_600_000));
}

function earlierTodayIso(now: Date = new Date()): string {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 1, 0, 0);
  const twoHoursAgo = new Date(now.getTime() - 2 * 3_600_000);
  return formatIsoUtc(twoHoursAgo > startOfToday ? twoHoursAgo : startOfToday);
}

const VALID_WATERING_SOURCES = new Set(["manual", "auto", "nfc"]);

function makeSeedPhotoSvg(opts: {
  bgTop: string;
  bgBottom: string;
  leafScale: number;
  label: string;
  leafCount: number;
}): string {
  const leaves: string[] = [];
  for (let i = 0; i < opts.leafCount; i++) {
    const angle = -42 + (i * 84) / Math.max(1, opts.leafCount - 1);
    const len = Math.round((78 + (i % 2) * 18) * opts.leafScale);
    leaves.push(
      `<g transform="translate(320 265) rotate(${angle})">` +
        `<path d="M0 0 C-18 -${Math.round(len * 0.4)} -34 -${Math.round(len * 0.85)} 0 -${len} ` +
        `C34 -${Math.round(len * 0.85)} 18 -${Math.round(len * 0.4)} 0 0 Z" fill="#2e7d4f" opacity="${0.82 + (i % 2) * 0.14}"/>` +
        `<line x1="0" y1="0" x2="0" y2="-${Math.round(len * 0.86)}" stroke="#a5d6b7" stroke-width="2" opacity="0.7"/>` +
        `</g>`,
    );
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" width="640" height="400">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">` +
    `<stop offset="0%" stop-color="${opts.bgTop}"/>` +
    `<stop offset="100%" stop-color="${opts.bgBottom}"/>` +
    `</linearGradient></defs>` +
    `<rect width="640" height="400" fill="url(#g)"/>` +
    `<ellipse cx="320" cy="342" rx="95" ry="16" fill="rgba(0,0,0,0.14)"/>` +
    leaves.join("") +
    `<path d="M262 260 L378 260 L362 340 L278 340 Z" fill="#c47a57"/>` +
    `<rect x="254" y="248" width="132" height="16" rx="6" fill="#d38b68"/>` +
    `<text x="28" y="42" font-family="system-ui,sans-serif" font-size="18" font-weight="600" fill="#244032" opacity="0.82">${opts.label}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

const SEED_MONSTERA_PHOTOS: Record<string, string> = {
  photo_monstera_seed_1: makeSeedPhotoSvg({
    bgTop: "#edf4ef",
    bgBottom: "#d7e5db",
    leafScale: 0.72,
    leafCount: 3,
    label: "Monstera · Day 1",
  }),
  photo_monstera_seed_2: makeSeedPhotoSvg({
    bgTop: "#e6f2ea",
    bgBottom: "#c8dfd0",
    leafScale: 1.05,
    leafCount: 5,
    label: "Monstera · +6 Weeks",
  }),
};

/**
 * Create a realistic seeded multi-room apartment floorplan in meters.
 *
 * Layout (Ground Floor):
 *   Living Room: (0, 0) -> (5.0, 0) -> (5.0, 4.0) -> (0, 4.0)  [5.0m x 4.0m]
 *   Kitchen:     (5.0, 0) -> (8.5, 0) -> (8.5, 4.0) -> (5.0, 4.0) [3.5m x 4.0m]
 *   Bedroom:     (0, 4.0) -> (5.0, 4.0) -> (5.0, 7.5) -> (0, 7.5) [5.0m x 3.5m]
 *
 * Note: In 2D screen/plan coordinates where +Y goes down, CCW in math (+Y up)
 * corresponds to (0,0)->(5,0)->(5,4)->(0,4).
 */
export function createSeededMockData(now: Date = new Date()): FlowerManagementData {
  const nowIso = formatIsoUtc(now);

  const groundFloor: Floor = {
    id: "floor_1",
    name: "Ground Floor",
    order: 0,
    wall_height_m: DEFAULT_WALL_HEIGHT_M,
    wall_thickness_m: DEFAULT_WALL_THICKNESS_M,
    north_angle_deg: DEFAULT_NORTH_ANGLE_DEG,
    vertices: {
      v1: { id: "v1", x: 0.0, y: 0.0 },
      v2: { id: "v2", x: 5.0, y: 0.0 },
      v3: { id: "v3", x: 8.5, y: 0.0 },
      v4: { id: "v4", x: 0.0, y: 4.0 },
      v5: { id: "v5", x: 5.0, y: 4.0 },
      v6: { id: "v6", x: 8.5, y: 4.0 },
      v7: { id: "v7", x: 0.0, y: 7.5 },
      v8: { id: "v8", x: 5.0, y: 7.5 },
    },
    walls: {
      w1: {
        id: "w1",
        start_vertex_id: "v1",
        end_vertex_id: "v2",
        openings: [
          {
            id: "op_living_win",
            kind: "window",
            offset_m: 1.3,
            width_m: 1.4,
          },
        ],
      },
      w2: {
        id: "w2",
        start_vertex_id: "v2",
        end_vertex_id: "v3",
        openings: [
          {
            id: "op_kitchen_win",
            kind: "window",
            offset_m: 1.75,
            width_m: 1.2,
          },
        ],
      },
      w3: { id: "w3", start_vertex_id: "v3", end_vertex_id: "v6" },
      w4: { id: "w4", start_vertex_id: "v5", end_vertex_id: "v6" },
      w5: {
        id: "w5",
        start_vertex_id: "v2",
        end_vertex_id: "v5",
        openings: [
          {
            id: "op_living_kitchen_door",
            kind: "door",
            offset_m: 2.0,
            width_m: 0.9,
            swing_side: "left",
            hinge: "start",
          },
        ],
      },
      w6: {
        id: "w6",
        start_vertex_id: "v4",
        end_vertex_id: "v5",
        openings: [
          {
            id: "op_living_bedroom_door",
            kind: "door",
            offset_m: 3.4,
            width_m: 0.9,
            swing_side: "right",
            hinge: "end",
          },
        ],
      },
      w7: { id: "w7", start_vertex_id: "v1", end_vertex_id: "v4" },
      w8: { id: "w8", start_vertex_id: "v4", end_vertex_id: "v7" },
      w9: {
        id: "w9",
        start_vertex_id: "v7",
        end_vertex_id: "v8",
        openings: [
          {
            id: "op_bedroom_terrace",
            kind: "terrace_double",
            offset_m: 2.5,
            width_m: 1.8,
            swing_side: "right",
            hinge: "start",
          },
        ],
      },
      w10: { id: "w10", start_vertex_id: "v5", end_vertex_id: "v8" },
    },
    rooms: {
      room_living: {
        id: "room_living",
        name: "Living Room",
        vertex_ids: ["v1", "v2", "v5", "v4"],
        wall_ids: ["w1", "w5", "w6", "w7"],
        floor_color: "#f5efe6",
        temperature_entity_id: "sensor.living_room_temperature",
        humidity_entity_id: "sensor.living_room_humidity",
      },
      room_kitchen: {
        id: "room_kitchen",
        name: "Kitchen",
        vertex_ids: ["v2", "v3", "v6", "v5"],
        wall_ids: ["w2", "w3", "w4", "w5"],
        floor_color: "#eef3ec",
        temperature_entity_id: "sensor.kitchen_temperature",
        humidity_entity_id: "sensor.kitchen_humidity",
      },
      room_bedroom: {
        id: "room_bedroom",
        name: "Bedroom",
        vertex_ids: ["v4", "v5", "v8", "v7"],
        wall_ids: ["w6", "w10", "w9", "w8"],
        floor_color: "#edf1f7",
        temperature_entity_id: "sensor.bedroom_temperature",
        humidity_entity_id: "sensor.bedroom_humidity",
      },
    },
    zones: {
      zone_window_nook: {
        id: "zone_window_nook",
        name: "Window Nook",
        points: [
          { x: 0.25, y: 0.25 },
          { x: 2.35, y: 0.25 },
          { x: 2.35, y: 2.35 },
          { x: 0.25, y: 2.35 },
        ],
        temperature_entity_id: "sensor.window_nook_temperature",
        humidity_entity_id: "sensor.window_nook_humidity",
      },
      zone_balcony: {
        id: "zone_balcony",
        name: "Balcony",
        points: [
          { x: 5.2, y: 4.3 },
          { x: 8.3, y: 4.3 },
          { x: 8.3, y: 6.8 },
          { x: 5.2, y: 6.8 },
        ],
        temperature_entity_id: "sensor.balcony_temperature",
        humidity_entity_id: "sensor.balcony_humidity",
      },
    },
  };

  const flowers: Record<string, Flower> = {
    flower_monstera: {
      id: "flower_monstera",
      floor_id: "floor_1",
      room_id: "room_living",
      zone_id: "zone_window_nook",
      name: "Monstera",
      species: "Monstera deliciosa",
      x: 1.2,
      y: 1.3,
      z: 0.0,
      diameter_m: 0.65,
      watering_interval_days: 7,
      auto_water_detection_enabled: true,
      due_soon_hours: DEFAULT_DUE_SOON_HOURS,
      moisture_entity_id: "sensor.living_room_monstera_moisture",
      moisture_low_threshold: 25,
      watering_history: [
        {
          id: "evt_monstera_1",
          timestamp: hoursAgoIso(168, now),
          note: "Thorough watering",
          source: "manual",
        },
        {
          id: "evt_monstera_auto_today",
          timestamp: earlierTodayIso(now),
          note: "Auto-detected from moisture sensor (24% -> 46%)",
          source: "auto",
        },
      ],
      photos: [
        {
          id: "photo_monstera_seed_1",
          timestamp: hoursAgoIso(1080, now), // ~45 days ago
          filename: "photo_monstera_seed_1.webp",
          thumb_filename: "photo_monstera_seed_1_thumb.webp",
          is_milestone: true,
          milestone_label: "First fenestration",
        },
        {
          id: "photo_monstera_seed_2",
          timestamp: hoursAgoIso(48, now),
          filename: "photo_monstera_seed_2.webp",
          thumb_filename: "photo_monstera_seed_2_thumb.webp",
          is_milestone: false,
          ai_health_note:
            "Noticeable new growth and deeper green foliage compared to earlier milestone.",
        },
      ],
      care_info: {
        summary: "Bright indirect light; let the top 2–3 cm of soil dry between waterings.",
        light_needs: "Bright indirect light",
        watering_notes: "Water every 7 days in spring/summer; less in winter.",
        soil_needs: "Chunky, well-draining aroid mix",
        suggested_watering_interval_days: 7,
        language: "en",
        updated_at: nowIso,
        source: "ai",
      },
      created_at: hoursAgoIso(240, now),
      updated_at: nowIso,
    },
    flower_fiddle: {
      id: "flower_fiddle",
      floor_id: "floor_1",
      room_id: "room_living",
      zone_id: null,
      name: "Fiddle Leaf Fig",
      species: "Ficus lyrata",
      x: 3.9,
      y: 2.8,
      z: 0.0,
      diameter_m: 0.55,
      watering_interval_days: 7,
      due_soon_hours: DEFAULT_DUE_SOON_HOURS,
      moisture_entity_id: null,
      moisture_low_threshold: null,
      watering_history: [
        {
          id: "evt_fiddle_1",
          timestamp: hoursAgoIso(156, now), // 12h remaining -> due_soon
        },
      ],
      photos: [],
      care_info: null,
      created_at: hoursAgoIso(300, now),
      updated_at: nowIso,
    },
    flower_basil: {
      id: "flower_basil",
      floor_id: "floor_1",
      room_id: "room_kitchen",
      zone_id: null,
      name: "Kitchen Basil",
      species: "Ocimum basilicum",
      x: 6.8,
      y: 1.4,
      z: 0.9,
      diameter_m: 0.28,
      watering_interval_days: 3,
      due_soon_hours: 18,
      moisture_entity_id: "sensor.kitchen_basil_moisture",
      moisture_low_threshold: 25, // sensor is 19% -> overdue (low_moisture)
      watering_history: [
        {
          id: "evt_basil_1",
          timestamp: hoursAgoIso(30, now),
        },
      ],
      photos: [],
      care_info: {
        summary: "Loves sunny windowsills and consistently moist (never soggy) soil.",
        light_needs: "Full sun (6+ hours)",
        watering_notes: "Check soil every 2–3 days and pinch flower buds.",
        soil_needs: "Rich, moist potting soil",
        suggested_watering_interval_days: 3,
        language: "en",
        updated_at: nowIso,
        source: "ai",
      },
      created_at: hoursAgoIso(180, now),
      updated_at: nowIso,
    },
    flower_fern: {
      id: "flower_fern",
      floor_id: "floor_1",
      room_id: "room_bedroom",
      zone_id: null,
      name: "Boston Fern",
      species: "Nephrolepis exaltata",
      x: 2.4,
      y: 5.8,
      z: 0.75,
      diameter_m: 0.42,
      watering_interval_days: 5,
      due_soon_hours: DEFAULT_DUE_SOON_HOURS,
      moisture_entity_id: "sensor.bedroom_fern_moisture",
      moisture_low_threshold: 30,
      watering_history: [
        {
          id: "evt_fern_1",
          timestamp: hoursAgoIso(144, now), // 24h overdue -> overdue (schedule)
        },
      ],
      photos: [],
      care_info: null,
      created_at: hoursAgoIso(200, now),
      updated_at: nowIso,
    },
  };

  const placeables: Record<string, PlaceableItem> = {
    furn_dining_table: {
      id: "furn_dining_table",
      kind: "furniture",
      floor_id: "floor_1",
      room_id: "room_living",
      catalog_id: "dining_table",
      x: 3.1,
      y: 1.5,
      z: 0,
      rotation_rad: 0,
      width_m: 1.6,
      depth_m: 0.9,
      height_m: 0.75,
      color: "#a47a51",
      can_place_flowers: true,
      can_wall_mount: false,
      metadata: {},
    },
    furn_sideboard: {
      id: "furn_sideboard",
      kind: "furniture",
      floor_id: "floor_1",
      room_id: "room_kitchen",
      catalog_id: "sideboard",
      x: 6.8,
      y: 1.4,
      z: 0,
      rotation_rad: 0,
      width_m: 1.6,
      depth_m: 0.45,
      height_m: 0.9,
      color: "#8c6d50",
      can_place_flowers: true,
      can_wall_mount: false,
      metadata: {},
    },
    furn_plant_stand: {
      id: "furn_plant_stand",
      kind: "furniture",
      floor_id: "floor_1",
      room_id: "room_bedroom",
      catalog_id: "plant_stand",
      x: 2.4,
      y: 5.8,
      z: 0,
      rotation_rad: 0,
      width_m: 0.45,
      depth_m: 0.45,
      height_m: 0.75,
      color: "#5c646e",
      can_place_flowers: true,
      can_wall_mount: false,
      metadata: {},
    },
  };

  const largeDemo = createLargeDemoFloor(now);

  return {
    schema_version: 1,
    floors: [groundFloor, largeDemo.floor],
    flowers: { ...flowers, ...largeDemo.flowers },
    placeables: { ...placeables, ...largeDemo.placeables },
  };
}

function hasLocalStorage(): boolean {
  try {
    return typeof globalThis !== "undefined" && "localStorage" in globalThis;
  } catch {
    return false;
  }
}

export class MockApiClient implements ApiClient {
  private data: FlowerManagementData;
  private photoDataUrls: Record<string, string> = {};
  private lastScannedTag: LastScannedTag | null = null;
  private listeners = new Set<(state: FlowerManagementStatePayload) => void>();
  private persistToStorage: boolean;

  constructor(options?: {
    initialData?: FlowerManagementData;
    persist?: boolean;
  }) {
    this.persistToStorage = options?.persist ?? hasLocalStorage();
    if (options?.initialData) {
      this.data = structuredClone(options.initialData);
    } else {
      this.data = this.loadFromStorage() ?? createSeededMockData();
    }
    this.photoDataUrls = this.loadPhotosFromStorage();
  }

  private loadFromStorage(): FlowerManagementData | null {
    if (!this.persistToStorage || !hasLocalStorage()) {
      return null;
    }
    try {
      const raw = globalThis.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as FlowerManagementData;
      if (parsed?.schema_version === 1 && Array.isArray(parsed.floors)) {
        for (const floor of parsed.floors) {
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
            const normColor = normalizeHexColor(room.floor_color);
            if (normColor !== null) {
              room.floor_color = normColor;
            } else {
              delete room.floor_color;
            }
            const normTemp = normalizeOptionalEntityId(room.temperature_entity_id);
            if (normTemp !== undefined) {
              room.temperature_entity_id = normTemp;
            } else {
              delete room.temperature_entity_id;
            }
            const normHum = normalizeOptionalEntityId(room.humidity_entity_id);
            if (normHum !== undefined) {
              room.humidity_entity_id = normHum;
            } else {
              delete room.humidity_entity_id;
            }
          }
          for (const zone of Object.values(floor.zones ?? {})) {
            const normColor = normalizeHexColor(zone.floor_color);
            if (normColor !== null) {
              zone.floor_color = normColor;
            } else {
              delete zone.floor_color;
            }
            const normTemp = normalizeOptionalEntityId(zone.temperature_entity_id);
            if (normTemp !== undefined) {
              zone.temperature_entity_id = normTemp;
            } else {
              delete zone.temperature_entity_id;
            }
            const normHum = normalizeOptionalEntityId(zone.humidity_entity_id);
            if (normHum !== undefined) {
              zone.humidity_entity_id = normHum;
            } else {
              delete zone.humidity_entity_id;
            }
          }
        }
        for (const flower of Object.values(parsed.flowers ?? {})) {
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
              const isMilestone = Boolean(photo.is_milestone);
              photo.is_milestone = isMilestone;
              if (isMilestone && typeof photo.milestone_label === "string") {
                const trimmed = photo.milestone_label.trim().slice(0, MAX_MILESTONE_LABEL_LENGTH);
                if (trimmed) {
                  photo.milestone_label = trimmed;
                } else {
                  delete photo.milestone_label;
                }
              } else {
                delete photo.milestone_label;
              }
            }
          }
        }
        if (!parsed.placeables || typeof parsed.placeables !== "object") {
          parsed.placeables = {};
        } else {
          for (const item of Object.values(parsed.placeables)) {
            if (typeof item.z !== "number" || !Number.isFinite(item.z)) {
              item.z = 0;
            }
            if (
              typeof item.height_m !== "number" ||
              !Number.isFinite(item.height_m) ||
              item.height_m <= 0
            ) {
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
        }
        return parsed;
      }
    } catch {
      // Ignore corrupt dev storage and re-seed.
    }
    return null;
  }

  private loadPhotosFromStorage(): Record<string, string> {
    if (!this.persistToStorage || !hasLocalStorage()) {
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

  private saveToStorage(): void {
    if (!this.persistToStorage || !hasLocalStorage()) {
      return;
    }
    try {
      globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
      globalThis.localStorage.setItem(PHOTO_STORAGE_KEY, JSON.stringify(this.photoDataUrls));
    } catch {
      // Ignore quota errors in dev mode.
    }
  }

  public resetDemo(): FlowerManagementStatePayload {
    this.data = createSeededMockData();
    this.photoDataUrls = { ...SEED_MONSTERA_PHOTOS };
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
    const event: WateringEvent = {
      id: generateId("evt"),
      timestamp: nowIso,
      source: "auto",
      note: options?.note ?? "Auto-detected from moisture sensor",
    };
    flower.watering_history.push(event);
    if (flower.watering_history.length > MAX_WATERING_HISTORY_PER_FLOWER) {
      flower.watering_history.splice(
        0,
        flower.watering_history.length - MAX_WATERING_HISTORY_PER_FLOWER,
      );
    }
    delete flower.snoozed_until;
    flower.updated_at = nowIso;
    this.saveToStorage();
    const payload = this.buildPayload();
    this.notify(payload);
    return { event, ...payload };
  }

  private buildPayload(): FlowerManagementStatePayload {
    const now = new Date();
    const roomClimate: Record<string, RoomClimateReadings> = {};
    const zoneClimate: Record<string, ZoneClimateReadings> = {};
    for (const floor of this.data.floors) {
      for (const [roomId, room] of Object.entries(floor.rooms)) {
        roomClimate[roomId] = {
          temperature: readMockClimateSensor(room.temperature_entity_id),
          humidity: readMockClimateSensor(room.humidity_entity_id),
        };
      }
      for (const [zoneId, zone] of Object.entries(floor.zones ?? {})) {
        zoneClimate[zoneId] = {
          temperature: readMockClimateSensor(zone.temperature_entity_id),
          humidity: readMockClimateSensor(zone.humidity_entity_id),
        };
      }
    }

    const flowerStatuses: Record<string, ComputedFlowerStatus> = {};
    for (const [flowerId, flower] of Object.entries(this.data.flowers)) {
      const sensor = flower.moisture_entity_id
        ? MOCK_MOISTURE_SENSORS[flower.moisture_entity_id]
        : undefined;
      const { temperatureC, humidityPct } = resolveFlowerClimateMetrics(
        flower,
        roomClimate,
        zoneClimate,
      );
      flowerStatuses[flowerId] = computeFlowerStatus(flower, sensor ? sensor.value : null, now, {
        latitude: DEFAULT_MOCK_LOCATION.latitude,
        temperatureC,
        humidityPct,
      });
    }

    const roomStatuses: Record<string, ComputedRoomStatus> = {};
    const zoneStatuses: Record<string, ComputedZoneStatus> = {};
    for (const floor of this.data.floors) {
      for (const roomId of Object.keys(floor.rooms)) {
        roomStatuses[roomId] = computeRoomStatus(roomId, this.data.flowers, flowerStatuses);
      }
      for (const zoneId of Object.keys(floor.zones ?? {})) {
        zoneStatuses[zoneId] = computeZoneStatus(zoneId, this.data.flowers, flowerStatuses);
      }
    }

    const openingStates: Record<string, OpeningStateReading> = {};
    for (const floor of this.data.floors) {
      for (const wall of Object.values(floor.walls)) {
        for (const opening of wall.openings ?? []) {
          openingStates[opening.id] = readMockOpeningState(opening.kind, opening.contact_entity_id);
        }
      }
    }

    return {
      data: structuredClone(this.data),
      flower_statuses: flowerStatuses,
      room_statuses: roomStatuses,
      zone_statuses: zoneStatuses,
      room_climate: roomClimate,
      zone_climate: zoneClimate,
      opening_states: openingStates,
      ai_available: true,
      location: { ...DEFAULT_MOCK_LOCATION },
      last_scanned_tag: this.lastScannedTag ? { ...this.lastScannedTag } : null,
    };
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
      Object.entries(input.walls).map(([id, w]) => {
        const cloned = structuredClone(w);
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
        return [id, cloned];
      }),
    );
    floor.rooms = Object.fromEntries(
      Object.entries(input.rooms).map(([id, r]) => {
        const cloned = structuredClone(r);
        const normColor = normalizeHexColor(cloned.floor_color);
        if (normColor !== null) {
          cloned.floor_color = normColor;
        } else {
          delete cloned.floor_color;
        }
        const normTemp = normalizeOptionalEntityId(cloned.temperature_entity_id);
        if (normTemp !== undefined) {
          cloned.temperature_entity_id = normTemp;
        } else {
          delete cloned.temperature_entity_id;
        }
        const normHum = normalizeOptionalEntityId(cloned.humidity_entity_id);
        if (normHum !== undefined) {
          cloned.humidity_entity_id = normHum;
        } else {
          delete cloned.humidity_entity_id;
        }
        return [id, cloned];
      }),
    );
    if (input.zones !== undefined) {
      floor.zones = Object.fromEntries(
        Object.entries(input.zones).map(([id, z]) => {
          const cloned = structuredClone(z);
          const normColor = normalizeHexColor(cloned.floor_color);
          if (normColor !== null) {
            cloned.floor_color = normColor;
          } else {
            delete cloned.floor_color;
          }
          const normTemp = normalizeOptionalEntityId(cloned.temperature_entity_id);
          if (normTemp !== undefined) {
            cloned.temperature_entity_id = normTemp;
          } else {
            delete cloned.temperature_entity_id;
          }
          const normHum = normalizeOptionalEntityId(cloned.humidity_entity_id);
          if (normHum !== undefined) {
            cloned.humidity_entity_id = normHum;
          } else {
            delete cloned.humidity_entity_id;
          }
          return [
            id,
            {
              ...cloned,
              id: cloned.id || id,
              points: cloned.points.map((pt) => ({
                x: roundMeters(pt.x),
                y: roundMeters(pt.y),
              })),
            },
          ];
        }),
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
    this.data.floors.splice(idx, 1);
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

    const nfcTagProvided = input.nfc_tag_id !== undefined;
    let nextNfcTagId: string | undefined = existing?.nfc_tag_id ?? undefined;
    if (nfcTagProvided) {
      const trimmed = (input.nfc_tag_id ?? "").trim();
      if (trimmed.length > 128) {
        throw new Error("nfc_tag_id exceeds maximum length of 128");
      }
      if (trimmed) {
        for (const [otherId, otherFlower] of Object.entries(this.data.flowers)) {
          if (otherId !== flowerId && otherFlower.nfc_tag_id === trimmed) {
            throw new Error(`NFC tag '${trimmed}' is already bound to another flower`);
          }
        }
        nextNfcTagId = trimmed;
      } else {
        nextNfcTagId = undefined;
      }
    }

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
    const event: WateringEvent = {
      id: generateId("evt"),
      timestamp: nowIso,
      source: "manual",
      ...(input.note ? { note: input.note } : {}),
    };
    flower.watering_history.push(event);
    if (flower.watering_history.length > MAX_WATERING_HISTORY_PER_FLOWER) {
      flower.watering_history.splice(
        0,
        flower.watering_history.length - MAX_WATERING_HISTORY_PER_FLOWER,
      );
    }
    delete flower.snoozed_until;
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
      const event: WateringEvent = {
        id: generateId("evt"),
        timestamp: tsIso,
        source: "manual",
        ...(input.note ? { note: input.note } : {}),
      };
      flower.watering_history.push(event);
      if (flower.watering_history.length > MAX_WATERING_HISTORY_PER_FLOWER) {
        flower.watering_history.splice(
          0,
          flower.watering_history.length - MAX_WATERING_HISTORY_PER_FLOWER,
        );
      }
      delete flower.snoozed_until;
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
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Failed to read photo file"));
      reader.readAsDataURL(file);
    });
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
    flower.photos.push(photo);
    const unpinnedIndices: number[] = [];
    for (let i = 0; i < flower.photos.length; i++) {
      if (!flower.photos[i]!.is_milestone) {
        unpinnedIndices.push(i);
      }
    }
    const overflow = unpinnedIndices.length - MAX_PHOTOS_PER_FLOWER;
    if (overflow > 0) {
      const evictSet = new Set(unpinnedIndices.slice(0, overflow));
      const kept: PlantPhoto[] = [];
      for (let i = 0; i < flower.photos.length; i++) {
        const candidate = flower.photos[i]!;
        if (evictSet.has(i)) {
          delete this.photoDataUrls[candidate.id];
        } else {
          kept.push(candidate);
        }
      }
      flower.photos = kept;
    }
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
      const currentlyPinned = Boolean(photo.is_milestone);
      const targetPinned =
        input.is_milestone !== undefined ? Boolean(input.is_milestone) : currentlyPinned;
      if (targetPinned && !currentlyPinned) {
        const milestoneCount = flower.photos.filter((p) => p.is_milestone).length;
        if (milestoneCount >= MAX_MILESTONE_PHOTOS_PER_FLOWER) {
          throw new Error(
            `Maximum of ${MAX_MILESTONE_PHOTOS_PER_FLOWER} milestone photos reached.`,
          );
        }
      }
      photo.is_milestone = targetPinned;
      if (!targetPinned) {
        delete photo.milestone_label;
      } else if (input.milestone_label !== undefined) {
        if (input.milestone_label === null) {
          delete photo.milestone_label;
        } else {
          const trimmed = input.milestone_label.trim();
          if (trimmed.length > MAX_MILESTONE_LABEL_LENGTH) {
            throw new Error(
              `milestone_label must be at most ${MAX_MILESTONE_LABEL_LENGTH} characters.`,
            );
          }
          if (trimmed) {
            photo.milestone_label = trimmed;
          } else {
            delete photo.milestone_label;
          }
        }
      }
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

  async askAi(input: AskAiInput): Promise<AiPlantResult> {
    const flower = this.data.flowers[input.flower_id];
    if (!flower) {
      throw new Error(`Unknown flower_id: ${input.flower_id}`);
    }
    const lang = input.language ?? "en";
    const isDe = lang === "de";
    const result: AiPlantResult = isDe
      ? {
          identified_species: flower.species ?? "Zimmerpflanze (Demo)",
          suggested_name: flower.name,
          care_summary:
            "Heller Standort ohne pralle Mittagssonne. Obere Erdschicht vor dem nächsten Gießen leicht antrocknen lassen.",
          light_needs: "Helles, indirektes Licht",
          watering_notes: "Alle 7 Tage durchdringend gießen; Staunässe unbedingt vermeiden.",
          soil_needs: "Lockere, gut durchlässige Pflanzenerde",
          suggested_watering_interval_days: flower.watering_interval_days ?? 7,
          photo_health_assessment:
            flower.photos.length > 0
              ? "Blätter wirken kräftig und gesund, keine sichtbaren Schädlinge."
              : undefined,
        }
      : {
          identified_species: flower.species ?? "Houseplant (Demo)",
          suggested_name: flower.name,
          care_summary:
            "Keep in bright, indirect light and allow the top 2–3 cm of soil to dry before watering again.",
          light_needs: "Bright indirect light",
          watering_notes: "Water thoroughly about once a week and drain excess water.",
          soil_needs: "Well-draining indoor potting mix",
          suggested_watering_interval_days: flower.watering_interval_days ?? 7,
          photo_health_assessment:
            flower.photos.length > 0
              ? "Foliage looks vibrant with no visible yellowing or pests."
              : undefined,
        };

    if (input.apply_care_info !== false) {
      const nowIso = formatIsoUtc(new Date());
      flower.care_info = {
        summary: result.care_summary,
        light_needs: result.light_needs,
        watering_notes: result.watering_notes,
        soil_needs: result.soil_needs,
        suggested_watering_interval_days: result.suggested_watering_interval_days,
        language: lang,
        updated_at: nowIso,
        source: "ai",
      };
      const latestPhoto = flower.photos[flower.photos.length - 1];
      if (latestPhoto && result.photo_health_assessment) {
        latestPhoto.ai_health_note = result.photo_health_assessment;
      }
      flower.updated_at = nowIso;
      this.saveToStorage();
      this.notify(this.buildPayload());
    }

    return result;
  }

  listMoistureSensors(): MoistureSensorOption[] {
    return Object.entries(MOCK_MOISTURE_SENSORS).map(([entityId, info]) => ({
      entity_id: entityId,
      friendly_name: info.friendly_name,
      state: String(info.value),
      unit_of_measurement: "%",
    }));
  }

  listClimateSensors(kind: ClimateSensorKind): ClimateSensorOption[] {
    const source = kind === "temperature" ? MOCK_TEMPERATURE_SENSORS : MOCK_HUMIDITY_SENSORS;
    return Object.entries(source).map(([entityId, info]) => ({
      entity_id: entityId,
      friendly_name: info.friendly_name,
      state: info.state,
      unit_of_measurement: info.unit,
    }));
  }

  listOpeningSensors(): BinarySensorOption[] {
    return Object.entries(MOCK_BINARY_SENSORS)
      .map(([entityId, info]) => ({
        entity_id: entityId,
        friendly_name: info.friendly_name,
        state: info.state,
        device_class: info.device_class,
      }))
      .sort((a, b) => {
        const aPrio = a.device_class && PRIORITY_OPENING_DEVICE_CLASSES.has(a.device_class) ? 0 : 1;
        const bPrio = b.device_class && PRIORITY_OPENING_DEVICE_CLASSES.has(b.device_class) ? 0 : 1;
        if (aPrio !== bPrio) return aPrio - bPrio;
        return a.friendly_name.localeCompare(b.friendly_name);
      });
  }
}
