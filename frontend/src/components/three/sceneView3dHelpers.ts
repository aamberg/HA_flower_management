import type {
  ClimateReading,
  ComputedFlowerStatus,
  Flower,
  HomeLocation,
  RoomClimateReadings,
} from "../../api/types";
import type { RankedSpotPin } from "../../geometry/spotSampler";
import type { SpotPinAnchor } from "./SceneController";

export type SceneLens = "overview" | "sun" | "watering" | "spot_finder";

export const FALLBACK_LOCATION: HomeLocation = {
  latitude: 52.52,
  longitude: 13.405,
  time_zone: "UTC",
  configured: false,
};

export const UNDO_TOAST_DURATION_MS = 6000;
export const SPOT_TOAST_DURATION_MS = 4000;
export const CURRENT_SPOT_PIN_ID = "__current_spot__";

export interface SceneBadgeEntry {
  flower: Flower;
  showDroplet: boolean;
  showQuarantine: boolean;
}

export function formatClimateChipValue(reading: ClimateReading): string {
  const value =
    Number.isInteger(reading.value) || reading.value === null
      ? String(reading.value)
      : reading.value.toFixed(1);
  return reading.unit ? `${value} ${reading.unit}` : value;
}

export function extractActiveLabelClimate(climate?: RoomClimateReadings): {
  temp: ClimateReading | null;
  hum: ClimateReading | null;
} | null {
  const temp =
    climate?.temperature?.available && climate.temperature.value !== null
      ? climate.temperature
      : null;
  const hum =
    climate?.humidity?.available && climate.humidity.value !== null ? climate.humidity : null;
  if (!temp && !hum) return null;
  return { temp, hum };
}

export function buildSceneBadgeEntries(
  activeLens: SceneLens,
  flowers: Flower[],
  visibleAlertFlowers: Flower[],
  flowerStatuses: Record<string, ComputedFlowerStatus>,
): SceneBadgeEntry[] {
  const alertIdSet = new Set(visibleAlertFlowers.map((f) => f.id));
  const entryMap = new Map<string, SceneBadgeEntry>();

  for (const flower of visibleAlertFlowers) {
    entryMap.set(flower.id, {
      flower,
      showDroplet: true,
      showQuarantine:
        activeLens === "overview" && Boolean(flowerStatuses[flower.id]?.is_quarantined),
    });
  }

  if (activeLens === "overview") {
    for (const flower of flowers) {
      if (!flowerStatuses[flower.id]?.is_quarantined || alertIdSet.has(flower.id)) {
        continue;
      }
      entryMap.set(flower.id, {
        flower,
        showDroplet: false,
        showQuarantine: true,
      });
    }
  }

  return Array.from(entryMap.values());
}

export function buildSpotPinAnchors(
  rankedSpotPins: ReadonlyArray<{ sample: Pick<RankedSpotPin["sample"], "id" | "x" | "y" | "z"> }>,
  currentSpotFlower: Flower | null,
): SpotPinAnchor[] {
  const anchors: SpotPinAnchor[] = rankedSpotPins.map((pin) => ({
    id: pin.sample.id,
    x: pin.sample.x,
    y: pin.sample.z,
    z: pin.sample.y,
  }));
  if (currentSpotFlower) {
    anchors.push({
      id: CURRENT_SPOT_PIN_ID,
      x: currentSpotFlower.x,
      y: (currentSpotFlower.z ?? 0) + Math.max(0.35, currentSpotFlower.height_m ?? 0.45),
      z: currentSpotFlower.y,
    });
  }
  return anchors;
}
