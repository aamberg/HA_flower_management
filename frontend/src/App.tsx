import { useMemo, useState } from "react";
import type { ApiClient } from "./api/ApiClient";
import type { Flower, Language, ThemeMode } from "./api/types";
import { TopBar } from "./components/TopBar";
import { FloorplanEditor2D } from "./components/editor/FloorplanEditor2D";
import { FlowerDetailsDrawer } from "./components/plant/FlowerDetailsDrawer";
import { FlowerQuickMenu } from "./components/plant/FlowerQuickMenu";
import { SceneView3D } from "./components/three/SceneView3D";
import { createTranslator } from "./i18n";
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
    if (flower.zone_id && floor?.zones?.[flower.zone_id]) {
      return floor.zones[flower.zone_id]!.name;
    }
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
      height_m: flower.height_m ?? null,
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
      height_m: flower.height_m ?? null,
      watering_interval_days: flower.watering_interval_days,
      due_soon_hours: flower.due_soon_hours,
      moisture_entity_id: flower.moisture_entity_id,
      moisture_low_threshold: flower.moisture_low_threshold,
      care_info: flower.care_info,
    });
  };

  const handleResizeFlowerHeight = async (flower: Flower, heightM: number) => {
    await store.upsertFlower({
      flower_id: flower.id,
      floor_id: flower.floor_id,
      name: flower.name,
      species: flower.species ?? null,
      x: flower.x,
      y: flower.y,
      z: flower.z,
      diameter_m: flower.diameter_m,
      height_m: heightM,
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
          placeables={store.activeFloorPlaceables}
          flowerStatuses={store.state.flower_statuses}
          roomClimate={store.state.room_climate ?? {}}
          zoneClimate={store.state.zone_climate ?? {}}
          temperatureSensors={store.listClimateSensors("temperature")}
          humiditySensors={store.listClimateSensors("humidity")}
          onSaveFloorplan={store.saveFloorplan}
          onUpsertFlower={store.upsertFlower}
          onDeleteFlower={store.deleteFlower}
          onUpsertPlaceable={store.upsertPlaceable}
          onDeletePlaceable={store.deletePlaceable}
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
      ) : (
        <SceneView3D
          t={t}
          floor={store.activeFloor}
          flowers={store.activeFloorFlowers}
          placeables={store.activeFloorPlaceables}
          flowerStatuses={store.state.flower_statuses}
          roomClimate={store.state.room_climate ?? {}}
          zoneClimate={store.state.zone_climate ?? {}}
          theme={theme}
          onOpenFlowerMenu={(flowerId, anchor) =>
            setQuickMenu({ flowerId, anchor })
          }
        />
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
          onResizeHeight={handleResizeFlowerHeight}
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
