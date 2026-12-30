import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ApiClient } from "../api/ApiClient";
import { extractErrorMessage } from "../api/errors";
import type {
  AiPlantResult,
  ApplyAiResultInput,
  AskAiInput,
  BackupEnvelope,
  BinarySensorOption,
  CareEvent,
  ClimateSensorKind,
  ClimateSensorOption,
  ExportBackupInput,
  Floor,
  FloorBlueprint,
  Flower,
  FlowerManagementStatePayload,
  ImportBackupInput,
  ImportBackupResult,
  LogCareEventInput,
  MoistureSensorOption,
  PlaceableItem,
  PlantPhoto,
  SaveFloorplanInput,
  SnoozeFlowerInput,
  UpdateBlueprintInput,
  UpdatePhotoInput,
  UpsertFloorInput,
  UpsertFlowerInput,
  UpsertPlaceableInput,
  ViewMode,
  WaterBatchEventRef,
  WaterFlowerInput,
  WaterFlowersBatchInput,
} from "../api/types";
import {
  MutationErrorTracker,
  PayloadSyncGuard,
  type StoreErrorRecord,
  type StoreLoadState,
  startStoreConnection,
} from "./storeLifecycle";

export type { StoreLoadState } from "./storeLifecycle";

export interface FlowerStore {
  state: FlowerManagementStatePayload | null;
  loadState: StoreLoadState;
  loading: boolean;
  error: string | null;
  activeView: ViewMode;
  setActiveView: (view: ViewMode) => void;
  startedEmpty: boolean;
  activeFloorId: string | null;
  setActiveFloorId: (floorId: string) => void;
  activeFloor: Floor | null;
  activeFloorFlowers: Flower[];
  activeFloorPlaceables: PlaceableItem[];
  refresh: () => Promise<void>;
  saveFloorplan: (input: SaveFloorplanInput) => Promise<void>;
  upsertFloor: (input: UpsertFloorInput) => Promise<void>;
  deleteFloor: (floorId: string) => Promise<void>;
  upsertFlower: (
    input: UpsertFlowerInput,
    options?: { rethrow?: boolean },
  ) => Promise<Flower | null>;
  deleteFlower: (flowerId: string) => Promise<void>;
  upsertPlaceable: (input: UpsertPlaceableInput) => Promise<PlaceableItem | null>;
  deletePlaceable: (placeableId: string) => Promise<void>;
  waterFlower: (input: WaterFlowerInput) => Promise<boolean>;
  unwaterFlower: (flowerId: string, eventId: string) => Promise<void>;
  logCareEvent: (input: LogCareEventInput) => Promise<CareEvent | null>;
  deleteCareEvent: (flowerId: string, eventId: string) => Promise<void>;
  snoozeFlower: (input: SnoozeFlowerInput) => Promise<Flower | null>;
  waterFlowersBatch: (input: WaterFlowersBatchInput) => Promise<WaterBatchEventRef[]>;
  unwaterFlowersBatch: (events: WaterBatchEventRef[]) => Promise<number>;
  uploadPhoto: (flowerId: string, file: File) => Promise<PlantPhoto | null>;
  updatePhoto: (input: UpdatePhotoInput) => Promise<PlantPhoto | null>;
  deletePhoto: (photoId: string) => Promise<void>;
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  uploadBlueprint: (
    floorId: string,
    file: File,
    options?: { rethrow?: boolean },
  ) => Promise<FloorBlueprint | null>;
  getBlueprintUrl: (blueprintId: string) => Promise<string>;
  updateBlueprint: (input: UpdateBlueprintInput) => Promise<FloorBlueprint | null>;
  deleteBlueprint: (floorId: string, options?: { rethrow?: boolean }) => Promise<boolean>;
  askAi: (input: AskAiInput) => Promise<AiPlantResult | null>;
  applyAiResult: (input: ApplyAiResultInput) => Promise<Flower | null>;
  exportBackup: (input?: ExportBackupInput) => Promise<{ backup: BackupEnvelope }>;
  importBackup: (input: ImportBackupInput) => Promise<ImportBackupResult>;
  listMoistureSensors: () => MoistureSensorOption[];
  listClimateSensors: (kind: ClimateSensorKind) => ClimateSensorOption[];
  listOpeningSensors: () => BinarySensorOption[];
}

export function useFlowerStore(client: ApiClient): FlowerStore {
  const [state, setState] = useState<FlowerManagementStatePayload | null>(null);
  const [loadState, setLoadState] = useState<StoreLoadState>("loading");
  const [errorRecord, setErrorRecord] = useState<StoreErrorRecord | null>(null);
  const [activeView, setActiveView] = useState<ViewMode>("3d");
  const [startedEmpty, setStartedEmpty] = useState<boolean>(false);
  const hasInitializedLandingRef = useRef<boolean>(false);
  const [activeFloorId, setActiveFloorId] = useState<string | null>(null);
  const [connectEpoch, setConnectEpoch] = useState<number>(0);

  const syncGuardRef = useRef<PayloadSyncGuard>(new PayloadSyncGuard());
  const errorTrackerRef = useRef<MutationErrorTracker>(new MutationErrorTracker());
  const loadStateRef = useRef<StoreLoadState>(loadState);
  loadStateRef.current = loadState;

  const recordError = useCallback((err: unknown): string => {
    const message = extractErrorMessage(err);
    setErrorRecord(errorTrackerRef.current.createError(message));
    return message;
  }, []);

  const clearErrorOnSuccess = useCallback((opStartSeq: number) => {
    setErrorRecord((prev) => errorTrackerRef.current.clearOnSuccess(prev, opStartSeq));
  }, []);

  const applyPayload = useCallback((payload: FlowerManagementStatePayload) => {
    setState(payload);
    if (!hasInitializedLandingRef.current) {
      hasInitializedLandingRef.current = true;
      const hasStructure = payload.data.floors.some(
        (floor) =>
          Object.keys(floor.walls ?? {}).length > 0 || Object.keys(floor.rooms ?? {}).length > 0,
      );
      setStartedEmpty(!hasStructure);
      setActiveView(hasStructure ? "3d" : "editor");
    }
    setActiveFloorId((prev) => {
      if (prev && payload.data.floors.some((f) => f.id === prev)) {
        return prev;
      }
      return payload.data.floors[0]?.id ?? null;
    });
  }, []);

  const applyPayloadIfFresh = useCallback(
    (payload: FlowerManagementStatePayload, requestSeq: number) => {
      if (syncGuardRef.current.shouldApply(requestSeq)) {
        applyPayload(payload);
      }
    },
    [applyPayload],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: connectEpoch intentionally re-runs initial connect+subscribe on Retry
  useEffect(() => {
    setLoadState("loading");
    const opStart = errorTrackerRef.current.beginOperation();
    const session = startStoreConnection({
      getState: () => client.getState(),
      subscribe: (onUpdate) => client.subscribe(onUpdate),
      syncGuard: syncGuardRef.current,
      onPayload: applyPayload,
      onReady: () => {
        clearErrorOnSuccess(opStart);
        setLoadState("ready");
      },
      onError: (err) => {
        recordError(err);
        setLoadState((prev) => (prev === "ready" ? "ready" : "error"));
      },
    });
    return () => {
      session.dispose();
    };
  }, [client, connectEpoch, applyPayload, clearErrorOnSuccess, recordError]);

  const refresh = useCallback(async () => {
    if (loadStateRef.current === "error") {
      setErrorRecord(null);
      setConnectEpoch((n) => n + 1);
      return;
    }
    const opStart = errorTrackerRef.current.beginOperation();
    const requestSeq = syncGuardRef.current.beginRequest();
    try {
      const payload = await client.getState();
      applyPayloadIfFresh(payload, requestSeq);
      clearErrorOnSuccess(opStart);
      setLoadState("ready");
    } catch (err) {
      recordError(err);
    }
  }, [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError]);

  const saveFloorplan = useCallback(
    async (input: SaveFloorplanInput) => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const payload = await client.saveFloorplan(input);
        applyPayloadIfFresh(payload, requestSeq);
        clearErrorOnSuccess(opStart);
      } catch (err) {
        recordError(err);
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const upsertFloor = useCallback(
    async (input: UpsertFloorInput) => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const prevIds = new Set(state?.data.floors.map((floor) => floor.id) ?? []);
        const payload = await client.upsertFloor(input);
        applyPayloadIfFresh(payload, requestSeq);
        clearErrorOnSuccess(opStart);
        if (!input.floor_id) {
          const added = payload.data.floors.find((floor) => !prevIds.has(floor.id));
          if (added) {
            setActiveFloorId(added.id);
          }
        }
      } catch (err) {
        recordError(err);
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError, state],
  );

  const deleteFloor = useCallback(
    async (floorId: string) => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const payload = await client.deleteFloor(floorId);
        applyPayloadIfFresh(payload, requestSeq);
        clearErrorOnSuccess(opStart);
      } catch (err) {
        recordError(err);
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const upsertFlower = useCallback(
    async (input: UpsertFlowerInput, options?: { rethrow?: boolean }): Promise<Flower | null> => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const result = await client.upsertFlower(input);
        applyPayloadIfFresh(result, requestSeq);
        clearErrorOnSuccess(opStart);
        return result.flower;
      } catch (err) {
        const message = recordError(err);
        if (options?.rethrow) {
          throw new Error(message);
        }
        return null;
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const deleteFlower = useCallback(
    async (flowerId: string) => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const payload = await client.deleteFlower(flowerId);
        applyPayloadIfFresh(payload, requestSeq);
        clearErrorOnSuccess(opStart);
      } catch (err) {
        recordError(err);
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const upsertPlaceable = useCallback(
    async (input: UpsertPlaceableInput): Promise<PlaceableItem | null> => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const result = await client.upsertPlaceable(input);
        applyPayloadIfFresh(result, requestSeq);
        clearErrorOnSuccess(opStart);
        return result.placeable;
      } catch (err) {
        recordError(err);
        return null;
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const deletePlaceable = useCallback(
    async (placeableId: string) => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const payload = await client.deletePlaceable(placeableId);
        applyPayloadIfFresh(payload, requestSeq);
        clearErrorOnSuccess(opStart);
      } catch (err) {
        recordError(err);
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const waterFlower = useCallback(
    async (input: WaterFlowerInput): Promise<boolean> => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const payload = await client.waterFlower(input);
        applyPayloadIfFresh(payload, requestSeq);
        clearErrorOnSuccess(opStart);
        return true;
      } catch (err) {
        recordError(err);
        return false;
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const unwaterFlower = useCallback(
    async (flowerId: string, eventId: string) => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const payload = await client.unwaterFlower(flowerId, eventId);
        applyPayloadIfFresh(payload, requestSeq);
        clearErrorOnSuccess(opStart);
      } catch (err) {
        recordError(err);
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const logCareEvent = useCallback(
    async (input: LogCareEventInput): Promise<CareEvent | null> => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const result = await client.logCareEvent(input);
        applyPayloadIfFresh(result, requestSeq);
        clearErrorOnSuccess(opStart);
        return result.event;
      } catch (err) {
        recordError(err);
        return null;
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const deleteCareEvent = useCallback(
    async (flowerId: string, eventId: string) => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const payload = await client.deleteCareEvent(flowerId, eventId);
        applyPayloadIfFresh(payload, requestSeq);
        clearErrorOnSuccess(opStart);
      } catch (err) {
        recordError(err);
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const snoozeFlower = useCallback(
    async (input: SnoozeFlowerInput): Promise<Flower | null> => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const result = await client.snoozeFlower(input);
        applyPayloadIfFresh(result, requestSeq);
        clearErrorOnSuccess(opStart);
        return result.flower;
      } catch (err) {
        recordError(err);
        return null;
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const waterFlowersBatch = useCallback(
    async (input: WaterFlowersBatchInput): Promise<WaterBatchEventRef[]> => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const result = await client.waterFlowersBatch(input);
        applyPayloadIfFresh(result, requestSeq);
        clearErrorOnSuccess(opStart);
        return result.watered;
      } catch (err) {
        recordError(err);
        return [];
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const unwaterFlowersBatch = useCallback(
    async (events: WaterBatchEventRef[]): Promise<number> => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const result = await client.unwaterFlowersBatch(events);
        applyPayloadIfFresh(result, requestSeq);
        clearErrorOnSuccess(opStart);
        return result.removed_count;
      } catch (err) {
        recordError(err);
        return 0;
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const uploadPhoto = useCallback(
    async (flowerId: string, file: File): Promise<PlantPhoto | null> => {
      const opStart = errorTrackerRef.current.beginOperation();
      try {
        const photo = await client.uploadPhoto(flowerId, file);
        const requestSeq = syncGuardRef.current.beginRequest();
        const latest = await client.getState();
        applyPayloadIfFresh(latest, requestSeq);
        clearErrorOnSuccess(opStart);
        return photo;
      } catch (err) {
        recordError(err);
        return null;
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const updatePhoto = useCallback(
    async (input: UpdatePhotoInput): Promise<PlantPhoto | null> => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const result = await client.updatePhoto(input);
        applyPayloadIfFresh(result, requestSeq);
        clearErrorOnSuccess(opStart);
        return result.photo;
      } catch (err) {
        recordError(err);
        return null;
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const deletePhoto = useCallback(
    async (photoId: string) => {
      const opStart = errorTrackerRef.current.beginOperation();
      try {
        await client.deletePhoto(photoId);
        const requestSeq = syncGuardRef.current.beginRequest();
        const latest = await client.getState();
        applyPayloadIfFresh(latest, requestSeq);
        clearErrorOnSuccess(opStart);
      } catch (err) {
        recordError(err);
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const getPhotoUrl = useCallback(
    async (photoId: string, size: "full" | "thumb" = "full") => {
      return client.getPhotoUrl(photoId, size);
    },
    [client],
  );

  const uploadBlueprint = useCallback(
    async (
      floorId: string,
      file: File,
      options?: { rethrow?: boolean },
    ): Promise<FloorBlueprint | null> => {
      const opStart = errorTrackerRef.current.beginOperation();
      try {
        const created = await client.uploadBlueprint(floorId, file);
        const requestSeq = syncGuardRef.current.beginRequest();
        const latest = await client.getState();
        applyPayloadIfFresh(latest, requestSeq);
        clearErrorOnSuccess(opStart);
        return created;
      } catch (err) {
        const message = recordError(err);
        if (options?.rethrow) {
          throw new Error(message);
        }
        return null;
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const getBlueprintUrl = useCallback(
    async (blueprintId: string) => {
      return client.getBlueprintUrl(blueprintId);
    },
    [client],
  );

  const updateBlueprint = useCallback(
    async (input: UpdateBlueprintInput): Promise<FloorBlueprint | null> => {
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const result = await client.updateBlueprint(input);
        applyPayloadIfFresh(result, requestSeq);
        clearErrorOnSuccess(opStart);
        return result.blueprint;
      } catch (err) {
        recordError(err);
        return null;
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const deleteBlueprint = useCallback(
    async (floorId: string, options?: { rethrow?: boolean }): Promise<boolean> => {
      const opStart = errorTrackerRef.current.beginOperation();
      try {
        await client.deleteBlueprint(floorId);
        const requestSeq = syncGuardRef.current.beginRequest();
        const latest = await client.getState();
        applyPayloadIfFresh(latest, requestSeq);
        clearErrorOnSuccess(opStart);
        return true;
      } catch (err) {
        const message = recordError(err);
        if (options?.rethrow) {
          throw new Error(message);
        }
        return false;
      }
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const askAi = useCallback(
    async (input: AskAiInput): Promise<AiPlantResult | null> => {
      // Do not record AskAI failures in the global banner; the Plant Details drawer
      // and Flower AI popover display AskAI errors inline in context.
      let result: AiPlantResult;
      try {
        result = await client.askAi(input);
      } catch (err) {
        throw new Error(extractErrorMessage(err));
      }
      if (input.apply_care_info !== false) {
        const opStart = errorTrackerRef.current.beginOperation();
        const requestSeq = syncGuardRef.current.beginRequest();
        try {
          const latest = await client.getState();
          applyPayloadIfFresh(latest, requestSeq);
          clearErrorOnSuccess(opStart);
        } catch (err) {
          recordError(err);
        }
      }
      return result;
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const applyAiResult = useCallback(
    async (input: ApplyAiResultInput): Promise<Flower | null> => {
      let flower: Flower;
      try {
        flower = await client.applyAiResult(input);
      } catch (err) {
        throw new Error(extractErrorMessage(err));
      }
      const opStart = errorTrackerRef.current.beginOperation();
      const requestSeq = syncGuardRef.current.beginRequest();
      try {
        const latest = await client.getState();
        applyPayloadIfFresh(latest, requestSeq);
        clearErrorOnSuccess(opStart);
      } catch (err) {
        recordError(err);
      }
      return flower;
    },
    [client, applyPayloadIfFresh, clearErrorOnSuccess, recordError],
  );

  const exportBackup = useCallback(
    async (input?: ExportBackupInput): Promise<{ backup: BackupEnvelope }> => {
      return client.exportBackup(input);
    },
    [client],
  );

  const importBackup = useCallback(
    async (input: ImportBackupInput): Promise<ImportBackupResult> => {
      const result = await client.importBackup(input);
      if (result.applied && !input.dry_run) {
        const requestSeq = syncGuardRef.current.beginRequest();
        if (result.data && result.flower_statuses && result.room_statuses && result.zone_statuses) {
          applyPayloadIfFresh(result as FlowerManagementStatePayload, requestSeq);
        } else {
          try {
            const latest = await client.getState();
            applyPayloadIfFresh(latest, requestSeq);
          } catch (err) {
            recordError(err);
          }
        }
      }
      return result;
    },
    [client, applyPayloadIfFresh, recordError],
  );

  const listMoistureSensors = useCallback(() => {
    return client.listMoistureSensors();
  }, [client]);

  const listClimateSensors = useCallback(
    (kind: ClimateSensorKind) => {
      return client.listClimateSensors(kind);
    },
    [client],
  );

  const listOpeningSensors = useCallback(() => {
    return client.listOpeningSensors();
  }, [client]);

  const activeFloor = useMemo(() => {
    if (!state || !activeFloorId) return null;
    return state.data.floors.find((f) => f.id === activeFloorId) ?? null;
  }, [state, activeFloorId]);

  const activeFloorFlowers = useMemo(() => {
    if (!state || !activeFloorId) return [];
    return Object.values(state.data.flowers)
      .filter((flower) => flower.floor_id === activeFloorId)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [state, activeFloorId]);

  const activeFloorPlaceables = useMemo(() => {
    if (!state || !activeFloorId) return [];
    return Object.values(state.data.placeables ?? {}).filter(
      (item) => item.floor_id === activeFloorId,
    );
  }, [state, activeFloorId]);

  return {
    state,
    loadState,
    loading: loadState === "loading",
    error: errorRecord?.message ?? null,
    activeView,
    setActiveView,
    startedEmpty,
    activeFloorId,
    setActiveFloorId,
    activeFloor,
    activeFloorFlowers,
    activeFloorPlaceables,
    refresh,
    saveFloorplan,
    upsertFloor,
    deleteFloor,
    upsertFlower,
    deleteFlower,
    upsertPlaceable,
    deletePlaceable,
    waterFlower,
    unwaterFlower,
    logCareEvent,
    deleteCareEvent,
    snoozeFlower,
    waterFlowersBatch,
    unwaterFlowersBatch,
    uploadPhoto,
    updatePhoto,
    deletePhoto,
    getPhotoUrl,
    uploadBlueprint,
    getBlueprintUrl,
    updateBlueprint,
    deleteBlueprint,
    askAi,
    applyAiResult,
    exportBackup,
    importBackup,
    listMoistureSensors,
    listClimateSensors,
    listOpeningSensors,
  };
}
