import {
  Box,
  Flower2,
  Grid2x2,
  Languages,
  Layers,
  Moon,
  PenTool,
  Plus,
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

export interface TopBarProps {
  t: Translator;
  activeView: ViewMode;
  onSelectView: (view: ViewMode) => void;
  floors: Floor[];
  activeFloorId: string | null;
  onSelectFloor: (floorId: string) => void;
  onAddFloor: () => void;
  activeFloorFlowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  isDevMode: boolean;
  theme: ThemeMode;
  onToggleTheme?: () => void;
  language: Language;
  onToggleLanguage?: () => void;
}

export function TopBar({
  t,
  activeView,
  onSelectView,
  floors,
  activeFloorId,
  onSelectFloor,
  onAddFloor,
  activeFloorFlowers,
  flowerStatuses,
  isDevMode,
  theme,
  onToggleTheme,
  language,
  onToggleLanguage,
}: TopBarProps) {
  let overdue = 0;
  let dueSoon = 0;
  let ok = 0;
  for (const flower of activeFloorFlowers) {
    const state = flowerStatuses[flower.id]?.state ?? "unknown";
    if (state === "overdue") overdue += 1;
    else if (state === "due_soon") dueSoon += 1;
    else if (state === "ok") ok += 1;
  }

  return (
    <header className="fm-topbar">
      <div className="fm-topbar-group">
        <div className="fm-brand">
          <span className="fm-brand-icon" aria-hidden="true">
            <Flower2 size={20} />
          </span>
          <span>{t("app.title")}</span>
          {isDevMode && <span className="fm-dev-badge">{t("app.devBadge")}</span>}
        </div>

        <nav className="fm-tabs" role="tablist" aria-label={t("app.title")}>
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
            aria-selected={activeView === "pixel"}
            onClick={() => onSelectView("pixel")}
          >
            <Grid2x2 size={14} aria-hidden="true" />
            <span>{t("views.pixel")}</span>
          </button>
        </nav>
      </div>

      <div className="fm-topbar-group">
        <div className="fm-floor-picker">
          <Layers size={15} aria-hidden="true" />
          <select
            className="fm-select"
            aria-label={t("floors.label")}
            value={activeFloorId ?? ""}
            onChange={(e) => onSelectFloor(e.target.value)}
          >
            {floors.map((floor) => (
              <option key={floor.id} value={floor.id}>
                {floor.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="fm-btn"
            onClick={onAddFloor}
            title={t("floors.add")}
          >
            <Plus size={14} aria-hidden="true" />
            <span>{t("floors.add")}</span>
          </button>
        </div>

        {overdue > 0 && (
          <span className="fm-pill fm-pill-overdue">
            {overdue} {t("status.overdue")}
          </span>
        )}
        {dueSoon > 0 && (
          <span className="fm-pill fm-pill-due_soon">
            {dueSoon} {t("status.due_soon")}
          </span>
        )}
        {ok > 0 && (
          <span className="fm-pill fm-pill-ok">
            {ok} {t("status.ok")}
          </span>
        )}

        {isDevMode && onToggleTheme && (
          <button
            type="button"
            className="fm-btn"
            onClick={onToggleTheme}
            aria-label={t("theme.toggleAria")}
          >
            {theme === "dark" ? (
              <Sun size={14} aria-hidden="true" />
            ) : (
              <Moon size={14} aria-hidden="true" />
            )}
            <span>{theme === "dark" ? t("theme.light") : t("theme.dark")}</span>
          </button>
        )}

        {isDevMode && onToggleLanguage && (
          <button
            type="button"
            className="fm-btn"
            onClick={onToggleLanguage}
            aria-label={t("lang.toggleAria")}
          >
            <Languages size={14} aria-hidden="true" />
            <span>{language.toUpperCase()}</span>
          </button>
        )}
      </div>
    </header>
  );
}
