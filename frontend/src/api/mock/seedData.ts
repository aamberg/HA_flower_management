import { createLargeDemoFloor } from "../mockLargeFloor";
import {
  DEFAULT_DUE_SOON_HOURS,
  DEFAULT_NORTH_ANGLE_DEG,
  DEFAULT_WALL_HEIGHT_M,
  DEFAULT_WALL_THICKNESS_M,
  formatIsoUtc,
} from "../status";
import {
  FLOWER_DATA_VERSION,
  type Floor,
  type Flower,
  type FlowerManagementData,
  type HomeLocation,
  type PlaceableItem,
} from "../types";

export const DEFAULT_MOCK_LOCATION: HomeLocation = {
  latitude: 52.52,
  longitude: 13.405,
  time_zone: "Europe/Berlin",
  configured: true,
};

function hoursAgoIso(hours: number, now: Date = new Date()): string {
  return formatIsoUtc(new Date(now.getTime() - hours * 3_600_000));
}

function earlierTodayIso(now: Date = new Date()): string {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const twoHoursAgo = new Date(now.getTime() - 2 * 3_600_000);
  return formatIsoUtc(twoHoursAgo > startOfToday ? twoHoursAgo : startOfToday);
}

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

export const SEED_MONSTERA_PHOTOS: Record<string, string> = {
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
      data_version: FLOWER_DATA_VERSION,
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
      fertilize_interval_days: 14,
      fertilize_winter_pause: true,
      rotate_interval_days: 7,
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
      care_history: [
        {
          id: "care_monstera_fert_1",
          type: "fertilize",
          timestamp: hoursAgoIso(360, now), // 15 days ago -> overdue when not winter
          note: "Liquid houseplant fertilizer (half strength)",
        },
        {
          id: "care_monstera_rot_1",
          type: "rotate",
          timestamp: hoursAgoIso(180, now), // 7.5 days ago -> overdue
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
        light_level: "bright_indirect",
        temp_min_c: 18,
        temp_max_c: 29,
        humidity_min_pct: 50,
        humidity_max_pct: 80,
        watering_notes: "Water every 7 days in spring/summer; less in winter.",
        soil_needs: "Chunky, well-draining aroid mix",
        suggested_watering_interval_days: 7,
        language: "en",
        updated_at: nowIso,
        source: "ai",
      },
      sunlight_estimate: {
        spring_min: 75,
        summer_min: 110,
        autumn_min: 65,
        winter_min: 35,
        spring_indirect_min: 230,
        summer_indirect_min: 260,
        autumn_indirect_min: 190,
        winter_indirect_min: 130,
        light_level: "bright_indirect",
        computed_at: nowIso,
      },
      created_at: hoursAgoIso(1080, now),
      updated_at: nowIso,
    },
    flower_fiddle: {
      id: "flower_fiddle",
      data_version: FLOWER_DATA_VERSION,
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
      pest_quarantine: {
        active: true,
        note: "Suspected fungus gnats — isolated and monitoring soil surface.",
        flagged_at: hoursAgoIso(48, now),
      },
      photos: [],
      care_info: null,
      sunlight_estimate: {
        spring_min: 55,
        summer_min: 85,
        autumn_min: 50,
        winter_min: 25,
        spring_indirect_min: 190,
        summer_indirect_min: 220,
        autumn_indirect_min: 160,
        winter_indirect_min: 110,
        light_level: "bright_indirect",
        computed_at: nowIso,
      },
      created_at: hoursAgoIso(300, now),
      updated_at: nowIso,
    },
    flower_basil: {
      id: "flower_basil",
      data_version: FLOWER_DATA_VERSION,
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
        light_level: "full_sun",
        temp_min_c: 18,
        temp_max_c: 28,
        humidity_min_pct: 40,
        humidity_max_pct: 65,
        watering_notes: "Check soil every 2–3 days and pinch flower buds.",
        soil_needs: "Rich, moist potting soil",
        suggested_watering_interval_days: 3,
        language: "en",
        updated_at: nowIso,
        source: "ai",
      },
      sunlight_estimate: {
        spring_min: 65,
        summer_min: 95,
        autumn_min: 55,
        winter_min: 20,
        spring_indirect_min: 140,
        summer_indirect_min: 170,
        autumn_indirect_min: 110,
        winter_indirect_min: 70,
        light_level: "medium_indirect",
        computed_at: nowIso,
      },
      created_at: hoursAgoIso(180, now),
      updated_at: nowIso,
    },
    flower_fern: {
      id: "flower_fern",
      data_version: FLOWER_DATA_VERSION,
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
      sunlight_estimate: {
        spring_min: 185,
        summer_min: 265,
        autumn_min: 165,
        winter_min: 75,
        spring_indirect_min: 150,
        summer_indirect_min: 180,
        autumn_indirect_min: 130,
        winter_indirect_min: 80,
        light_level: "full_sun",
        computed_at: nowIso,
      },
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
