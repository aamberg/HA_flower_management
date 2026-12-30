import {
  CloudSun,
  Compass,
  Droplets,
  Loader2,
  Sparkles,
  Sprout,
  Sun,
  Thermometer,
} from "lucide-react";
import type {
  CareEvent,
  ClimateReading,
  ComputedFlowerStatus,
  Floor,
  Flower,
  HomeLocation,
  Language,
  LogCareEventInput,
  PlantSunlightEstimate,
} from "../../api/types";
import { formatSunlightHours } from "../../geometry/sunlightEstimate";
import type { Translator } from "../../i18n";
import { CareLifecycleCard } from "./CareLifecycleCard";
import { CareLogSection } from "./CareLogSection";
import { computeSunlightBarPercents, formatClimateReading } from "./flowerDetailsHelpers";

export interface FlowerOverviewTabProps {
  t: Translator;
  language: Language;
  flower: Flower;
  floor?: Floor | null;
  location?: HomeLocation;
  status: ComputedFlowerStatus | undefined;
  spotMatchBadgeLabel: string | null;
  spotSuitabilityBand: string;
  activeTemp: ClimateReading | null;
  activeHumidity: ClimateReading | null;
  hasClimate: boolean;
  calculatingSun: boolean;
  onCalculateSunlight: () => Promise<void>;
  onFindBetterSpot?: (flowerId: string) => void;
  suggestedInterval: number | null;
  onApplySuggestedInterval: (days: number) => Promise<void>;
  askingAi: boolean;
  aiAvailable: boolean;
  onAskAi: () => Promise<void>;
  careNoteFormOpen: boolean;
  onCareNoteFormOpenChange: (open: boolean) => void;
  watering: boolean;
  onLogCareEvent: (input: LogCareEventInput) => Promise<CareEvent | null>;
  onLogWateringWithNote: (note?: string) => Promise<boolean>;
  onUnwaterFlower: (flowerId: string, eventId: string) => Promise<void>;
  onDeleteCareEvent: (flowerId: string, eventId: string) => Promise<void>;
}

function SunlightSeasonBars({ t, estimate }: { t: Translator; estimate: PlantSunlightEstimate }) {
  const seasons = [
    ["plant.sunlightSpring", estimate.spring_min, estimate.spring_indirect_min],
    ["plant.sunlightSummer", estimate.summer_min, estimate.summer_indirect_min],
    ["plant.sunlightAutumn", estimate.autumn_min, estimate.autumn_indirect_min],
    ["plant.sunlightWinter", estimate.winter_min, estimate.winter_indirect_min],
  ] as const;

  return (
    <>
      <div className="fm-sunlight-bars-grid">
        {seasons.map(([labelKey, directMin, indirectMin]) => {
          const directHours = formatSunlightHours(directMin);
          const hasIndirect = typeof indirectMin === "number";
          const indirectHours = hasIndirect ? formatSunlightHours(indirectMin) : null;
          const { directPct, indirectPct } = computeSunlightBarPercents(directMin, indirectMin);
          const tooltip = hasIndirect
            ? t("plant.sunlightDirectIndirectTooltip", {
                direct: directMin,
                indirect: indirectMin,
              })
            : t("plant.sunlightMinutesTooltip", { minutes: directMin });
          return (
            <div key={labelKey} className="fm-sunlight-bar-item" title={tooltip}>
              <div className="fm-sunlight-bar-head">
                <span className="fm-sunlight-season">{t(labelKey)}</span>
                <span className="fm-sunlight-bar-values">
                  <strong className="fm-sunlight-hours">
                    {t("plant.sunlightHoursValue", { hours: directHours })}
                  </strong>
                  {indirectHours !== null && (
                    <span className="fm-sunlight-indirect-hours">+{indirectHours}h</span>
                  )}
                </span>
              </div>
              <div className="fm-sunlight-bar-track" aria-hidden="true">
                {directPct > 0 && (
                  <span className="fm-sunlight-bar-direct" style={{ width: `${directPct}%` }} />
                )}
                {indirectPct > 0 && (
                  <span className="fm-sunlight-bar-indirect" style={{ width: `${indirectPct}%` }} />
                )}
              </div>
            </div>
          );
        })}
      </div>

      {estimate.spring_indirect_min !== undefined ? (
        <div className="fm-sunlight-legend">
          <span className="fm-sunlight-legend-item">
            <Sun size={11} className="fm-sunlight-icon-direct" aria-hidden="true" />
            <span>{t("plant.sunlightDirectShort")}</span>
          </span>
          <span className="fm-sunlight-legend-item">
            <CloudSun size={11} className="fm-sunlight-icon-indirect" aria-hidden="true" />
            <span>{t("plant.sunlightIndirectShort")}</span>
          </span>
        </div>
      ) : (
        <p className="fm-sunlight-hint">{t("plant.sunlightRecalcIndirectHint")}</p>
      )}
    </>
  );
}

interface CareGuideCardProps {
  t: Translator;
  flower: Flower;
  suggestedInterval: number | null;
  onApplySuggestedInterval: (days: number) => Promise<void>;
  askingAi: boolean;
  aiAvailable: boolean;
  onAskAi: () => Promise<void>;
}

function CareGuideCard({
  t,
  flower,
  suggestedInterval,
  onApplySuggestedInterval,
  askingAi,
  aiAvailable,
  onAskAi,
}: CareGuideCardProps) {
  return (
    <section className="fm-care-card" aria-label={t("plant.careCardTitle")}>
      <div className="fm-drawer-section-header">
        <h3 className="fm-drawer-section-title">{t("plant.careCardTitle")}</h3>
        {flower.care_info && (
          <span className="fm-dev-badge">
            {flower.care_info.source === "ai"
              ? t("plant.careSourceAi")
              : t("plant.careSourceManual")}
          </span>
        )}
      </div>

      {flower.care_info ? (
        <>
          <p className="fm-care-summary">{flower.care_info.summary}</p>
          <div className="fm-care-grid">
            {flower.care_info.light_needs && (
              <div className="fm-care-row">
                <Sun size={15} aria-hidden="true" />
                <span className="fm-care-row-label">{t("plant.careLight")}</span>
                <span>{flower.care_info.light_needs}</span>
              </div>
            )}
            {flower.care_info.watering_notes && (
              <div className="fm-care-row">
                <Droplets size={15} aria-hidden="true" />
                <span className="fm-care-row-label">{t("plant.careWatering")}</span>
                <span>{flower.care_info.watering_notes}</span>
              </div>
            )}
            {flower.care_info.soil_needs && (
              <div className="fm-care-row">
                <Sprout size={15} aria-hidden="true" />
                <span className="fm-care-row-label">{t("plant.careSoil")}</span>
                <span>{flower.care_info.soil_needs}</span>
              </div>
            )}
          </div>

          {suggestedInterval !== null && (
            <button
              type="button"
              className="fm-suggestion-chip"
              onClick={() => void onApplySuggestedInterval(suggestedInterval)}
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>
                {t("plant.careSuggestedInterval")}:{" "}
                {t("plant.applySuggestedInterval", { days: suggestedInterval })}
              </span>
            </button>
          )}
        </>
      ) : (
        <div className="fm-care-empty">
          <h4>{t("plant.careEmptyTitle")}</h4>
          <p>{t("plant.careEmptySubtitle")}</p>
          <button
            type="button"
            className="fm-btn-ai"
            disabled={askingAi || !aiAvailable}
            onClick={() => void onAskAi()}
          >
            {askingAi ? (
              <Loader2 size={14} className="fm-spin" aria-hidden="true" />
            ) : (
              <Sparkles size={14} aria-hidden="true" />
            )}
            <span>{askingAi ? t("plant.askingAi") : t("plant.careAskCta")}</span>
          </button>
        </div>
      )}
    </section>
  );
}

export function FlowerOverviewTab({
  t,
  language,
  flower,
  floor,
  location,
  status,
  spotMatchBadgeLabel,
  spotSuitabilityBand,
  activeTemp,
  activeHumidity,
  hasClimate,
  calculatingSun,
  onCalculateSunlight,
  onFindBetterSpot,
  suggestedInterval,
  onApplySuggestedInterval,
  askingAi,
  aiAvailable,
  onAskAi,
  careNoteFormOpen,
  onCareNoteFormOpenChange,
  watering,
  onLogCareEvent,
  onLogWateringWithNote,
  onUnwaterFlower,
  onDeleteCareEvent,
}: FlowerOverviewTabProps) {
  return (
    <>
      {/* Sunlight & Microclimate Card */}
      {(floor || hasClimate) && (
        <section
          className="fm-drawer-section fm-sunlight-card"
          aria-label={t("plant.sunlightMicroclimateTitle")}
        >
          <div className="fm-drawer-section-header">
            <div className="fm-sunlight-title-group">
              <h3 className="fm-drawer-section-title">{t("plant.sunlightMicroclimateTitle")}</h3>
              {spotMatchBadgeLabel && (
                <span
                  className={`fm-spot-match-badge fm-spot-match-${spotSuitabilityBand}`}
                  data-testid="drawer-spot-match-badge"
                >
                  {spotMatchBadgeLabel}
                </span>
              )}
              {flower.sunlight_estimate?.light_level && (
                <span
                  className={`fm-light-level-badge fm-light-level-${flower.sunlight_estimate.light_level}`}
                >
                  {t(`plant.lightLevel.${flower.sunlight_estimate.light_level}`)}
                </span>
              )}
            </div>
            {floor && (
              <div className="fm-sunlight-header-actions">
                {onFindBetterSpot && (
                  <button
                    type="button"
                    className="fm-btn fm-btn-compact fm-spot-finder-shortcut"
                    onClick={() => onFindBetterSpot(flower.id)}
                    data-testid="drawer-spot-finder-shortcut"
                  >
                    <Compass size={13} aria-hidden="true" />
                    <span>{t("scene3d.lensSpotFinder")}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="fm-btn fm-btn-compact"
                  disabled={calculatingSun}
                  onClick={() => void onCalculateSunlight()}
                >
                  {calculatingSun ? (
                    <Loader2 size={13} className="fm-spin" aria-hidden="true" />
                  ) : (
                    <Sun size={13} aria-hidden="true" />
                  )}
                  <span>
                    {flower.sunlight_estimate
                      ? t("plant.sunlightRecalculate")
                      : t("plant.sunlightCalculate")}
                  </span>
                </button>
              </div>
            )}
          </div>

          {floor &&
            (flower.sunlight_estimate ? (
              <SunlightSeasonBars t={t} estimate={flower.sunlight_estimate} />
            ) : (
              <p className="fm-sunlight-hint">
                {t("plant.sunlightEmpty")}
                {location && !location.configured ? ` ${t("plant.sunlightFallbackLocation")}` : ""}
              </p>
            ))}

          {hasClimate && (
            <div className="fm-drawer-climate-chip" aria-label={t("inspector.climateTitle")}>
              {activeTemp && (
                <span className="fm-drawer-climate-item">
                  <Thermometer size={13} aria-hidden="true" />
                  <span>{formatClimateReading(activeTemp)}</span>
                </span>
              )}
              {activeTemp && activeHumidity && <span aria-hidden="true">·</span>}
              {activeHumidity && (
                <span className="fm-drawer-climate-item">
                  <Droplets size={13} aria-hidden="true" />
                  <span>{formatClimateReading(activeHumidity)}</span>
                </span>
              )}
            </div>
          )}

          {flower.adaptive_watering_enabled &&
            status?.effective_interval_days !== null &&
            status?.effective_interval_days !== undefined &&
            status.adaptive_season && (
              <div className="fm-adaptive-overview-chip">
                <Droplets size={13} aria-hidden="true" />
                <span>
                  {t(
                    status.adaptive_climate_applied
                      ? "plant.adaptiveOverviewHintClimate"
                      : "plant.adaptiveOverviewHint",
                    {
                      effective: Number(status.effective_interval_days.toFixed(1)),
                      season: t(`plant.season.${status.adaptive_season}`),
                    },
                  )}
                </span>
              </div>
            )}
        </section>
      )}

      <CareGuideCard
        t={t}
        flower={flower}
        suggestedInterval={suggestedInterval}
        onApplySuggestedInterval={onApplySuggestedInterval}
        askingAi={askingAi}
        aiAvailable={aiAvailable}
        onAskAi={onAskAi}
      />

      {/* Care Lifecycle Card */}
      <CareLifecycleCard
        t={t}
        language={language}
        flower={flower}
        status={status}
        noteFormOpen={careNoteFormOpen}
        onNoteFormOpenChange={onCareNoteFormOpenChange}
        onLogCareEvent={onLogCareEvent}
      />

      {/* Unified Care Log Card */}
      <CareLogSection
        t={t}
        language={language}
        flowerId={flower.id}
        wateringHistory={flower.watering_history}
        careHistory={flower.care_history}
        watering={watering}
        onLogWateringWithNote={onLogWateringWithNote}
        onUnwaterFlower={onUnwaterFlower}
        onDeleteCareEvent={onDeleteCareEvent}
      />
    </>
  );
}
