import {
  Box,
  Check,
  Droplets,
  Flower2,
  Languages,
  Layers,
  Menu,
  Moon,
  PenTool,
  Pencil,
  Plus,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { useState } from "react";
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
  floors,
  activeFloorId,
  onSelectFloor,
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
  const [renamingFloor, setRenamingFloor] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");

  const activeFloor = floors.find((f) => f.id === activeFloorId) ?? null;

  let overdueCount = 0;
  let dueSoonCount = 0;
  for (const flower of allFlowers) {
    const state = flowerStatuses[flower.id]?.state ?? "unknown";
    if (state === "overdue") overdueCount += 1;
    else if (state === "due_soon") dueSoonCount += 1;
  }
  const dueCount = overdueCount + dueSoonCount;

  const startRename = () => {
    if (!activeFloor) return;
    setRenameDraft(activeFloor.name);
    setRenamingFloor(true);
  };

  const commitRename = () => {
    if (activeFloor && renameDraft.trim()) {
      onRenameFloor(activeFloor.id, renameDraft.trim());
    }
    setRenamingFloor(false);
  };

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
        <div className="fm-brand">
          <span className="fm-brand-icon" aria-hidden="true">
            <Flower2 size={20} />
          </span>
          <span className="fm-brand-title">{t("app.title")}</span>
          {isDevMode && (
            <span className="fm-dev-badge">{t("app.devBadge")}</span>
          )}
        </div>

        <nav className="fm-tabs" role="tablist" aria-label={t("app.title")}>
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
        <div className="fm-floor-picker">
          <Layers size={14} className="fm-floor-icon" aria-hidden="true" />
          {renamingFloor && activeFloor ? (
            <form
              className="fm-inline-form"
              onSubmit={(e) => {
                e.preventDefault();
                commitRename();
              }}
            >
              <input
                type="text"
                className="fm-input fm-input-compact"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                aria-label={t("floors.rename")}
                autoFocus
              />
              <button
                type="submit"
                className="fm-btn fm-btn-icon"
                title={t("floors.saveName")}
                aria-label={t("floors.saveName")}
              >
                <Check size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="fm-btn fm-btn-icon"
                onClick={() => setRenamingFloor(false)}
                title={t("floors.cancel")}
                aria-label={t("floors.cancel")}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <>
              <select
                className="fm-select fm-floor-select"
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
                className="fm-btn fm-btn-icon"
                onClick={startRename}
                disabled={!activeFloor}
                title={t("floors.rename")}
                aria-label={t("floors.rename")}
              >
                <Pencil size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="fm-btn fm-btn-icon"
                onClick={() => {
                  if (activeFloor && floors.length > 1) {
                    onDeleteFloor(activeFloor.id);
                  }
                }}
                disabled={!activeFloor || floors.length <= 1}
                title={t("floors.delete")}
                aria-label={t("floors.delete")}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="fm-btn fm-btn-icon"
                onClick={onAddFloor}
                title={t("floors.add")}
                aria-label={t("floors.add")}
              >
                <Plus size={14} aria-hidden="true" />
              </button>
            </>
          )}
        </div>

        {dueCount > 0 && (
          <button
            type="button"
            className={
              overdueCount > 0
                ? "fm-due-pill fm-due-pill-overdue"
                : "fm-due-pill fm-due-pill-due_soon"
            }
            onClick={() => onSelectView("care")}
            aria-label={t("topbar.duePillAria", { count: dueCount })}
            title={t("topbar.duePillAria", { count: dueCount })}
          >
            <Droplets size={13} aria-hidden="true" />
            <span>{t("topbar.duePill", { count: dueCount })}</span>
          </button>
        )}

        {isDevMode && onToggleTheme && (
          <button
            type="button"
            className="fm-btn fm-btn-icon"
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
            className="fm-btn fm-btn-icon fm-lang-btn"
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
