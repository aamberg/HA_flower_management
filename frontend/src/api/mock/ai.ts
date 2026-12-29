import { findPlantSpeciesPreset } from "../../geometry/plantNeeds";
import type { AiPlantResult, Flower, Language, PlantArchetype } from "../types";

function inferMockArchetype(flower: Flower): PlantArchetype {
  const hint = `${flower.species ?? ""} ${flower.name}`.toLowerCase();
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

export function buildMockAiAdvice(flower: Flower, lang: Language): AiPlantResult {
  const preset =
    findPlantSpeciesPreset(flower.species) ?? findPlantSpeciesPreset(flower.name) ?? null;
  const lightLevel = preset?.light_level ?? "bright_indirect";
  const tempMinC = preset?.temp_min_c ?? 18;
  const tempMaxC = preset?.temp_max_c ?? 27;
  const humidityMinPct = preset?.humidity_min_pct ?? 45;
  const humidityMaxPct = preset?.humidity_max_pct ?? 70;
  const suggestedArchetype = inferMockArchetype(flower);

  if (lang === "de") {
    return {
      identified_species: flower.species ?? preset?.botanical_name ?? "Zimmerpflanze (Demo)",
      suggested_name: flower.name,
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
      photo_health_assessment:
        flower.photos.length > 0
          ? "Blätter wirken kräftig und gesund, keine sichtbaren Schädlinge."
          : undefined,
    };
  }
  return {
    identified_species: flower.species ?? preset?.botanical_name ?? "Houseplant (Demo)",
    suggested_name: flower.name,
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
    photo_health_assessment:
      flower.photos.length > 0
        ? "Foliage looks vibrant with no visible yellowing or pests."
        : undefined,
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
  const latestPhoto = flower.photos[flower.photos.length - 1];
  if (latestPhoto && result.photo_health_assessment) {
    latestPhoto.ai_health_note = result.photo_health_assessment;
  }
  if (result.suggested_archetype && !flower.plant_archetype) {
    flower.plant_archetype = result.suggested_archetype;
  }
  flower.updated_at = nowIso;
}
