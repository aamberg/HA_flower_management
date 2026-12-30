import { ClipboardList, DatabaseBackup, MoreVertical } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Translator } from "../i18n";

export interface TopBarToolsMenuProps {
  t: Translator;
  onOpenBackup: () => void;
  onOpenSitterGuide: () => void;
}

export function TopBarToolsMenu({ t, onOpenBackup, onOpenSitterGuide }: TopBarToolsMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const container = containerRef.current;
      if (!container) return;
      if (!event.composedPath().includes(container)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const handleOpenBackup = () => {
    setOpen(false);
    onOpenBackup();
  };

  const handleOpenSitterGuide = () => {
    setOpen(false);
    onOpenSitterGuide();
  };

  return (
    <div className="fm-tools-menu" ref={containerRef}>
      <button
        ref={triggerRef}
        type="button"
        className="fm-btn fm-btn-icon fm-tools-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("tools.buttonAria")}
        title={t("tools.buttonAria")}
        onClick={() => setOpen((prev) => !prev)}
      >
        <MoreVertical size={16} aria-hidden="true" />
      </button>

      {open && (
        <div className="fm-tools-popover" role="menu" aria-label={t("tools.menuAria")}>
          <button
            type="button"
            role="menuitem"
            className="fm-tools-item"
            onClick={handleOpenSitterGuide}
          >
            <ClipboardList size={15} className="fm-tools-item-icon" aria-hidden="true" />
            <span className="fm-tools-item-label">{t("tools.sitterGuide")}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="fm-tools-item"
            onClick={handleOpenBackup}
          >
            <DatabaseBackup size={15} className="fm-tools-item-icon" aria-hidden="true" />
            <span className="fm-tools-item-label">{t("tools.backupExport")}</span>
          </button>
        </div>
      )}
    </div>
  );
}
