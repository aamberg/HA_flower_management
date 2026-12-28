import type { AiPlantResult, Flower, Language } from "../types";

export function buildMockAiAdvice(flower: Flower, lang: Language): AiPlantResult {
  if (lang === "de") {
    return {
      identified_species: flower.species ?? "Zimmerpflanze (Demo)",
      suggested_name: flower.name,
      care_summary:
        "Heller Standort ohne pralle Mittagssonne. Obere Erdschicht vor dem nächsten Gießen leicht antrocknen lassen.",
      light_needs: "Helles, indirektes Licht",
      light_level: "bright_indirect",
      temp_min_c: 18,
      temp_max_c: 27,
      humidity_min_pct: 45,
      humidity_max_pct: 70,
      watering_notes: "Alle 7 Tage durchdringend gießen; Staunässe unbedingt vermeiden.",
      soil_needs: "Lockere, gut durchlässige Pflanzenerde",
      suggested_watering_interval_days: flower.watering_interval_days ?? 7,
      photo_health_assessment:
        flower.photos.length > 0
          ? "Blätter wirken kräftig und gesund, keine sichtbaren Schädlinge."
          : undefined,
    };
  }
  return {
    identified_species: flower.species ?? "Houseplant (Demo)",
    suggested_name: flower.name,
    care_summary:
      "Keep in bright, indirect light and allow the top 2–3 cm of soil to dry before watering again.",
    light_needs: "Bright indirect light",
    light_level: "bright_indirect",
    temp_min_c: 18,
    temp_max_c: 27,
    humidity_min_pct: 45,
    humidity_max_pct: 70,
    watering_notes: "Water thoroughly about once a week and drain excess water.",
    soil_needs: "Well-draining indoor potting mix",
    suggested_watering_interval_days: flower.watering_interval_days ?? 7,
    photo_health_assessment:
      flower.photos.length > 0
        ? "Foliage looks vibrant with no visible yellowing or pests."
        : undefined,
  };
}
