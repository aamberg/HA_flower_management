import { Check, Droplets, Link2, Loader2, Nfc } from "lucide-react";
import type {
  ComputedFlowerStatus,
  Flower,
  MoistureSensorOption,
  PlantArchetype,
} from "../../api/types";
import type { Translator } from "../../i18n";
import { MAX_PLANT_HEIGHT_M, MIN_PLANT_HEIGHT_M } from "../three/plants/plantSizing";
import { CareLifecycleSetupSection } from "./CareLifecycleSetupSection";
import type { FlowerDraftField, FlowerDraftValues } from "./flowerDrawerState";
import {
  type AdaptiveIntervalPreview,
  ELEVATION_PRESETS,
  MAX_DIAMETER_M,
  MIN_DIAMETER_M,
} from "./flowerUpsertHelpers";
import { PlantAppearancePicker } from "./PlantAppearancePicker";

export interface FlowerSetupTabProps {
  t: Translator;
  flower: Flower;
  drafts: FlowerDraftValues;
  updateDraft: <K extends FlowerDraftField>(field: K, value: FlowerDraftValues[K]) => void;
  status: ComputedFlowerStatus | undefined;
  moistureSensors: MoistureSensorOption[];
  adaptivePreview: AdaptiveIntervalPreview | null;
  inferredArchetype: PlantArchetype;
  conflictingNfcFlower: Pick<Flower, "id" | "name" | "nfc_tag_id"> | null;
  nfcSaveError: string | null;
  onClearNfcSaveError: () => void;
  scanningNfc: boolean;
  onToggleScanNfc: () => void;
  onSimulateTagScan?: (tagId: string) => void;
  linkCopied: boolean;
  onCopyPlantLink: () => Promise<void>;
  onApplyElevationPreset: (presetM: number) => Promise<void>;
  savingSetup: boolean;
  onSaveSetup: () => Promise<void>;
}

export function FlowerSetupTab({
  t,
  flower,
  drafts,
  updateDraft,
  status,
  moistureSensors,
  adaptivePreview,
  inferredArchetype,
  conflictingNfcFlower,
  nfcSaveError,
  onClearNfcSaveError,
  scanningNfc,
  onToggleScanNfc,
  onSimulateTagScan,
  linkCopied,
  onCopyPlantLink,
  onApplyElevationPreset,
  savingSetup,
  onSaveSetup,
}: FlowerSetupTabProps) {
  return (
    <section className="fm-drawer-section">
      <h3 className="fm-drawer-section-title">{t("plant.scheduleTitle")}</h3>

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
            value={drafts.interval}
            onChange={(e) => updateDraft("interval", e.target.value)}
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
            value={drafts.dueSoon}
            onChange={(e) => updateDraft("dueSoon", e.target.value)}
          />
        </label>

        <div className="fm-form-field fm-form-field-full fm-adaptive-toggle-card">
          <label className="fm-adaptive-toggle-row">
            <input
              type="checkbox"
              checked={drafts.adaptiveWatering}
              onChange={(e) => updateDraft("adaptiveWatering", e.target.checked)}
            />
            <span>{t("plant.adaptiveWateringLabel")}</span>
          </label>
          <p className="fm-adaptive-toggle-hint">{t("plant.adaptiveWateringHint")}</p>
          {drafts.adaptiveWatering &&
            (adaptivePreview ? (
              <span className="fm-adaptive-preview-pill">
                <Droplets size={12} aria-hidden="true" />
                <span>
                  {t(
                    adaptivePreview.climateApplied
                      ? "plant.adaptiveWateringPreviewClimate"
                      : "plant.adaptiveWateringPreview",
                    {
                      effective: Number(adaptivePreview.effectiveIntervalDays.toFixed(1)),
                      base: Number(adaptivePreview.base.toFixed(1)),
                      season: t(`plant.season.${adaptivePreview.season}`),
                    },
                  )}
                </span>
              </span>
            ) : (
              <p className="fm-adaptive-toggle-hint">{t("plant.adaptiveWateringNeedsInterval")}</p>
            ))}
        </div>

        <label className="fm-form-field fm-form-field-full">
          <span>{t("plant.moistureSensor")}</span>
          <select
            className="fm-select"
            value={drafts.moistureEntity}
            onChange={(e) => updateDraft("moistureEntity", e.target.value)}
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

        {drafts.moistureEntity && (
          <label className="fm-form-field fm-form-field-full">
            <span>
              {t("plant.moistureThreshold")}
              {status?.moisture_value !== null && status?.moisture_value !== undefined
                ? ` · ${t("summary.moisture")}: ${status.moisture_value}%`
                : ""}
            </span>
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              className="fm-input"
              value={drafts.moistureThreshold}
              onChange={(e) => updateDraft("moistureThreshold", e.target.value)}
            />
          </label>
        )}

        <div
          className={`fm-form-field fm-form-field-full fm-adaptive-toggle-card ${!drafts.moistureEntity ? "is-disabled" : ""}`}
        >
          <label className="fm-adaptive-toggle-row">
            <input
              type="checkbox"
              checked={Boolean(drafts.moistureEntity) && drafts.autoWaterDetection}
              disabled={!drafts.moistureEntity}
              onChange={(e) => updateDraft("autoWaterDetection", e.target.checked)}
            />
            <span>{t("plant.autoWaterDetectionLabel")}</span>
          </label>
          <p className="fm-adaptive-toggle-hint">
            {drafts.moistureEntity
              ? t("plant.autoWaterDetectionHint")
              : t("plant.autoWaterDetectionNeedsSensor")}
          </p>
        </div>
      </div>

      <CareLifecycleSetupSection
        t={t}
        flowerId={flower.id}
        fertilizeInterval={drafts.fertilizeInterval}
        fertilizeWinterPause={drafts.fertilizeWinterPause}
        rotateInterval={drafts.rotateInterval}
        quarantineActive={drafts.quarantineActive}
        quarantineNote={drafts.quarantineNote}
        onChangeFertilizeInterval={(val) => updateDraft("fertilizeInterval", val)}
        onChangeFertilizeWinterPause={(val) => updateDraft("fertilizeWinterPause", val)}
        onChangeRotateInterval={(val) => updateDraft("rotateInterval", val)}
        onChangeQuarantineActive={(val) => updateDraft("quarantineActive", val)}
        onChangeQuarantineNote={(val) => updateDraft("quarantineNote", val)}
      />

      <div className="fm-drawer-setup-divider" />

      <h3 className="fm-drawer-section-title">{t("plant.appearanceTitle")}</h3>

      <PlantAppearancePicker
        t={t}
        variant="drawer"
        flowerId={flower.id}
        archetype={drafts.plantArchetype}
        inferredArchetype={inferredArchetype}
        potStyle={drafts.potStyle}
        potColor={drafts.potColor}
        onChangeArchetype={(next) => updateDraft("plantArchetype", next ?? "")}
        onChangePotStyle={(next) => updateDraft("potStyle", next)}
        onChangePotColor={(next) => updateDraft("potColor", next ?? "")}
      />

      <div className="fm-drawer-setup-divider" />

      <h3 className="fm-drawer-section-title">{t("plant.dimensionsTitle")}</h3>

      <div className="fm-form-grid">
        <label className="fm-form-field">
          <span>{t("inspector.flowerDiameter")}</span>
          <input
            type="number"
            min={MIN_DIAMETER_M}
            max={MAX_DIAMETER_M}
            step={0.05}
            className="fm-input"
            value={drafts.diameter}
            onChange={(e) => updateDraft("diameter", e.target.value)}
          />
        </label>

        <label className="fm-form-field">
          <span>{t("inspector.flowerHeight")}</span>
          <input
            type="number"
            min={MIN_PLANT_HEIGHT_M}
            max={MAX_PLANT_HEIGHT_M}
            step={0.05}
            className="fm-input"
            value={drafts.height}
            onChange={(e) => updateDraft("height", e.target.value)}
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
              value={drafts.z}
              onChange={(e) => updateDraft("z", e.target.value)}
            />
          </label>
          <div className="fm-preset-row">
            {ELEVATION_PRESETS.map(([presetM, labelKey]) => {
              const isActive = Math.abs((flower.z ?? 0) - presetM) < 0.01;
              return (
                <button
                  key={presetM}
                  type="button"
                  className={`fm-preset-chip ${isActive ? "fm-preset-chip-active" : ""}`}
                  onClick={() => void onApplyElevationPreset(presetM)}
                >
                  {t(labelKey)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="fm-drawer-setup-divider" />

      <h3 className="fm-drawer-section-title">{t("plant.nfcSectionTitle")}</h3>

      <div className="fm-form-grid">
        <div className="fm-form-field fm-form-field-full">
          <label htmlFor={`fm-nfc-input-${flower.id}`}>{t("plant.nfcTagLabel")}</label>
          <div className="fm-nfc-input-row">
            <input
              id={`fm-nfc-input-${flower.id}`}
              type="text"
              maxLength={128}
              className="fm-input"
              placeholder={t("plant.nfcTagPlaceholder")}
              value={drafts.nfcTag}
              onChange={(e) => {
                updateDraft("nfcTag", e.target.value);
                onClearNfcSaveError();
              }}
            />
            {drafts.nfcTag && (
              <button
                type="button"
                className="fm-btn fm-btn-compact"
                onClick={() => {
                  updateDraft("nfcTag", "");
                  onClearNfcSaveError();
                }}
              >
                {t("plant.nfcClear")}
              </button>
            )}
          </div>
          {(conflictingNfcFlower || nfcSaveError) && (
            <p className="fm-nfc-error" role="alert">
              {conflictingNfcFlower
                ? t("plant.nfcDuplicateError", { name: conflictingNfcFlower.name })
                : nfcSaveError}
            </p>
          )}
          <div className="fm-nfc-actions">
            <button
              type="button"
              className={`fm-btn fm-btn-compact ${scanningNfc ? "fm-btn-primary" : ""}`}
              onClick={onToggleScanNfc}
            >
              <Nfc size={13} aria-hidden="true" />
              <span>{scanningNfc ? t("plant.nfcScanCancel") : t("plant.nfcScan")}</span>
            </button>
            {scanningNfc && onSimulateTagScan && (
              <button
                type="button"
                className="fm-btn fm-btn-compact"
                onClick={() => onSimulateTagScan(`nfc-${flower.id.slice(-6)}`)}
              >
                {t("plant.nfcSimulateScan")}
              </button>
            )}
            <button
              type="button"
              className="fm-btn fm-btn-compact"
              onClick={() => void onCopyPlantLink()}
            >
              {linkCopied ? (
                <Check size={13} aria-hidden="true" />
              ) : (
                <Link2 size={13} aria-hidden="true" />
              )}
              <span>{linkCopied ? t("plant.nfcLinkCopied") : t("plant.nfcCopyLink")}</span>
            </button>
          </div>
          {scanningNfc && (
            <div className="fm-nfc-listening" role="status">
              <Loader2 size={13} className="fm-spin" aria-hidden="true" />
              <span>{t("plant.nfcScanningHint")}</span>
            </div>
          )}
        </div>
      </div>

      <div className="fm-drawer-setup-actions">
        <button
          type="button"
          className="fm-btn fm-btn-primary"
          disabled={savingSetup || Boolean(conflictingNfcFlower)}
          onClick={() => void onSaveSetup()}
        >
          {savingSetup ? (
            <Loader2 size={14} className="fm-spin" aria-hidden="true" />
          ) : (
            <Check size={14} aria-hidden="true" />
          )}
          <span>{t("plant.saveSchedule")}</span>
        </button>
      </div>
    </section>
  );
}
