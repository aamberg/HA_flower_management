import { Droplets, RotateCcw } from "lucide-react";
import { useMemo } from "react";
import type { ApiClient } from "./api/ApiClient";
import type {
  ComputedFlowerStatus,
  Language,
  ThemeMode,
  ViewMode,
} from "./api/types";
import { TopBar } from "./components/TopBar";
import { FloorplanEditor2D } from "./components/editor/FloorplanEditor2D";
import { createTranslator, type Translator } from "./i18n";
import { useFlowerStore } from "./state/useFlowerStore";

export interface AppProps {
  client: ApiClient;
  theme: ThemeMode;
  language: Language;
  isDevMode: boolean;
  onToggleTheme?: () => void;
  onToggleLanguage?: () => void;
  onResetDemo?: () => void;
}

function formatScheduleHint(
  status: ComputedFlowerStatus | undefined,
  t: Translator,
): string | null {
  if (!status) return null;
  if (status.reason === "low_moisture") {
    return t("status.lowMoisture");
  }
  if (status.hours_until_water === null) {
    return null;
  }
  if (status.hours_until_water <= 0) {
    return t("summary.overdueBy");
  }
  if (status.hours_until_water < 48) {
    return t("summary.inHours", { hours: Math.ceil(status.hours_until_water) });
  }
  return t("summary.inDays", {
    days: Math.round(status.hours_until_water / 24),
  });
}

function getViewBanner(
  view: ViewMode,
  t: Translator,
): { title: string; subtitle: string } {
  if (view === "3d") {
    return { title: t("shell.3dTitle"), subtitle: t("shell.3dSubtitle") };
  }
  if (view === "pixel") {
    return { title: t("shell.pixelTitle"), subtitle: t("shell.pixelSubtitle") };
  }
  return { title: t("shell.editorTitle"), subtitle: t("shell.editorSubtitle") };
}

export function App({
  client,
  theme,
  language,
  isDevMode,
  onToggleTheme,
  onToggleLanguage,
  onResetDemo,
}: AppProps) {
  const t = useMemo(() => createTranslator(language), [language]);
  const store = useFlowerStore(client);

  const handleAddFloor = () => {
    const floorCount = store.state?.data.floors.length ?? 0;
    const defaultName = `${t("floors.defaultNewName")} ${floorCount + 1}`;
    void store.upsertFloor({ name: defaultName });
  };

  const handleRenameFloor = (floorId: string, name: string) => {
    void store.upsertFloor({ floor_id: floorId, name });
  };

  const handleDeleteFloor = (floorId: string) => {
    void store.deleteFloor(floorId);
  };

  const banner = getViewBanner(store.activeView, t);
  const rooms = store.activeFloor ? Object.values(store.activeFloor.rooms) : [];
  const wallCount = store.activeFloor
    ? Object.keys(store.activeFloor.walls).length
    : 0;

  return (
    <div className="fm-root" data-theme={theme} data-view={store.activeView}>
      <TopBar
        t={t}
        activeView={store.activeView}
        onSelectView={store.setActiveView}
        floors={store.state?.data.floors ?? []}
        activeFloorId={store.activeFloorId}
        onSelectFloor={store.setActiveFloorId}
        onAddFloor={handleAddFloor}
        onRenameFloor={handleRenameFloor}
        onDeleteFloor={handleDeleteFloor}
        activeFloorFlowers={store.activeFloorFlowers}
        flowerStatuses={store.state?.flower_statuses ?? {}}
        isDevMode={isDevMode}
        theme={theme}
        onToggleTheme={onToggleTheme}
        language={language}
        onToggleLanguage={onToggleLanguage}
      />

      {store.error && (
        <div className="fm-error-bar" role="alert">
          {t("app.errorPrefix")} {store.error}
        </div>
      )}

      {store.loading || !store.state || !store.activeFloor ? (
        <main className="fm-main">
          <div className="fm-empty">{t("app.loading")}</div>
        </main>
      ) : store.activeView === "editor" ? (
        <FloorplanEditor2D
          t={t}
          floor={store.activeFloor}
          flowers={store.activeFloorFlowers}
          flowerStatuses={store.state.flower_statuses}
          onSaveFloorplan={store.saveFloorplan}
          onUpsertFlower={store.upsertFlower}
          onDeleteFlower={store.deleteFlower}
          onWaterFlower={(flowerId) =>
            store.waterFlower({ flower_id: flowerId })
          }
          isDevMode={isDevMode}
          onResetDemo={onResetDemo}
        />
      ) : (
        <main className="fm-main">
          <section className="fm-banner">
            <div>
              <h1>{banner.title}</h1>
              <p>{banner.subtitle}</p>
            </div>
            <div className="fm-metrics">
              <div className="fm-metric">
                <div className="fm-metric-value">{rooms.length}</div>
                <div className="fm-metric-label">{t("summary.rooms")}</div>
              </div>
              <div className="fm-metric">
                <div className="fm-metric-value">{wallCount}</div>
                <div className="fm-metric-label">{t("summary.walls")}</div>
              </div>
              <div className="fm-metric">
                <div className="fm-metric-value">
                  {store.activeFloorFlowers.length}
                </div>
                <div className="fm-metric-label">{t("summary.plants")}</div>
              </div>
              {isDevMode && onResetDemo && (
                <button
                  type="button"
                  className="fm-btn"
                  onClick={onResetDemo}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>{t("summary.resetDemo")}</span>
                </button>
              )}
            </div>
          </section>

          {store.activeFloorFlowers.length === 0 ? (
            <div className="fm-empty">{t("summary.noPlants")}</div>
          ) : (
            <section className="fm-grid" aria-label={t("summary.plants")}>
              {store.activeFloorFlowers.map((flower) => {
                const status = store.state?.flower_statuses[flower.id];
                const stateKey = status?.state ?? "unknown";
                const roomName =
                  flower.room_id && store.activeFloor?.rooms[flower.room_id]
                    ? store.activeFloor.rooms[flower.room_id]?.name
                    : t("summary.unassigned");
                const scheduleHint = formatScheduleHint(status, t);

                return (
                  <article key={flower.id} className="fm-card">
                    <div className="fm-card-header">
                      <div>
                        <h2 className="fm-card-title">{flower.name}</h2>
                        <p className="fm-card-sub">
                          {flower.species ? `${flower.species} · ` : ""}
                          {roomName}
                        </p>
                      </div>
                      <span className={`fm-pill fm-pill-${stateKey}`}>
                        {t(`status.${stateKey}`)}
                      </span>
                    </div>

                    <div className="fm-card-meta">
                      <span>
                        {t("summary.diameter")}:{" "}
                        {flower.diameter_m.toFixed(2)} m
                      </span>
                      {status?.moisture_value !== null &&
                        status?.moisture_value !== undefined && (
                          <span>
                            {t("summary.moisture")}: {status.moisture_value}%
                          </span>
                        )}
                      {scheduleHint && (
                        <span>
                          {t("summary.nextWater")}: {scheduleHint}
                        </span>
                      )}
                    </div>

                    <div>
                      <button
                        type="button"
                        className="fm-btn fm-btn-primary"
                        onClick={() =>
                          void store.waterFlower({ flower_id: flower.id })
                        }
                      >
                        <Droplets size={14} aria-hidden="true" />
                        <span>{t("summary.waterNow")}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </section>
          )}
        </main>
      )}
    </div>
  );
}
