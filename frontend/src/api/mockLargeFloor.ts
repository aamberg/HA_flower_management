import {
  DEFAULT_DUE_SOON_HOURS,
  DEFAULT_NORTH_ANGLE_DEG,
  DEFAULT_WALL_HEIGHT_M,
  DEFAULT_WALL_THICKNESS_M,
  formatIsoUtc,
} from "./status";
import { FLOWER_DATA_VERSION, type Floor, type Flower, type PlaceableItem } from "./types";
import { getFurnitureItem } from "../furniture/catalog";

function hoursAgo(hours: number, now: Date): string {
  return formatIsoUtc(new Date(now.getTime() - hours * 3_600_000));
}

function makeFurniture(
  id: string,
  catalog_id: string,
  x: number,
  y: number,
  opts?: {
    room_id?: string;
    z?: number;
    rotation_rad?: number;
    width_m?: number;
    depth_m?: number;
    height_m?: number;
    color?: string;
  },
): PlaceableItem {
  const cat = getFurnitureItem(catalog_id);
  return {
    id,
    kind: "furniture",
    floor_id: "floor_large",
    room_id: opts?.room_id ?? null,
    catalog_id,
    x,
    y,
    z: opts?.z ?? cat?.defaultElevationM ?? 0,
    rotation_rad: opts?.rotation_rad ?? 0,
    width_m: opts?.width_m ?? cat?.defaultWidthM ?? 0.8,
    depth_m: opts?.depth_m ?? cat?.defaultDepthM ?? 0.5,
    height_m: opts?.height_m ?? cat?.defaultHeightM ?? 0.75,
    color: opts?.color ?? cat?.defaultColor,
    can_place_flowers: cat?.defaultCanPlaceFlowers ?? false,
    can_wall_mount: cat?.defaultCanWallMount ?? false,
    metadata: {},
  };
}

/**
 * Generates a large ground floor inspired by the user's screenshot:
 * 6 rooms, 2 zones, 25+ walls with openings, ~30 furniture items, and 45 flowers
 * for realistic mobile performance testing.
 */
export function createLargeDemoFloor(now: Date = new Date()): {
  floor: Floor;
  flowers: Record<string, Flower>;
  placeables: Record<string, PlaceableItem>;
} {
  const nowIso = formatIsoUtc(now);

  // Clean connected planar layout (12.5m x 8.0m overall footprint)
  const vertices: Floor["vertices"] = {
    // Office (top-left): (0,0) - (2.8,0) - (2.8,3.6) - (0,3.6)
    lv1: { id: "lv1", x: 0.0, y: 0.0 },
    lv2: { id: "lv2", x: 2.8, y: 0.0 },
    lv3: { id: "lv3", x: 2.8, y: 3.6 },
    lv4: { id: "lv4", x: 0.0, y: 3.6 },
    // Living Room (center-west): (2.8,0) - (6.8,0) - (6.8,7.6) - (2.8,7.6)
    lv5: { id: "lv5", x: 6.8, y: 0.0 },
    lv6: { id: "lv6", x: 6.8, y: 3.2 },
    lv7: { id: "lv7", x: 6.8, y: 5.4 },
    lv8: { id: "lv8", x: 6.8, y: 7.6 },
    lv9: { id: "lv9", x: 2.8, y: 7.6 },
    // Dining / Hallway top: (6.8,0) - (9.4,0) - (9.4,3.2) - (6.8,3.2)
    lv10: { id: "lv10", x: 9.4, y: 0.0 },
    lv11: { id: "lv11", x: 9.4, y: 3.2 },
    // Kitchen (top-right): (9.4,0) - (12.8,0) - (12.8,3.2) - (9.4,3.2)
    lv12: { id: "lv12", x: 12.8, y: 0.0 },
    lv13: { id: "lv13", x: 12.8, y: 3.2 },
    // Hallway right wall & bottom rooms
    lv14: { id: "lv14", x: 12.8, y: 5.4 },
    lv15: { id: "lv15", x: 9.6, y: 5.4 },
    lv16: { id: "lv16", x: 11.2, y: 5.4 },
    lv17: { id: "lv17", x: 9.6, y: 7.2 },
    lv18: { id: "lv18", x: 11.2, y: 7.2 },
    lv19: { id: "lv19", x: 12.8, y: 7.2 },
  };

  const walls: Floor["walls"] = {
    // Office
    lw1: {
      id: "lw1",
      start_vertex_id: "lv1",
      end_vertex_id: "lv2",
      openings: [{ id: "lop1", kind: "window", offset_m: 1.4, width_m: 1.2 }],
    },
    lw2: { id: "lw2", start_vertex_id: "lv2", end_vertex_id: "lv3" },
    lw3: {
      id: "lw3",
      start_vertex_id: "lv3",
      end_vertex_id: "lv4",
      openings: [{ id: "lop2", kind: "window", offset_m: 1.4, width_m: 1.3 }],
    },
    lw4: {
      id: "lw4",
      start_vertex_id: "lv4",
      end_vertex_id: "lv1",
      openings: [{ id: "lop3", kind: "window", offset_m: 1.8, width_m: 1.4 }],
    },
    // Living Room
    lw5: {
      id: "lw5",
      start_vertex_id: "lv2",
      end_vertex_id: "lv5",
      openings: [{ id: "lop4", kind: "window", offset_m: 2.0, width_m: 1.8 }],
    },
    lw6: { id: "lw6", start_vertex_id: "lv5", end_vertex_id: "lv6" },
    lw7: { id: "lw7", start_vertex_id: "lv6", end_vertex_id: "lv7" },
    lw8: { id: "lw8", start_vertex_id: "lv7", end_vertex_id: "lv8" },
    lw9: {
      id: "lw9",
      start_vertex_id: "lv8",
      end_vertex_id: "lv9",
      openings: [{ id: "lop5", kind: "window", offset_m: 2.0, width_m: 1.4 }],
    },
    lw10: {
      id: "lw10",
      start_vertex_id: "lv9",
      end_vertex_id: "lv3",
      openings: [
        {
          id: "lop6",
          kind: "terrace_double",
          offset_m: 2.0,
          width_m: 2.0,
          swing_side: "left",
          hinge: "start",
        },
      ],
    },
    // Dining
    lw11: {
      id: "lw11",
      start_vertex_id: "lv5",
      end_vertex_id: "lv10",
      openings: [{ id: "lop7", kind: "window", offset_m: 1.3, width_m: 1.2 }],
    },
    lw12: {
      id: "lw12",
      start_vertex_id: "lv10",
      end_vertex_id: "lv11",
      openings: [
        {
          id: "lop8",
          kind: "door",
          offset_m: 1.8,
          width_m: 0.9,
          swing_side: "left",
          hinge: "start",
        },
      ],
    },
    lw13: { id: "lw13", start_vertex_id: "lv11", end_vertex_id: "lv6" },
    // Kitchen
    lw14: { id: "lw14", start_vertex_id: "lv10", end_vertex_id: "lv12" },
    lw15: {
      id: "lw15",
      start_vertex_id: "lv12",
      end_vertex_id: "lv13",
      openings: [{ id: "lop9", kind: "window", offset_m: 1.6, width_m: 1.3 }],
    },
    lw16: { id: "lw16", start_vertex_id: "lv13", end_vertex_id: "lv11" },
    // Hallway
    lw17: {
      id: "lw17",
      start_vertex_id: "lv13",
      end_vertex_id: "lv14",
      openings: [
        {
          id: "lop10",
          kind: "door",
          offset_m: 1.1,
          width_m: 1.0,
          swing_side: "right",
          hinge: "end",
        },
      ],
    },
    lw18: { id: "lw18", start_vertex_id: "lv14", end_vertex_id: "lv16" },
    lw19: { id: "lw19", start_vertex_id: "lv16", end_vertex_id: "lv15" },
    lw20: { id: "lw20", start_vertex_id: "lv15", end_vertex_id: "lv7" },
    // Storage Room
    lw21: { id: "lw21", start_vertex_id: "lv15", end_vertex_id: "lv17" },
    lw22: { id: "lw22", start_vertex_id: "lv17", end_vertex_id: "lv18" },
    lw23: { id: "lw23", start_vertex_id: "lv18", end_vertex_id: "lv16" },
    // Guest WC
    lw24: { id: "lw24", start_vertex_id: "lv18", end_vertex_id: "lv19" },
    lw25: {
      id: "lw25",
      start_vertex_id: "lv19",
      end_vertex_id: "lv14",
      openings: [{ id: "lop11", kind: "window", offset_m: 0.9, width_m: 0.7 }],
    },
  };

  const rooms: Floor["rooms"] = {
    lr_office: {
      id: "lr_office",
      name: "Arbeitszimmer",
      vertex_ids: ["lv1", "lv2", "lv3", "lv4"],
      wall_ids: ["lw1", "lw2", "lw3", "lw4"],
      floor_color: "#2b3038",
    },
    lr_living: {
      id: "lr_living",
      name: "Wohnzimmer",
      vertex_ids: ["lv2", "lv5", "lv6", "lv7", "lv8", "lv9", "lv3"],
      wall_ids: ["lw5", "lw6", "lw7", "lw8", "lw9", "lw10", "lw2"],
      floor_color: "#2c2e2b",
    },
    lr_dining: {
      id: "lr_dining",
      name: "Essbereich",
      vertex_ids: ["lv5", "lv10", "lv11", "lv6"],
      wall_ids: ["lw11", "lw12", "lw13", "lw6"],
      floor_color: "#312d28",
    },
    lr_kitchen: {
      id: "lr_kitchen",
      name: "Küche",
      vertex_ids: ["lv10", "lv12", "lv13", "lv11"],
      wall_ids: ["lw14", "lw15", "lw16", "lw12"],
      floor_color: "#2b312d",
    },
    lr_hall: {
      id: "lr_hall",
      name: "Flur",
      vertex_ids: ["lv6", "lv11", "lv13", "lv14", "lv16", "lv15", "lv7"],
      wall_ids: ["lw13", "lw16", "lw17", "lw18", "lw19", "lw20", "lw7"],
      floor_color: "#2d2d2d",
    },
    lr_storage: {
      id: "lr_storage",
      name: "Abstellkammer",
      vertex_ids: ["lv15", "lv16", "lv18", "lv17"],
      wall_ids: ["lw19", "lw23", "lw22", "lw21"],
      floor_color: "#26282a",
    },
    lr_wc: {
      id: "lr_wc",
      name: "Gäste WC",
      vertex_ids: ["lv16", "lv14", "lv19", "lv18"],
      wall_ids: ["lw18", "lw25", "lw24", "lw23"],
      floor_color: "#2a2f32",
    },
  };

  const zones: Floor["zones"] = {
    lz_terrace: {
      id: "lz_terrace",
      name: "Terrasse",
      points: [
        { x: -2.4, y: 3.8 },
        { x: 2.6, y: 3.8 },
        { x: 2.6, y: 7.6 },
        { x: -2.4, y: 7.6 },
      ],
      floor_color: "#1f3d36",
    },
    lz_window_corner: {
      id: "lz_window_corner",
      name: "Fensterbank",
      points: [
        { x: 3.0, y: 0.2 },
        { x: 6.5, y: 0.2 },
        { x: 6.5, y: 1.0 },
        { x: 3.0, y: 1.0 },
      ],
    },
  };

  const floor: Floor = {
    id: "floor_large",
    name: "Ground Floor (Large)",
    order: 1,
    wall_height_m: DEFAULT_WALL_HEIGHT_M,
    wall_thickness_m: DEFAULT_WALL_THICKNESS_M,
    north_angle_deg: DEFAULT_NORTH_ANGLE_DEG,
    vertices,
    walls,
    rooms,
    zones,
  };

  const placeableList: PlaceableItem[] = [
    // Office
    makeFurniture("lf_desk", "desk", 1.4, 2.9, {
      room_id: "lr_office",
      width_m: 1.6,
      depth_m: 0.7,
    }),
    makeFurniture("lf_ochair", "office_chair", 1.4, 2.2, { room_id: "lr_office" }),
    makeFurniture("lf_mon1", "pc_monitor", 1.05, 2.95, { room_id: "lr_office", z: 0.75 }),
    makeFurniture("lf_mon2", "pc_monitor", 1.65, 2.95, { room_id: "lr_office", z: 0.75 }),
    makeFurniture("lf_laptop", "laptop", 2.0, 2.75, { room_id: "lr_office", z: 0.75 }),
    makeFurniture("lf_shelf_off1", "wall_shelf", 0.75, 0.25, {
      room_id: "lr_office",
      width_m: 1.0,
      z: 1.3,
    }),
    makeFurniture("lf_shelf_off2", "wall_shelf", 1.95, 0.25, {
      room_id: "lr_office",
      width_m: 1.0,
      z: 1.6,
    }),
    // Living Room
    makeFurniture("lf_sofa1", "sofa", 4.3, 2.7, {
      room_id: "lr_living",
      width_m: 2.0,
      depth_m: 0.85,
    }),
    makeFurniture("lf_sofa2", "sofa", 5.9, 1.8, {
      room_id: "lr_living",
      width_m: 2.1,
      depth_m: 0.85,
      rotation_rad: Math.PI / 2,
    }),
    makeFurniture("lf_coffee", "coffee_table", 4.4, 1.5, {
      room_id: "lr_living",
      width_m: 1.0,
      depth_m: 0.6,
    }),
    makeFurniture("lf_tv_stand", "tv_stand", 4.7, 0.4, {
      room_id: "lr_living",
      width_m: 1.6,
      depth_m: 0.4,
    }),
    makeFurniture("lf_tv", "tv", 4.7, 0.35, { room_id: "lr_living", z: 0.5 }),
    makeFurniture("lf_side_lr1", "sideboard", 3.6, 7.2, {
      room_id: "lr_living",
      width_m: 1.2,
      depth_m: 0.4,
    }),
    makeFurniture("lf_side_lr2", "sideboard", 4.9, 7.2, {
      room_id: "lr_living",
      width_m: 1.2,
      depth_m: 0.4,
    }),
    makeFurniture("lf_side_lr3", "sideboard", 6.1, 7.2, {
      room_id: "lr_living",
      width_m: 1.0,
      depth_m: 0.4,
    }),
    makeFurniture("lf_stand_lr", "plant_stand", 3.3, 4.4, { room_id: "lr_living" }),
    // Dining
    makeFurniture("lf_dining", "dining_table", 8.1, 1.7, {
      room_id: "lr_dining",
      width_m: 1.6,
      depth_m: 0.9,
    }),
    makeFurniture("lf_dch1", "dining_chair", 7.6, 1.1, { room_id: "lr_dining" }),
    makeFurniture("lf_dch2", "dining_chair", 8.6, 1.1, { room_id: "lr_dining" }),
    makeFurniture("lf_dch3", "dining_chair", 7.6, 2.3, {
      room_id: "lr_dining",
      rotation_rad: Math.PI,
    }),
    makeFurniture("lf_dch4", "dining_chair", 8.6, 2.3, {
      room_id: "lr_dining",
      rotation_rad: Math.PI,
    }),
    makeFurniture("lf_side_din", "sideboard", 8.1, 0.35, {
      room_id: "lr_dining",
      width_m: 1.4,
      depth_m: 0.4,
    }),
    // Kitchen
    makeFurniture("lf_fridge", "refrigerator", 9.85, 0.45, { room_id: "lr_kitchen" }),
    makeFurniture("lf_kc1", "kitchen_counter", 10.9, 0.4, {
      room_id: "lr_kitchen",
      width_m: 1.2,
      depth_m: 0.6,
    }),
    makeFurniture("lf_ksink", "kitchen_sink", 11.9, 0.4, {
      room_id: "lr_kitchen",
      width_m: 0.8,
      depth_m: 0.6,
    }),
    makeFurniture("lf_kstove", "kitchen_stove", 12.35, 1.7, {
      room_id: "lr_kitchen",
      rotation_rad: -Math.PI / 2,
    }),
    makeFurniture("lf_kc2", "kitchen_counter", 12.35, 2.55, {
      room_id: "lr_kitchen",
      width_m: 0.9,
      depth_m: 0.6,
      rotation_rad: -Math.PI / 2,
    }),
    // Guest WC
    makeFurniture("lf_toilet", "toilet", 11.65, 6.65, { room_id: "lr_wc", rotation_rad: Math.PI }),
    makeFurniture("lf_bsink", "bathroom_sink", 12.3, 6.75, {
      room_id: "lr_wc",
      rotation_rad: Math.PI,
    }),
    makeFurniture("lf_bcab", "bathroom_cabinet", 12.5, 5.75, { room_id: "lr_wc", z: 1.3 }),
    // Terrace stands
    makeFurniture("lf_tstand1", "plant_stand", -1.6, 4.5, {}),
    makeFurniture("lf_tstand2", "plant_stand", 0.2, 6.9, {}),
  ];

  const placeables: Record<string, PlaceableItem> = Object.fromEntries(
    placeableList.map((p) => [p.id, p]),
  );

  // 45 flowers across rooms, shelves, tables, windowsills, and terrace
  const plantSpecs: Array<{
    name: string;
    species: string;
    x: number;
    y: number;
    z: number;
    d: number;
    room: string | null;
    zone?: string | null;
    interval: number;
    agoH: number;
  }> = [
    // Office (7)
    {
      name: "Pothos Shelf",
      species: "Epipremnum aureum",
      x: 0.55,
      y: 0.25,
      z: 1.3,
      d: 0.26,
      room: "lr_office",
      interval: 7,
      agoH: 48,
    },
    {
      name: "String of Pearls",
      species: "Curio rowleyanus",
      x: 1.05,
      y: 0.25,
      z: 1.3,
      d: 0.22,
      room: "lr_office",
      interval: 10,
      agoH: 20,
    },
    {
      name: "Spider Plant",
      species: "Chlorophytum comosum",
      x: 1.75,
      y: 0.25,
      z: 1.6,
      d: 0.28,
      room: "lr_office",
      interval: 6,
      agoH: 132,
    },
    {
      name: "Hoya Bella",
      species: "Hoya bella",
      x: 2.25,
      y: 0.25,
      z: 1.6,
      d: 0.24,
      room: "lr_office",
      interval: 8,
      agoH: 200,
    },
    {
      name: "Desk Succulent",
      species: "Echeveria elegans",
      x: 0.75,
      y: 2.8,
      z: 0.75,
      d: 0.16,
      room: "lr_office",
      interval: 14,
      agoH: 72,
    },
    {
      name: "Rubber Plant",
      species: "Ficus elastica",
      x: 2.3,
      y: 1.1,
      z: 0,
      d: 0.45,
      room: "lr_office",
      interval: 8,
      agoH: 96,
    },
    {
      name: "ZZ Plant",
      species: "Zamioculcas zamiifolia",
      x: 0.5,
      y: 1.8,
      z: 0,
      d: 0.42,
      room: "lr_office",
      interval: 14,
      agoH: 30,
    },
    // Living Room (14)
    {
      name: "Monstera Deliciosa",
      species: "Monstera deliciosa",
      x: 3.3,
      y: 4.4,
      z: 0.75,
      d: 0.65,
      room: "lr_living",
      interval: 7,
      agoH: 40,
    },
    {
      name: "Fiddle Leaf Fig",
      species: "Ficus lyrata",
      x: 6.2,
      y: 4.2,
      z: 0,
      d: 0.58,
      room: "lr_living",
      interval: 7,
      agoH: 155,
    },
    {
      name: "Bird of Paradise",
      species: "Strelitzia nicolai",
      x: 6.2,
      y: 6.3,
      z: 0,
      d: 0.62,
      room: "lr_living",
      interval: 7,
      agoH: 20,
    },
    {
      name: "Coffee Peperomia",
      species: "Peperomia obtusifolia",
      x: 4.4,
      y: 1.5,
      z: 0.45,
      d: 0.22,
      room: "lr_living",
      interval: 7,
      agoH: 60,
    },
    {
      name: "Sideboard Calathea",
      species: "Calathea orbifolia",
      x: 3.3,
      y: 7.2,
      z: 0.9,
      d: 0.32,
      room: "lr_living",
      interval: 5,
      agoH: 130,
    },
    {
      name: "Sideboard Maranta",
      species: "Maranta leuconeura",
      x: 3.9,
      y: 7.2,
      z: 0.9,
      d: 0.28,
      room: "lr_living",
      interval: 5,
      agoH: 50,
    },
    {
      name: "Sideboard Alocasia",
      species: "Alocasia amazonica",
      x: 4.6,
      y: 7.2,
      z: 0.9,
      d: 0.34,
      room: "lr_living",
      interval: 6,
      agoH: 10,
    },
    {
      name: "Sideboard Philodendron",
      species: "Philodendron birkin",
      x: 5.2,
      y: 7.2,
      z: 0.9,
      d: 0.28,
      room: "lr_living",
      interval: 7,
      agoH: 150,
    },
    {
      name: "Sideboard Pilea",
      species: "Pilea peperomioides",
      x: 5.8,
      y: 7.2,
      z: 0.9,
      d: 0.24,
      room: "lr_living",
      interval: 7,
      agoH: 24,
    },
    {
      name: "Sideboard Fittonia",
      species: "Fittonia albivenis",
      x: 6.3,
      y: 7.2,
      z: 0.9,
      d: 0.22,
      room: "lr_living",
      interval: 4,
      agoH: 105,
    },
    {
      name: "Window Cactus",
      species: "Mammillaria",
      x: 3.3,
      y: 0.4,
      z: 0.85,
      d: 0.18,
      room: "lr_living",
      zone: "lz_window_corner",
      interval: 21,
      agoH: 120,
    },
    {
      name: "Window Jade",
      species: "Crassula ovata",
      x: 3.8,
      y: 0.4,
      z: 0.85,
      d: 0.22,
      room: "lr_living",
      zone: "lz_window_corner",
      interval: 14,
      agoH: 100,
    },
    {
      name: "Window Aloe",
      species: "Aloe vera",
      x: 5.7,
      y: 0.4,
      z: 0.85,
      d: 0.26,
      room: "lr_living",
      zone: "lz_window_corner",
      interval: 14,
      agoH: 300,
    },
    {
      name: "Kentia Palm",
      species: "Howea forsteriana",
      x: 3.4,
      y: 5.6,
      z: 0,
      d: 0.55,
      room: "lr_living",
      interval: 8,
      agoH: 72,
    },
    // Dining (6)
    {
      name: "Table Orchid",
      species: "Phalaenopsis",
      x: 7.8,
      y: 1.7,
      z: 0.75,
      d: 0.25,
      room: "lr_dining",
      interval: 7,
      agoH: 12,
    },
    {
      name: "Table Succulent",
      species: "Haworthia",
      x: 8.4,
      y: 1.7,
      z: 0.75,
      d: 0.18,
      room: "lr_dining",
      interval: 14,
      agoH: 48,
    },
    {
      name: "Dining Sideboard 1",
      species: "Sansevieria",
      x: 7.6,
      y: 0.35,
      z: 0.9,
      d: 0.26,
      room: "lr_dining",
      interval: 14,
      agoH: 50,
    },
    {
      name: "Dining Sideboard 2",
      species: "Scindapsus pictus",
      x: 8.1,
      y: 0.35,
      z: 0.9,
      d: 0.28,
      room: "lr_dining",
      interval: 7,
      agoH: 158,
    },
    {
      name: "Dining Sideboard 3",
      species: "Syngonium podophyllum",
      x: 8.6,
      y: 0.35,
      z: 0.9,
      d: 0.26,
      room: "lr_dining",
      interval: 6,
      agoH: 20,
    },
    {
      name: "Money Tree",
      species: "Pachira aquatica",
      x: 7.2,
      y: 2.7,
      z: 0,
      d: 0.46,
      room: "lr_dining",
      interval: 7,
      agoH: 18,
    },
    // Kitchen (5)
    {
      name: "Basil",
      species: "Ocimum basilicum",
      x: 10.6,
      y: 0.4,
      z: 0.9,
      d: 0.22,
      room: "lr_kitchen",
      interval: 3,
      agoH: 80,
    },
    {
      name: "Rosemary",
      species: "Salvia rosmarinus",
      x: 11.0,
      y: 0.4,
      z: 0.9,
      d: 0.22,
      room: "lr_kitchen",
      interval: 5,
      agoH: 36,
    },
    {
      name: "Mint",
      species: "Mentha spicata",
      x: 11.4,
      y: 0.4,
      z: 0.9,
      d: 0.24,
      room: "lr_kitchen",
      interval: 3,
      agoH: 60,
    },
    {
      name: "Parsley",
      species: "Petroselinum crispum",
      x: 12.35,
      y: 2.35,
      z: 0.9,
      d: 0.22,
      room: "lr_kitchen",
      interval: 4,
      agoH: 24,
    },
    {
      name: "Thyme",
      species: "Thymus vulgaris",
      x: 12.35,
      y: 2.8,
      z: 0.9,
      d: 0.2,
      room: "lr_kitchen",
      interval: 5,
      agoH: 10,
    },
    // Hallway & WC (4)
    {
      name: "Hallway Snake",
      species: "Dracaena trifasciata",
      x: 7.4,
      y: 4.9,
      z: 0,
      d: 0.36,
      room: "lr_hall",
      interval: 14,
      agoH: 80,
    },
    {
      name: "Hallway Peace Lily",
      species: "Spathiphyllum",
      x: 9.0,
      y: 4.9,
      z: 0,
      d: 0.38,
      room: "lr_hall",
      interval: 6,
      agoH: 135,
    },
    {
      name: "WC Boston Fern",
      species: "Nephrolepis exaltata",
      x: 12.5,
      y: 5.75,
      z: 1.3,
      d: 0.26,
      room: "lr_wc",
      interval: 4,
      agoH: 12,
    },
    {
      name: "WC Maidenhair",
      species: "Adiantum",
      x: 12.1,
      y: 6.7,
      z: 0.85,
      d: 0.2,
      room: "lr_wc",
      interval: 3,
      agoH: 75,
    },
    // Terrace (9)
    {
      name: "Olive Tree",
      species: "Olea europaea",
      x: -1.6,
      y: 4.5,
      z: 0.75,
      d: 0.55,
      room: null,
      zone: "lz_terrace",
      interval: 7,
      agoH: 30,
    },
    {
      name: "Lavender 1",
      species: "Lavandula",
      x: -1.6,
      y: 5.4,
      z: 0,
      d: 0.38,
      room: null,
      zone: "lz_terrace",
      interval: 5,
      agoH: 20,
    },
    {
      name: "Lavender 2",
      species: "Lavandula",
      x: -1.6,
      y: 6.1,
      z: 0,
      d: 0.38,
      room: null,
      zone: "lz_terrace",
      interval: 5,
      agoH: 110,
    },
    {
      name: "Hydrangea",
      species: "Hydrangea macrophylla",
      x: -0.7,
      y: 6.9,
      z: 0,
      d: 0.52,
      room: null,
      zone: "lz_terrace",
      interval: 3,
      agoH: 80,
    },
    {
      name: "Lemon Tree",
      species: "Citrus limon",
      x: 0.2,
      y: 6.9,
      z: 0.75,
      d: 0.48,
      room: null,
      zone: "lz_terrace",
      interval: 5,
      agoH: 48,
    },
    {
      name: "Cherry Tomato",
      species: "Solanum lycopersicum",
      x: 1.1,
      y: 6.9,
      z: 0,
      d: 0.44,
      room: null,
      zone: "lz_terrace",
      interval: 2,
      agoH: 52,
    },
    {
      name: "Japanese Maple",
      species: "Acer palmatum",
      x: 1.9,
      y: 6.7,
      z: 0,
      d: 0.62,
      room: null,
      zone: "lz_terrace",
      interval: 4,
      agoH: 24,
    },
    {
      name: "Geranium 1",
      species: "Pelargonium",
      x: -0.7,
      y: 4.3,
      z: 0,
      d: 0.32,
      room: null,
      zone: "lz_terrace",
      interval: 4,
      agoH: 18,
    },
    {
      name: "Geranium 2",
      species: "Pelargonium",
      x: 0.3,
      y: 4.3,
      z: 0,
      d: 0.32,
      room: null,
      zone: "lz_terrace",
      interval: 4,
      agoH: 92,
    },
  ];

  const flowers: Record<string, Flower> = {};
  plantSpecs.forEach((spec, idx) => {
    const id = `lfl_${idx + 1}`;
    flowers[id] = {
      id,
      data_version: FLOWER_DATA_VERSION,
      floor_id: "floor_large",
      room_id: spec.room,
      zone_id: spec.zone ?? null,
      name: spec.name,
      species: spec.species,
      x: spec.x,
      y: spec.y,
      z: spec.z,
      diameter_m: spec.d,
      watering_interval_days: spec.interval,
      due_soon_hours: DEFAULT_DUE_SOON_HOURS,
      moisture_entity_id: null,
      moisture_low_threshold: null,
      watering_history: [
        {
          id: `levt_${idx + 1}`,
          timestamp: hoursAgo(spec.agoH, now),
        },
      ],
      photos: [],
      care_info: null,
      created_at: hoursAgo(400, now),
      updated_at: nowIso,
    };
  });

  return { floor, flowers, placeables };
}
