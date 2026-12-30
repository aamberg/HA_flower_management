import { ShieldAlert, Snowflake } from "lucide-react";
import type { Translator } from "../../i18n";
import {
  MAX_CARE_INTERVAL_DAYS,
  MAX_QUARANTINE_NOTE_LEN,
  MIN_CARE_INTERVAL_DAYS,
} from "./careLifecycleHelpers";

export interface CareLifecycleSetupSectionProps {
  t: Translator;
  flowerId: string;
  fertilizeInterval: string;
  fertilizeWinterPause: boolean;
  rotateInterval: string;
  quarantineActive: boolean;
  quarantineNote: string;
  onChangeFertilizeInterval: (value: string) => void;
  onChangeFertilizeWinterPause: (value: boolean) => void;
  onChangeRotateInterval: (value: string) => void;
  onChangeQuarantineActive: (value: boolean) => void;
  onChangeQuarantineNote: (value: string) => void;
}

export function CareLifecycleSetupSection({
  t,
  flowerId,
  fertilizeInterval,
  fertilizeWinterPause,
  rotateInterval,
  quarantineActive,
  quarantineNote,
  onChangeFertilizeInterval,
  onChangeFertilizeWinterPause,
  onChangeRotateInterval,
  onChangeQuarantineActive,
  onChangeQuarantineNote,
}: CareLifecycleSetupSectionProps) {
  return (
    <>
      <div className="fm-drawer-setup-divider" />

      <h3 className="fm-drawer-section-title">{t("plant.careScheduleTitle")}</h3>

      <div className="fm-form-grid">
        <label className="fm-form-field">
          <span>{t("plant.fertilizeIntervalDays")}</span>
          <input
            type="number"
            min={MIN_CARE_INTERVAL_DAYS}
            max={MAX_CARE_INTERVAL_DAYS}
            step={1}
            className="fm-input"
            placeholder={t("plant.fertilizeIntervalPlaceholder")}
            value={fertilizeInterval}
            onChange={(e) => onChangeFertilizeInterval(e.target.value)}
          />
        </label>

        <label className="fm-form-field">
          <span>{t("plant.rotateIntervalDays")}</span>
          <input
            type="number"
            min={MIN_CARE_INTERVAL_DAYS}
            max={MAX_CARE_INTERVAL_DAYS}
            step={1}
            className="fm-input"
            placeholder={t("plant.rotateIntervalPlaceholder")}
            value={rotateInterval}
            onChange={(e) => onChangeRotateInterval(e.target.value)}
          />
        </label>

        <div className="fm-form-field fm-form-field-full fm-adaptive-toggle-card">
          <label className="fm-adaptive-toggle-row">
            <input
              type="checkbox"
              checked={fertilizeWinterPause}
              onChange={(e) => onChangeFertilizeWinterPause(e.target.checked)}
            />
            <Snowflake size={14} aria-hidden="true" className="fm-lifecycle-winter-icon" />
            <span>{t("plant.fertilizeWinterPauseLabel")}</span>
          </label>
          <p className="fm-adaptive-toggle-hint">{t("plant.fertilizeWinterPauseHint")}</p>
        </div>

        <div
          className={`fm-form-field fm-form-field-full fm-adaptive-toggle-card fm-quarantine-toggle-card ${quarantineActive ? "is-active" : ""}`}
        >
          <label className="fm-adaptive-toggle-row">
            <input
              type="checkbox"
              checked={quarantineActive}
              onChange={(e) => onChangeQuarantineActive(e.target.checked)}
            />
            <ShieldAlert size={14} aria-hidden="true" className="fm-quarantine-toggle-icon" />
            <span>{t("plant.quarantineToggleLabel")}</span>
          </label>
          <p className="fm-adaptive-toggle-hint">{t("plant.quarantineToggleHint")}</p>
          {quarantineActive && (
            <div className="fm-form-field fm-quarantine-note-field">
              <label htmlFor={`fm-quarantine-note-${flowerId}`}>
                {t("plant.quarantineNoteLabel")}
              </label>
              <input
                id={`fm-quarantine-note-${flowerId}`}
                type="text"
                maxLength={MAX_QUARANTINE_NOTE_LEN}
                className="fm-input"
                placeholder={t("plant.quarantineNotePlaceholder")}
                value={quarantineNote}
                onChange={(e) => onChangeQuarantineNote(e.target.value)}
              />
            </div>
          )}
        </div>
      </div>
    </>
  );
}
