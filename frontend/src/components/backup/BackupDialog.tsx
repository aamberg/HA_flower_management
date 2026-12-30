import { DatabaseBackup, Download, Upload, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import type {
  BackupEnvelope,
  ComputedFlowerStatus,
  ExportBackupInput,
  Floor,
  FlowerManagementData,
  ImportBackupInput,
  ImportBackupResult,
} from "../../api/types";
import type { Translator } from "../../i18n";
import { BackupExportTab } from "./BackupExportTab";
import { BackupImportTab } from "./BackupImportTab";

export interface BackupDialogProps {
  t: Translator;
  data: FlowerManagementData;
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  activeFloor: Floor | null;
  onExportBackup: (input?: ExportBackupInput) => Promise<{ backup: BackupEnvelope }>;
  onImportBackup: (input: ImportBackupInput) => Promise<ImportBackupResult>;
  onClose: () => void;
}

type BackupTab = "export" | "import";

export function BackupDialog({
  t,
  data,
  flowerStatuses,
  activeFloor,
  onExportBackup,
  onImportBackup,
  onClose,
}: BackupDialogProps) {
  const [tab, setTab] = useState<BackupTab>("export");
  const titleId = useId();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fm-backup-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="fm-backup-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="fm-backup-header">
          <div className="fm-backup-title-wrap">
            <DatabaseBackup size={18} className="fm-backup-title-icon" aria-hidden="true" />
            <h2 id={titleId} className="fm-backup-title">
              {t("backup.title")}
            </h2>
          </div>
          <button
            type="button"
            className="fm-btn fm-btn-icon"
            onClick={onClose}
            aria-label={t("backup.close")}
            title={t("backup.close")}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="fm-backup-tabs" role="tablist" aria-label={t("backup.title")}>
          <button
            type="button"
            role="tab"
            className="fm-backup-tab"
            aria-selected={tab === "export"}
            onClick={() => setTab("export")}
          >
            <Download size={14} aria-hidden="true" />
            <span>{t("backup.tabExport")}</span>
          </button>
          <button
            type="button"
            role="tab"
            className="fm-backup-tab"
            aria-selected={tab === "import"}
            onClick={() => setTab("import")}
          >
            <Upload size={14} aria-hidden="true" />
            <span>{t("backup.tabImport")}</span>
          </button>
        </div>

        <div className="fm-backup-body">
          {tab === "export" ? (
            <BackupExportTab
              t={t}
              data={data}
              flowerStatuses={flowerStatuses}
              activeFloor={activeFloor}
              onExportBackup={onExportBackup}
            />
          ) : (
            <BackupImportTab t={t} onImportBackup={onImportBackup} onDone={onClose} />
          )}
        </div>
      </div>
    </div>
  );
}
