import { Check, Loader2 } from "lucide-react";
import type { Flower, PlantArchetype } from "../../api/types";
import type { Translator } from "../../i18n";
import { MAX_PLANT_HEIGHT_M, MIN_PLANT_HEIGHT_M } from "../three/plants/plantSizing";
import type { FlowerDraftField, FlowerDraftValues } from "./flowerDrawerState";
import { ELEVATION_PRESETS, MAX_DIAMETER_M, MIN_DIAMETER_M } from "./flowerUpsertHelpers";
import { PlantAppearancePicker } from "./PlantAppearancePicker";

export interface FlowerAppearanceTabProps {
  t: Translator;
  flower: Flower;
  drafts: FlowerDraftValues;
  updateDraft: <K extends FlowerDraftField>(field: K, value: FlowerDraftValues[K]) => void;
  inferredArchetype: PlantArchetype;
  savingAppearance: boolean;
  saveDisabled?: boolean;
  appearanceSaveError: string | null;
  onClearAppearanceSaveError: () => void;
  onSaveAppearance: () => Promise<void>;
}

export function FlowerAppearanceTab({
  t,
  flower,
  drafts,
  updateDraft,
  inferredArchetype,
  savingAppearance,
  saveDisabled = false,
  appearanceSaveError,
  onClearAppearanceSaveError,
  onSaveAppearance,
}: FlowerAppearanceTabProps) {
  const parsedDraftZ = Number.parseFloat(drafts.z);
  const activeZ = Number.isFinite(parsedDraftZ) ? parsedDraftZ : null;

  return (
    <section className="fm-drawer-section">
      <h3 className="fm-drawer-section-title">{t("plant.appearanceTitle")}</h3>

      <PlantAppearancePicker
        t={t}
        variant="drawer"
        flowerId={flower.id}
        archetype={drafts.plantArchetype}
        inferredArchetype={inferredArchetype}
        potStyle={drafts.potStyle}
        potColor={drafts.potColor}
        onChangeArchetype={(next) => {
          updateDraft("plantArchetype", next ?? "");
          onClearAppearanceSaveError();
        }}
        onChangePotStyle={(next) => {
          updateDraft("potStyle", next);
          onClearAppearanceSaveError();
        }}
        onChangePotColor={(next) => {
          updateDraft("potColor", next ?? "");
          onClearAppearanceSaveError();
        }}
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
            onChange={(e) => {
              updateDraft("diameter", e.target.value);
              onClearAppearanceSaveError();
            }}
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
            onChange={(e) => {
              updateDraft("height", e.target.value);
              onClearAppearanceSaveError();
            }}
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
              onChange={(e) => {
                updateDraft("z", e.target.value);
                onClearAppearanceSaveError();
              }}
            />
          </label>
          <div className="fm-preset-row">
            {ELEVATION_PRESETS.map(([presetM, labelKey]) => {
              const isActive = activeZ !== null && Math.abs(activeZ - presetM) < 0.01;
              return (
                <button
                  key={presetM}
                  type="button"
                  aria-pressed={isActive}
                  className={`fm-preset-chip ${isActive ? "fm-preset-chip-active" : ""}`}
                  onClick={() => {
                    updateDraft("z", presetM.toFixed(2));
                    onClearAppearanceSaveError();
                  }}
                >
                  {t(labelKey)}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {appearanceSaveError && (
        <p className="fm-drawer-save-error" role="alert">
          {appearanceSaveError}
        </p>
      )}

      <div className="fm-drawer-setup-actions">
        <button
          type="button"
          className="fm-btn fm-btn-primary"
          disabled={savingAppearance || saveDisabled}
          onClick={() => void onSaveAppearance()}
        >
          {savingAppearance ? (
            <Loader2 size={14} className="fm-spin" aria-hidden="true" />
          ) : (
            <Check size={14} aria-hidden="true" />
          )}
          <span>{t("plant.saveAppearance")}</span>
        </button>
      </div>
    </section>
  );
}
