import {
  Check,
  CloudSun,
  Droplets,
  Loader2,
  Pencil,
  RotateCcw,
  Sparkles,
  Sun,
  Sprout,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type {
  AiPlantResult,
  AskAiInput,
  ComputedFlowerStatus,
  Floor,
  Flower,
  HomeLocation,
  Language,
  MoistureSensorOption,
  OpeningStateReading,
  PlaceableItem,
  UpsertFlowerInput,
} from "../../api/types";
import {
  estimatePlantSeasonalSunlight,
  formatSunlightHours,
} from "../../geometry/sunlightEstimate";
import type { Translator } from "../../i18n";
import {
  clampPlantHeight,
  getEffectivePlantHeightM,
  MAX_PLANT_HEIGHT_M,
  MIN_PLANT_HEIGHT_M,
} from "../three/ProceduralPlantBuilder";
import { PhotoTimeline } from "./PhotoTimeline";

export interface FlowerDetailsDrawerProps {
  t: Translator;
  language: Language;
  flower: Flower;
  floor?: Floor | null;
  placeables?: PlaceableItem[];
  openingStates?: Record<string, OpeningStateReading>;
  location?: HomeLocation;
  roomName: string;
  status: ComputedFlowerStatus | undefined;
  aiAvailable: boolean;
  moistureSensors: MoistureSensorOption[];
  onClose: () => void;
  onUpsertFlower: (input: UpsertFlowerInput) => Promise<Flower | null>;
  onWaterFlower: (flowerId: string, note?: string) => Promise<void>;
  onUnwaterFlower: (flowerId: string, eventId: string) => Promise<void>;
  onUploadPhoto: (flowerId: string, file: File) => Promise<void>;
  onDeletePhoto: (photoId: string) => Promise<void>;
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  onAskAi: (input: AskAiInput) => Promise<AiPlantResult | null>;
}

function formatDateTime(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(language === "de" ? "de-DE" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function FlowerDetailsDrawer({
  t,
  language,
  flower,
  floor,
  placeables = [],
  openingStates,
  location,
  roomName,
  status,
  aiAvailable,
  moistureSensors,
  onClose,
  onUpsertFlower,
  onWaterFlower,
  onUnwaterFlower,
  onUploadPhoto,
  onDeletePhoto,
  getPhotoUrl,
  onAskAi,
}: FlowerDetailsDrawerProps) {
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(flower.name);
  const [speciesDraft, setSpeciesDraft] = useState(flower.species ?? "");

  const [intervalDraft, setIntervalDraft] = useState(
    flower.watering_interval_days !== null
      ? String(flower.watering_interval_days)
      : "",
  );
  const [dueSoonDraft, setDueSoonDraft] = useState(String(flower.due_soon_hours));
  const [moistureEntityDraft, setMoistureEntityDraft] = useState(
    flower.moisture_entity_id ?? "",
  );
  const [moistureThresholdDraft, setMoistureThresholdDraft] = useState(
    flower.moisture_low_threshold !== null
      ? String(flower.moisture_low_threshold)
      : "",
  );
  const [zDraft, setZDraft] = useState((flower.z ?? 0).toFixed(2));
  const [heightDraft, setHeightDraft] = useState(
    getEffectivePlantHeightM(flower).toFixed(2),
  );
  const [waterNote, setWaterNote] = useState("");

  const [askingAi, setAskingAi] = useState(false);
  const [calculatingSun, setCalculatingSun] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [lastAiResult, setLastAiResult] = useState<AiPlantResult | null>(null);

  useEffect(() => {
    setNameDraft(flower.name);
    setSpeciesDraft(flower.species ?? "");
    setIntervalDraft(
      flower.watering_interval_days !== null
        ? String(flower.watering_interval_days)
        : "",
    );
    setDueSoonDraft(String(flower.due_soon_hours));
    setMoistureEntityDraft(flower.moisture_entity_id ?? "");
    setMoistureThresholdDraft(
      flower.moisture_low_threshold !== null
        ? String(flower.moisture_low_threshold)
        : "",
    );
    setZDraft((flower.z ?? 0).toFixed(2));
    setHeightDraft(getEffectivePlantHeightM(flower).toFixed(2));
  }, [
    flower.id,
    flower.name,
    flower.species,
    flower.watering_interval_days,
    flower.due_soon_hours,
    flower.moisture_entity_id,
    flower.moisture_low_threshold,
    flower.z,
    flower.height_m,
  ]);

  useEffect(() => {
    setLastAiResult(null);
    setAiError(null);
    setEditingName(false);
  }, [flower.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const buildUpsertPayload = (
    overrides: Partial<UpsertFlowerInput>,
  ): UpsertFlowerInput => ({
    flower_id: flower.id,
    floor_id: flower.floor_id,
    name: flower.name,
    species: flower.species ?? null,
    x: flower.x,
    y: flower.y,
    z: flower.z,
    diameter_m: flower.diameter_m,
    height_m: flower.height_m ?? null,
    watering_interval_days: flower.watering_interval_days,
    due_soon_hours: flower.due_soon_hours,
    moisture_entity_id: flower.moisture_entity_id,
    moisture_low_threshold: flower.moisture_low_threshold,
    care_info: flower.care_info,
    ...overrides,
  });

  const handleSaveName = async () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) return;
    await onUpsertFlower(
      buildUpsertPayload({
        name: trimmed,
        species: speciesDraft.trim() || null,
      }),
    );
    setEditingName(false);
  };

  const handleSaveSchedule = async () => {
    const parsedInterval = intervalDraft.trim()
      ? Number.parseFloat(intervalDraft)
      : null;
    const parsedDueSoon = Number.parseFloat(dueSoonDraft);
    const parsedThreshold = moistureThresholdDraft.trim()
      ? Number.parseFloat(moistureThresholdDraft)
      : null;
    const parsedZ = Number.parseFloat(zDraft);
    const parsedHeight = Number.parseFloat(heightDraft);

    await onUpsertFlower(
      buildUpsertPayload({
        z:
          Number.isFinite(parsedZ) && parsedZ >= 0
            ? Math.min(20, parsedZ)
            : flower.z,
        height_m:
          Number.isFinite(parsedHeight) &&
          parsedHeight >= MIN_PLANT_HEIGHT_M &&
          parsedHeight <= MAX_PLANT_HEIGHT_M
            ? clampPlantHeight(parsedHeight)
            : (flower.height_m ?? null),
        watering_interval_days:
          parsedInterval !== null && Number.isFinite(parsedInterval) && parsedInterval > 0
            ? parsedInterval
            : null,
        due_soon_hours:
          Number.isFinite(parsedDueSoon) && parsedDueSoon >= 0
            ? parsedDueSoon
            : flower.due_soon_hours,
        moisture_entity_id: moistureEntityDraft || null,
        moisture_low_threshold:
          parsedThreshold !== null && Number.isFinite(parsedThreshold)
            ? Math.max(0, Math.min(100, parsedThreshold))
            : null,
      }),
    );
  };

  const handleAskAi = async () => {
    setAskingAi(true);
    setAiError(null);
    try {
      const result = await onAskAi({
        flower_id: flower.id,
        language,
        apply_care_info: true,
      });
      setLastAiResult(result);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAskingAi(false);
    }
  };

  const handleApplySuggestedName = async (suggested: string) => {
    await onUpsertFlower(
      buildUpsertPayload({
        name: suggested,
        species: lastAiResult?.identified_species ?? flower.species ?? null,
      }),
    );
    setLastAiResult((prev) =>
      prev ? { ...prev, suggested_name: undefined } : null,
    );
  };

  const handleApplySuggestedInterval = async (days: number) => {
    setIntervalDraft(String(days));
    await onUpsertFlower(
      buildUpsertPayload({
        watering_interval_days: days,
      }),
    );
  };

  const handleWaterNow = async () => {
    await onWaterFlower(flower.id, waterNote.trim() || undefined);
    setWaterNote("");
  };

  const handleCalculateSunlight = async () => {
    if (!floor) return;
    setCalculatingSun(true);
    try {
      const effectiveLocation: HomeLocation = location ?? {
        latitude: 52.52,
        longitude: 13.405,
        time_zone: "UTC",
        configured: false,
      };
      const estimate = estimatePlantSeasonalSunlight(
        flower,
        floor,
        placeables,
        effectiveLocation,
        openingStates,
        { effectiveHeightM: getEffectivePlantHeightM(flower) },
      );
      await onUpsertFlower(
        buildUpsertPayload({ sunlight_estimate: estimate }),
      );
    } finally {
      setCalculatingSun(false);
    }
  };

  const stateKey = status?.state ?? "unknown";
  const suggestedInterval =
    lastAiResult?.suggested_watering_interval_days ??
    flower.care_info?.suggested_watering_interval_days;
  const showIntervalSuggestion =
    typeof suggestedInterval === "number" &&
    suggestedInterval > 0 &&
    suggestedInterval !== flower.watering_interval_days;

  const showNameSuggestion =
    Boolean(lastAiResult?.suggested_name) &&
    lastAiResult?.suggested_name?.trim().toLowerCase() !==
      flower.name.trim().toLowerCase();

  const historyNewestFirst = [...flower.watering_history].reverse();

  return (
    <div
      className="fm-drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="fm-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={flower.name}
      >
        {/* Header: Name + inline edit + AskAI right next to the name */}
        <header className="fm-drawer-header">
          <div style={{ flex: 1, minWidth: 0 }}>
            {editingName ? (
              <div className="fm-quickmenu-rename">
                <input
                  type="text"
                  className="fm-input"
                  value={nameDraft}
                  autoFocus
                  aria-label={t("inspector.flowerName")}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSaveName();
                  }}
                />
                <input
                  type="text"
                  className="fm-input"
                  value={speciesDraft}
                  placeholder={t("plant.speciesPlaceholder")}
                  aria-label={t("inspector.flowerSpecies")}
                  onChange={(e) => setSpeciesDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSaveName();
                  }}
                />
                <div className="fm-quickmenu-rename-actions">
                  <button
                    type="button"
                    className="fm-btn fm-btn-primary"
                    onClick={() => void handleSaveName()}
                  >
                    <Check size={14} aria-hidden="true" />
                    <span>{t("floors.saveName")}</span>
                  </button>
                  <button
                    type="button"
                    className="fm-btn"
                    onClick={() => {
                      setEditingName(false);
                      setNameDraft(flower.name);
                      setSpeciesDraft(flower.species ?? "");
                    }}
                  >
                    {t("floors.cancel")}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="fm-drawer-title-row">
                  <h2 className="fm-drawer-title">{flower.name}</h2>
                  <button
                    type="button"
                    className="fm-icon-btn"
                    title={t("plant.rename")}
                    aria-label={t("plant.rename")}
                    onClick={() => setEditingName(true)}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    className="fm-btn-ai"
                    disabled={askingAi || !aiAvailable}
                    title={
                      aiAvailable ? t("plant.askAi") : t("plant.aiUnavailable")
                    }
                    onClick={() => void handleAskAi()}
                  >
                    {askingAi ? (
                      <Loader2 size={14} className="fm-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles size={14} aria-hidden="true" />
                    )}
                    <span>
                      {askingAi ? t("plant.askingAi") : t("plant.askAi")}
                    </span>
                  </button>
                </div>
                <div className="fm-drawer-sub">
                  {flower.species && <span>{flower.species}</span>}
                  <span>· {roomName}</span>
                  <span className={`fm-pill fm-pill-${stateKey}`}>
                    {t(`status.${stateKey}`)}
                  </span>
                </div>
              </>
            )}
          </div>

          <button
            type="button"
            className="fm-icon-btn"
            aria-label={t("plant.closeDetails")}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="fm-drawer-body">
          {aiError && (
            <div className="fm-error-bar" role="alert">
              {aiError}
            </div>
          )}

          {showNameSuggestion && lastAiResult?.suggested_name && (
            <button
              type="button"
              className="fm-suggestion-chip"
              onClick={() =>
                void handleApplySuggestedName(lastAiResult.suggested_name!)
              }
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>
                {t("plant.applySuggestedName", {
                  name: lastAiResult.suggested_name,
                })}
              </span>
            </button>
          )}

          {/* 1. Status Photo Hero & Timeline */}
          <PhotoTimeline
            t={t}
            language={language}
            flowerId={flower.id}
            photos={flower.photos}
            getPhotoUrl={getPhotoUrl}
            onUploadPhoto={onUploadPhoto}
            onDeletePhoto={onDeletePhoto}
          />

          {/* 2. Floating Care Info Card */}
          <section className="fm-care-card" aria-label={t("plant.careCardTitle")}>
            <div className="fm-drawer-section-header">
              <h3 className="fm-drawer-section-title">
                {t("plant.careCardTitle")}
              </h3>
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
                      <span className="fm-care-row-label">
                        {t("plant.careLight")}
                      </span>
                      <span>{flower.care_info.light_needs}</span>
                    </div>
                  )}
                  {flower.care_info.watering_notes && (
                    <div className="fm-care-row">
                      <Droplets size={15} aria-hidden="true" />
                      <span className="fm-care-row-label">
                        {t("plant.careWatering")}
                      </span>
                      <span>{flower.care_info.watering_notes}</span>
                    </div>
                  )}
                  {flower.care_info.soil_needs && (
                    <div className="fm-care-row">
                      <Sprout size={15} aria-hidden="true" />
                      <span className="fm-care-row-label">
                        {t("plant.careSoil")}
                      </span>
                      <span>{flower.care_info.soil_needs}</span>
                    </div>
                  )}
                </div>

                {showIntervalSuggestion && (
                  <button
                    type="button"
                    className="fm-suggestion-chip"
                    onClick={() =>
                      void handleApplySuggestedInterval(suggestedInterval)
                    }
                  >
                    <Sparkles size={14} aria-hidden="true" />
                    <span>
                      {t("plant.careSuggestedInterval")}:{" "}
                      {t("plant.applySuggestedInterval", {
                        days: suggestedInterval,
                      })}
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
                  onClick={() => void handleAskAi()}
                >
                  {askingAi ? (
                    <Loader2 size={14} className="fm-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles size={14} aria-hidden="true" />
                  )}
                  <span>
                    {askingAi ? t("plant.askingAi") : t("plant.careAskCta")}
                  </span>
                </button>
              </div>
            )}
          </section>

          {/* 2b. Daily Sunlight (4 seasons) */}
          {floor && (
            <section
              className="fm-drawer-section fm-sunlight-card"
              aria-label={t("plant.sunlightTitle")}
            >
              <div className="fm-drawer-section-header">
                <div className="fm-sunlight-title-group">
                  <h3 className="fm-drawer-section-title">
                    {t("plant.sunlightTitle")}
                  </h3>
                  {flower.sunlight_estimate?.light_level && (
                    <span
                      className={`fm-light-level-badge fm-light-level-${flower.sunlight_estimate.light_level}`}
                    >
                      {t(`plant.lightLevel.${flower.sunlight_estimate.light_level}`)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="fm-btn fm-btn-compact"
                  disabled={calculatingSun}
                  onClick={() => void handleCalculateSunlight()}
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

              {flower.sunlight_estimate ? (
                <>
                  <div className="fm-sunlight-grid">
                    {(
                      [
                        [
                          "plant.sunlightSpring",
                          flower.sunlight_estimate.spring_min,
                          flower.sunlight_estimate.spring_indirect_min,
                        ],
                        [
                          "plant.sunlightSummer",
                          flower.sunlight_estimate.summer_min,
                          flower.sunlight_estimate.summer_indirect_min,
                        ],
                        [
                          "plant.sunlightAutumn",
                          flower.sunlight_estimate.autumn_min,
                          flower.sunlight_estimate.autumn_indirect_min,
                        ],
                        [
                          "plant.sunlightWinter",
                          flower.sunlight_estimate.winter_min,
                          flower.sunlight_estimate.winter_indirect_min,
                        ],
                      ] as const
                    ).map(([labelKey, directMin, indirectMin]) => {
                      const directHours = formatSunlightHours(directMin);
                      const hasIndirect = typeof indirectMin === "number";
                      const indirectHours = hasIndirect
                        ? formatSunlightHours(indirectMin)
                        : null;
                      const tooltip = hasIndirect
                        ? t("plant.sunlightDirectIndirectTooltip", {
                            direct: directMin,
                            indirect: indirectMin,
                          })
                        : t("plant.sunlightMinutesTooltip", {
                            minutes: directMin,
                          });
                      return (
                        <div
                          key={labelKey}
                          className="fm-sunlight-cell"
                          title={tooltip}
                        >
                          <span className="fm-sunlight-season">
                            {t(labelKey)}
                          </span>
                          <div className="fm-sunlight-metric-row">
                            <Sun
                              size={11}
                              className="fm-sunlight-icon-direct"
                              aria-hidden="true"
                            />
                            <strong className="fm-sunlight-hours">
                              {t("plant.sunlightHoursValue", {
                                hours: directHours,
                              })}
                            </strong>
                          </div>
                          {indirectHours !== null && (
                            <div className="fm-sunlight-metric-row fm-sunlight-metric-indirect">
                              <CloudSun
                                size={11}
                                className="fm-sunlight-icon-indirect"
                                aria-hidden="true"
                              />
                              <span className="fm-sunlight-indirect-hours">
                                {t("plant.sunlightHoursValue", {
                                  hours: indirectHours,
                                })}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {flower.sunlight_estimate.spring_indirect_min !== undefined ? (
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
                    <p className="fm-sunlight-hint">
                      {t("plant.sunlightRecalcIndirectHint")}
                    </p>
                  )}
                  <p className="fm-sunlight-hint">
                    {t("plant.sunlightResetHint")}
                    {location && !location.configured
                      ? ` ${t("plant.sunlightFallbackLocation")}`
                      : ""}
                  </p>
                </>
              ) : (
                <p className="fm-sunlight-hint">
                  {t("plant.sunlightEmpty")}
                  {location && !location.configured
                    ? ` ${t("plant.sunlightFallbackLocation")}`
                    : ""}
                </p>
              )}
            </section>
          )}

          {/* 3. Watering Schedule & Soil Moisture Sensor */}
          <section className="fm-drawer-section">
            <h3 className="fm-drawer-section-title">
              {t("plant.scheduleTitle")}
            </h3>

            <div className="fm-form-grid">
              <label className="fm-form-field">
                <span>{t("plant.intervalDays")}</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  step={1}
                  className="fm-input"
                  placeholder={t("plant.intervalPlaceholder")}
                  value={intervalDraft}
                  onChange={(e) => setIntervalDraft(e.target.value)}
                />
              </label>

              <label className="fm-form-field">
                <span>{t("plant.dueSoonHours")}</span>
                <input
                  type="number"
                  min={0}
                  max={168}
                  step={1}
                  className="fm-input"
                  value={dueSoonDraft}
                  onChange={(e) => setDueSoonDraft(e.target.value)}
                />
              </label>

              <label className="fm-form-field fm-form-field-full">
                <span>{t("plant.moistureSensor")}</span>
                <select
                  className="fm-select"
                  value={moistureEntityDraft}
                  onChange={(e) => setMoistureEntityDraft(e.target.value)}
                >
                  <option value="">{t("plant.moistureNone")}</option>
                  {moistureSensors.map((sensor) => (
                    <option key={sensor.entity_id} value={sensor.entity_id}>
                      {sensor.friendly_name} ({sensor.state}
                      {sensor.unit_of_measurement ?? ""})
                    </option>
                  ))}
                </select>
              </label>

              {moistureEntityDraft && (
                <label className="fm-form-field fm-form-field-full">
                  <span>
                    {t("plant.moistureThreshold")}
                    {status?.moisture_value !== null &&
                    status?.moisture_value !== undefined
                      ? ` · ${t("summary.moisture")}: ${status.moisture_value}%`
                      : ""}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    className="fm-input"
                    value={moistureThresholdDraft}
                    onChange={(e) => setMoistureThresholdDraft(e.target.value)}
                  />
                </label>
              )}

              <label className="fm-form-field">
                <span>{t("inspector.flowerHeight")}</span>
                <input
                  type="number"
                  min={MIN_PLANT_HEIGHT_M}
                  max={MAX_PLANT_HEIGHT_M}
                  step={0.05}
                  className="fm-input"
                  value={heightDraft}
                  onChange={(e) => setHeightDraft(e.target.value)}
                />
              </label>

              <div className="fm-form-field fm-form-field-full">
                <label className="fm-form-field">
                  <span>{t("plant.elevationLabel")}</span>
                  <input
                    type="number"
                    min={0}
                    max={2.5}
                    step={0.05}
                    className="fm-input"
                    value={zDraft}
                    onChange={(e) => setZDraft(e.target.value)}
                  />
                </label>
                <div className="fm-preset-row">
                  {(
                    [
                      [0, "plant.elevationPresetFloor"],
                      [0.75, "plant.elevationPresetTable"],
                      [0.9, "plant.elevationPresetSill"],
                      [1.5, "plant.elevationPresetShelf"],
                    ] as const
                  ).map(([presetM, labelKey]) => {
                    const isActive = Math.abs((flower.z ?? 0) - presetM) < 0.01;
                    return (
                      <button
                        key={presetM}
                        type="button"
                        className={`fm-preset-chip ${isActive ? "fm-preset-chip-active" : ""}`}
                        onClick={() => {
                          setZDraft(presetM.toFixed(2));
                          void onUpsertFlower(
                            buildUpsertPayload({ z: presetM }),
                          );
                        }}
                      >
                        {t(labelKey)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <button
                type="button"
                className="fm-btn"
                onClick={() => void handleSaveSchedule()}
              >
                <Check size={14} aria-hidden="true" />
                <span>{t("plant.saveSchedule")}</span>
              </button>
            </div>
          </section>

          {/* 4. Log Watering & History with Undo */}
          <section className="fm-drawer-section">
            <h3 className="fm-drawer-section-title">
              {t("plant.historyTitle")}
            </h3>

            <div className="fm-water-row">
              <input
                type="text"
                className="fm-input"
                placeholder={t("plant.waterNotePlaceholder")}
                value={waterNote}
                onChange={(e) => setWaterNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleWaterNow();
                }}
              />
              <button
                type="button"
                className="fm-btn fm-btn-primary"
                onClick={() => void handleWaterNow()}
              >
                <Droplets size={14} aria-hidden="true" />
                <span>{t("summary.waterNow")}</span>
              </button>
            </div>

            {historyNewestFirst.length === 0 ? (
              <p className="fm-quickmenu-sub">{t("plant.historyEmpty")}</p>
            ) : (
              <ul className="fm-history-list">
                {historyNewestFirst.map((ev) => (
                  <li key={ev.id} className="fm-history-item">
                    <div>
                      <span>{formatDateTime(ev.timestamp, language)}</span>
                      {ev.note && (
                        <span className="fm-history-note">{ev.note}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="fm-btn"
                      onClick={() => void onUnwaterFlower(flower.id, ev.id)}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      <span>{t("plant.undoWatering")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}
