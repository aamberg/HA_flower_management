import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ApiClient } from "./api/ApiClient";
import type {
  Flower,
  Language,
  PlaceableItem,
  SaveFloorplanInput,
  ThemeMode,
  UpsertFlowerInput,
  UpsertPlaceableInput,
} from "./api/types";
import { MobileBottomNav } from "./components/MobileBottomNav";
import { TopBar } from "./components/TopBar";
import { BackupDialog } from "./components/backup/BackupDialog";
import { FlowerAiPopover } from "./components/ai/FlowerAiPopover";
import type { FlowerAiSource } from "./components/ai/flowerAiState";
import { CareView } from "./components/care/CareView";
import { PlantSitterDialog } from "./components/sitter/PlantSitterDialog";
import { FloorplanEditor2D } from "./components/editor/FloorplanEditor2D";
import { StarterChecklistCard } from "./components/editor/StarterChecklistCard";
import { FlowerDetailsDrawer, type DrawerTab } from "./components/plant/FlowerDetailsDrawer";
import { resolveFlowerClimate } from "./components/plant/flowerDetailsHelpers";
import { FlowerQuickMenu } from "./components/plant/FlowerQuickMenu";
import { parsePlantDeepLink, type PlantDeepLink } from "./components/plant/plantDeepLink";
import { SceneView3D, type SceneLens } from "./components/three/SceneView3D";
import type { SpotFinderTarget } from "./components/three/spotFinderHelpers";
import { findNextFloorWithDuePlants, getDueFlowersOnFloor } from "./geometry/wateringRun";
import { createTranslator } from "./i18n";
import {
  canRedoFloor,
  canUndoFloor,
  cloneSnapshot,
  createEmptyEditorHistory,
  type EditorHistoryEntry,
  type EditorHistoryState,
  floorToSaveInput,
  flowerToUpsertInput,
  placeableToUpsertInput,
  pushHistoryEntry,
  redoHistory,
  undoHistory,
} from "./state/editorHistory";
import { useFlowerStore } from "./state/useFlowerStore";

export interface AppProps {
  client: ApiClient;
  theme: ThemeMode;
  language: Language;
  isDevMode: boolean;
  narrow?: boolean;
  onToggleMenu?: () => void;
  onToggleTheme?: () => void;
  onToggleLanguage?: () => void;
  onResetDemo?: () => void;
}

export function App({
  client,
  theme,
  language,
  isDevMode,
  narrow = false,
  onToggleMenu,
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
  const [detailsInitialTab, setDetailsInitialTab] = useState<DrawerTab>("overview");
  const [pendingDeepLink, setPendingDeepLink] = useState<PlantDeepLink | null>(() =>
    typeof window !== "undefined" ? parsePlantDeepLink(window.location.search) : null,
  );
  const [sceneLens, setSceneLens] = useState<SceneLens>("overview");
  const [spotFinderTarget, setSpotFinderTarget] = useState<SpotFinderTarget | null>(null);
  const openFlowerDetails = useCallback((flowerId: string, tab: DrawerTab = "overview") => {
    setQuickMenu(null);
    setDetailsInitialTab(tab);
    setDetailsFlowerId(flowerId);
  }, []);

  // Sync deep-link target when browser navigation changes query string
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePopState = () => {
      const target = parsePlantDeepLink(window.location.search);
      if (target) {
        setPendingDeepLink(target);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Resolve pending deep-link once state loads
  useEffect(() => {
    if (!pendingDeepLink || !store.state) return;
    const targetFlower = store.state.data.flowers[pendingDeepLink.flowerId];
    if (targetFlower) {
      store.setActiveFloorId(targetFlower.floor_id);
      setQuickMenu(null);
      setDetailsInitialTab(pendingDeepLink.tab ?? "overview");
      setDetailsFlowerId(targetFlower.id);
    }
    setPendingDeepLink(null);
  }, [pendingDeepLink, store]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: close quick menu whenever active view changes
  useEffect(() => {
    setQuickMenu(null);
  }, [store.activeView]);
  const [careFloorFilterId, setCareFloorFilterId] = useState<string | null>(null);
  const [starterDismissed, setStarterDismissed] = useState(false);
  const [openBlueprintSignal, setOpenBlueprintSignal] = useState(0);
  const [blueprintPopoverOpen, setBlueprintPopoverOpen] = useState(false);
  const [backupDialogOpen, setBackupDialogOpen] = useState(false);
  const [sitterDialogOpen, setSitterDialogOpen] = useState(false);
  const [flowerAiRequest, setFlowerAiRequest] = useState<{
    flowerIds: string[];
    source: FlowerAiSource;
    onClosed?: (outcome: { anySaved: boolean }) => void;
  } | null>(null);
  const [drawerAiRefresh, setDrawerAiRefresh] = useState<{
    flowerId: string;
    seq: number;
  } | null>(null);
  const [editorHistory, setEditorHistory] = useState<EditorHistoryState>(() =>
    createEmptyEditorHistory(),
  );
  const historyRef = useRef<EditorHistoryState>(editorHistory);
  historyRef.current = editorHistory;
  const isReplayingRef = useRef(false);

  const commitHistory = useCallback((next: EditorHistoryState) => {
    historyRef.current = next;
    setEditorHistory(next);
  }, []);

  const recordHistory = useCallback(
    (entry: EditorHistoryEntry) => {
      if (isReplayingRef.current) return;
      commitHistory(pushHistoryEntry(historyRef.current, entry));
    },
    [commitHistory],
  );

  const handleSaveFloorplanWithHistory = useCallback(
    async (input: SaveFloorplanInput) => {
      const floor = store.state?.data.floors.find((f) => f.id === input.floor_id);
      const before = floor ? floorToSaveInput(floor) : null;
      await store.saveFloorplan(input);
      if (before) {
        recordHistory({
          kind: "floorplan",
          floorId: input.floor_id,
          before,
          after: cloneSnapshot(input),
          coalesceKey: `floorplan:${input.floor_id}`,
          timestamp: Date.now(),
        });
      }
    },
    [recordHistory, store],
  );

  const handleUpsertFlowerWithHistory = useCallback(
    async (input: UpsertFlowerInput): Promise<Flower | null> => {
      const existing = input.flower_id ? store.state?.data.flowers[input.flower_id] : undefined;
      const before = existing ? flowerToUpsertInput(existing) : null;
      const saved = await store.upsertFlower(input);
      if (saved) {
        recordHistory({
          kind: "flower_upsert",
          floorId: saved.floor_id,
          flowerId: saved.id,
          before,
          after: flowerToUpsertInput(saved),
          coalesceKey: `flower:${saved.id}`,
          timestamp: Date.now(),
        });
      }
      return saved;
    },
    [recordHistory, store],
  );

  const handleDeleteFlowerWithHistory = useCallback(
    async (flowerId: string) => {
      const existing = store.state?.data.flowers[flowerId];
      const before = existing ? flowerToUpsertInput(existing) : null;
      await store.deleteFlower(flowerId);
      if (existing && before) {
        recordHistory({
          kind: "flower_delete",
          floorId: existing.floor_id,
          flowerId,
          before,
          coalesceKey: `flower_delete:${flowerId}`,
          timestamp: Date.now(),
        });
      }
    },
    [recordHistory, store],
  );

  const handleUpsertPlaceableWithHistory = useCallback(
    async (input: UpsertPlaceableInput): Promise<PlaceableItem | null> => {
      const existing = input.placeable_id
        ? store.state?.data.placeables[input.placeable_id]
        : undefined;
      const before = existing ? placeableToUpsertInput(existing) : null;
      const saved = await store.upsertPlaceable(input);
      if (saved) {
        recordHistory({
          kind: "placeable_upsert",
          floorId: saved.floor_id,
          placeableId: saved.id,
          before,
          after: placeableToUpsertInput(saved),
          coalesceKey: `placeable:${saved.id}`,
          timestamp: Date.now(),
        });
      }
      return saved;
    },
    [recordHistory, store],
  );

  const handleDeletePlaceableWithHistory = useCallback(
    async (placeableId: string) => {
      const existing = store.state?.data.placeables[placeableId];
      const before = existing ? placeableToUpsertInput(existing) : null;
      await store.deletePlaceable(placeableId);
      if (existing && before) {
        recordHistory({
          kind: "placeable_delete",
          floorId: existing.floor_id,
          placeableId,
          before,
          coalesceKey: `placeable_delete:${placeableId}`,
          timestamp: Date.now(),
        });
      }
    },
    [recordHistory, store],
  );

  const applyHistoryEntry = useCallback(
    async (entry: EditorHistoryEntry, direction: "undo" | "redo") => {
      isReplayingRef.current = true;
      try {
        if (entry.kind === "floorplan") {
          await store.saveFloorplan(direction === "undo" ? entry.before : entry.after);
        } else if (entry.kind === "flower_upsert") {
          if (direction === "undo") {
            if (entry.before) {
              await store.upsertFlower(entry.before);
            } else {
              await store.deleteFlower(entry.flowerId);
            }
          } else {
            await store.upsertFlower(entry.after);
          }
        } else if (entry.kind === "flower_delete") {
          if (direction === "undo") {
            await store.upsertFlower(entry.before);
          } else {
            await store.deleteFlower(entry.flowerId);
          }
        } else if (entry.kind === "placeable_upsert") {
          if (direction === "undo") {
            if (entry.before) {
              await store.upsertPlaceable(entry.before);
            } else {
              await store.deletePlaceable(entry.placeableId);
            }
          } else {
            await store.upsertPlaceable(entry.after);
          }
        } else if (entry.kind === "placeable_delete") {
          if (direction === "undo") {
            await store.upsertPlaceable(entry.before);
          } else {
            await store.deletePlaceable(entry.placeableId);
          }
        }
      } finally {
        isReplayingRef.current = false;
      }
    },
    [store],
  );

  const handleUndo = useCallback(() => {
    const floorId = store.activeFloorId;
    if (!floorId || isReplayingRef.current) return;
    const { nextState, entry } = undoHistory(historyRef.current, floorId);
    if (!entry) return;
    commitHistory(nextState);
    void applyHistoryEntry(entry, "undo");
  }, [applyHistoryEntry, commitHistory, store.activeFloorId]);

  const handleRedo = useCallback(() => {
    const floorId = store.activeFloorId;
    if (!floorId || isReplayingRef.current) return;
    const { nextState, entry } = redoHistory(historyRef.current, floorId);
    if (!entry) return;
    commitHistory(nextState);
    void applyHistoryEntry(entry, "redo");
  }, [applyHistoryEntry, commitHistory, store.activeFloorId]);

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
    quickMenu && store.state ? (store.state.data.flowers[quickMenu.flowerId] ?? null) : null;
  const detailsFlower =
    detailsFlowerId && store.state ? (store.state.data.flowers[detailsFlowerId] ?? null) : null;

  const handleUploadBlueprint = useCallback(
    (floorId: string, file: File) => store.uploadBlueprint(floorId, file, { rethrow: true }),
    [store.uploadBlueprint],
  );

  const handleDeleteBlueprint = useCallback(
    async (floorId: string) => {
      await store.deleteBlueprint(floorId, { rethrow: true });
    },
    [store.deleteBlueprint],
  );

  const handleDrawerUpsertFlower = useCallback(
    (input: UpsertFlowerInput) => store.upsertFlower(input, { rethrow: true }),
    [store.upsertFlower],
  );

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

  const allFlowers = useMemo(
    () => Object.values(store.state?.data.flowers ?? {}),
    [store.state?.data.flowers],
  );
  const allPlaceables = useMemo(
    () => Object.values(store.state?.data.placeables ?? {}),
    [store.state?.data.placeables],
  );

  const handleStartWateringRun = useCallback(() => {
    const statuses = store.state?.flower_statuses ?? {};
    const floors = store.state?.data.floors ?? [];
    const currentFloorDue = getDueFlowersOnFloor(store.activeFloorFlowers, statuses);
    if (currentFloorDue.length === 0) {
      const next = findNextFloorWithDuePlants(floors, allFlowers, statuses, store.activeFloorId);
      if (next) {
        store.setActiveFloorId(next.floor.id);
      }
    }
    setSceneLens("watering");
    store.setActiveView("3d");
  }, [allFlowers, store]);

  const handleFindBetterSpot = useCallback(
    (flowerId: string) => {
      const targetFlower = store.state?.data.flowers[flowerId];
      if (targetFlower) {
        store.setActiveFloorId(targetFlower.floor_id);
      }
      setQuickMenu(null);
      setDetailsFlowerId(null);
      setSpotFinderTarget({ kind: "flower", flowerId });
      setSceneLens("spot_finder");
      store.setActiveView("3d");
    },
    [store],
  );

  const handleSimulateTagScan = useMemo(() => {
    if (
      "simulateTagScan" in client &&
      typeof (client as { simulateTagScan?: unknown }).simulateTagScan === "function"
    ) {
      return (tagId: string) => {
        (client as { simulateTagScan: (id: string) => unknown }).simulateTagScan(tagId);
      };
    }
    return undefined;
  }, [client]);

  const starterHasRoom = useMemo(
    () =>
      (store.state?.data.floors ?? []).some((floor) => Object.keys(floor.rooms ?? {}).length > 0),
    [store.state?.data.floors],
  );
  const starterHasOpening = useMemo(
    () =>
      (store.state?.data.floors ?? []).some((floor) =>
        Object.values(floor.walls ?? {}).some((wall) => (wall.openings?.length ?? 0) > 0),
      ),
    [store.state?.data.floors],
  );
  const starterHasPlant = allFlowers.length > 0;
  const showStarterCard =
    store.activeView === "editor" &&
    store.startedEmpty &&
    !starterDismissed &&
    !blueprintPopoverOpen &&
    !(starterHasRoom && starterHasOpening && starterHasPlant);

  const activeCareFloorFilterId =
    careFloorFilterId && (store.state?.data.floors.some((f) => f.id === careFloorFilterId) ?? false)
      ? careFloorFilterId
      : null;

  const panelTheme = store.state?.panel_theme ?? "auto";
  const effectiveTheme: ThemeMode =
    panelTheme === "emerald_dark" ? "dark" : panelTheme === "emerald_light" ? "light" : theme;
  const paletteAttr =
    panelTheme === "emerald_dark" || panelTheme === "emerald_light" ? "emerald" : undefined;

  return (
    <div
      className="fm-root"
      data-theme={effectiveTheme}
      data-palette={paletteAttr}
      data-view={store.activeView}
    >
      <TopBar
        t={t}
        activeView={store.activeView}
        onSelectView={store.setActiveView}
        onStartWateringRun={handleStartWateringRun}
        floors={store.state?.data.floors ?? []}
        activeFloorId={store.activeFloorId}
        careFloorFilterId={activeCareFloorFilterId}
        onSelectFloor={store.setActiveFloorId}
        onSelectCareFloor={setCareFloorFilterId}
        onAddFloor={handleAddFloor}
        onRenameFloor={handleRenameFloor}
        onDeleteFloor={handleDeleteFloor}
        allFlowers={allFlowers}
        flowerStatuses={store.state?.flower_statuses ?? {}}
        isDevMode={isDevMode}
        narrow={narrow}
        onToggleMenu={onToggleMenu}
        theme={theme}
        onToggleTheme={onToggleTheme}
        language={language}
        onToggleLanguage={onToggleLanguage}
        onOpenBackup={() => setBackupDialogOpen(true)}
        onOpenSitterGuide={() => setSitterDialogOpen(true)}
      />

      {store.error && store.state && (
        <div className="fm-error-bar" role="alert">
          {t("app.errorPrefix")} {store.error}
        </div>
      )}

      {store.loadState === "error" && !store.state ? (
        <main className="fm-main">
          <div className="fm-empty fm-load-error" role="alert">
            <p className="fm-load-error-title">{t("app.loadErrorTitle")}</p>
            {store.error && <p className="fm-load-error-detail">{store.error}</p>}
            <button
              type="button"
              className="fm-btn fm-btn-primary"
              onClick={() => void store.refresh()}
            >
              {t("app.retry")}
            </button>
          </div>
        </main>
      ) : store.loadState === "loading" || !store.state || !store.activeFloor ? (
        <main className="fm-main">
          <div className="fm-empty">{t("app.loading")}</div>
        </main>
      ) : store.activeView === "care" ? (
        <CareView
          t={t}
          language={language}
          floors={store.state.data.floors}
          selectedFloorId={activeCareFloorFilterId}
          flowers={Object.values(store.state.data.flowers)}
          placeables={allPlaceables}
          flowerStatuses={store.state.flower_statuses}
          roomClimate={store.state.room_climate ?? {}}
          zoneClimate={store.state.zone_climate ?? {}}
          openingStates={store.state.opening_states ?? {}}
          location={store.state.location}
          onWaterFlower={async (flowerId) => {
            await store.waterFlower({ flower_id: flowerId });
          }}
          onUnwaterFlower={store.unwaterFlower}
          onSnoozeFlower={async (flowerId, days) => {
            await store.snoozeFlower({ flower_id: flowerId, days });
          }}
          onUnsnoozeFlower={async (flowerId) => {
            await store.snoozeFlower({ flower_id: flowerId, clear: true });
          }}
          onWaterFlowersBatch={(flowerIds) => store.waterFlowersBatch({ flower_ids: flowerIds })}
          onUnwaterFlowersBatch={(events) => store.unwaterFlowersBatch(events)}
          onLogCareEvent={store.logCareEvent}
          onDeleteCareEvent={store.deleteCareEvent}
          onOpenFlowerDetails={openFlowerDetails}
          onFindBetterSpot={handleFindBetterSpot}
          onStartMassAi={(flowerIds, { onClosed }) => {
            if (flowerIds.length === 0) return;
            setFlowerAiRequest({ flowerIds, source: "care", onClosed });
          }}
          getPhotoUrl={store.getPhotoUrl}
        />
      ) : store.activeView === "editor" ? (
        <div className="fm-editor-host">
          <FloorplanEditor2D
            t={t}
            floor={store.activeFloor}
            flowers={store.activeFloorFlowers}
            placeables={store.activeFloorPlaceables}
            flowerStatuses={store.state.flower_statuses}
            roomClimate={store.state.room_climate ?? {}}
            zoneClimate={store.state.zone_climate ?? {}}
            openingStates={store.state.opening_states ?? {}}
            temperatureSensors={store.listClimateSensors("temperature")}
            humiditySensors={store.listClimateSensors("humidity")}
            openingSensors={store.listOpeningSensors()}
            onSaveFloorplan={handleSaveFloorplanWithHistory}
            onUpsertFlower={handleUpsertFlowerWithHistory}
            onDeleteFlower={handleDeleteFlowerWithHistory}
            onUpsertPlaceable={handleUpsertPlaceableWithHistory}
            onDeletePlaceable={handleDeletePlaceableWithHistory}
            onUploadBlueprint={handleUploadBlueprint}
            getBlueprintUrl={store.getBlueprintUrl}
            onUpdateBlueprint={store.updateBlueprint}
            onDeleteBlueprint={handleDeleteBlueprint}
            openBlueprintSignal={openBlueprintSignal}
            onBlueprintPopoverOpenChange={setBlueprintPopoverOpen}
            canUndo={store.activeFloorId ? canUndoFloor(editorHistory, store.activeFloorId) : false}
            canRedo={store.activeFloorId ? canRedoFloor(editorHistory, store.activeFloorId) : false}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onWaterFlower={async (flowerId) => {
              await store.waterFlower({ flower_id: flowerId });
            }}
            onOpenFlowerDetails={openFlowerDetails}
            isDevMode={isDevMode}
            onResetDemo={onResetDemo}
          />
          {showStarterCard && (
            <StarterChecklistCard
              t={t}
              hasRoom={starterHasRoom}
              hasOpening={starterHasOpening}
              hasPlant={starterHasPlant}
              hasBlueprint={Boolean(store.activeFloor.blueprint)}
              onImportBlueprint={() => setOpenBlueprintSignal((n) => n + 1)}
              onDismiss={() => setStarterDismissed(true)}
            />
          )}
        </div>
      ) : (
        <SceneView3D
          t={t}
          language={language}
          floor={store.activeFloor}
          flowers={store.activeFloorFlowers}
          placeables={store.activeFloorPlaceables}
          allPlaceables={allPlaceables}
          flowerStatuses={store.state.flower_statuses}
          roomClimate={store.state.room_climate ?? {}}
          zoneClimate={store.state.zone_climate ?? {}}
          openingStates={store.state.opening_states ?? {}}
          location={store.state.location}
          theme={theme}
          activeLens={sceneLens}
          initialSpotFinderTarget={spotFinderTarget}
          onLensChange={setSceneLens}
          allFloors={store.state.data.floors}
          allFlowers={allFlowers}
          onOpenFlowerDetails={openFlowerDetails}
          onSwitchFloor={store.setActiveFloorId}
          onWaterFlowersBatch={(flowerIds) => store.waterFlowersBatch({ flower_ids: flowerIds })}
          onUnwaterFlower={store.unwaterFlower}
          onUpsertFlower={store.upsertFlower}
          getPhotoUrl={store.getPhotoUrl}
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
          onShowDetails={openFlowerDetails}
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
          floor={store.state?.data.floors.find((f) => f.id === detailsFlower.floor_id) ?? null}
          placeables={Object.values(store.state?.data.placeables ?? {}).filter(
            (p) => p.floor_id === detailsFlower.floor_id,
          )}
          openingStates={store.state?.opening_states ?? {}}
          location={store.state?.location}
          roomName={getRoomNameForFlower(detailsFlower)}
          climate={resolveFlowerClimate(
            detailsFlower,
            store.state?.room_climate,
            store.state?.zone_climate,
          )}
          status={store.state?.flower_statuses[detailsFlower.id]}
          aiAvailable={store.state?.ai_available ?? false}
          moistureSensors={store.listMoistureSensors()}
          initialTab={detailsInitialTab}
          allFlowers={allFlowers}
          lastScannedTag={store.state?.last_scanned_tag ?? null}
          onSimulateTagScan={handleSimulateTagScan}
          onClose={() => setDetailsFlowerId(null)}
          onUpsertFlower={handleDrawerUpsertFlower}
          onWaterFlower={(flowerId, note) => store.waterFlower({ flower_id: flowerId, note })}
          onUnwaterFlower={store.unwaterFlower}
          onLogCareEvent={store.logCareEvent}
          onDeleteCareEvent={store.deleteCareEvent}
          onSnoozeFlower={async (flowerId, days) => {
            await store.snoozeFlower({ flower_id: flowerId, days });
          }}
          onUnsnoozeFlower={async (flowerId) => {
            await store.snoozeFlower({ flower_id: flowerId, clear: true });
          }}
          onUploadPhoto={async (flowerId, file) => {
            await store.uploadPhoto(flowerId, file);
          }}
          onUpdatePhoto={async (input) => {
            await store.updatePhoto(input);
          }}
          onDeletePhoto={store.deletePhoto}
          getPhotoUrl={store.getPhotoUrl}
          aiRefreshSignal={drawerAiRefresh}
          onOpenFlowerAi={(flowerId) => {
            setFlowerAiRequest(
              (prev) =>
                prev ?? {
                  flowerIds: [flowerId],
                  source: "drawer",
                  onClosed: (outcome) => {
                    if (outcome.anySaved) {
                      setDrawerAiRefresh((curr) => ({ flowerId, seq: (curr?.seq ?? 0) + 1 }));
                    }
                  },
                },
            );
          }}
          onFindBetterSpot={handleFindBetterSpot}
        />
      )}
      {sitterDialogOpen && store.state && (
        <PlantSitterDialog
          t={t}
          language={language}
          floors={store.state.data.floors}
          flowers={allFlowers}
          placeables={allPlaceables}
          flowerStatuses={store.state.flower_statuses}
          location={store.state.location}
          getPhotoUrl={store.getPhotoUrl}
          onClose={() => setSitterDialogOpen(false)}
        />
      )}
      {backupDialogOpen && store.state && (
        <BackupDialog
          t={t}
          data={store.state.data}
          flowerStatuses={store.state.flower_statuses}
          activeFloor={store.activeFloor}
          onExportBackup={store.exportBackup}
          onImportBackup={store.importBackup}
          onImportApplied={() => {
            commitHistory(createEmptyEditorHistory());
            setCareFloorFilterId(null);
          }}
          onClose={() => setBackupDialogOpen(false)}
        />
      )}
      {flowerAiRequest && store.state && (
        <FlowerAiPopover
          flowerIds={flowerAiRequest.flowerIds}
          source={flowerAiRequest.source}
          flowers={store.state.data.flowers}
          floors={store.state.data.floors}
          language={language}
          t={t}
          onAskAi={store.askAi}
          onApplyAiResult={store.applyAiResult}
          getPhotoUrl={store.getPhotoUrl}
          onClose={(outcome) => {
            const onClosed = flowerAiRequest.onClosed;
            setFlowerAiRequest(null);
            onClosed?.(outcome);
          }}
        />
      )}
      <MobileBottomNav
        t={t}
        activeView={store.activeView}
        onSelectView={store.setActiveView}
        allFlowers={allFlowers}
        flowerStatuses={store.state?.flower_statuses ?? {}}
      />
    </div>
  );
}
