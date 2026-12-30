import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Droplet,
  Droplets,
  FileText,
  Loader2,
  Sparkles,
  Sprout,
  Sun,
  Thermometer,
} from "lucide-react";
import {
  type AiPlantResult,
  type Flower,
  PLANT_ARCHETYPES,
  type PlantArchetype,
  type PlantLightLevel,
} from "../../api/types";
import type { TranslationKey, Translator } from "../../i18n";
import { getArchetypeLabelKey } from "../plant/PlantAppearancePicker";
import {
  type ApplyFieldSelection,
  type FlowerAiItem,
  type FlowerAiItemPhase,
  MAX_WATERING_INTERVAL_DAYS,
  MIN_WATERING_INTERVAL_DAYS,
} from "./flowerAiState";

const LIGHT_LEVEL_KEYS: Record<PlantLightLevel, TranslationKey> = {
  full_sun: "plant.lightLevel.full_sun",
  bright_indirect: "plant.lightLevel.bright_indirect",
  medium_indirect: "plant.lightLevel.medium_indirect",
  low_light: "plant.lightLevel.low_light",
};

export interface CheckableOverrideField {
  field: keyof ApplyFieldSelection;
  label: string;
  currentValue?: string;
  suggestedValue: string;
  unchanged?: boolean;
}

export interface FlowerAiAccordionItemProps {
  item: FlowerAiItem;
  flower: Flower;
  locationLabel: string;
  thumbUrl?: string;
  saving: boolean;
  saveError: string | null;
  t: Translator;
  onToggleExpanded: (flowerId: string) => void;
  onToggleField: (flowerId: string, field: keyof ApplyFieldSelection) => void;
  onOpenAskAgain: (flowerId: string) => void;
  onCancel: (flowerId: string) => void;
  onSave: (flowerId: string) => void;
}

function isValidInterval(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= MIN_WATERING_INTERVAL_DAYS &&
    value <= MAX_WATERING_INTERVAL_DAYS
  );
}

function isValidArchetype(value: unknown): value is PlantArchetype {
  return typeof value === "string" && (PLANT_ARCHETYPES as readonly string[]).includes(value);
}

function buildOverrideEntry(
  field: keyof ApplyFieldSelection,
  label: string,
  currentValue: string | undefined,
  suggestedValue: string,
): CheckableOverrideField {
  const unchanged = Boolean(currentValue && currentValue === suggestedValue);
  return {
    field,
    label,
    currentValue: currentValue && currentValue !== suggestedValue ? currentValue : undefined,
    suggestedValue,
    ...(unchanged ? { unchanged: true } : {}),
  };
}

export function getCheckableOverrideFields(
  flower: Pick<Flower, "name" | "species" | "watering_interval_days" | "plant_archetype">,
  result: AiPlantResult,
  t: Translator,
): CheckableOverrideField[] {
  const fields: CheckableOverrideField[] = [];

  const suggestedSpecies = result.identified_species?.trim();
  if (suggestedSpecies) {
    fields.push(
      buildOverrideEntry(
        "species",
        t("plant.flowerAi.fieldSpecies"),
        flower.species?.trim() || undefined,
        suggestedSpecies,
      ),
    );
  }

  const suggestedName = result.suggested_name?.trim();
  if (suggestedName) {
    fields.push(
      buildOverrideEntry(
        "name",
        t("plant.flowerAi.fieldSuggestedName"),
        flower.name.trim() || undefined,
        suggestedName,
      ),
    );
  }

  if (isValidInterval(result.suggested_watering_interval_days)) {
    const suggestedInterval = t("plant.flowerAi.fieldWateringIntervalValue", {
      days: result.suggested_watering_interval_days,
    });
    const currentInterval =
      flower.watering_interval_days != null
        ? t("plant.flowerAi.fieldWateringIntervalValue", { days: flower.watering_interval_days })
        : undefined;
    fields.push(
      buildOverrideEntry(
        "wateringIntervalDays",
        t("plant.flowerAi.fieldWateringInterval"),
        currentInterval,
        suggestedInterval,
      ),
    );
  }

  if (isValidArchetype(result.suggested_archetype)) {
    const suggestedArchetype = t(getArchetypeLabelKey(result.suggested_archetype));
    const currentArchetype = flower.plant_archetype
      ? t(getArchetypeLabelKey(flower.plant_archetype))
      : undefined;
    fields.push(
      buildOverrideEntry(
        "plantArchetype",
        t("plant.flowerAi.fieldArchetype"),
        currentArchetype,
        suggestedArchetype,
      ),
    );
  }

  return fields;
}

export function formatTemperatureRange(
  result: Pick<AiPlantResult, "temp_min_c" | "temp_max_c">,
): string | null {
  const hasMin = typeof result.temp_min_c === "number" && Number.isFinite(result.temp_min_c);
  const hasMax = typeof result.temp_max_c === "number" && Number.isFinite(result.temp_max_c);
  if (hasMin && hasMax) return `${result.temp_min_c}–${result.temp_max_c} °C`;
  if (hasMin) return `≥ ${result.temp_min_c} °C`;
  if (hasMax) return `≤ ${result.temp_max_c} °C`;
  return null;
}

export function formatHumidityRange(
  result: Pick<AiPlantResult, "humidity_min_pct" | "humidity_max_pct">,
): string | null {
  const hasMin =
    typeof result.humidity_min_pct === "number" && Number.isFinite(result.humidity_min_pct);
  const hasMax =
    typeof result.humidity_max_pct === "number" && Number.isFinite(result.humidity_max_pct);
  if (hasMin && hasMax) return `${result.humidity_min_pct}–${result.humidity_max_pct}%`;
  if (hasMin) return `≥ ${result.humidity_min_pct}%`;
  if (hasMax) return `≤ ${result.humidity_max_pct}%`;
  return null;
}

export function formatWateringTileText(
  result: Pick<AiPlantResult, "suggested_watering_interval_days" | "watering_notes">,
  t: Translator,
): string | null {
  const parts: string[] = [];
  if (isValidInterval(result.suggested_watering_interval_days)) {
    parts.push(
      t("plant.flowerAi.fieldWateringIntervalValue", {
        days: result.suggested_watering_interval_days,
      }),
    );
  }
  const notes = result.watering_notes?.trim();
  if (notes) parts.push(notes);
  return parts.length > 0 ? parts.join(" · ") : null;
}

function getLightTileText(
  result: Pick<AiPlantResult, "light_needs" | "light_level">,
  t: Translator,
): string | null {
  const needs = result.light_needs?.trim();
  if (needs) return needs;
  if (result.light_level && result.light_level in LIGHT_LEVEL_KEYS) {
    return t(LIGHT_LEVEL_KEYS[result.light_level]);
  }
  return null;
}

function renderStatusPill(phase: FlowerAiItemPhase, expanded: boolean, t: Translator) {
  switch (phase.status) {
    case "queued":
      return (
        <span className="fm-ai-status-pill fm-ai-status-queued">
          {t("plant.flowerAi.statusQueued")}
        </span>
      );
    case "analyzing":
      return (
        <span className="fm-ai-status-pill fm-ai-status-analyzing">
          <Loader2 size={13} className="fm-spin" aria-hidden="true" />
          {t("plant.flowerAi.statusAnalyzing")}
        </span>
      );
    case "finished":
      return (
        <span className="fm-ai-status-pill fm-ai-status-finished">
          <CheckCircle2 size={13} aria-hidden="true" />
          {expanded ? t("plant.flowerAi.statusReady") : t("plant.flowerAi.statusFinished")}
        </span>
      );
    case "error":
      return (
        <span className="fm-ai-status-pill fm-ai-status-error">
          <AlertCircle size={13} aria-hidden="true" />
          {t("plant.flowerAi.statusFailed")}
        </span>
      );
  }
}

function FinishedItemBody({
  flower,
  result,
  selection,
  saving,
  saveError,
  t,
  onToggleField,
}: {
  flower: Flower;
  result: AiPlantResult;
  selection: ApplyFieldSelection;
  saving: boolean;
  saveError: string | null;
  t: Translator;
  onToggleField: (flowerId: string, field: keyof ApplyFieldSelection) => void;
}) {
  const overrideFields = getCheckableOverrideFields(flower, result, t);
  const summary = result.care_summary.trim();
  const lightText = getLightTileText(result, t);
  const wateringText = formatWateringTileText(result, t);
  const tempText = formatTemperatureRange(result);
  const humidityText = formatHumidityRange(result);
  const hasAnyInfoTile = Boolean(lightText || wateringText || tempText || humidityText);

  const soilText = result.soil_needs?.trim() || null;
  const hasPhotoId = Boolean(result.analyzed_photo_id?.trim());
  const healthNote = hasPhotoId ? result.photo_health_assessment?.trim() || null : null;
  const hasAnyNote = Boolean(soilText || healthNote);

  return (
    <div className="fm-ai-item-body">
      {overrideFields.length > 0 && (
        <div className="fm-ai-override-grid">
          {overrideFields.map((entry) => {
            const checked = selection[entry.field];
            return (
              <label
                key={entry.field}
                className={`fm-ai-override-tile${checked ? " fm-ai-override-tile-checked" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={saving}
                  onChange={() => onToggleField(flower.id, entry.field)}
                />
                <span className="fm-ai-override-content">
                  <span className="fm-ai-override-label">{entry.label}</span>
                  {entry.currentValue ? (
                    <span className="fm-ai-override-diff">
                      {entry.currentValue} → <strong>{entry.suggestedValue}</strong>
                    </span>
                  ) : (
                    <span className="fm-ai-override-value">
                      {entry.suggestedValue}
                      {entry.unchanged && (
                        <span className="fm-ai-override-unchanged">
                          {" "}
                          ({t("plant.flowerAi.fieldUnchanged")})
                        </span>
                      )}
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
      )}

      {summary && (
        <div className="fm-ai-summary-section">
          <div className="fm-ai-section-heading">
            <FileText size={14} aria-hidden="true" />
            <span>{t("plant.flowerAi.sectionSummary")}</span>
          </div>
          <p className="fm-ai-summary-text">{summary}</p>
        </div>
      )}

      {hasAnyInfoTile && (
        <div className="fm-ai-tiles-grid">
          {lightText && (
            <div className="fm-ai-info-tile">
              <Sun size={16} className="fm-ai-info-tile-icon" aria-hidden="true" />
              <div className="fm-ai-info-tile-body">
                <span className="fm-ai-info-tile-label">{t("plant.flowerAi.tileLight")}</span>
                <span className="fm-ai-info-tile-value">{lightText}</span>
              </div>
            </div>
          )}
          {wateringText && (
            <div className="fm-ai-info-tile">
              <Droplets size={16} className="fm-ai-info-tile-icon" aria-hidden="true" />
              <div className="fm-ai-info-tile-body">
                <span className="fm-ai-info-tile-label">{t("plant.flowerAi.tileWatering")}</span>
                <span className="fm-ai-info-tile-value">{wateringText}</span>
              </div>
            </div>
          )}
          {tempText && (
            <div className="fm-ai-info-tile">
              <Thermometer size={16} className="fm-ai-info-tile-icon" aria-hidden="true" />
              <div className="fm-ai-info-tile-body">
                <span className="fm-ai-info-tile-label">{t("plant.flowerAi.tileTemperature")}</span>
                <span className="fm-ai-info-tile-value">{tempText}</span>
              </div>
            </div>
          )}
          {humidityText && (
            <div className="fm-ai-info-tile">
              <Droplet size={16} className="fm-ai-info-tile-icon" aria-hidden="true" />
              <div className="fm-ai-info-tile-body">
                <span className="fm-ai-info-tile-label">{t("plant.flowerAi.tileHumidity")}</span>
                <span className="fm-ai-info-tile-value">{humidityText}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {hasAnyNote && (
        <div className="fm-ai-notes-grid">
          {soilText && (
            <div className="fm-ai-note-block">
              <span className="fm-ai-note-label">{t("plant.flowerAi.sectionSoil")}</span>
              <p className="fm-ai-note-value">{soilText}</p>
            </div>
          )}
          {healthNote && (
            <div className="fm-ai-note-block">
              <span className="fm-ai-note-label">{t("plant.flowerAi.sectionHealthNote")}</span>
              <p className="fm-ai-note-value">{healthNote}</p>
            </div>
          )}
        </div>
      )}

      {saveError && (
        <div className="fm-ai-error-box" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <div>
            <strong>{t("plant.flowerAi.saveError")}</strong>
            <p>{saveError}</p>
          </div>
        </div>
      )}
    </div>
  );
}

export function FlowerAiAccordionItem({
  item,
  flower,
  locationLabel,
  thumbUrl,
  saving,
  saveError,
  t,
  onToggleExpanded,
  onToggleField,
  onOpenAskAgain,
  onCancel,
  onSave,
}: FlowerAiAccordionItemProps) {
  const { phase, expanded } = item;
  const isSettled = phase.status === "finished" || phase.status === "error";
  const isExpanded = isSettled && expanded;
  const isMutedHeader = phase.status === "queued" || phase.status === "analyzing";

  const cardClasses = [
    "fm-ai-item",
    isExpanded ? "fm-ai-item-expanded" : "",
    phase.status === "error" ? "fm-ai-item-error" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className={cardClasses} aria-label={flower.name}>
      <button
        type="button"
        className={`fm-ai-item-header${isMutedHeader ? " fm-ai-item-header-muted" : ""}`}
        disabled={!isSettled}
        aria-expanded={isExpanded}
        onClick={() => {
          if (isSettled) onToggleExpanded(flower.id);
        }}
      >
        {thumbUrl ? (
          <img src={thumbUrl} alt={flower.name} className="fm-ai-thumb" />
        ) : (
          <div className="fm-ai-thumb fm-ai-thumb-placeholder" aria-hidden="true">
            <Sprout size={20} />
          </div>
        )}

        <div className="fm-ai-item-meta">
          <span className="fm-ai-item-name">{flower.name}</span>
          <span className="fm-ai-item-location">{locationLabel}</span>
        </div>

        <div className="fm-ai-item-right">
          {renderStatusPill(phase, isExpanded, t)}
          <span
            className={`fm-ai-chevron${isExpanded ? " fm-ai-chevron-expanded" : ""}${!isSettled ? " fm-ai-chevron-disabled" : ""}`}
            aria-hidden="true"
          >
            <ChevronDown size={18} />
          </span>
        </div>
      </button>

      {isSettled && (
        <div
          className={`fm-ai-collapse${isExpanded ? " is-expanded" : ""}`}
          aria-hidden={!isExpanded}
          inert={!isExpanded || undefined}
        >
          <div className="fm-ai-collapse-inner">
            {phase.status === "finished" && (
              <FinishedItemBody
                flower={flower}
                result={phase.result}
                selection={phase.selection}
                saving={saving}
                saveError={saveError}
                t={t}
                onToggleField={onToggleField}
              />
            )}

            {phase.status === "error" && (
              <div className="fm-ai-item-body">
                <div className="fm-ai-error-box" role="alert">
                  <AlertCircle size={16} aria-hidden="true" />
                  <div>
                    <strong>{t("plant.flowerAi.errorTitle")}</strong>
                    <p>{phase.message}</p>
                  </div>
                </div>
              </div>
            )}

            <div className="fm-ai-item-footer">
              <button
                type="button"
                className="fm-ai-btn fm-ai-btn-ask-outline"
                disabled={saving}
                onClick={() => onOpenAskAgain(flower.id)}
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>{t("plant.flowerAi.askAgain")}</span>
              </button>

              <div className="fm-ai-footer-right">
                <button
                  type="button"
                  className="fm-ai-btn fm-ai-btn-cancel"
                  disabled={saving}
                  onClick={() => onCancel(flower.id)}
                >
                  {t("plant.flowerAi.cancel")}
                </button>
                {phase.status === "finished" && (
                  <button
                    type="button"
                    className="fm-ai-btn fm-ai-btn-save"
                    disabled={saving}
                    onClick={() => onSave(flower.id)}
                  >
                    {saving && <Loader2 size={14} className="fm-spin" aria-hidden="true" />}
                    <span>{saving ? t("plant.flowerAi.saving") : t("plant.flowerAi.save")}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
