import {
  Box,
  Droplets,
  Flower2,
  Languages,
  Menu,
  Moon,
  PenTool,
  Sun,
} from "lucide-react";
import type {
  ComputedFlowerStatus,
  Floor,
  Flower,
  Language,
  ThemeMode,
  ViewMode,
} from "../api/types";
import type { Translator } from "../i18n";
import { FloorSwitcherPopover } from "./FloorSwitcherPopover";

export interface TopBarProps {
  t: Translator;
  activeView: ViewMode;
  onSelectView: (view: ViewMode) => void;
  onStartWateringRun: () => void;
  floors: Floor[];
  activeFloorId: string | null;
  careFloorFilterId: string | null;
  onSelectFloor: (floorId: string) => void;
  onSelectCareFloor: (floorId: string | null) => void;
  onAddFloor: () => void;
  onRenameFloor: (floorId: string, name: string) => void;
  onDeleteFloor: (floorId: string) => void;
  allFlowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  isDevMode: boolean;
  narrow?: boolean;
  onToggleMenu?: () => void;
  theme: ThemeMode;
  onToggleTheme?: () => void;
  language: Language;
  onToggleLanguage?: () => void;
}

export function TopBar({
  t,
  activeView,
  onSelectView,
  onStartWateringRun,
  floors,
  activeFloorId,
  careFloorFilterId,
  onSelectFloor,
  onSelectCareFloor,
  onAddFloor,
  onRenameFloor,
  onDeleteFloor,
  allFlowers,
  flowerStatuses,
  isDevMode,
  narrow = false,
  onToggleMenu,
  theme,
  onToggleTheme,
  language,
  onToggleLanguage,
}: TopBarProps) {
  let overdueCount = 0;
  let dueSoonCount = 0;
  for (const flower of allFlowers) {
    const state = flowerStatuses[flower.id]?.state ?? "unknown";
    if (state === "overdue") overdueCount += 1;
    else if (state === "due_soon") dueSoonCount += 1;
  }
  const dueCount = overdueCount + dueSoonCount;

  return (
    <header className="fm-topbar">
      <div className="fm-topbar-left">
        {narrow && onToggleMenu && (
          <button
            type="button"
            className="fm-menu-btn"
            aria-label={t("app.openMenu")}
            title={t("app.openMenu")}
            onClick={onToggleMenu}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
        )}
        <div className="fm-brand fm-desktop-only">
          <span className="fm-brand-icon" aria-hidden="true">
            <Flower2 size={20} />
          </span>
          <span className="fm-brand-title">{t("app.title")}</span>
          {isDevMode && (
            <span className="fm-dev-badge">{t("app.devBadge")}</span>
          )}
        </div>

        <nav
          className="fm-tabs fm-desktop-only"
          role="tablist"
          aria-label={t("app.title")}
        >
          <button
            type="button"
            role="tab"
            className="fm-tab"
            aria-selected={activeView === "3d"}
            onClick={() => onSelectView("3d")}
          >
            <Box size={14} aria-hidden="true" />
            <span>{t("views.3d")}</span>
          </button>
          <button
            type="button"
            role="tab"
            className="fm-tab"
            aria-selected={activeView === "care"}
            onClick={() => onSelectView("care")}
          >
            <Droplets size={14} aria-hidden="true" />
            <span>{t("views.care")}</span>
            {dueCount > 0 && (
              <span
                className={
                  overdueCount > 0
                    ? "fm-tab-badge fm-tab-badge-overdue"
                    : "fm-tab-badge"
                }
                aria-label={t("topbar.duePill", { count: dueCount })}
              >
                {dueCount}
              </span>
            )}
          </button>
          <button
            type="button"
            role="tab"
            className="fm-tab"
            aria-selected={activeView === "editor"}
            onClick={() => onSelectView("editor")}
          >
            <PenTool size={14} aria-hidden="true" />
            <span>{t("views.editor")}</span>
          </button>
        </nav>
      </div>

      <div className="fm-topbar-right">
        <FloorSwitcherPopover
          t={t}
          floors={floors}
          activeFloorId={activeFloorId}
          showAllFloorsOption={activeView === "care"}
          selectedCareFloorId={careFloorFilterId}
          onSelectFloor={onSelectFloor}
          onSelectCareFloor={onSelectCareFloor}
          onAddFloor={onAddFloor}
          onRenameFloor={onRenameFloor}
          onDeleteFloor={onDeleteFloor}
        />

        {dueCount > 0 && (
          <button
            type="button"
            className={
              overdueCount > 0
                ? "fm-due-pill fm-due-pill-overdue"
                : "fm-due-pill fm-due-pill-due_soon"
            }
            onClick={onStartWateringRun}
            aria-label={t("topbar.startWateringRunAria", { count: dueCount })}
            title={t("topbar.startWateringRunAria", { count: dueCount })}
          >
            <Droplets size={13} aria-hidden="true" />
            <span className="fm-due-pill-text">
              {t("topbar.startWateringRun", { count: dueCount })}
            </span>
            <span className="fm-due-pill-count">{dueCount}</span>
          </button>
        )}

        {isDevMode && onToggleTheme && (
          <button
            type="button"
            className="fm-btn fm-btn-icon fm-desktop-only"
            onClick={onToggleTheme}
            aria-label={t("theme.toggleAria")}
            title={theme === "dark" ? t("theme.light") : t("theme.dark")}
          >
            {theme === "dark" ? (
              <Sun size={14} aria-hidden="true" />
            ) : (
              <Moon size={14} aria-hidden="true" />
            )}
          </button>
        )}

        {isDevMode && onToggleLanguage && (
          <button
            type="button"
            className="fm-btn fm-btn-icon fm-lang-btn fm-desktop-only"
            onClick={onToggleLanguage}
            aria-label={t("lang.toggleAria")}
            title={t("lang.toggleAria")}
          >
            <Languages size={13} aria-hidden="true" />
            <span>{language.toUpperCase()}</span>
          </button>
        )}
      </div>
    </header>
  );
}
