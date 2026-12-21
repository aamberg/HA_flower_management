import { Droplets, RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import type { ApiClient } from "./api/ApiClient";
import type {
  ComputedFlowerStatus,
  Flower,
  Language,
  ThemeMode,
  ViewMode,
} from "./api/types";
import { TopBar } from "./components/TopBar";
import { FloorplanEditor2D } from "./components/editor/FloorplanEditor2D";
import { FlowerDetailsDrawer } from "./components/plant/FlowerDetailsDrawer";
import { FlowerQuickMenu } from "./components/plant/FlowerQuickMenu";
import { SceneView3D } from "./components/three/SceneView3D";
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
  const [quickMenu, setQuickMenu] = useState<{
    flowerId: string;
    anchor: { x: number; y: number };
  } | null>(null);
  const [detailsFlowerId, setDetailsFlowerId] = useState<string | null>(null);

  const getRoomNameForFlower = (flower: Flower): string => {
    const floor = store.state?.data.floors.find((f) => f.id === flower.floor_id);
    if (flower.room_id && floor?.rooms[flower.room_id]) {
      return floor.rooms[flower.room_id]!.name;
    }
    return t("summary.unassigned");
  };

  const handleRenameFlower = async (flower: Flower, newName: string) => {
    await store.upsertFlower({
      flower_id: flower.id,
      floor_id: flower.floor_id,
      name: newName,
      species: flower.species ?? null,
      x: flower.x,
      y: flower.y,
      z: flower.z,
      diameter_m: flower.diameter_m,
      watering_interval_days: flower.watering_interval_days,
      due_soon_hours: flower.due_soon_hours,
      moisture_entity_id: flower.moisture_entity_id,
      moisture_low_threshold: flower.moisture_low_threshold,
      care_info: flower.care_info,
    });
  };

  const handleResizeFlower = async (flower: Flower, diameterM: number) => {
    await store.upsertFlower({
      flower_id: flower.id,
      floor_id: flower.floor_id,
      name: flower.name,
      species: flower.species ?? null,
      x: flower.x,
      y: flower.y,
      z: flower.z,
      diameter_m: diameterM,
      watering_interval_days: flower.watering_interval_days,
      due_soon_hours: flower.due_soon_hours,
      moisture_entity_id: flower.moisture_entity_id,
      moisture_low_threshold: flower.moisture_low_threshold,
      care_info: flower.care_info,
    });
  };

  const quickMenuFlower =
    quickMenu && store.state
      ? store.state.data.flowers[quickMenu.flowerId] ?? null
      : null;
  const detailsFlower =
    detailsFlowerId && store.state
      ? store.state.data.flowers[detailsFlowerId] ?? null
      : null;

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
          onOpenFlowerMenu={(flowerId, anchor) =>
            setQuickMenu({ flowerId, anchor })
          }
          onOpenFlowerDetails={(flowerId) => {
            setQuickMenu(null);
            setDetailsFlowerId(flowerId);
          }}
          isDevMode={isDevMode}
          onResetDemo={onResetDemo}
        />
      ) : store.activeView === "3d" ? (
        <SceneView3D
          t={t}
          floor={store.activeFloor}
          flowers={store.activeFloorFlowers}
          flowerStatuses={store.state.flower_statuses}
          theme={theme}
          renderMode="3d"
          onOpenFlowerMenu={(flowerId, anchor) =>
            setQuickMenu({ flowerId, anchor })
          }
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
                  <article
                    key={flower.id}
                    className="fm-card fm-card-clickable"
                    onClick={(e) =>
                      setQuickMenu({
                        flowerId: flower.id,
                        anchor: { x: e.clientX, y: e.clientY },
                      })
                    }
                  >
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
                        onClick={(e) => {
                          e.stopPropagation();
                          void store.waterFlower({ flower_id: flower.id });
                        }}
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

      {quickMenu && quickMenuFlower && (
        <FlowerQuickMenu
          t={t}
          flower={quickMenuFlower}
          roomName={getRoomNameForFlower(quickMenuFlower)}
          status={store.state?.flower_statuses[quickMenuFlower.id]}
          viewMode={store.activeView}
          anchor={quickMenu.anchor}
          onClose={() => setQuickMenu(null)}
          onWaterNow={async (flowerId) => {
            await store.waterFlower({ flower_id: flowerId });
          }}
          onUploadPhoto={async (flowerId, file) => {
            await store.uploadPhoto(flowerId, file);
          }}
          onRename={handleRenameFlower}
          onShowDetails={(flowerId) => {
            setQuickMenu(null);
            setDetailsFlowerId(flowerId);
          }}
          onResizeDiameter={handleResizeFlower}
          onDeleteFlower={async (flowerId) => {
            await store.deleteFlower(flowerId);
            if (detailsFlowerId === flowerId) {
              setDetailsFlowerId(null);
            }
          }}
        />
      )}

      {detailsFlower && (
        <FlowerDetailsDrawer
          t={t}
          language={language}
          flower={detailsFlower}
          roomName={getRoomNameForFlower(detailsFlower)}
          status={store.state?.flower_statuses[detailsFlower.id]}
          aiAvailable={store.state?.ai_available ?? false}
          moistureSensors={store.listMoistureSensors()}
          onClose={() => setDetailsFlowerId(null)}
          onUpsertFlower={store.upsertFlower}
          onWaterFlower={async (flowerId, note) => {
            await store.waterFlower({ flower_id: flowerId, note });
          }}
          onUnwaterFlower={store.unwaterFlower}
          onUploadPhoto={async (flowerId, file) => {
            await store.uploadPhoto(flowerId, file);
          }}
          onDeletePhoto={store.deletePhoto}
          getPhotoUrl={store.getPhotoUrl}
          onAskAi={store.askAi}
        />
      )}
    </div>
  );
}
