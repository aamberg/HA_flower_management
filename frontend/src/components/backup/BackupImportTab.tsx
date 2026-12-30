import { CheckCircle2, FileUp, Loader2, XCircle } from "lucide-react";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import type {
  BackupConflictStrategy,
  BackupImportMode,
  ImportBackupInput,
  ImportBackupResult,
} from "../../api/types";
import type { Translator } from "../../i18n";
import { BackupImportPreview } from "./BackupImportPreview";
import { parseBackupJsonText, validateImportFileSize } from "./backupHelpers";

export interface BackupImportTabProps {
  t: Translator;
  onImportBackup: (input: ImportBackupInput) => Promise<ImportBackupResult>;
  onImportApplied?: () => void;
  onDone: () => void;
}

type FileErrorReason = "too_large" | "invalid_json" | "not_object" | "read_failed";

type ImportPhase =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "file_error"; reason: FileErrorReason }
  | { kind: "validating"; fileName: string; backup: Record<string, unknown> }
  | {
      kind: "preview";
      fileName: string;
      backup: Record<string, unknown>;
      result: ImportBackupResult;
    }
  | {
      kind: "applying";
      fileName: string;
      backup: Record<string, unknown>;
      result: ImportBackupResult;
    }
  | { kind: "applied"; fileName: string; result: ImportBackupResult }
  | {
      kind: "error";
      fileName: string;
      message: string;
      backup?: Record<string, unknown>;
      result?: ImportBackupResult;
    };

function getFileErrorMessage(t: Translator, reason: FileErrorReason): string {
  switch (reason) {
    case "too_large":
      return t("backup.errorTooLarge");
    case "invalid_json":
      return t("backup.errorInvalidJson");
    case "not_object":
      return t("backup.errorNotObject");
    case "read_failed":
      return t("backup.errorReadFailed");
  }
}

function getApplicableBackup(
  phase: ImportPhase,
): { fileName: string; backup: Record<string, unknown>; result: ImportBackupResult } | null {
  if (phase.kind === "preview" && phase.result.valid) {
    return phase;
  }
  if (phase.kind === "error" && phase.backup && phase.result?.valid) {
    return { fileName: phase.fileName, backup: phase.backup, result: phase.result };
  }
  return null;
}

export function BackupImportTab({
  t,
  onImportBackup,
  onImportApplied,
  onDone,
}: BackupImportTabProps) {
  const [phase, setPhase] = useState<ImportPhase>({ kind: "idle" });
  const [mode, setMode] = useState<BackupImportMode>("merge");
  const [conflictStrategy, setConflictStrategy] = useState<BackupConflictStrategy>("keep");
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const runDryRun = async (
    fileName: string,
    backup: Record<string, unknown>,
    nextMode: BackupImportMode,
    nextStrategy: BackupConflictStrategy,
  ) => {
    const seq = ++requestSeqRef.current;
    setPhase({ kind: "validating", fileName, backup });
    try {
      const result = await onImportBackup({
        backup,
        mode: nextMode,
        conflict_strategy: nextStrategy,
        dry_run: true,
      });
      if (!mountedRef.current || requestSeqRef.current !== seq) return;
      setPhase({ kind: "preview", fileName, backup, result });
    } catch (err) {
      if (!mountedRef.current || requestSeqRef.current !== seq) return;
      setPhase({
        kind: "error",
        fileName,
        backup,
        message: err instanceof Error ? err.message : t("backup.importFailed"),
      });
    }
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setReplaceConfirmed(false);
    const sizeCheck = validateImportFileSize(file.size);
    if (!sizeCheck.ok) {
      setPhase({ kind: "file_error", reason: sizeCheck.reason });
      return;
    }

    setPhase({ kind: "reading" });
    const seq = ++requestSeqRef.current;
    let text: string;
    try {
      text = await file.text();
    } catch {
      if (!mountedRef.current || requestSeqRef.current !== seq) return;
      setPhase({ kind: "file_error", reason: "read_failed" });
      return;
    }
    if (!mountedRef.current || requestSeqRef.current !== seq) return;

    const parsed = parseBackupJsonText(text);
    if (!parsed.ok) {
      setPhase({ kind: "file_error", reason: parsed.reason });
      return;
    }

    setMode("merge");
    setConflictStrategy("keep");
    await runDryRun(file.name, parsed.data, "merge", "keep");
  };

  const revalidateIfLoaded = (nextMode: BackupImportMode, nextStrategy: BackupConflictStrategy) => {
    if ((phase.kind === "preview" || phase.kind === "error") && phase.backup) {
      void runDryRun(phase.fileName, phase.backup, nextMode, nextStrategy);
    }
  };

  const handleModeChange = (nextMode: BackupImportMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setReplaceConfirmed(false);
    revalidateIfLoaded(nextMode, conflictStrategy);
  };

  const handleStrategyChange = (nextStrategy: BackupConflictStrategy) => {
    if (nextStrategy === conflictStrategy) return;
    setConflictStrategy(nextStrategy);
    revalidateIfLoaded(mode, nextStrategy);
  };

  const handleApply = async () => {
    const target = getApplicableBackup(phase);
    if (!target) return;
    if (mode === "replace" && !replaceConfirmed) return;

    const seq = ++requestSeqRef.current;
    const { fileName, backup, result: previewResult } = target;
    setPhase({ kind: "applying", fileName, backup, result: previewResult });
    try {
      const appliedResult = await onImportBackup({
        backup,
        mode,
        conflict_strategy: conflictStrategy,
        dry_run: false,
      });
      if (!mountedRef.current || requestSeqRef.current !== seq) return;
      if (!appliedResult.valid) {
        setPhase({ kind: "preview", fileName, backup, result: appliedResult });
        return;
      }
      if (appliedResult.applied) {
        onImportApplied?.();
      }
      setPhase({ kind: "applied", fileName, result: appliedResult });
    } catch (err) {
      if (!mountedRef.current || requestSeqRef.current !== seq) return;
      setPhase({
        kind: "error",
        fileName,
        backup,
        result: previewResult,
        message: err instanceof Error ? err.message : t("backup.importFailed"),
      });
    }
  };

  const handleReset = () => {
    requestSeqRef.current += 1;
    setPhase({ kind: "idle" });
    setReplaceConfirmed(false);
    setMode("merge");
    setConflictStrategy("keep");
  };

  const busy = phase.kind === "reading" || phase.kind === "validating" || phase.kind === "applying";
  const previewResult =
    phase.kind === "preview" || phase.kind === "applying" || phase.kind === "error"
      ? (phase.result ?? null)
      : null;
  const canApply = Boolean(getApplicableBackup(phase)) && (mode === "merge" || replaceConfirmed);
  const pickerLabel =
    phase.kind === "idle" || phase.kind === "file_error"
      ? t("backup.chooseFile")
      : t("backup.chooseAnotherFile");

  return (
    <div className="fm-backup-section">
      <p className="fm-backup-intro">{t("backup.importIntro")}</p>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="fm-backup-file-input"
        onChange={(e) => void handleFileChange(e)}
      />

      {phase.kind === "applied" ? (
        <div className="fm-backup-applied">
          <div className="fm-backup-banner fm-backup-banner-ok" role="status">
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>{t("backup.importSuccess", { filename: phase.fileName })}</span>
          </div>
          <p className="fm-backup-meta-line">
            {t("backup.importAppliedSummary", {
              floors: phase.result.counts.floors,
              flowers: phase.result.counts.flowers,
              placeables: phase.result.counts.placeables,
            })}
          </p>
          <div className="fm-backup-footer-actions">
            <button type="button" className="fm-btn" onClick={handleReset}>
              {t("backup.importAnother")}
            </button>
            <button type="button" className="fm-btn fm-btn-primary" onClick={onDone}>
              {t("backup.done")}
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="fm-backup-picker-row">
            <button
              type="button"
              className="fm-btn"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp size={15} aria-hidden="true" />
              <span>{pickerLabel}</span>
            </button>
            {"fileName" in phase && (
              <span className="fm-backup-filename" title={phase.fileName}>
                {phase.fileName}
              </span>
            )}
          </div>

          {phase.kind === "file_error" && (
            <div className="fm-backup-banner fm-backup-banner-error" role="alert">
              <XCircle size={15} aria-hidden="true" />
              <span>{getFileErrorMessage(t, phase.reason)}</span>
            </div>
          )}

          {(phase.kind === "reading" || phase.kind === "validating") && (
            <div className="fm-backup-banner fm-backup-banner-neutral" role="status">
              <Loader2 size={15} className="fm-spin" aria-hidden="true" />
              <span>
                {phase.kind === "reading" ? t("backup.readingFile") : t("backup.validatingFile")}
              </span>
            </div>
          )}

          {phase.kind === "error" && (
            <div className="fm-backup-banner fm-backup-banner-error" role="alert">
              <XCircle size={15} aria-hidden="true" />
              <span>{phase.message}</span>
            </div>
          )}

          {previewResult && (
            <BackupImportPreview
              t={t}
              result={previewResult}
              mode={mode}
              conflictStrategy={conflictStrategy}
              replaceConfirmed={replaceConfirmed}
              applying={phase.kind === "applying"}
              canApply={canApply}
              onModeChange={handleModeChange}
              onStrategyChange={handleStrategyChange}
              onReplaceConfirmedChange={setReplaceConfirmed}
              onReset={handleReset}
              onApply={() => void handleApply()}
            />
          )}
        </>
      )}
    </div>
  );
}
