import { findPlantSpeciesPreset } from "../../geometry/plantNeeds";
import {
  type AiPlantResult,
  type ApplyAiResultInput,
  FLOWER_DATA_VERSION,
  type Flower,
  type Language,
  PLANT_ARCHETYPES,
  type PlantArchetype,
} from "../types";

const MAX_NAME_LEN = 120;
const MAX_HEALTH_NOTE_LEN = 500;
const VALID_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const VALID_ARCHETYPES = new Set<string>(PLANT_ARCHETYPES);

export interface MockAiHints {
  hintName?: string | null;
  hintSpecies?: string | null;
}

function inferMockArchetype(name: string, species?: string): PlantArchetype {
  const hint = `${species ?? ""} ${name}`.toLowerCase();
  if (/\b(pothos|ivy|vine|string|trailing|tradescantia|hoya)\b/.test(hint)) {
    return "trailing";
  }
  if (/\b(ficus|fig|rubber|tree|olive|dracaena|yucca|money tree)\b/.test(hint)) {
    return "tree";
  }
  if (/\b(palm|fern|areca|kentia|boston|maidenhair|parlor)\b/.test(hint)) {
    return "palm_fern";
  }
  if (/\b(cactus|succulent|aloe|echeveria|jade|haworthia|snake|sansevieria|zz)\b/.test(hint)) {
    return "succulent";
  }
  if (/\b(orchid|phalaenopsis|anthurium|peace lily|spathiphyllum|hibiscus|begonia)\b/.test(hint)) {
    return "orchid";
  }
  if (/\b(basil|mint|rosemary|thyme|parsley|oregano|sage|herb|lavender)\b/.test(hint)) {
    return "bushy_herb";
  }
  return "broadleaf";
}

function attachPhotoHealthNote(
  photos: Flower["photos"],
  note: string | null | undefined,
  analyzedPhotoId: string | null | undefined,
  allowLatestFallback: boolean,
): void {
  if (typeof note !== "string") return;
  const trimmed = note.trim().slice(0, MAX_HEALTH_NOTE_LEN);
  if (!trimmed || photos.length === 0) return;
  if (typeof analyzedPhotoId === "string" && analyzedPhotoId) {
    const target = photos.find((p) => p.id === analyzedPhotoId);
    if (target) target.ai_health_note = trimmed;
    return;
  }
  if (allowLatestFallback) {
    photos[photos.length - 1]!.ai_health_note = trimmed;
  }
}

export function buildMockAiAdvice(
  flower: Flower,
  lang: Language,
  hints?: MockAiHints,
): AiPlantResult {
  const hintName = typeof hints?.hintName === "string" ? hints.hintName.trim() : "";
  const hintSpecies = typeof hints?.hintSpecies === "string" ? hints.hintSpecies.trim() : "";
  const effectiveName = hintName || flower.name;
  const effectiveSpecies = hintSpecies || flower.species;
  const preset =
    findPlantSpeciesPreset(effectiveSpecies) ?? findPlantSpeciesPreset(effectiveName) ?? null;
  const lightLevel = preset?.light_level ?? "bright_indirect";
  const tempMinC = preset?.temp_min_c ?? 18;
  const tempMaxC = preset?.temp_max_c ?? 27;
  const humidityMinPct = preset?.humidity_min_pct ?? 45;
  const humidityMaxPct = preset?.humidity_max_pct ?? 70;
  const suggestedArchetype = inferMockArchetype(effectiveName, effectiveSpecies);
  const latestPhoto = flower.photos[flower.photos.length - 1];
  const analyzedPhotoId = latestPhoto?.id;

  if (lang === "de") {
    return {
      identified_species: effectiveSpecies ?? preset?.botanical_name ?? "Zimmerpflanze (Demo)",
      suggested_name: effectiveName,
      care_summary:
        "Heller Standort ohne pralle Mittagssonne. Obere Erdschicht vor dem nächsten Gießen leicht antrocknen lassen.",
      light_needs: "Helles, indirektes Licht",
      light_level: lightLevel,
      temp_min_c: tempMinC,
      temp_max_c: tempMaxC,
      humidity_min_pct: humidityMinPct,
      humidity_max_pct: humidityMaxPct,
      watering_notes: "Alle 7 Tage durchdringend gießen; Staunässe unbedingt vermeiden.",
      soil_needs: "Lockere, gut durchlässige Pflanzenerde",
      suggested_watering_interval_days: flower.watering_interval_days ?? 7,
      suggested_archetype: suggestedArchetype,
      photo_health_assessment: latestPhoto
        ? "Blätter wirken kräftig und gesund, keine sichtbaren Schädlinge."
        : undefined,
      ...(analyzedPhotoId ? { analyzed_photo_id: analyzedPhotoId } : {}),
    };
  }
  return {
    identified_species: effectiveSpecies ?? preset?.botanical_name ?? "Houseplant (Demo)",
    suggested_name: effectiveName,
    care_summary:
      "Keep in bright, indirect light and allow the top 2–3 cm of soil to dry before watering again.",
    light_needs: "Bright indirect light",
    light_level: lightLevel,
    temp_min_c: tempMinC,
    temp_max_c: tempMaxC,
    humidity_min_pct: humidityMinPct,
    humidity_max_pct: humidityMaxPct,
    watering_notes: "Water thoroughly about once a week and drain excess water.",
    soil_needs: "Well-draining indoor potting mix",
    suggested_watering_interval_days: flower.watering_interval_days ?? 7,
    suggested_archetype: suggestedArchetype,
    photo_health_assessment: latestPhoto
      ? "Foliage looks vibrant with no visible yellowing or pests."
      : undefined,
    ...(analyzedPhotoId ? { analyzed_photo_id: analyzedPhotoId } : {}),
  };
}

export function applyMockAiAdvice(
  flower: Flower,
  result: AiPlantResult,
  lang: Language,
  nowIso: string,
): void {
  flower.care_info = {
    summary: result.care_summary,
    light_needs: result.light_needs,
    light_level: result.light_level,
    temp_min_c: result.temp_min_c,
    temp_max_c: result.temp_max_c,
    humidity_min_pct: result.humidity_min_pct,
    humidity_max_pct: result.humidity_max_pct,
    watering_notes: result.watering_notes,
    soil_needs: result.soil_needs,
    suggested_watering_interval_days: result.suggested_watering_interval_days,
    language: lang,
    updated_at: nowIso,
    source: "ai",
  };
  attachPhotoHealthNote(
    flower.photos,
    result.photo_health_assessment,
    result.analyzed_photo_id,
    true,
  );
  if (result.suggested_archetype && !flower.plant_archetype) {
    flower.plant_archetype = result.suggested_archetype;
  }
  flower.data_version = FLOWER_DATA_VERSION;
  flower.updated_at = nowIso;
}

function validatePhotoNoteFields(input: ApplyAiResultInput): void {
  if (
    "analyzed_photo_id" in input &&
    input.analyzed_photo_id !== undefined &&
    input.analyzed_photo_id !== null &&
    !VALID_ID_RE.test(input.analyzed_photo_id)
  ) {
    throw new Error("Invalid identifier format for analyzed_photo_id");
  }
  if (
    "ai_health_note" in input &&
    input.ai_health_note !== undefined &&
    input.ai_health_note !== null &&
    input.ai_health_note.length > MAX_HEALTH_NOTE_LEN
  ) {
    throw new Error(`ai_health_note exceeds maximum length of ${MAX_HEALTH_NOTE_LEN}`);
  }
}

function validateOptionalAiFields(input: ApplyAiResultInput): {
  nextName?: string;
  hasSpecies: boolean;
  nextSpecies?: string;
  nextInterval?: number;
  nextArchetype?: PlantArchetype;
} {
  validatePhotoNoteFields(input);

  let nextName: string | undefined;
  if ("name" in input && input.name !== undefined) {
    const trimmed = input.name.trim();
    if (!trimmed || trimmed.length > MAX_NAME_LEN) {
      throw new Error(`name must be a non-empty string up to ${MAX_NAME_LEN} characters`);
    }
    nextName = trimmed;
  }

  let hasSpecies = false;
  let nextSpecies: string | undefined;
  if ("species" in input && input.species !== undefined) {
    hasSpecies = true;
    if (input.species !== null) {
      const trimmed = input.species.trim();
      if (trimmed.length > MAX_NAME_LEN) {
        throw new Error(`species must be at most ${MAX_NAME_LEN} characters`);
      }
      nextSpecies = trimmed || undefined;
    }
  }

  let nextInterval: number | undefined;
  if ("watering_interval_days" in input && input.watering_interval_days !== undefined) {
    const val = input.watering_interval_days;
    if (!Number.isFinite(val) || val < 0.1 || val > 365.0) {
      throw new Error("watering_interval_days must be between 0.1 and 365.0");
    }
    nextInterval = val;
  }

  let nextArchetype: PlantArchetype | undefined;
  if ("plant_archetype" in input && input.plant_archetype !== undefined) {
    if (!VALID_ARCHETYPES.has(input.plant_archetype)) {
      throw new Error(`Invalid plant_archetype: ${String(input.plant_archetype)}`);
    }
    nextArchetype = input.plant_archetype;
  }

  return { nextName, hasSpecies, nextSpecies, nextInterval, nextArchetype };
}

export function applyMockAiResult(flower: Flower, input: ApplyAiResultInput, nowIso: string): void {
  const validated = validateOptionalAiFields(input);
  flower.care_info = structuredClone(input.care_info);
  if (typeof input.analyzed_photo_id === "string" && input.analyzed_photo_id) {
    attachPhotoHealthNote(flower.photos, input.ai_health_note, input.analyzed_photo_id, false);
  }
  if (validated.nextName !== undefined) flower.name = validated.nextName;
  if (validated.hasSpecies) {
    if (validated.nextSpecies !== undefined) {
      flower.species = validated.nextSpecies;
    } else {
      delete flower.species;
    }
  }
  if (validated.nextInterval !== undefined) {
    flower.watering_interval_days = validated.nextInterval;
  }
  if (validated.nextArchetype !== undefined) {
    flower.plant_archetype = validated.nextArchetype;
  }
  flower.data_version = FLOWER_DATA_VERSION;
  flower.updated_at = nowIso;
}
