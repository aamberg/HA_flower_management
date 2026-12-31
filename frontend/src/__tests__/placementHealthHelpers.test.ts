import { describe, expect, it } from "vitest";
import type { Floor, Flower, HomeLocation, RoomClimateReadings } from "../api/types";
import {
  CARE_PLACEMENT_HEALTH_COLLAPSED_LIMIT,
  buildCarePlacementHealthSummary,
  evaluateFlowerPlacementHealthWithFallback,
  formatPlacementIssueSummary,
  formatPlacementWarning,
  formatSpotMatchBadgeLabel,
} from "../components/plant/placementHealthHelpers";
import { createTranslator } from "../i18n";

const tEn = createTranslator("en");
const tDe = createTranslator("de");

const MOCK_LOCATION: HomeLocation = {
  latitude: 52.52,
  longitude: 13.405,
  time_zone: "Europe/Berlin",
  configured: true,
};

function makeFloor(id: string, name: string): Floor {
  return {
    id,
    name,
    order: 0,
    wall_height_m: 2.5,
    wall_thickness_m: 0.15,
    north_angle_deg: 0,
    vertices: {
      v1: { id: "v1", x: 0, y: 0 },
      v2: { id: "v2", x: 5, y: 0 },
      v3: { id: "v3", x: 5, y: 4 },
      v4: { id: "v4", x: 0, y: 4 },
    },
    walls: {
      w1: {
        id: "w1",
        start_vertex_id: "v1",
        end_vertex_id: "v2",
        openings: [{ id: "op1", kind: "window", offset_m: 2.5, width_m: 1.6 }],
      },
      w2: { id: "w2", start_vertex_id: "v2", end_vertex_id: "v3" },
      w3: { id: "w3", start_vertex_id: "v3", end_vertex_id: "v4" },
      w4: { id: "w4", start_vertex_id: "v4", end_vertex_id: "v1" },
    },
    rooms: {
      room_living: {
        id: "room_living",
        name: "Living Room",
        vertex_ids: ["v1", "v2", "v3", "v4"],
        wall_ids: ["w1", "w2", "w3", "w4"],
      },
    },
    zones: {
      zone_nook: {
        id: "zone_nook",
        name: "Window Nook",
        points: [
          { x: 0.5, y: 0.5 },
          { x: 2.5, y: 0.5 },
          { x: 2.5, y: 2.0 },
          { x: 0.5, y: 2.0 },
        ],
      },
    },
  };
}

function makeFlower(overrides: Partial<Flower> & { id: string; name: string }): Flower {
  return {
    data_version: 1,
    floor_id: "floor_1",
    room_id: "room_living",
    zone_id: null,
    species: "Monstera deliciosa",
    x: 2.5,
    y: 2.0,
    z: 0,
    diameter_m: 0.4,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    photos: [],
    care_info: null,
    sunlight_estimate: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("placementHealthHelpers", () => {
  it("evaluates using persisted sunlight_estimate when available", () => {
    const flower = makeFlower({
      id: "f_ok",
      name: "Monstera",
      sunlight_estimate: {
        spring_min: 90,
        summer_min: 120,
        autumn_min: 80,
        winter_min: 40,
        spring_indirect_min: 240,
        summer_indirect_min: 280,
        autumn_indirect_min: 200,
        winter_indirect_min: 140,
        light_level: "bright_indirect",
        computed_at: "2026-06-01T00:00:00Z",
      },
    });
    const roomClimate: Record<string, RoomClimateReadings> = {
      room_living: {
        temperature: { entity_id: "sensor.t", value: 22, unit: "°C", available: true },
        humidity: { entity_id: "sensor.h", value: 60, unit: "%", available: true },
      },
    };

    const result = evaluateFlowerPlacementHealthWithFallback(flower, { roomClimate });
    expect(result.suitability.score).toBeGreaterThanOrEqual(80);
    expect(result.suitability.band).toBe("great");
    expect(result.suitability.has_issue).toBe(false);

    // Direct climate prop (used by FlowerDetailsDrawer) matches roomClimate evaluation
    const directClimateResult = evaluateFlowerPlacementHealthWithFallback(flower, {
      climate: roomClimate.room_living,
    });
    expect(directClimateResult.suitability.score).toBe(result.suitability.score);
    expect(directClimateResult.suitability.band).toBe("great");
  });

  it("falls back to in-memory single-point raycast when sunlight_estimate is missing and location is configured", () => {
    const floor = makeFloor("floor_1", "Ground Floor");
    const flower = makeFlower({
      id: "f_no_sun",
      name: "Kitchen Basil",
      species: "Ocimum basilicum",
      x: 4.4,
      y: 3.4,
      sunlight_estimate: null,
    });

    const withLocation = evaluateFlowerPlacementHealthWithFallback(flower, {
      floors: [floor],
      location: MOCK_LOCATION,
    });
    expect(withLocation.suitability.score).not.toBeNull();
    expect(withLocation.suitability.band).not.toBe("unknown");

    const withoutLocation = evaluateFlowerPlacementHealthWithFallback(flower, {
      floors: [floor],
      location: { ...MOCK_LOCATION, configured: false },
    });
    expect(withoutLocation.suitability.score).toBeNull();
    expect(withoutLocation.suitability.band).toBe("unknown");
  });

  it("builds Care summary ordered by urgency, scoped by floor, with zone+room labels", () => {
    const floor1 = makeFloor("floor_1", "Ground Floor");
    const floor2 = makeFloor("floor_2", "Upstairs");

    const healthy = makeFlower({
      id: "f_healthy",
      name: "Healthy Monstera",
      sunlight_estimate: {
        spring_min: 90,
        summer_min: 120,
        autumn_min: 80,
        winter_min: 40,
        spring_indirect_min: 240,
        summer_indirect_min: 280,
        autumn_indirect_min: 200,
        winter_indirect_min: 140,
        light_level: "bright_indirect",
        computed_at: "2026-06-01T00:00:00Z",
      },
    });

    const warnDark = makeFlower({
      id: "f_warn",
      name: "Dim Fern",
      species: "Nephrolepis exaltata",
      zone_id: "zone_nook",
      sunlight_estimate: {
        spring_min: 0,
        summer_min: 0,
        autumn_min: 0,
        winter_min: 0,
        spring_indirect_min: 45,
        summer_indirect_min: 55,
        autumn_indirect_min: 40,
        winter_indirect_min: 20,
        light_level: "low_light",
        computed_at: "2026-06-01T00:00:00Z",
      },
    });

    const criticalScorch = makeFlower({
      id: "f_crit",
      floor_id: "floor_2",
      name: "Scorched Calathea",
      species: "Calathea orbifolia",
      sunlight_estimate: {
        spring_min: 260,
        summer_min: 390,
        autumn_min: 220,
        winter_min: 90,
        spring_indirect_min: 120,
        summer_indirect_min: 120,
        autumn_indirect_min: 100,
        winter_indirect_min: 60,
        light_level: "full_sun",
        computed_at: "2026-06-01T00:00:00Z",
      },
    });

    const allFloorsSummary = buildCarePlacementHealthSummary({
      flowers: [healthy, warnDark, criticalScorch],
      floors: [floor1, floor2],
      selectedFloorId: null,
      unassignedLabel: "Unassigned",
    });

    expect(allFloorsSummary.totalCount).toBe(3);
    expect(allFloorsSummary.evaluatedCount).toBe(3);
    expect(allFloorsSummary.issues).toHaveLength(2);
    // Critical issue first
    expect(allFloorsSummary.issues[0]!.flower.id).toBe("f_crit");
    expect(allFloorsSummary.issues[0]!.floorName).toBe("Upstairs");
    expect(allFloorsSummary.issues[1]!.flower.id).toBe("f_warn");
    expect(allFloorsSummary.issues[1]!.locationLabel).toBe("Window Nook · Living Room");
    expect(allFloorsSummary.issues[1]!.floorName).toBe("Ground Floor");

    // Scoped to floor_1 excludes floor_2 and omits floorName
    const floor1Summary = buildCarePlacementHealthSummary({
      flowers: [healthy, warnDark, criticalScorch],
      floors: [floor1, floor2],
      selectedFloorId: "floor_1",
      unassignedLabel: "Unassigned",
    });
    expect(floor1Summary.totalCount).toBe(2);
    expect(floor1Summary.issues).toHaveLength(1);
    expect(floor1Summary.issues[0]!.flower.id).toBe("f_warn");
    expect(floor1Summary.issues[0]!.floorName).toBeNull();
  });

  it("formats placement warnings and Spot Match badges in EN and DE", () => {
    expect(CARE_PLACEMENT_HEALTH_COLLAPSED_LIMIT).toBe(3);

    expect(
      formatPlacementWarning(
        { code: "too_dry", severity: "warning", observed: 34, target: 50 },
        tEn,
      ),
    ).toBe("Too dry (34% RH)");
    expect(
      formatPlacementWarning(
        { code: "harsh_direct_sun", severity: "critical", observed: 252, target: 150 },
        tEn,
      ),
    ).toBe("Harsh sun (4.2h summer)");
    expect(
      formatPlacementWarning(
        { code: "too_cold", severity: "warning", observed: 14.6, target: 18 },
        tDe,
      ),
    ).toBe("Zu kalt (14.6 °C)");

    const summary = formatPlacementIssueSummary(
      {
        score: 41,
        band: "poor",
        factors: null,
        warnings: [
          { code: "too_dry", severity: "critical", observed: 32, target: 55 },
          { code: "harsh_direct_sun", severity: "warning", observed: 240, target: 150 },
          { code: "too_warm", severity: "warning", observed: 31, target: 28 },
        ],
        has_issue: true,
      },
      tEn,
    );
    // Capped to top 2 warnings by default
    expect(summary).toBe("Too dry (32% RH) · Harsh sun (4.0h summer)");

    expect(
      formatSpotMatchBadgeLabel(
        { score: 92, band: "great", factors: null, warnings: [], has_issue: false },
        tEn,
      ),
    ).toBe("Great Spot · 92%");
    expect(
      formatSpotMatchBadgeLabel(
        { score: 54, band: "fair", factors: null, warnings: [], has_issue: true },
        tDe,
      ),
    ).toBe("Mäßiger Standort · 54 %");
    expect(
      formatSpotMatchBadgeLabel(
        { score: null, band: "unknown", factors: null, warnings: [], has_issue: false },
        tEn,
      ),
    ).toBeNull();
  });
});
