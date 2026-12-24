import { Box, Droplets, PenTool } from "lucide-react";
import type { ComputedFlowerStatus, Flower, ViewMode } from "../api/types";
import type { Translator } from "../i18n";

export interface MobileBottomNavProps {
  t: Translator;
  activeView: ViewMode;
  onSelectView: (view: ViewMode) => void;
  allFlowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
}

export function MobileBottomNav({
  t,
  activeView,
  onSelectView,
  allFlowers,
  flowerStatuses,
}: MobileBottomNavProps) {
  let overdueCount = 0;
  let dueSoonCount = 0;
  for (const flower of allFlowers) {
    const state = flowerStatuses[flower.id]?.state ?? "unknown";
    if (state === "overdue") overdueCount += 1;
    else if (state === "due_soon") dueSoonCount += 1;
  }
  const dueCount = overdueCount + dueSoonCount;

  return (
    <nav
      className="fm-bottom-nav"
      role="tablist"
      aria-label={t("nav.bottomAria")}
    >
      <button
        type="button"
        role="tab"
        className="fm-bottom-tab"
        aria-selected={activeView === "3d"}
        onClick={() => onSelectView("3d")}
      >
        <span className="fm-bottom-tab-icon">
          <Box size={20} aria-hidden="true" />
        </span>
        <span className="fm-bottom-tab-label">{t("views.3d")}</span>
      </button>

      <button
        type="button"
        role="tab"
        className="fm-bottom-tab"
        aria-selected={activeView === "care"}
        onClick={() => onSelectView("care")}
      >
        <span className="fm-bottom-tab-icon">
          <Droplets size={20} aria-hidden="true" />
          {dueCount > 0 && (
            <span
              className={
                overdueCount > 0
                  ? "fm-bottom-badge fm-bottom-badge-overdue"
                  : "fm-bottom-badge"
              }
              aria-label={t("topbar.duePill", { count: dueCount })}
            >
              {dueCount}
            </span>
          )}
        </span>
        <span className="fm-bottom-tab-label">{t("views.care")}</span>
      </button>

      <button
        type="button"
        role="tab"
        className="fm-bottom-tab"
        aria-selected={activeView === "editor"}
        onClick={() => onSelectView("editor")}
      >
        <span className="fm-bottom-tab-icon">
          <PenTool size={20} aria-hidden="true" />
        </span>
        <span className="fm-bottom-tab-label">{t("views.editor")}</span>
      </button>
    </nav>
  );
}
