import { describe, expect, it } from "vitest";
import type { Floor, Flower, PlaceableItem, RoomClimateReadings } from "../api/types";
import {
  buildCreateFlowerAtSpotInput,
  buildMoveFlowerToSpotInput,
  computeAllFlowerFitScores,
  computeFlowerCurrentFit,
  filterPinsExcludingCurrentSpot,
  filterSpotFinderOptions,
  formatBestMatchSummary,
  formatSpotLocationLabel,
  formatSpotPinBadgeLabel,
  getSpotScoreTier,
  pickDefaultSpotFinderTarget,
  resolveSpotFinderTarget,
  selectCrossFloorBestMatch,
} from "../components/three/spotFinderHelpers";
import { PLANT_SPECIES_PRESETS } from "../geometry/plantNeeds";
import type { FloorSpotMap, RankedSpotPin } from "../geometry/spotSampler";
import { createTranslator } from "../i18n";

function makeFloors(): Floor[] {
  return [
    {
      id: "floor_1",
      name: "Ground Floor",
      order: 0,
      wall_height_m: 2.5,
      wall_thickness_m: 0.15,
      north_angle_deg: 0,
      vertices: {},
      walls: {},
      rooms: {
        r1: { id: "r1", name: "Living Room", vertex_ids: [], wall_ids: [] },
      },
      zones: {
        z1: { id: "z1", name: "Window Nook", points: [] },
      },
    },
    {
      id: "floor_2",
      name: "Upstairs",
      order: 1,
      wall_height_m: 2.5,
      wall_thickness_m: 0.15,
      north_angle_deg: 0,
      vertices: {},
      walls: {},
      rooms: {
        r2: { id: "r2", name: "Bedroom", vertex_ids: [], wall_ids: [] },
      },
      zones: {},
    },
  ];
}

function makeFlower(overrides: Partial<Flower> & { id: string; name: string }): Flower {
  return {
    data_version: 1,
    floor_id: "floor_1",
    room_id: "r1",
    zone_id: null,
    species: "Monstera deliciosa",
    x: 1,
    y: 1,
    z: 0,
    diameter_m: 0.35,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("spotFinderHelpers", () => {
  it("picks smart default target: current floor plant -> any plant -> first species preset", () => {
    const fl1 = makeFlower({ id: "fl_1", name: "Monstera", floor_id: "floor_1" });
    const fl2 = makeFlower({ id: "fl_2", name: "Fern", floor_id: "floor_2" });

    expect(pickDefaultSpotFinderTarget([fl1], [fl2, fl1])).toEqual({
      kind: "flower",
      flowerId: "fl_1",
    });
    expect(pickDefaultSpotFinderTarget([], [fl2])).toEqual({
      kind: "flower",
      flowerId: "fl_2",
    });
    expect(pickDefaultSpotFinderTarget([], [])).toEqual({
      kind: "species",
      presetId: PLANT_SPECIES_PRESETS[0]!.id,
    });
  });

  it("resolves plant targets with highlightFlowerId only on the active floor, and localizes species presets", () => {
    const floors = makeFloors();
    const fl1 = makeFlower({ id: "fl_1", name: "Living Monstera", floor_id: "floor_1" });
    const fl2 = makeFlower({
      id: "fl_2",
      name: "Upstairs Fern",
      species: "Boston Fern",
      floor_id: "floor_2",
      room_id: "r2",
    });

    const onFloor = resolveSpotFinderTarget(
      { kind: "flower", flowerId: "fl_1" },
      [fl1, fl2],
      floors,
      "floor_1",
      "en",
    );
    expect(onFloor?.label).toBe("Living Monstera");
    expect(onFloor?.highlightFlowerId).toBe("fl_1");
    expect(onFloor?.needs?.light_level).toBe("bright_indirect");

    const otherFloor = resolveSpotFinderTarget(
      { kind: "flower", flowerId: "fl_2" },
      [fl1, fl2],
      floors,
      "floor_1",
      "en",
    );
    expect(otherFloor?.highlightFlowerId).toBeNull();
    expect(otherFloor?.needs?.light_level).toBe("medium_indirect");

    const presetDe = resolveSpotFinderTarget(
      { kind: "species", presetId: "monstera_deliciosa" },
      [fl1, fl2],
      floors,
      "floor_1",
      "de",
    );
    expect(presetDe?.label).toBe("Fensterblatt");
    expect(presetDe?.subtitle).toBe("Monstera deliciosa");
    expect(presetDe?.highlightFlowerId).toBeNull();
    expect(presetDe?.needs?.humidity_min_pct).toBe(50);
  });

  it("filters and groups plants (current floor first) and localized species presets", () => {
    const floors = makeFloors();
    const fl1 = makeFlower({ id: "fl_1", name: "Zeta Plant", floor_id: "floor_1" });
    const fl2 = makeFlower({ id: "fl_2", name: "Alpha Plant", floor_id: "floor_2", room_id: "r2" });

    const all = filterSpotFinderOptions("", [fl2, fl1], floors, "floor_1", "en");
    expect(all.plants.map((p) => p.flower.id)).toEqual(["fl_1", "fl_2"]);
    expect(all.presets.length).toBe(PLANT_SPECIES_PRESETS.length);

    const searchDe = filterSpotFinderOptions("korbmarante", [fl2, fl1], floors, "floor_1", "de");
    expect(searchDe.plants.length).toBe(0);
    expect(searchDe.presets.some((p) => p.id === "calathea")).toBe(true);
  });

  it("formats best-match location (room, zone, furniture) and light/climate metrics", () => {
    const t = createTranslator("en");
    const floor = makeFloors()[0]!;
    const placeables: PlaceableItem[] = [
      {
        id: "furn_1",
        kind: "furniture",
        floor_id: "floor_1",
        room_id: "r1",
        catalog_id: "sideboard",
        label: "Oak Sideboard",
        x: 2,
        y: 2,
        z: 0,
        rotation_rad: 0,
        width_m: 1.4,
        depth_m: 0.45,
        height_m: 0.8,
        can_place_flowers: true,
        can_wall_mount: false,
        metadata: {},
      },
    ];
    const roomClimate: Record<string, RoomClimateReadings> = {
      r1: {
        temperature: null,
        humidity: {
          entity_id: "sensor.living_rh",
          value: 52.4,
          unit: "%",
          available: true,
        },
      },
    };

    const pin: RankedSpotPin = {
      rank: 1,
      score: 95,
      sample: {
        id: "s1",
        x: 2,
        y: 2,
        z: 0.8,
        surface: "furniture",
        room_id: "r1",
        zone_id: "z1",
        placeable_id: "furn_1",
        sunlight: {
          spring_min: 20,
          summer_min: 30,
          autumn_min: 20,
          winter_min: 10,
          spring_indirect_min: 180,
          summer_indirect_min: 200,
          autumn_indirect_min: 160,
          winter_indirect_min: 132,
          light_level: "bright_indirect" as const,
          computed_at: "2026-01-01T00:00:00Z",
        },
        suitability: {
          score: 95,
          band: "great",
          factors: {
            light: {
              score: 96,
              weight: 0.65,
              avg_direct_min: 20,
              avg_indirect_min: 168,
              avg_total_min: 188,
              summer_direct_min: 30,
              observed_level: "bright_indirect",
            },
            temperature: null,
            humidity: {
              score: 93,
              weight: 0.35,
              observed_pct: 52.4,
              target_min_pct: 50,
              target_max_pct: 80,
            },
          },
          warnings: [],
          has_issue: false,
        },
      },
    };

    const spotMap: FloorSpotMap = {
      floor_id: "floor_1",
      cache_key: "k1",
      grid_spacing_m: 0.5,
      samples: [pin.sample],
      best_spots: [pin],
    };

    expect(formatSpotLocationLabel(pin, floor, placeables, t)).toBe(
      "Living Room · Window Nook · Oak Sideboard",
    );

    const summary = formatBestMatchSummary(spotMap, floor, placeables, roomClimate, {}, t);
    expect(summary).toEqual({
      location: "Living Room · Window Nook · Oak Sideboard",
      metrics: "2.8 h indirect light, 52% RH",
      score: 95,
    });
  });

  it("computes current flower fit from persisted sunlight_estimate or nearest spotMap sample", () => {
    const flWithEstimate = makeFlower({
      id: "fl_est",
      name: "Monstera",
      species: "Monstera deliciosa",
      sunlight_estimate: {
        spring_min: 30,
        summer_min: 45,
        autumn_min: 30,
        winter_min: 15,
        spring_indirect_min: 240,
        summer_indirect_min: 270,
        autumn_indirect_min: 210,
        winter_indirect_min: 180,
        light_level: "bright_indirect",
        computed_at: "2026-01-01T00:00:00Z",
      },
    });
    const needs = {
      light_level: "bright_indirect" as const,
      humidity_min_pct: 50,
      humidity_max_pct: 80,
      source: "species_preset" as const,
    };
    const roomClimate: Record<string, RoomClimateReadings> = {
      r1: {
        temperature: null,
        humidity: { entity_id: "sensor.rh", value: 60, unit: "%", available: true },
      },
    };

    const fitFromEstimate = computeFlowerCurrentFit(flWithEstimate, needs, null, roomClimate, {});
    expect(fitFromEstimate).not.toBeNull();
    expect(fitFromEstimate!.score).toBeGreaterThanOrEqual(80);
    expect(fitFromEstimate!.band).toBe("great");

    // Fallback to nearest spotMap sample when sunlight_estimate is absent
    const flNoEstimate = makeFlower({
      id: "fl_nearest",
      name: "Monstera 2",
      x: 2.1,
      y: 2.0,
      z: 0,
      sunlight_estimate: null,
    });
    const spotMap: FloorSpotMap = {
      floor_id: "floor_1",
      cache_key: "k1",
      grid_spacing_m: 0.5,
      samples: [
        {
          id: "s_near",
          x: 2.0,
          y: 2.0,
          z: 0,
          surface: "floor",
          room_id: "r1",
          zone_id: null,
          placeable_id: null,
          sunlight: flWithEstimate.sunlight_estimate!,
          suitability: { score: 92, band: "great", factors: null, warnings: [], has_issue: false },
        },
      ],
      best_spots: [],
    };
    const fitFromFallback = computeFlowerCurrentFit(flNoEstimate, needs, spotMap, roomClimate, {});
    expect(fitFromFallback).not.toBeNull();
    expect(fitFromFallback!.score).toBeGreaterThanOrEqual(80);
  });

  it("formats ranked callout pin labels and builds move/create flower payloads", () => {
    const tEn = createTranslator("en");
    const tDe = createTranslator("de");
    const pin1: RankedSpotPin = {
      rank: 1,
      score: 95,
      sample: {
        id: "p1",
        x: 3.1,
        y: 1.5,
        z: 0.75,
        surface: "furniture",
        room_id: "r1",
        zone_id: null,
        placeable_id: "furn_1",
        sunlight: {
          spring_min: 40,
          summer_min: 50,
          autumn_min: 30,
          winter_min: 20,
          spring_indirect_min: 200,
          summer_indirect_min: 220,
          autumn_indirect_min: 180,
          winter_indirect_min: 140,
          light_level: "bright_indirect" as const,
          computed_at: "2026-01-01T00:00:00Z",
        },
        suitability: { score: 95, band: "great", factors: null, warnings: [], has_issue: false },
      },
    };
    const pin2: RankedSpotPin = {
      ...pin1,
      rank: 2,
      score: 76,
      sample: {
        ...pin1.sample,
        id: "p2",
        suitability: { score: 76, band: "good", factors: null, warnings: [], has_issue: false },
      },
    };

    expect(formatSpotPinBadgeLabel(pin1, tEn)).toBe("Best Spot · 95%");
    expect(formatSpotPinBadgeLabel(pin2, tEn)).toBe("Good · 76%");
    expect(formatSpotPinBadgeLabel(pin1, tDe)).toBe("Bester Platz · 95%");

    const existing = makeFlower({
      id: "fl_move",
      name: "My Monstera",
      floor_id: "floor_2",
      watering_interval_days: 9,
      adaptive_watering_enabled: true,
      auto_water_detection_enabled: true,
      moisture_entity_id: "sensor.soil_1",
      moisture_low_threshold: 25,
      nfc_tag_id: "tag_123",
    });
    const movePayload = buildMoveFlowerToSpotInput(existing, pin1, "floor_1");
    expect(movePayload.flower_id).toBe("fl_move");
    expect(movePayload.floor_id).toBe("floor_1");
    expect(movePayload.x).toBe(3.1);
    expect(movePayload.y).toBe(1.5);
    expect(movePayload.z).toBe(0.75);
    expect(movePayload.watering_interval_days).toBe(9);
    expect(movePayload.adaptive_watering_enabled).toBe(true);
    expect(movePayload.moisture_entity_id).toBe("sensor.soil_1");
    expect(movePayload.nfc_tag_id).toBe("tag_123");
    expect(movePayload.sunlight_estimate).toEqual(pin1.sample.sunlight);

    const preset = PLANT_SPECIES_PRESETS.find((p) => p.id === "calathea")!;
    const createPayload = buildCreateFlowerAtSpotInput(preset, pin1, "floor_1", "de");
    expect(createPayload.flower_id).toBeUndefined();
    expect(createPayload.floor_id).toBe("floor_1");
    expect(createPayload.name).toBe("Korbmarante");
    expect(createPayload.species).toBe(preset.botanical_name);
    expect(createPayload.x).toBe(3.1);
    expect(createPayload.y).toBe(1.5);
    expect(createPayload.z).toBe(0.75);
    expect(createPayload.care_info?.light_level).toBe(preset.light_level);
    expect(createPayload.care_info?.humidity_min_pct).toBe(preset.humidity_min_pct);
  });

  it("classifies score tiers, sorts plants ascending by score (current floor first), and deduplicates current spot pins", () => {
    expect(getSpotScoreTier(100)).toBe("high");
    expect(getSpotScoreTier(90)).toBe("high");
    expect(getSpotScoreTier(89)).toBe("mid");
    expect(getSpotScoreTier(70)).toBe("mid");
    expect(getSpotScoreTier(69)).toBe("low");
    expect(getSpotScoreTier(0)).toBe("low");

    const floors = makeFloors();
    const flHigh = makeFlower({ id: "fl_high", name: "Happy Plant", floor_id: "floor_1" });
    const flLow = makeFlower({ id: "fl_low", name: "Struggling Plant", floor_id: "floor_1" });
    const flNull = makeFlower({ id: "fl_null", name: "Unknown Plant", floor_id: "floor_1" });
    const flOtherLow = makeFlower({
      id: "fl_other_low",
      name: "Upstairs Sad",
      floor_id: "floor_2",
    });
    const flOtherHigh = makeFlower({
      id: "fl_other_high",
      name: "Upstairs Happy",
      floor_id: "floor_2",
    });

    const scores = new Map<string, number | null>([
      ["fl_high", 96],
      ["fl_low", 52],
      ["fl_null", null],
      ["fl_other_low", 40],
      ["fl_other_high", 92],
    ]);

    const sorted = filterSpotFinderOptions(
      "",
      [flOtherHigh, flHigh, flNull, flOtherLow, flLow],
      floors,
      "floor_1",
      "en",
      scores,
    );
    expect(sorted.plants.map((p) => p.flower.id)).toEqual([
      "fl_low",
      "fl_high",
      "fl_null",
      "fl_other_low",
      "fl_other_high",
    ]);

    const basePin: RankedSpotPin = {
      rank: 1,
      score: 98,
      sample: {
        id: "pin_same",
        x: 2.0,
        y: 2.0,
        z: 0,
        surface: "floor",
        room_id: "r1",
        zone_id: null,
        placeable_id: null,
        sunlight: {
          spring_min: 30,
          summer_min: 30,
          autumn_min: 30,
          winter_min: 30,
          computed_at: "2026-01-01T00:00:00Z",
        },
        suitability: { score: 98, band: "great", factors: null, warnings: [], has_issue: false },
      },
    };
    const farPin: RankedSpotPin = {
      ...basePin,
      rank: 2,
      sample: { ...basePin.sample, id: "pin_far", x: 4.5, y: 2.0 },
    };

    const selected = makeFlower({ id: "fl_sel", name: "Sel", floor_id: "floor_1", x: 2.2, y: 2.1 });
    const filteredPins = filterPinsExcludingCurrentSpot([basePin, farPin], selected, "floor_1");
    expect(filteredPins.map((p) => p.sample.id)).toEqual(["pin_far"]);
  });

  it("computes fit scores for off-floor plants without persisted sunlight_estimate", () => {
    const floor2: Floor = {
      id: "floor_2",
      name: "Upstairs",
      order: 1,
      wall_height_m: 2.5,
      wall_thickness_m: 0.15,
      north_angle_deg: 0,
      vertices: {
        v1: { id: "v1", x: 0, y: 0 },
        v2: { id: "v2", x: 4, y: 0 },
        v3: { id: "v3", x: 4, y: 4 },
        v4: { id: "v4", x: 0, y: 4 },
      },
      walls: {
        w1: {
          id: "w1",
          start_vertex_id: "v1",
          end_vertex_id: "v2",
          openings: [{ id: "op1", kind: "window", offset_m: 1.0, width_m: 1.8 }],
        },
        w2: { id: "w2", start_vertex_id: "v2", end_vertex_id: "v3", openings: [] },
        w3: { id: "w3", start_vertex_id: "v3", end_vertex_id: "v4", openings: [] },
        w4: { id: "w4", start_vertex_id: "v4", end_vertex_id: "v1", openings: [] },
      },
      rooms: {
        r2: {
          id: "r2",
          name: "Upstairs Room",
          vertex_ids: ["v1", "v2", "v3", "v4"],
          wall_ids: ["w1", "w2", "w3", "w4"],
        },
      },
      zones: {},
    };
    const offFloorPlant = makeFlower({
      id: "fl_off",
      name: "Upstairs Monstera",
      species: "Monstera deliciosa",
      floor_id: "floor_2",
      room_id: "r2",
      x: 2.0,
      y: 1.2,
      z: 0,
      sunlight_estimate: null,
    });

    const scores = computeAllFlowerFitScores(
      [offFloorPlant],
      null,
      {},
      {},
      {
        allFloors: [floor2],
        allPlaceables: [],
        location: { latitude: 52.52, longitude: 13.405, time_zone: "UTC", configured: true },
      },
    );

    const score = scores.get("fl_off");
    expect(score).not.toBeNull();
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("selectCrossFloorBestMatch prefers current floor on ties, prefixes higher off-floor wins, and handles empty current floor", () => {
    const t = createTranslator("en");
    const [floor1, floor2] = makeFloors();

    const makeSpotMap = (
      floorId: string,
      roomId: string,
      zoneId: string | null,
      score: number,
    ): FloorSpotMap => {
      const sample = {
        id: `s_${floorId}_${score}`,
        x: 1,
        y: 1,
        z: 0,
        surface: "floor" as const,
        placeable_id: null,
        room_id: roomId,
        zone_id: zoneId,
        sunlight: {
          spring_min: 90,
          summer_min: 120,
          autumn_min: 90,
          winter_min: 60,
          spring_indirect_min: 200,
          summer_indirect_min: 240,
          autumn_indirect_min: 180,
          winter_indirect_min: 150,
          light_level: "bright_indirect" as const,
          computed_at: "2026-01-01T00:00:00Z",
        },
        suitability: {
          score,
          band: score >= 80 ? ("great" as const) : ("good" as const),
          factors: {
            light: {
              score,
              weight: 1,
              avg_direct_min: 90,
              avg_indirect_min: 200,
              avg_total_min: 290,
              summer_direct_min: 120,
              observed_level: "bright_indirect" as const,
            },
            temperature: null,
            humidity: null,
          },
          warnings: [],
          has_issue: false,
        },
      };
      return {
        floor_id: floorId,
        cache_key: `k_${floorId}`,
        grid_spacing_m: 0.5,
        samples: [sample],
        best_spots: [{ sample, score, rank: 1 }],
      };
    };

    // Tie: current floor wins (no floor prefix, isOtherFloor = false)
    const tieWinner = selectCrossFloorBestMatch(
      floor1!,
      makeSpotMap("floor_1", "r1", "z1", 88),
      [],
      [{ floor: floor2!, spotMap: makeSpotMap("floor_2", "r2", null, 88), placeables: [] }],
      {},
      {},
      t,
    );
    expect(tieWinner?.floorId).toBe("floor_1");
    expect(tieWinner?.isOtherFloor).toBe(false);
    expect(tieWinner?.location).toBe("Living Room · Window Nook");

    // Strictly higher off-floor wins and prefixes floor name
    const offFloorWinner = selectCrossFloorBestMatch(
      floor1!,
      makeSpotMap("floor_1", "r1", "z1", 80),
      [],
      [{ floor: floor2!, spotMap: makeSpotMap("floor_2", "r2", null, 93), placeables: [] }],
      {},
      {},
      t,
    );
    expect(offFloorWinner?.floorId).toBe("floor_2");
    expect(offFloorWinner?.isOtherFloor).toBe(true);
    expect(offFloorWinner?.score).toBe(93);
    expect(offFloorWinner?.location).toBe("Upstairs · Bedroom");

    // Empty current floor falls back to off-floor winner
    const emptyCurrentWinner = selectCrossFloorBestMatch(
      floor1!,
      null,
      [],
      [{ floor: floor2!, spotMap: makeSpotMap("floor_2", "r2", null, 75), placeables: [] }],
      {},
      {},
      t,
    );
    expect(emptyCurrentWinner?.floorId).toBe("floor_2");
    expect(emptyCurrentWinner?.isOtherFloor).toBe(true);
    expect(emptyCurrentWinner?.location).toBe("Upstairs · Bedroom");

    // All empty returns null
    expect(selectCrossFloorBestMatch(floor1!, null, [], [], {}, {}, t)).toBeNull();
  });
});
