/**
 * Pure spatial suitability scoring and Placement Health evaluation engine.
 *
 * Strictly zero DOM and zero Three.js imports so it runs identically in Node
 * (Vitest) and the browser.
 */

import { normalizeTemperatureC, resolveFlowerClimateMetrics } from "../api/status";
import type {
  Flower,
  PlantLightLevel,
  PlantSunlightEstimate,
  RoomClimateReadings,
  ZoneClimateReadings,
} from "../api/types";
import { type PlantEnvironmentNeeds, resolveFlowerEnvironmentNeeds } from "./plantNeeds";
import { classifyPlantLightLevel } from "./sunlightEstimate";

export type SpotSuitabilityBand = "great" | "good" | "fair" | "poor" | "unknown";

export type PlacementWarningCode =
  "too_dark" | "harsh_direct_sun" | "too_dry" | "too_humid" | "too_cold" | "too_warm";

export type PlacementWarningSeverity = "warning" | "critical";

export interface PlacementWarning {
  code: PlacementWarningCode;
  severity: PlacementWarningSeverity;
  /** Observed numeric metric (daylight minutes, temperature °C, or humidity %). */
  observed: number;
  /** Target threshold or bound that was exceeded/missed. */
  target: number;
}

export interface LightFactorBreakdown {
  score: number;
  weight: number;
  avg_direct_min: number;
  avg_indirect_min: number;
  avg_total_min: number;
  summer_direct_min: number;
  observed_level: PlantLightLevel;
}

export interface TemperatureFactorBreakdown {
  score: number;
  weight: number;
  observed_c: number;
  target_min_c: number;
  target_max_c: number;
}

export interface HumidityFactorBreakdown {
  score: number;
  weight: number;
  observed_pct: number;
  target_min_pct: number;
  target_max_pct: number;
}

export interface SuitabilityFactorBreakdown {
  light: LightFactorBreakdown;
  temperature: TemperatureFactorBreakdown | null;
  humidity: HumidityFactorBreakdown | null;
}

export interface SpotSuitabilityResult {
  /** Overall suitability score in [0, 100], or null when band === "unknown". */
  score: number | null;
  band: SpotSuitabilityBand;
  factors: SuitabilityFactorBreakdown | null;
  warnings: PlacementWarning[];
  /** True when Placement Health should flag this spot/plant as mismatched. */
  has_issue: boolean;
}

export interface SpotClimateMetrics {
  temperatureC: number | null;
  humidityPct: number | null;
}

export interface FlowerPlacementHealth {
  flower_id: string;
  needs: PlantEnvironmentNeeds | null;
  suitability: SpotSuitabilityResult;
}

export const PLACEMENT_HEALTH_ISSUE_THRESHOLD = 65;

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function classifySuitabilityBand(score: number): Exclude<SpotSuitabilityBand, "unknown"> {
  if (score >= 80) return "great";
  if (score >= 65) return "good";
  if (score >= 45) return "fair";
  return "poor";
}

/** Extract normalized Celsius & humidity % from a single Room/Zone climate reading pair. */
export function extractClimateMetrics(
  readings?: RoomClimateReadings | ZoneClimateReadings | null,
): SpotClimateMetrics {
  if (!readings) {
    return { temperatureC: null, humidityPct: null };
  }
  const temp = readings.temperature;
  const temperatureC =
    temp?.available && temp.value !== null && Number.isFinite(temp.value)
      ? normalizeTemperatureC(temp.value, temp.unit)
      : null;

  const hum = readings.humidity;
  const humidityPct =
    hum?.available && hum.value !== null && Number.isFinite(hum.value) ? hum.value : null;

  return { temperatureC, humidityPct };
}

interface LightEvalResult {
  score: number;
  avgDirect: number;
  avgIndirect: number;
  avgTotal: number;
  summerDirect: number;
  observedLevel: PlantLightLevel;
  warnings: PlacementWarning[];
}

function scoreFullSunLight(
  avgDirect: number,
  avgIndirect: number,
  avgTotal: number,
): { score: number; warnings: PlacementWarning[] } {
  const warnings: PlacementWarning[] = [];
  let score = 100;
  if (avgDirect < 240) {
    const directRatio = clamp(avgDirect / 240, 0, 1);
    const indirectSupport = clamp(avgIndirect / 360, 0, 1) * 20;
    score = Math.round(clamp(directRatio * 80 + indirectSupport, 0, 95));
  }
  if (avgDirect < 120) {
    warnings.push({
      code: "too_dark",
      severity: avgDirect < 45 && avgTotal < 180 ? "critical" : "warning",
      observed: Math.round(avgDirect),
      target: 240,
    });
  }
  return { score, warnings };
}

function scoreIndirectOrLowLight(
  targetLevel: Exclude<PlantLightLevel, "full_sun">,
  avgTotal: number,
  summerDirect: number,
): { score: number; warnings: PlacementWarning[] } {
  const warnings: PlacementWarning[] = [];

  const config =
    targetLevel === "bright_indirect"
      ? {
          minIdealTotal: 240,
          warnDarkTotal: 150,
          critDarkTotal: 75,
          maxSummerDirect: 240,
          critSummerDirect: 360,
          scorchSpan: 240,
          maxScorchPenalty: 55,
        }
      : targetLevel === "medium_indirect"
        ? {
            minIdealTotal: 120,
            warnDarkTotal: 75,
            critDarkTotal: 35,
            maxSummerDirect: 150,
            critSummerDirect: 270,
            scorchSpan: 210,
            maxScorchPenalty: 65,
          }
        : {
            minIdealTotal: 45,
            warnDarkTotal: 20,
            critDarkTotal: 5,
            maxSummerDirect: 90,
            critSummerDirect: 180,
            scorchSpan: 180,
            maxScorchPenalty: 75,
          };

  let baseScore = 100;
  if (avgTotal < config.minIdealTotal) {
    if (targetLevel === "low_light") {
      baseScore = avgTotal < 10 ? (avgTotal / 10) * 35 : 40 + ((avgTotal - 10) / (45 - 10)) * 60;
    } else {
      baseScore = (avgTotal / config.minIdealTotal) * 100;
    }
  }

  let scorchPenalty = 0;
  if (summerDirect > config.maxSummerDirect) {
    const excess = summerDirect - config.maxSummerDirect;
    scorchPenalty = clamp(
      (excess / config.scorchSpan) * config.maxScorchPenalty,
      0,
      config.maxScorchPenalty,
    );
    warnings.push({
      code: "harsh_direct_sun",
      severity: summerDirect >= config.critSummerDirect ? "critical" : "warning",
      observed: Math.round(summerDirect),
      target: config.maxSummerDirect,
    });
  }

  if (avgTotal < config.warnDarkTotal) {
    warnings.push({
      code: "too_dark",
      severity: avgTotal < config.critDarkTotal ? "critical" : "warning",
      observed: Math.round(avgTotal),
      target: config.minIdealTotal,
    });
  }

  return {
    score: Math.round(clamp(baseScore - scorchPenalty, 0, 100)),
    warnings,
  };
}

function evaluateLightFactor(
  estimate: PlantSunlightEstimate,
  targetLevel: PlantLightLevel,
): LightEvalResult {
  const avgDirect =
    (estimate.spring_min + estimate.summer_min + estimate.autumn_min + estimate.winter_min) / 4;
  const avgIndirect =
    ((estimate.spring_indirect_min ?? 0) +
      (estimate.summer_indirect_min ?? 0) +
      (estimate.autumn_indirect_min ?? 0) +
      (estimate.winter_indirect_min ?? 0)) /
    4;
  const avgTotal = avgDirect + avgIndirect;
  const summerDirect = estimate.summer_min;
  const observedLevel = estimate.light_level ?? classifyPlantLightLevel(estimate);

  const evaluated =
    targetLevel === "full_sun"
      ? scoreFullSunLight(avgDirect, avgIndirect, avgTotal)
      : scoreIndirectOrLowLight(targetLevel, avgTotal, summerDirect);

  return {
    score: evaluated.score,
    avgDirect,
    avgIndirect,
    avgTotal,
    summerDirect,
    observedLevel,
    warnings: evaluated.warnings,
  };
}

function evaluateTemperatureFactor(
  tempC: number,
  minC: number,
  maxC: number,
): { score: number; warning: PlacementWarning | null } {
  if (tempC < minC) {
    const diff = minC - tempC;
    const score = Math.round(clamp(100 - diff * 10, 0, 100));
    const warning: PlacementWarning | null =
      diff >= 2
        ? {
            code: "too_cold",
            severity: diff >= 5 ? "critical" : "warning",
            observed: round1(tempC),
            target: minC,
          }
        : null;
    return { score, warning };
  }
  if (tempC > maxC) {
    const diff = tempC - maxC;
    const score = Math.round(clamp(100 - diff * 10, 0, 100));
    const warning: PlacementWarning | null =
      diff >= 2
        ? {
            code: "too_warm",
            severity: diff >= 5 ? "critical" : "warning",
            observed: round1(tempC),
            target: maxC,
          }
        : null;
    return { score, warning };
  }
  return { score: 100, warning: null };
}

function evaluateHumidityFactor(
  humPct: number,
  minPct: number,
  maxPct: number,
): { score: number; warning: PlacementWarning | null } {
  if (humPct < minPct) {
    const diff = minPct - humPct;
    const score = Math.round(clamp(100 - diff * 3, 0, 100));
    const warning: PlacementWarning | null =
      diff >= 8
        ? {
            code: "too_dry",
            severity: diff >= 18 ? "critical" : "warning",
            observed: Math.round(humPct),
            target: minPct,
          }
        : null;
    return { score, warning };
  }
  if (humPct > maxPct) {
    const diff = humPct - maxPct;
    const score = Math.round(clamp(100 - diff * 3, 0, 100));
    const warning: PlacementWarning | null =
      diff >= 10
        ? {
            code: "too_humid",
            severity: diff >= 20 ? "critical" : "warning",
            observed: Math.round(humPct),
            target: maxPct,
          }
        : null;
    return { score, warning };
  }
  return { score: 100, warning: null };
}

function computeDynamicWeights(
  hasTemp: boolean,
  hasHumidity: boolean,
): { light: number; temperature: number; humidity: number } {
  if (hasTemp && hasHumidity) {
    return { light: 0.6, temperature: 0.2, humidity: 0.2 };
  }
  if (hasTemp) {
    return { light: 0.75, temperature: 0.25, humidity: 0 };
  }
  if (hasHumidity) {
    return { light: 0.75, temperature: 0, humidity: 0.25 };
  }
  return { light: 1.0, temperature: 0, humidity: 0 };
}

function unknownSuitabilityResult(): SpotSuitabilityResult {
  return {
    score: null,
    band: "unknown",
    factors: null,
    warnings: [],
    has_issue: false,
  };
}

/**
 * Compute a deterministic 0–100 suitability score, rating band, per-factor
 * breakdown, and Placement Health warnings for a spot given its seasonal
 * sunlight estimate, optional live climate metrics, and target plant needs.
 */
export function scoreSpotSuitability(
  sunlight: PlantSunlightEstimate | null | undefined,
  climate: SpotClimateMetrics | RoomClimateReadings | ZoneClimateReadings | null | undefined,
  needs: PlantEnvironmentNeeds | null | undefined,
): SpotSuitabilityResult {
  if (!sunlight || !needs) {
    return unknownSuitabilityResult();
  }

  const metrics: SpotClimateMetrics =
    climate && "temperatureC" in climate
      ? climate
      : extractClimateMetrics(climate as RoomClimateReadings | null | undefined);

  const hasTemp =
    metrics.temperatureC !== null &&
    Number.isFinite(metrics.temperatureC) &&
    needs.temp_min_c !== undefined &&
    needs.temp_max_c !== undefined;
  const hasHumidity =
    metrics.humidityPct !== null &&
    Number.isFinite(metrics.humidityPct) &&
    needs.humidity_min_pct !== undefined &&
    needs.humidity_max_pct !== undefined;

  const weights = computeDynamicWeights(hasTemp, hasHumidity);
  const lightEval = evaluateLightFactor(sunlight, needs.light_level);
  const warnings: PlacementWarning[] = [...lightEval.warnings];

  let tempBreakdown: TemperatureFactorBreakdown | null = null;
  let weightedSum = lightEval.score * weights.light;

  if (
    hasTemp &&
    metrics.temperatureC !== null &&
    needs.temp_min_c !== undefined &&
    needs.temp_max_c !== undefined
  ) {
    const tempEval = evaluateTemperatureFactor(
      metrics.temperatureC,
      needs.temp_min_c,
      needs.temp_max_c,
    );
    weightedSum += tempEval.score * weights.temperature;
    if (tempEval.warning) warnings.push(tempEval.warning);
    tempBreakdown = {
      score: tempEval.score,
      weight: weights.temperature,
      observed_c: round1(metrics.temperatureC),
      target_min_c: needs.temp_min_c,
      target_max_c: needs.temp_max_c,
    };
  }

  let humidityBreakdown: HumidityFactorBreakdown | null = null;
  if (
    hasHumidity &&
    metrics.humidityPct !== null &&
    needs.humidity_min_pct !== undefined &&
    needs.humidity_max_pct !== undefined
  ) {
    const humEval = evaluateHumidityFactor(
      metrics.humidityPct,
      needs.humidity_min_pct,
      needs.humidity_max_pct,
    );
    weightedSum += humEval.score * weights.humidity;
    if (humEval.warning) warnings.push(humEval.warning);
    humidityBreakdown = {
      score: humEval.score,
      weight: weights.humidity,
      observed_pct: Math.round(metrics.humidityPct),
      target_min_pct: needs.humidity_min_pct,
      target_max_pct: needs.humidity_max_pct,
    };
  }

  warnings.sort((a, b) => {
    if (a.severity === b.severity) return 0;
    return a.severity === "critical" ? -1 : 1;
  });

  const score = Math.round(clamp(weightedSum, 0, 100));
  const band = classifySuitabilityBand(score);
  const hasCritical = warnings.some((w) => w.severity === "critical");

  return {
    score,
    band,
    factors: {
      light: {
        score: lightEval.score,
        weight: weights.light,
        avg_direct_min: Math.round(lightEval.avgDirect),
        avg_indirect_min: Math.round(lightEval.avgIndirect),
        avg_total_min: Math.round(lightEval.avgTotal),
        summer_direct_min: Math.round(lightEval.summerDirect),
        observed_level: lightEval.observedLevel,
      },
      temperature: tempBreakdown,
      humidity: humidityBreakdown,
    },
    warnings,
    has_issue: score < PLACEMENT_HEALTH_ISSUE_THRESHOLD || hasCritical,
  };
}

/**
 * Evaluate Placement Health for a single placed flower using its resolved
 * environmental needs, persisted sunlight estimate, and zone/room climate
 * readings (zone preferred over room, Fahrenheit normalized to Celsius).
 */
export function evaluateFlowerPlacementHealth(
  flower: Pick<
    Flower,
    "id" | "name" | "species" | "room_id" | "zone_id" | "care_info" | "sunlight_estimate"
  >,
  roomClimate?: Record<string, RoomClimateReadings> | null,
  zoneClimate?: Record<string, ZoneClimateReadings> | null,
): FlowerPlacementHealth {
  const needs = resolveFlowerEnvironmentNeeds(flower);
  const climate = resolveFlowerClimateMetrics(flower, roomClimate, zoneClimate);
  const suitability = scoreSpotSuitability(flower.sunlight_estimate, climate, needs);
  return {
    flower_id: flower.id,
    needs,
    suitability,
  };
}

/**
 * Evaluate Placement Health across a collection of flowers and return them
 * ordered with the most urgent placement issues first (critical warnings, then
 * flagged issues, then ascending suitability score).
 */
export function evaluateAllPlacementHealth(
  flowers: ReadonlyArray<
    Pick<
      Flower,
      "id" | "name" | "species" | "room_id" | "zone_id" | "care_info" | "sunlight_estimate"
    >
  >,
  roomClimate?: Record<string, RoomClimateReadings> | null,
  zoneClimate?: Record<string, ZoneClimateReadings> | null,
): FlowerPlacementHealth[] {
  const results = flowers.map((flower) =>
    evaluateFlowerPlacementHealth(flower, roomClimate, zoneClimate),
  );

  results.sort((a, b) => {
    const aCrit = a.suitability.warnings.some((w) => w.severity === "critical") ? 1 : 0;
    const bCrit = b.suitability.warnings.some((w) => w.severity === "critical") ? 1 : 0;
    if (aCrit !== bCrit) return bCrit - aCrit;

    const aIssue = a.suitability.has_issue ? 1 : 0;
    const bIssue = b.suitability.has_issue ? 1 : 0;
    if (aIssue !== bIssue) return bIssue - aIssue;

    const aScore = a.suitability.score ?? 101;
    const bScore = b.suitability.score ?? 101;
    if (aScore !== bScore) return aScore - bScore;

    return a.flower_id.localeCompare(b.flower_id);
  });

  return results;
}
