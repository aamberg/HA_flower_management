/**
 * Curated houseplant species presets and environmental needs resolver.
 *
 * Strictly zero DOM and zero Three.js imports so it runs identically in Node
 * (Vitest) and the browser.
 */

import type { Flower, PlantLightLevel } from "../api/types";

export type PlantNeedsSource = "care_info" | "species_preset" | "light_text_heuristic";

export interface PlantEnvironmentNeeds {
  light_level: PlantLightLevel;
  /** Optional ideal indoor temperature range in Celsius. */
  temp_min_c?: number;
  temp_max_c?: number;
  /** Optional ideal relative humidity range in percent (0..100). */
  humidity_min_pct?: number;
  humidity_max_pct?: number;
  /** How these requirements were resolved. */
  source: PlantNeedsSource;
  /** Matched preset ID when a built-in species preset contributed. */
  preset_id?: string;
}

export interface PlantSpeciesPreset {
  id: string;
  botanical_name: string;
  name_en: string;
  name_de: string;
  aliases: readonly string[];
  light_level: PlantLightLevel;
  temp_min_c: number;
  temp_max_c: number;
  humidity_min_pct: number;
  humidity_max_pct: number;
}

const VALID_LIGHT_LEVELS = new Set<PlantLightLevel>([
  "full_sun",
  "bright_indirect",
  "medium_indirect",
  "low_light",
]);

/**
 * Curated catalog of 25 common indoor houseplants and herbs covering all four
 * light levels and diverse temperature/humidity preferences.
 */
export const PLANT_SPECIES_PRESETS: readonly PlantSpeciesPreset[] = [
  {
    id: "monstera_deliciosa",
    botanical_name: "Monstera deliciosa",
    name_en: "Monstera",
    name_de: "Fensterblatt",
    aliases: ["monstera", "swiss cheese plant", "köstliches fensterblatt", "monstera adansonii"],
    light_level: "bright_indirect",
    temp_min_c: 18,
    temp_max_c: 29,
    humidity_min_pct: 50,
    humidity_max_pct: 80,
  },
  {
    id: "ficus_lyrata",
    botanical_name: "Ficus lyrata",
    name_en: "Fiddle Leaf Fig",
    name_de: "Geigenfeige",
    aliases: ["fiddle leaf fig", "fiddle-leaf fig", "geigen-feige", "geigenfeige"],
    light_level: "bright_indirect",
    temp_min_c: 18,
    temp_max_c: 27,
    humidity_min_pct: 40,
    humidity_max_pct: 65,
  },
  {
    id: "ficus_elastica",
    botanical_name: "Ficus elastica",
    name_en: "Rubber Plant",
    name_de: "Gummibaum",
    aliases: ["rubber plant", "rubber fig", "rubber tree", "gummibaum"],
    light_level: "bright_indirect",
    temp_min_c: 16,
    temp_max_c: 27,
    humidity_min_pct: 40,
    humidity_max_pct: 60,
  },
  {
    id: "ficus_benjamina",
    botanical_name: "Ficus benjamina",
    name_en: "Weeping Fig",
    name_de: "Birkenfeige",
    aliases: ["weeping fig", "benjamin fig", "birkenfeige"],
    light_level: "bright_indirect",
    temp_min_c: 16,
    temp_max_c: 26,
    humidity_min_pct: 40,
    humidity_max_pct: 65,
  },
  {
    id: "calathea",
    botanical_name: "Goeppertia insignis",
    name_en: "Calathea",
    name_de: "Korbmarante",
    aliases: ["calathea", "goeppertia", "prayer plant", "maranta", "korbmarante", "pfeilwurz"],
    light_level: "medium_indirect",
    temp_min_c: 18,
    temp_max_c: 26,
    humidity_min_pct: 55,
    humidity_max_pct: 80,
  },
  {
    id: "boston_fern",
    botanical_name: "Nephrolepis exaltata",
    name_en: "Boston Fern",
    name_de: "Schwertfarn",
    aliases: ["boston fern", "sword fern", "fern", "farn", "schwertfarn", "nephrolepis"],
    light_level: "medium_indirect",
    temp_min_c: 16,
    temp_max_c: 24,
    humidity_min_pct: 55,
    humidity_max_pct: 80,
  },
  {
    id: "epipremnum_aureum",
    botanical_name: "Epipremnum aureum",
    name_en: "Pothos",
    name_de: "Efeutute",
    aliases: ["pothos", "golden pothos", "devil's ivy", "devils ivy", "efeutute", "epipremnum"],
    light_level: "medium_indirect",
    temp_min_c: 16,
    temp_max_c: 29,
    humidity_min_pct: 35,
    humidity_max_pct: 65,
  },
  {
    id: "philodendron",
    botanical_name: "Philodendron hederaceum",
    name_en: "Philodendron",
    name_de: "Baumfreund",
    aliases: ["philodendron", "heartleaf philodendron", "baumfreund"],
    light_level: "medium_indirect",
    temp_min_c: 18,
    temp_max_c: 28,
    humidity_min_pct: 45,
    humidity_max_pct: 75,
  },
  {
    id: "spathiphyllum",
    botanical_name: "Spathiphyllum wallisii",
    name_en: "Peace Lily",
    name_de: "Einblatt",
    aliases: ["peace lily", "spathiphyllum", "einblatt", "blattfahne"],
    light_level: "medium_indirect",
    temp_min_c: 18,
    temp_max_c: 27,
    humidity_min_pct: 50,
    humidity_max_pct: 75,
  },
  {
    id: "sansevieria",
    botanical_name: "Dracaena trifasciata",
    name_en: "Snake Plant",
    name_de: "Bogenhanf",
    aliases: [
      "snake plant",
      "sansevieria",
      "mother-in-law's tongue",
      "bogenhanf",
      "schwiegermutterzunge",
    ],
    light_level: "low_light",
    temp_min_c: 15,
    temp_max_c: 30,
    humidity_min_pct: 25,
    humidity_max_pct: 55,
  },
  {
    id: "zamioculcas",
    botanical_name: "Zamioculcas zamiifolia",
    name_en: "ZZ Plant",
    name_de: "Glücksfeder",
    aliases: ["zz plant", "zamioculcas", "glücksfeder", "gluecksfeder"],
    light_level: "low_light",
    temp_min_c: 16,
    temp_max_c: 29,
    humidity_min_pct: 30,
    humidity_max_pct: 55,
  },
  {
    id: "aspidistra",
    botanical_name: "Aspidistra elatior",
    name_en: "Cast Iron Plant",
    name_de: "Schusterpalme",
    aliases: ["cast iron plant", "aspidistra", "schusterpalme"],
    light_level: "low_light",
    temp_min_c: 10,
    temp_max_c: 25,
    humidity_min_pct: 30,
    humidity_max_pct: 60,
  },
  {
    id: "aglaonema",
    botanical_name: "Aglaonema commutatum",
    name_en: "Chinese Evergreen",
    name_de: "Kolbenfaden",
    aliases: ["chinese evergreen", "aglaonema", "kolbenfaden"],
    light_level: "low_light",
    temp_min_c: 18,
    temp_max_c: 27,
    humidity_min_pct: 45,
    humidity_max_pct: 70,
  },
  {
    id: "chlorophytum",
    botanical_name: "Chlorophytum comosum",
    name_en: "Spider Plant",
    name_de: "Grünlilie",
    aliases: ["spider plant", "chlorophytum", "grünlilie", "gruenlilie"],
    light_level: "bright_indirect",
    temp_min_c: 15,
    temp_max_c: 27,
    humidity_min_pct: 40,
    humidity_max_pct: 65,
  },
  {
    id: "phalaenopsis",
    botanical_name: "Phalaenopsis",
    name_en: "Moth Orchid",
    name_de: "Orchidee",
    aliases: ["orchid", "moth orchid", "phalaenopsis", "orchidee", "nachtfalterorchidee"],
    light_level: "bright_indirect",
    temp_min_c: 18,
    temp_max_c: 28,
    humidity_min_pct: 50,
    humidity_max_pct: 75,
  },
  {
    id: "strelitzia",
    botanical_name: "Strelitzia nicolai",
    name_en: "Bird of Paradise",
    name_de: "Strelitzie",
    aliases: [
      "bird of paradise",
      "strelitzia",
      "strelitzia reginae",
      "strelitzie",
      "paradiesvogelblume",
    ],
    light_level: "full_sun",
    temp_min_c: 18,
    temp_max_c: 30,
    humidity_min_pct: 45,
    humidity_max_pct: 70,
  },
  {
    id: "aloe_vera",
    botanical_name: "Aloe vera",
    name_en: "Aloe Vera",
    name_de: "Aloe Vera",
    aliases: ["aloe", "aloe vera", "echte aloe", "aloe barbadensis"],
    light_level: "full_sun",
    temp_min_c: 15,
    temp_max_c: 30,
    humidity_min_pct: 20,
    humidity_max_pct: 50,
  },
  {
    id: "cactus",
    botanical_name: "Cactaceae",
    name_en: "Cactus",
    name_de: "Kaktus",
    aliases: ["cactus", "cacti", "kaktus", "kakteen", "opuntia", "mammillaria"],
    light_level: "full_sun",
    temp_min_c: 12,
    temp_max_c: 32,
    humidity_min_pct: 15,
    humidity_max_pct: 45,
  },
  {
    id: "succulent",
    botanical_name: "Echeveria",
    name_en: "Succulent",
    name_de: "Sukkulente",
    aliases: ["succulent", "echeveria", "haworthia", "sukkulente", "sukkulenten"],
    light_level: "full_sun",
    temp_min_c: 14,
    temp_max_c: 30,
    humidity_min_pct: 20,
    humidity_max_pct: 50,
  },
  {
    id: "crassula_ovata",
    botanical_name: "Crassula ovata",
    name_en: "Jade Plant",
    name_de: "Geldbaum",
    aliases: ["jade plant", "crassula", "geldbaum", "pfennigbaum"],
    light_level: "full_sun",
    temp_min_c: 14,
    temp_max_c: 28,
    humidity_min_pct: 25,
    humidity_max_pct: 50,
  },
  {
    id: "basil",
    botanical_name: "Ocimum basilicum",
    name_en: "Basil",
    name_de: "Basilikum",
    aliases: ["basil", "sweet basil", "basilikum", "ocimum"],
    light_level: "full_sun",
    temp_min_c: 18,
    temp_max_c: 28,
    humidity_min_pct: 40,
    humidity_max_pct: 65,
  },
  {
    id: "rosemary",
    botanical_name: "Salvia rosmarinus",
    name_en: "Rosemary",
    name_de: "Rosmarin",
    aliases: ["rosemary", "rosmarin", "rosmarinus officinalis"],
    light_level: "full_sun",
    temp_min_c: 12,
    temp_max_c: 26,
    humidity_min_pct: 30,
    humidity_max_pct: 55,
  },
  {
    id: "pilea",
    botanical_name: "Pilea peperomioides",
    name_en: "Chinese Money Plant",
    name_de: "Ufopflanze",
    aliases: ["pilea", "chinese money plant", "pancake plant", "ufopflanze", "bauchnabelpflanze"],
    light_level: "bright_indirect",
    temp_min_c: 15,
    temp_max_c: 26,
    humidity_min_pct: 40,
    humidity_max_pct: 65,
  },
  {
    id: "dracaena",
    botanical_name: "Dracaena marginata",
    name_en: "Dragon Tree",
    name_de: "Drachenbaum",
    aliases: ["dragon tree", "dracaena", "drachenbaum", "dracaena fragrans"],
    light_level: "medium_indirect",
    temp_min_c: 16,
    temp_max_c: 27,
    humidity_min_pct: 35,
    humidity_max_pct: 60,
  },
  {
    id: "anthurium",
    botanical_name: "Anthurium andraeanum",
    name_en: "Flamingo Flower",
    name_de: "Flamingoblume",
    aliases: ["anthurium", "flamingo flower", "laceleaf", "flamingoblume"],
    light_level: "bright_indirect",
    temp_min_c: 18,
    temp_max_c: 28,
    humidity_min_pct: 55,
    humidity_max_pct: 80,
  },
];

function normalizeSearchText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

interface PresetSearchEntry {
  preset: PlantSpeciesPreset;
  terms: string[];
}

const PRESET_SEARCH_INDEX: readonly PresetSearchEntry[] = PLANT_SPECIES_PRESETS.map((preset) => {
  const unique = new Set<string>();
  for (const raw of [
    preset.id.replace(/_/g, " "),
    preset.botanical_name,
    preset.name_en,
    preset.name_de,
    ...preset.aliases,
  ]) {
    const norm = normalizeSearchText(raw);
    if (norm.length >= 2) {
      unique.add(norm);
    }
  }
  return { preset, terms: Array.from(unique) };
});

function scorePresetMatch(
  entry: PresetSearchEntry,
  normalized: string,
  paddedQuery: string,
): number {
  let best = 0;
  for (const term of entry.terms) {
    if (term.length < 3) continue;
    if (paddedQuery.includes(` ${term} `)) {
      best = Math.max(best, term.length);
    } else if (normalized.length >= 4 && ` ${term} `.includes(paddedQuery)) {
      best = Math.max(best, normalized.length - 0.5);
    }
  }
  return best;
}

/**
 * Look up a built-in species preset by exact ID, botanical name, EN/DE common name,
 * or alias (with whole-word/phrase fuzzy matching for names like "Kitchen Basil").
 */
export function findPlantSpeciesPreset(
  query: string | null | undefined,
): PlantSpeciesPreset | null {
  if (!query) return null;
  const normalized = normalizeSearchText(query);
  if (!normalized) return null;
  const exactId = query.trim().toLowerCase();

  for (const entry of PRESET_SEARCH_INDEX) {
    if (entry.preset.id === exactId || entry.terms.includes(normalized)) {
      return entry.preset;
    }
  }

  const paddedQuery = ` ${normalized} `;
  let bestPreset: PlantSpeciesPreset | null = null;
  let bestScore = 0;

  for (const entry of PRESET_SEARCH_INDEX) {
    const score = scorePresetMatch(entry, normalized, paddedQuery);
    if (score > bestScore) {
      bestScore = score;
      bestPreset = entry.preset;
    }
  }

  return bestPreset;
}

/** Convert a built-in species preset to a PlantEnvironmentNeeds object. */
export function presetToEnvironmentNeeds(preset: PlantSpeciesPreset): PlantEnvironmentNeeds {
  return {
    light_level: preset.light_level,
    temp_min_c: preset.temp_min_c,
    temp_max_c: preset.temp_max_c,
    humidity_min_pct: preset.humidity_min_pct,
    humidity_max_pct: preset.humidity_max_pct,
    source: "species_preset",
    preset_id: preset.id,
  };
}

const AVOID_DIRECT_SUN_RE =
  /\b(?:avoid|no|without|not|keine?|ohne|nicht)\s+(?:harsh\s+|pralle\s+|starke\s+)?(?:direct|direkte[nr]?|mittag)\s*(?:sun|sunlight|sonne|sonneneinstrahlung)?/i;

/**
 * Lightweight EN/DE heuristic to infer a PlantLightLevel from free-text
 * `care_info.light_needs` when structured `light_level` and species presets
 * are unavailable.
 */
export function inferLightLevelFromText(text: string | null | undefined): PlantLightLevel | null {
  if (!text) return null;
  const cleaned = text.trim();
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  // Check explicit indirect / bright-indirect phrases first (since they often say
  // "bright indirect light, avoid direct sun").
  if (
    /\b(?:bright[\s,]+(?:to\s+medium\s+)?indirect|hell(?:es|er)?[\s,]+indirekt|indirekt(?:es|e)?\s+licht|bright\s+filtered|heller\s+standort)\b/i.test(
      lower,
    )
  ) {
    return "bright_indirect";
  }

  // Check full sun only when not negated ("avoid direct sun" / "ohne pralle Sonne").
  const withoutNegatedDirect = lower.replace(AVOID_DIRECT_SUN_RE, " ");
  if (
    /\b(?:full\s+sun|direct\s+sun(?:light)?|sunny\s+window|vollsonnig|volle\s+sonne|direkte\s+sonne|sonnig(?:er|e)?\s+standort|sehr\s+sonnig|6\+\s*(?:h|hours|stunden))\b/i.test(
      withoutNegatedDirect,
    )
  ) {
    return "full_sun";
  }

  // Medium / partial shade
  if (
    /\b(?:medium[\s,]+(?:indirect|light)|moderate\s+light|partial\s+shade|filtered\s+light|halbschatt(?:en|ig)|mittleres\s+licht|absonnig)\b/i.test(
      lower,
    )
  ) {
    return "medium_indirect";
  }

  // Low light / shade
  if (
    /\b(?:low[\s-]+light|shade[\s-]+tolerant|deep\s+shade|shady|schatt(?:en|ig)|wenig\s+licht|dunkel)\b/i.test(
      lower,
    )
  ) {
    return "low_light";
  }

  // Fallback for plain "bright light" / "hell" without "indirect" or "direct"
  if (/\b(?:bright\s+light|plenty\s+of\s+light|viel\s+licht|hell)\b/i.test(lower)) {
    return "bright_indirect";
  }

  return null;
}

function isValidFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizePair(
  minVal: number | undefined,
  maxVal: number | undefined,
): [number | undefined, number | undefined] {
  if (minVal !== undefined && maxVal !== undefined && minVal > maxVal) {
    return [maxVal, minVal];
  }
  return [minVal, maxVal];
}

interface ExplicitCareFields {
  lightLevel?: PlantLightLevel;
  tempMin?: number;
  tempMax?: number;
  humMin?: number;
  humMax?: number;
  hasAny: boolean;
}

function extractExplicitCareFields(care: Flower["care_info"]): ExplicitCareFields {
  const lightLevel =
    care?.light_level && VALID_LIGHT_LEVELS.has(care.light_level) ? care.light_level : undefined;
  const tempMin = isValidFiniteNumber(care?.temp_min_c) ? care.temp_min_c : undefined;
  const tempMax = isValidFiniteNumber(care?.temp_max_c) ? care.temp_max_c : undefined;
  const humMin = isValidFiniteNumber(care?.humidity_min_pct) ? care.humidity_min_pct : undefined;
  const humMax = isValidFiniteNumber(care?.humidity_max_pct) ? care.humidity_max_pct : undefined;
  return {
    lightLevel,
    tempMin,
    tempMax,
    humMin,
    humMax,
    hasAny:
      lightLevel !== undefined ||
      tempMin !== undefined ||
      tempMax !== undefined ||
      humMin !== undefined ||
      humMax !== undefined,
  };
}

function buildCareInfoNeeds(
  resolvedLight: PlantLightLevel,
  explicit: ExplicitCareFields,
  preset: PlantSpeciesPreset | null,
): PlantEnvironmentNeeds {
  const [tempMin, tempMax] = normalizePair(
    explicit.tempMin ?? preset?.temp_min_c,
    explicit.tempMax ?? preset?.temp_max_c,
  );
  const [humMin, humMax] = normalizePair(
    explicit.humMin ?? preset?.humidity_min_pct,
    explicit.humMax ?? preset?.humidity_max_pct,
  );
  return {
    light_level: resolvedLight,
    ...(tempMin !== undefined ? { temp_min_c: tempMin } : {}),
    ...(tempMax !== undefined ? { temp_max_c: tempMax } : {}),
    ...(humMin !== undefined ? { humidity_min_pct: humMin } : {}),
    ...(humMax !== undefined ? { humidity_max_pct: humMax } : {}),
    source: "care_info",
    ...(preset ? { preset_id: preset.id } : {}),
  };
}

/**
 * Resolve environmental needs for an existing flower using deterministic priority:
 * 1. Explicit structured fields on `flower.care_info` (merged with matched preset for omitted sub-fields).
 * 2. Built-in species preset match on `flower.species` (then `flower.name`).
 * 3. Lightweight EN/DE keyword heuristic on `flower.care_info.light_needs`.
 * 4. `null` when nothing can be inferred (prevents false Placement Health warnings).
 */
export function resolveFlowerEnvironmentNeeds(
  flower: Pick<Flower, "name" | "species" | "care_info">,
): PlantEnvironmentNeeds | null {
  const care = flower.care_info ?? null;
  const preset =
    findPlantSpeciesPreset(flower.species) ?? findPlantSpeciesPreset(flower.name) ?? null;
  const explicit = extractExplicitCareFields(care);

  // 1. Structured care_info
  if (explicit.hasAny) {
    const resolvedLight =
      explicit.lightLevel ??
      preset?.light_level ??
      inferLightLevelFromText(care?.light_needs) ??
      null;
    if (resolvedLight !== null) {
      return buildCareInfoNeeds(resolvedLight, explicit, preset);
    }
  }

  // 2. Curated species preset
  if (preset) {
    return presetToEnvironmentNeeds(preset);
  }

  // 3. Free-text light_needs heuristic
  const heuristicLight = inferLightLevelFromText(care?.light_needs);
  if (heuristicLight !== null) {
    return {
      light_level: heuristicLight,
      source: "light_text_heuristic",
    };
  }

  // 4. Unknown (no false warnings)
  return null;
}
