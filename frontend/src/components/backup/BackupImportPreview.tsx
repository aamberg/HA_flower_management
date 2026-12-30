import { AlertTriangle, Loader2, XCircle } from "lucide-react";
import type { BackupConflictStrategy, BackupImportMode, ImportBackupResult } from "../../api/types";
import type { Translator } from "../../i18n";
import { getTotalConflicts } from "./backupHelpers";

export interface BackupImportPreviewProps {
  t: Translator;
  result: ImportBackupResult;
  mode: BackupImportMode;
  conflictStrategy: BackupConflictStrategy;
  replaceConfirmed: boolean;
  applying: boolean;
  canApply: boolean;
  onModeChange: (mode: BackupImportMode) => void;
  onStrategyChange: (strategy: BackupConflictStrategy) => void;
  onReplaceConfirmedChange: (confirmed: boolean) => void;
  onReset: () => void;
  onApply: () => void;
}

export function BackupImportPreview({
  t,
  result,
  mode,
  conflictStrategy,
  replaceConfirmed,
  applying,
  canApply,
  onModeChange,
  onStrategyChange,
  onReplaceConfirmedChange,
  onReset,
  onApply,
}: BackupImportPreviewProps) {
  const totalConflicts = getTotalConflicts(result.conflicts);

  return (
    <div className="fm-backup-preview">
      <BackupMetadataRow t={t} result={result} />
      <BackupCountsGrid t={t} result={result} />

      <div className="fm-backup-control-group">
        <span className="fm-backup-control-label">{t("backup.modeLabel")}</span>
        <div className="fm-backup-scope-row" role="radiogroup" aria-label={t("backup.modeLabel")}>
          <button
            type="button"
            role="radio"
            aria-checked={mode === "merge"}
            disabled={applying}
            className={
              mode === "merge" ? "fm-backup-seg-btn fm-backup-seg-btn-active" : "fm-backup-seg-btn"
            }
            onClick={() => onModeChange("merge")}
          >
            {t("backup.modeMerge")}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === "replace"}
            disabled={applying}
            className={
              mode === "replace"
                ? "fm-backup-seg-btn fm-backup-seg-btn-danger"
                : "fm-backup-seg-btn"
            }
            onClick={() => onModeChange("replace")}
          >
            {t("backup.modeReplace")}
          </button>
        </div>
      </div>

      {mode === "merge" && totalConflicts > 0 && (
        <div className="fm-backup-control-group">
          <span className="fm-backup-control-label">
            {t("backup.conflictsDetected", {
              floors: result.conflicts.floors,
              placeables: result.conflicts.placeables,
              flowers: result.conflicts.flowers,
            })}
          </span>
          <div
            className="fm-backup-scope-row"
            role="radiogroup"
            aria-label={t("backup.conflictStrategyLabel")}
          >
            <button
              type="button"
              role="radio"
              aria-checked={conflictStrategy === "keep"}
              disabled={applying}
              className={
                conflictStrategy === "keep"
                  ? "fm-backup-seg-btn fm-backup-seg-btn-active"
                  : "fm-backup-seg-btn"
              }
              onClick={() => onStrategyChange("keep")}
            >
              {t("backup.conflictKeep")}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={conflictStrategy === "overwrite"}
              disabled={applying}
              className={
                conflictStrategy === "overwrite"
                  ? "fm-backup-seg-btn fm-backup-seg-btn-active"
                  : "fm-backup-seg-btn"
              }
              onClick={() => onStrategyChange("overwrite")}
            >
              {t("backup.conflictOverwrite")}
            </button>
          </div>
        </div>
      )}

      {result.warnings.length > 0 && (
        <div className="fm-backup-banner fm-backup-banner-warn" role="status">
          <AlertTriangle size={15} aria-hidden="true" />
          <ul className="fm-backup-list">
            {result.warnings.map((w) => (
              <li key={`${w.code}:${w.message}`}>{w.message}</li>
            ))}
          </ul>
        </div>
      )}

      {result.errors.length > 0 && (
        <div className="fm-backup-banner fm-backup-banner-error" role="alert">
          <XCircle size={15} aria-hidden="true" />
          <ul className="fm-backup-list">
            {result.errors.map((err) => (
              <li key={`${err.code}:${err.path}:${err.message}`}>
                {err.path ? `${err.path}: ` : ""}
                {err.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {mode === "replace" && result.valid && (
        <div className="fm-backup-replace-box">
          <div className="fm-backup-replace-warning">
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{t("backup.replaceWarning")}</span>
          </div>
          <label className="fm-backup-confirm-check">
            <input
              type="checkbox"
              checked={replaceConfirmed}
              disabled={applying}
              onChange={(e) => onReplaceConfirmedChange(e.target.checked)}
            />
            <span>{t("backup.replaceConfirmLabel")}</span>
          </label>
        </div>
      )}

      <div className="fm-backup-footer-actions">
        <button type="button" className="fm-btn" disabled={applying} onClick={onReset}>
          {t("backup.clear")}
        </button>
        <button
          type="button"
          className={mode === "replace" ? "fm-btn fm-btn-danger" : "fm-btn fm-btn-primary"}
          disabled={!canApply}
          onClick={onApply}
        >
          {applying ? (
            <>
              <Loader2 size={14} className="fm-spin" aria-hidden="true" />
              <span>{t("backup.applying")}</span>
            </>
          ) : mode === "replace" ? (
            <span>{t("backup.applyReplace")}</span>
          ) : (
            <span>{t("backup.applyMerge")}</span>
          )}
        </button>
      </div>
    </div>
  );
}

function getBackupKindLabel(t: Translator, kind: ImportBackupResult["backup_kind"]): string {
  switch (kind) {
    case "full":
      return t("backup.kindFull");
    case "floorplan":
      return t("backup.kindFloorplan");
    case "inventory":
      return t("backup.kindInventory");
    default:
      return t("backup.kindUnknown");
  }
}

function BackupMetadataRow({ t, result }: { t: Translator; result: ImportBackupResult }) {
  return (
    <div className="fm-backup-meta-grid">
      <div className="fm-backup-meta-cell">
        <span className="fm-backup-meta-label">{t("backup.metaKind")}</span>
        <span className="fm-backup-meta-value">{getBackupKindLabel(t, result.backup_kind)}</span>
      </div>
      <div className="fm-backup-meta-cell">
        <span className="fm-backup-meta-label">{t("backup.metaSchema")}</span>
        <span className="fm-backup-meta-value">
          {result.schema_version !== null ? `v${result.schema_version}` : "—"}
        </span>
      </div>
      <div className="fm-backup-meta-cell">
        <span className="fm-backup-meta-label">{t("backup.metaExportedAt")}</span>
        <span className="fm-backup-meta-value">
          {result.exported_at ? result.exported_at.slice(0, 19).replace("T", " ") : "—"}
        </span>
      </div>
    </div>
  );
}

function BackupCountsGrid({ t, result }: { t: Translator; result: ImportBackupResult }) {
  const items = [
    { label: t("backup.countFloors"), value: result.counts.floors },
    { label: t("backup.countRooms"), value: result.counts.rooms },
    { label: t("backup.countZones"), value: result.counts.zones },
    { label: t("backup.countWalls"), value: result.counts.walls },
    { label: t("backup.countOpenings"), value: result.counts.openings },
    { label: t("backup.countPlaceables"), value: result.counts.placeables },
    { label: t("backup.countFlowers"), value: result.counts.flowers },
  ];

  return (
    <div className="fm-backup-counts-grid">
      {items.map((item) => (
        <div key={item.label} className="fm-backup-count-chip">
          <span className="fm-backup-count-value">{item.value}</span>
          <span className="fm-backup-count-label">{item.label}</span>
        </div>
      ))}
    </div>
  );
}
