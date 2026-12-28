import { describe, expect, it } from "vitest";
import type {
  Flower,
  PlantSunlightEstimate,
  RoomClimateReadings,
  ZoneClimateReadings,
} from "../api/types";
import type { PlantEnvironmentNeeds } from "../geometry/plantNeeds";
import {
  evaluateAllPlacementHealth,
  evaluateFlowerPlacementHealth,
  scoreSpotSuitability,
} from "../geometry/spotSuitability";

function makeSunlight(overrides: Partial<PlantSunlightEstimate> = {}): PlantSunlightEstimate {
  return {
    spring_min: 60,
    summer_min: 90,
    autumn_min: 60,
    winter_min: 30,
    spring_indirect_min: 240,
    summer_indirect_min: 280,
    autumn_indirect_min: 220,
    winter_indirect_min: 180,
    computed_at: "2026-06-01T12:00:00Z",
    ...overrides,
  };
}

function makeNeeds(overrides: Partial<PlantEnvironmentNeeds> = {}): PlantEnvironmentNeeds {
  return {
    light_level: "bright_indirect",
    temp_min_c: 18,
    temp_max_c: 28,
    humidity_min_pct: 50,
    humidity_max_pct: 80,
    source: "species_preset",
    ...overrides,
  };
}

function makeFlower(
  overrides: Partial<
    Pick<
      Flower,
      "id" | "name" | "species" | "room_id" | "zone_id" | "care_info" | "sunlight_estimate"
    >
  > = {},
): Pick<
  Flower,
  "id" | "name" | "species" | "room_id" | "zone_id" | "care_info" | "sunlight_estimate"
> {
  return {
    id: "flower_1",
    name: "Monstera",
    species: "Monstera deliciosa",
    room_id: "room_living",
    zone_id: null,
    care_info: null,
    sunlight_estimate: makeSunlight(),
    ...overrides,
  };
}

describe("scoreSpotSuitability — dynamic weights & bands", () => {
  it("uses 100% light weight when no climate sensors are available", () => {
    const res = scoreSpotSuitability(makeSunlight(), null, makeNeeds());
    expect(res.score).toBe(100);
    expect(res.band).toBe("great");
    expect(res.has_issue).toBe(false);
    expect(res.warnings).toEqual([]);
    expect(res.factors?.light.weight).toBe(1);
    expect(res.factors?.temperature).toBeNull();
    expect(res.factors?.humidity).toBeNull();
  });

  it("uses 75/25 weighting when only temperature or only humidity is available", () => {
    const tempOnly = scoreSpotSuitability(
      makeSunlight(),
      { temperatureC: 22, humidityPct: null },
      makeNeeds(),
    );
    expect(tempOnly.factors?.light.weight).toBe(0.75);
    expect(tempOnly.factors?.temperature?.weight).toBe(0.25);
    expect(tempOnly.factors?.humidity).toBeNull();
    expect(tempOnly.score).toBe(100);

    const humOnly = scoreSpotSuitability(
      makeSunlight(),
      { temperatureC: null, humidityPct: 60 },
      makeNeeds(),
    );
    expect(humOnly.factors?.light.weight).toBe(0.75);
    expect(humOnly.factors?.temperature).toBeNull();
    expect(humOnly.factors?.humidity?.weight).toBe(0.25);
    expect(humOnly.score).toBe(100);
  });

  it("uses 60/20/20 weighting when both temperature and humidity sensors are available", () => {
    const res = scoreSpotSuitability(
      makeSunlight(),
      { temperatureC: 22, humidityPct: 60 },
      makeNeeds(),
    );
    expect(res.factors?.light.weight).toBe(0.6);
    expect(res.factors?.temperature?.weight).toBe(0.2);
    expect(res.factors?.humidity?.weight).toBe(0.2);
    expect(res.score).toBe(100);
    expect(res.band).toBe("great");
  });

  it("returns unknown with zero warnings when sunlight or needs are missing", () => {
    const noLight = scoreSpotSuitability(null, { temperatureC: 22, humidityPct: 60 }, makeNeeds());
    expect(noLight).toEqual({
      score: null,
      band: "unknown",
      factors: null,
      warnings: [],
      has_issue: false,
    });

    const noNeeds = scoreSpotSuitability(
      makeSunlight(),
      { temperatureC: 22, humidityPct: 60 },
      null,
    );
    expect(noNeeds.band).toBe("unknown");
    expect(noNeeds.score).toBeNull();
    expect(noNeeds.has_issue).toBe(false);
    expect(noNeeds.warnings).toEqual([]);
  });
});

describe("scoreSpotSuitability — light bands & summer scorch check", () => {
  it("scores full_sun plants high in sunny spots and flags dark rooms", () => {
    const sunny = makeSunlight({
      spring_min: 260,
      summer_min: 340,
      autumn_min: 240,
      winter_min: 180,
      spring_indirect_min: 120,
      summer_indirect_min: 120,
      autumn_indirect_min: 120,
      winter_indirect_min: 120,
    });
    const good = scoreSpotSuitability(sunny, null, makeNeeds({ light_level: "full_sun" }));
    expect(good.score).toBe(100);
    expect(good.band).toBe("great");

    const dark = makeSunlight({
      spring_min: 10,
      summer_min: 20,
      autumn_min: 10,
      winter_min: 0,
      spring_indirect_min: 60,
      summer_indirect_min: 80,
      autumn_indirect_min: 60,
      winter_indirect_min: 40,
    });
    const bad = scoreSpotSuitability(dark, null, makeNeeds({ light_level: "full_sun" }));
    expect(bad.has_issue).toBe(true);
    expect(bad.band).toBe("poor");
    expect(bad.warnings.some((w) => w.code === "too_dark" && w.severity === "critical")).toBe(true);
  });

  it("detects harsh_direct_sun in summer on indirect/low-light plants even with moderate annual average", () => {
    const summerScorch = makeSunlight({
      spring_min: 40,
      summer_min: 390,
      autumn_min: 40,
      winter_min: 0,
      spring_indirect_min: 180,
      summer_indirect_min: 120,
      autumn_indirect_min: 180,
      winter_indirect_min: 140,
    });
    const res = scoreSpotSuitability(
      summerScorch,
      { temperatureC: 22, humidityPct: 65 },
      makeNeeds({ light_level: "medium_indirect" }),
    );
    expect(
      res.warnings.some((w) => w.code === "harsh_direct_sun" && w.severity === "critical"),
    ).toBe(true);
    expect(res.has_issue).toBe(true);
    expect(res.factors?.light.summer_direct_min).toBe(390);
  });

  it("scores low_light plants favorably in dim rooms but flags pitch-black closets and harsh sun", () => {
    const dim = makeSunlight({
      spring_min: 0,
      summer_min: 0,
      autumn_min: 0,
      winter_min: 0,
      spring_indirect_min: 60,
      summer_indirect_min: 80,
      autumn_indirect_min: 60,
      winter_indirect_min: 40,
    });
    const dimRes = scoreSpotSuitability(dim, null, makeNeeds({ light_level: "low_light" }));
    expect(dimRes.score).toBe(100);
    expect(dimRes.has_issue).toBe(false);

    const pitchBlack = makeSunlight({
      spring_min: 0,
      summer_min: 0,
      autumn_min: 0,
      winter_min: 0,
      spring_indirect_min: 0,
      summer_indirect_min: 0,
      autumn_indirect_min: 0,
      winter_indirect_min: 0,
    });
    const blackRes = scoreSpotSuitability(
      pitchBlack,
      null,
      makeNeeds({ light_level: "low_light" }),
    );
    expect(blackRes.score).toBe(0);
    expect(blackRes.has_issue).toBe(true);
    expect(blackRes.warnings[0]?.code).toBe("too_dark");
  });
});

describe("scoreSpotSuitability — temperature & humidity warnings", () => {
  it("flags too_dry and too_cold with appropriate severity and prioritizes critical warnings", () => {
    const res = scoreSpotSuitability(
      makeSunlight(),
      { temperatureC: 12, humidityPct: 28 },
      makeNeeds({
        temp_min_c: 18,
        temp_max_c: 28,
        humidity_min_pct: 55,
        humidity_max_pct: 80,
      }),
    );
    expect(res.has_issue).toBe(true);
    expect(res.warnings.map((w) => w.code)).toContain("too_cold");
    expect(res.warnings.map((w) => w.code)).toContain("too_dry");
    expect(res.warnings.every((w) => w.severity === "critical")).toBe(true);
  });

  it("flags too_warm and too_humid when sensors exceed upper bounds", () => {
    const res = scoreSpotSuitability(
      makeSunlight(),
      { temperatureC: 33.5, humidityPct: 85 },
      makeNeeds({
        temp_min_c: 15,
        temp_max_c: 27,
        humidity_min_pct: 20,
        humidity_max_pct: 50,
      }),
    );
    expect(res.warnings.map((w) => w.code)).toContain("too_warm");
    expect(res.warnings.map((w) => w.code)).toContain("too_humid");
    expect(res.has_issue).toBe(true);
  });
});

describe("evaluateFlowerPlacementHealth & evaluateAllPlacementHealth", () => {
  it("prefers zone climate over room climate and normalizes Fahrenheit readings", () => {
    const roomClimate: Record<string, RoomClimateReadings> = {
      room_living: {
        temperature: { entity_id: "sensor.living_temp", value: 22, unit: "°C", available: true },
        humidity: { entity_id: "sensor.living_hum", value: 60, unit: "%", available: true },
      },
    };
    const zoneClimate: Record<string, ZoneClimateReadings> = {
      zone_radiator: {
        // 95 °F == 35 °C (too warm for Monstera max 29 °C)
        temperature: { entity_id: "sensor.zone_temp", value: 95, unit: "°F", available: true },
        humidity: { entity_id: "sensor.zone_hum", value: 25, unit: "%", available: true },
      },
    };

    const flower = makeFlower({ zone_id: "zone_radiator" });
    const health = evaluateFlowerPlacementHealth(flower, roomClimate, zoneClimate);
    expect(health.suitability.factors?.temperature?.observed_c).toBe(35);
    expect(health.suitability.warnings.map((w) => w.code)).toContain("too_warm");
    expect(health.suitability.warnings.map((w) => w.code)).toContain("too_dry");
    expect(health.suitability.has_issue).toBe(true);
  });

  it("returns unknown (no false positives) when sunlight_estimate or needs are missing", () => {
    const noSun = evaluateFlowerPlacementHealth(makeFlower({ sunlight_estimate: null }));
    expect(noSun.suitability.band).toBe("unknown");
    expect(noSun.suitability.has_issue).toBe(false);

    const unknownPlant = evaluateFlowerPlacementHealth(
      makeFlower({ name: "Mystery Gift", species: undefined, care_info: null }),
    );
    expect(unknownPlant.needs).toBeNull();
    expect(unknownPlant.suitability.band).toBe("unknown");
    expect(unknownPlant.suitability.has_issue).toBe(false);
  });

  it("sorts fleet Placement Health with critical/flagged issues first and unknown last", () => {
    const healthy = makeFlower({ id: "f_healthy", name: "Monstera" });
    const unknown = makeFlower({ id: "f_unknown", name: "Mystery", species: undefined });
    const critical = makeFlower({
      id: "f_critical",
      name: "Kitchen Basil",
      species: "Ocimum basilicum",
      sunlight_estimate: makeSunlight({
        spring_min: 0,
        summer_min: 0,
        autumn_min: 0,
        winter_min: 0,
        spring_indirect_min: 20,
        summer_indirect_min: 20,
        autumn_indirect_min: 20,
        winter_indirect_min: 20,
      }),
    });

    const sorted = evaluateAllPlacementHealth([unknown, healthy, critical]);
    expect(sorted.map((item) => item.flower_id)).toEqual(["f_critical", "f_healthy", "f_unknown"]);
  });
});
