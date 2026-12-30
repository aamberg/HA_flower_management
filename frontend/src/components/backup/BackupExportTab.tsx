import { CheckCircle2, Download, FileJson, FileSpreadsheet, Layers } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  BackupEnvelope,
  ComputedFlowerStatus,
  ExportBackupInput,
  Floor,
  FlowerManagementData,
} from "../../api/types";
import type { Translator } from "../../i18n";
import { buildBackupFilename, downloadTextFile, serializeInventoryCsv } from "./backupHelpers";

export interface BackupExportTabProps {
  t: Translator;
  data: FlowerManagementData;
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  activeFloor: Floor | null;
  onExportBackup: (input?: ExportBackupInput) => Promise<{ backup: BackupEnvelope }>;
}

type ExportStatus =
  | { kind: "idle" }
  | { kind: "exporting"; target: string }
  | { kind: "success"; filename: string }
  | { kind: "error"; message: string };

export function BackupExportTab({
  t,
  data,
  flowerStatuses,
  activeFloor,
  onExportBackup,
}: BackupExportTabProps) {
  const [floorScope, setFloorScope] = useState<"all" | "active">("all");
  const [status, setStatus] = useState<ExportStatus>({ kind: "idle" });
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const busy = status.kind === "exporting";
  const hasMultipleFloors = data.floors.length > 1;

  const runJsonExport = async (
    target: "full" | "floorplan" | "inventory",
    floorId?: string | null,
    floorName?: string | null,
  ) => {
    setStatus({ kind: "exporting", target });
    try {
      const { backup } = await onExportBackup({
        backup_kind: target,
        floor_id: floorId ?? null,
      });
      if (!mountedRef.current) return;
      const filename = buildBackupFilename(target, new Date(), floorName);
      downloadTextFile(filename, JSON.stringify(backup, null, 2), "application/json;charset=utf-8");
      setStatus({ kind: "success", filename });
    } catch (err) {
      if (!mountedRef.current) return;
      setStatus({
        kind: "error",
        message: err instanceof Error ? err.message : t("backup.exportError"),
      });
    }
  };

  const runCsvExport = () => {
    setStatus({ kind: "exporting", target: "inventory_csv" });
    try {
      const csv = serializeInventoryCsv(data, flowerStatuses);
      const filename = buildBackupFilename("inventory_csv", new Date());
      downloadTextFile(filename, csv, "text/csv;charset=utf-8");
      setStatus({ kind: "success", filename });
    } catch (err) {
      setStatus({
        kind: "error",
        message: err instanceof Error ? err.message : t("backup.exportError"),
      });
    }
  };

  return (
    <div className="fm-backup-section">
      <p className="fm-backup-intro">{t("backup.exportIntro")}</p>

      <div className="fm-backup-card">
        <div className="fm-backup-card-body">
          <div className="fm-backup-card-icon" aria-hidden="true">
            <FileJson size={18} />
          </div>
          <div className="fm-backup-card-text">
            <div className="fm-backup-card-title">{t("backup.exportFullTitle")}</div>
            <div className="fm-backup-card-desc">{t("backup.exportFullDesc")}</div>
          </div>
        </div>
        <button
          type="button"
          className="fm-btn fm-btn-primary"
          disabled={busy}
          onClick={() => void runJsonExport("full")}
        >
          <Download size={14} aria-hidden="true" />
          <span>{t("backup.downloadJson")}</span>
        </button>
      </div>

      <div className="fm-backup-card fm-backup-card-stacked">
        <div className="fm-backup-card-row">
          <div className="fm-backup-card-body">
            <div className="fm-backup-card-icon" aria-hidden="true">
              <Layers size={18} />
            </div>
            <div className="fm-backup-card-text">
              <div className="fm-backup-card-title">{t("backup.exportFloorplanTitle")}</div>
              <div className="fm-backup-card-desc">{t("backup.exportFloorplanDesc")}</div>
            </div>
          </div>
          <button
            type="button"
            className="fm-btn"
            disabled={busy || (floorScope === "active" && !activeFloor)}
            onClick={() => {
              const singleFloor = floorScope === "active" ? activeFloor : null;
              void runJsonExport("floorplan", singleFloor?.id ?? null, singleFloor?.name ?? null);
            }}
          >
            <Download size={14} aria-hidden="true" />
            <span>{t("backup.downloadJson")}</span>
          </button>
        </div>

        {hasMultipleFloors && (
          <div
            className="fm-backup-scope-row"
            role="radiogroup"
            aria-label={t("backup.scopeLabel")}
          >
            <button
              type="button"
              role="radio"
              aria-checked={floorScope === "all"}
              className={
                floorScope === "all"
                  ? "fm-backup-seg-btn fm-backup-seg-btn-active"
                  : "fm-backup-seg-btn"
              }
              onClick={() => setFloorScope("all")}
            >
              {t("backup.scopeAllFloors")}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={floorScope === "active"}
              className={
                floorScope === "active"
                  ? "fm-backup-seg-btn fm-backup-seg-btn-active"
                  : "fm-backup-seg-btn"
              }
              disabled={!activeFloor}
              onClick={() => setFloorScope("active")}
            >
              {activeFloor
                ? t("backup.scopeActiveFloor", { floor: activeFloor.name })
                : t("backup.scopeActiveFloorFallback")}
            </button>
          </div>
        )}
      </div>

      <div className="fm-backup-card">
        <div className="fm-backup-card-body">
          <div className="fm-backup-card-icon" aria-hidden="true">
            <FileJson size={18} />
          </div>
          <div className="fm-backup-card-text">
            <div className="fm-backup-card-title">{t("backup.exportInventoryJsonTitle")}</div>
            <div className="fm-backup-card-desc">{t("backup.exportInventoryJsonDesc")}</div>
          </div>
        </div>
        <button
          type="button"
          className="fm-btn"
          disabled={busy}
          onClick={() => void runJsonExport("inventory")}
        >
          <Download size={14} aria-hidden="true" />
          <span>{t("backup.downloadJson")}</span>
        </button>
      </div>

      <div className="fm-backup-card">
        <div className="fm-backup-card-body">
          <div className="fm-backup-card-icon" aria-hidden="true">
            <FileSpreadsheet size={18} />
          </div>
          <div className="fm-backup-card-text">
            <div className="fm-backup-card-title">{t("backup.exportInventoryCsvTitle")}</div>
            <div className="fm-backup-card-desc">{t("backup.exportInventoryCsvDesc")}</div>
          </div>
        </div>
        <button type="button" className="fm-btn" disabled={busy} onClick={runCsvExport}>
          <Download size={14} aria-hidden="true" />
          <span>{t("backup.downloadCsv")}</span>
        </button>
      </div>

      {status.kind === "success" && (
        <div className="fm-backup-banner fm-backup-banner-ok" role="status">
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>{t("backup.exportSuccess", { filename: status.filename })}</span>
        </div>
      )}

      {status.kind === "error" && (
        <div className="fm-backup-banner fm-backup-banner-error" role="alert">
          <span>{status.message}</span>
        </div>
      )}
    </div>
  );
}
