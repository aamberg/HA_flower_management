/**
 * Deterministic plant archetype/pot selection, physical height bounds,
 * and natural silhouette proportion helpers.
 */

import {
  PLANT_ARCHETYPES,
  POT_STYLES,
  type Flower,
  type FlowerStatusState,
  type PlantArchetype,
  type PotStyle,
} from "../../../api/types";

export const STATUS_RING_COLORS: Record<FlowerStatusState, number> = {
  ok: 0x2e9d5b,
  due_soon: 0xe09f24,
  overdue: 0xdc4c46,
  unknown: 0x8b95a5,
};

/** Distinct violet/purple tint for quarantined plants (never collides with watering rings). */
export const QUARANTINE_RING_COLOR = 0x9333ea;

export const POT_COLORS = [0xc76f4a, 0xd8d2c7, 0x8ea18f, 0x5c646e] as const;
export const MIN_HIT_RADIUS_M = 0.35;
export const MIN_PLANT_HEIGHT_M = 0.05;
export const MAX_PLANT_HEIGHT_M = 4.0;

const VALID_ARCHETYPES = new Set<string>(PLANT_ARCHETYPES);
const VALID_POT_STYLES = new Set<string>(POT_STYLES);

const ARCHETYPE_KEYWORD_RULES: ReadonlyArray<{ archetype: PlantArchetype; pattern: RegExp }> = [
  {
    archetype: "trailing",
    pattern: /\b(pothos|epipremnum|ivy|hedera|vine|string of|trailing|tradescantia|hoya|senecio)\b/,
  },
  {
    archetype: "palm_fern",
    pattern:
      /\b(palm|fern|areca|kentia|boston|maidenhair|parlor|chamaedorea|nephrolepis|asplenium)\b/,
  },
  {
    archetype: "tree",
    pattern:
      /\b(ficus|fig|rubber|tree|olive|dracaena|yucca|schefflera|pachira|citrus|lemon|benjamina|lyrata)\b/,
  },
  {
    archetype: "succulent",
    pattern:
      /\b(succulent|cactus|cacti|aloe|echeveria|jade|haworthia|snake|sansevieria|agave|crassula|sedum|euphorbia|zz)\b/,
  },
  {
    archetype: "orchid",
    pattern:
      /\b(orchid|phalaenopsis|anthurium|peace lily|spathiphyllum|hibiscus|begonia|african violet|bromeliad|cyclamen|kalanchoe|jasmine|rose|lily|tulip)\b/,
  },
  {
    archetype: "bushy_herb",
    pattern:
      /\b(basil|ocimum|mint|rosemary|thyme|parsley|oregano|sage|herb|lavender|cilantro|coriander|chives|dill|pilea|peperomia|fittonia|spider)\b/,
  },
  {
    archetype: "broadleaf",
    pattern:
      /\b(monstera|philodendron|calathea|alocasia|dieffenbachia|syngonium|maranta|strelitzia|bird of paradise|aglaonema)\b/,
  },
];

export function clampPlantHeight(value: number): number {
  return (
    Math.round(Math.max(MIN_PLANT_HEIGHT_M, Math.min(MAX_PLANT_HEIGHT_M, value)) * 1000) / 1000
  );
}

/** Deterministic non-cryptographic FNV-1a hash for fallback archetype/color selection. */
export function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Resolve the active 3D morphology archetype for a flower:
 * 1. Explicit persisted `flower.plant_archetype` when valid.
 * 2. Keyword inference from `species` + `name`.
 * 3. Deterministic hash fallback on `flower.id`.
 */
export function selectArchetype(
  flower: Pick<Flower, "id" | "name" | "species" | "plant_archetype">,
): PlantArchetype {
  if (flower.plant_archetype && VALID_ARCHETYPES.has(flower.plant_archetype)) {
    return flower.plant_archetype;
  }
  const hint = `${flower.species ?? ""} ${flower.name}`.toLowerCase();
  for (const rule of ARCHETYPE_KEYWORD_RULES) {
    if (rule.pattern.test(hint)) {
      return rule.archetype;
    }
  }
  return PLANT_ARCHETYPES[hashString(flower.id) % PLANT_ARCHETYPES.length]!;
}

/** Resolve the active 3D pot style, defaulting to `"classic"` when unset. */
export function selectPotStyle(flower: Pick<Flower, "pot_style">): PotStyle {
  if (flower.pot_style && VALID_POT_STYLES.has(flower.pot_style)) {
    return flower.pot_style;
  }
  return "classic";
}

/**
 * Compute realistic pot height (meters) from footprint diameter, never
 * stretching the pot on tall plants, and capping at 55% of total height on
 * very short plants so foliage always retains at least 45% of the height.
 */
export function computePlantPotHeightM(diameterM: number, targetHeightM: number): number {
  const diameter = Math.max(0.16, Math.min(2.0, diameterM));
  const basePotHeight = Math.max(0.14, Math.min(0.48, diameter * 0.62));
  return Math.min(basePotHeight, Math.max(0.03, targetHeightM * 0.55));
}

/**
 * Derive natural foliage height above the pot rim (meters) for an archetype.
 */
export function getNaturalFoliageHeightM(archetype: PlantArchetype, diameterM: number): number {
  const diameter = Math.max(0.16, Math.min(2.0, diameterM));
  switch (archetype) {
    case "tree": {
      const trunkHeight = Math.max(0.36, diameter * 1.2);
      return trunkHeight * 1.15 + diameter * 0.22;
    }
    case "palm_fern":
      return Math.max(0.26, diameter * 0.92);
    case "orchid":
      return Math.max(0.24, diameter * 0.85);
    case "broadleaf":
      return diameter * 0.68;
    case "bushy_herb":
      return diameter * 0.48;
    case "trailing":
      return diameter * 0.4;
    case "succulent":
      return diameter * 0.38;
  }
}

/**
 * Derive a realistic natural plant height (meters) from diameter & archetype
 * matching the procedural mesh silhouette before any explicit height override.
 */
export function getDefaultPlantHeightM(
  flower: Pick<Flower, "id" | "name" | "species" | "diameter_m" | "plant_archetype">,
): number {
  const diameter = Math.max(0.16, Math.min(2.0, flower.diameter_m));
  const potHeight = Math.max(0.14, Math.min(0.48, diameter * 0.62));
  const archetype = selectArchetype(flower);
  const naturalHeight = potHeight + getNaturalFoliageHeightM(archetype, diameter);
  return Math.round(clampPlantHeight(naturalHeight) * 100) / 100;
}

/** Return the flower's explicit height_m if set, otherwise its derived default. */
export function getEffectivePlantHeightM(
  flower: Pick<Flower, "id" | "name" | "species" | "diameter_m" | "height_m" | "plant_archetype">,
): number {
  if (typeof flower.height_m === "number" && Number.isFinite(flower.height_m)) {
    return clampPlantHeight(flower.height_m);
  }
  return getDefaultPlantHeightM(flower);
}
