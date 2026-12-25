import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ApiClient } from "../api/ApiClient";
import type {
  AiPlantResult,
  AskAiInput,
  BinarySensorOption,
  ClimateSensorKind,
  ClimateSensorOption,
  Floor,
  Flower,
  FlowerManagementStatePayload,
  MoistureSensorOption,
  PlaceableItem,
  PlantPhoto,
  SaveFloorplanInput,
  SnoozeFlowerInput,
  UpdatePhotoInput,
  UpsertFloorInput,
  UpsertFlowerInput,
  UpsertPlaceableInput,
  ViewMode,
  WaterBatchEventRef,
  WaterFlowerInput,
  WaterFlowersBatchInput,
} from "../api/types";

export interface FlowerStore {
  state: FlowerManagementStatePayload | null;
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
  upsertFlower: (input: UpsertFlowerInput) => Promise<Flower | null>;
  deleteFlower: (flowerId: string) => Promise<void>;
  upsertPlaceable: (
    input: UpsertPlaceableInput,
  ) => Promise<PlaceableItem | null>;
  deletePlaceable: (placeableId: string) => Promise<void>;
  waterFlower: (input: WaterFlowerInput) => Promise<void>;
  unwaterFlower: (flowerId: string, eventId: string) => Promise<void>;
  snoozeFlower: (input: SnoozeFlowerInput) => Promise<Flower | null>;
  waterFlowersBatch: (
    input: WaterFlowersBatchInput,
  ) => Promise<WaterBatchEventRef[]>;
  unwaterFlowersBatch: (events: WaterBatchEventRef[]) => Promise<number>;
  uploadPhoto: (flowerId: string, file: File) => Promise<PlantPhoto | null>;
  updatePhoto: (input: UpdatePhotoInput) => Promise<PlantPhoto | null>;
  deletePhoto: (photoId: string) => Promise<void>;
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  askAi: (input: AskAiInput) => Promise<AiPlantResult | null>;
  listMoistureSensors: () => MoistureSensorOption[];
  listClimateSensors: (kind: ClimateSensorKind) => ClimateSensorOption[];
  listOpeningSensors: () => BinarySensorOption[];
}

export function useFlowerStore(client: ApiClient): FlowerStore {
  const [state, setState] = useState<FlowerManagementStatePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<ViewMode>("3d");
  const [startedEmpty, setStartedEmpty] = useState<boolean>(false);
  const hasInitializedLandingRef = useRef<boolean>(false);
  const [activeFloorId, setActiveFloorId] = useState<string | null>(null);

  const applyPayload = useCallback((payload: FlowerManagementStatePayload) => {
    setState(payload);
    if (!hasInitializedLandingRef.current) {
      hasInitializedLandingRef.current = true;
      const hasStructure = payload.data.floors.some(
        (floor) =>
          Object.keys(floor.walls ?? {}).length > 0 ||
          Object.keys(floor.rooms ?? {}).length > 0,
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

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await client.getState();
      applyPayload(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [client, applyPayload]);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    void (async () => {
      try {
        const payload = await client.getState();
        if (!active) return;
        applyPayload(payload);
        setLoading(false);
        unsubscribe = await client.subscribe((next) => {
          if (active) {
            applyPayload(next);
          }
        });
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      }
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [client, applyPayload]);

  const saveFloorplan = useCallback(
    async (input: SaveFloorplanInput) => {
      setError(null);
      try {
        const payload = await client.saveFloorplan(input);
        applyPayload(payload);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [client, applyPayload],
  );

  const upsertFloor = useCallback(
    async (input: UpsertFloorInput) => {
      setError(null);
      try {
        const prevIds = new Set(
          state?.data.floors.map((floor) => floor.id) ?? [],
        );
        const payload = await client.upsertFloor(input);
        applyPayload(payload);
        if (!input.floor_id) {
          const added = payload.data.floors.find(
            (floor) => !prevIds.has(floor.id),
          );
          if (added) {
            setActiveFloorId(added.id);
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [client, applyPayload, state],
  );

  const deleteFloor = useCallback(
    async (floorId: string) => {
      setError(null);
      try {
        const payload = await client.deleteFloor(floorId);
        applyPayload(payload);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [client, applyPayload],
  );

  const upsertFlower = useCallback(
    async (input: UpsertFlowerInput): Promise<Flower | null> => {
      setError(null);
      try {
        const result = await client.upsertFlower(input);
        applyPayload(result);
        return result.flower;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return null;
      }
    },
    [client, applyPayload],
  );

  const deleteFlower = useCallback(
    async (flowerId: string) => {
      setError(null);
      try {
        const payload = await client.deleteFlower(flowerId);
        applyPayload(payload);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [client, applyPayload],
  );

  const upsertPlaceable = useCallback(
    async (input: UpsertPlaceableInput): Promise<PlaceableItem | null> => {
      setError(null);
      try {
        const result = await client.upsertPlaceable(input);
        applyPayload(result);
        return result.placeable;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return null;
      }
    },
    [client, applyPayload],
  );

  const deletePlaceable = useCallback(
    async (placeableId: string) => {
      setError(null);
      try {
        const payload = await client.deletePlaceable(placeableId);
        applyPayload(payload);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [client, applyPayload],
  );

  const waterFlower = useCallback(
    async (input: WaterFlowerInput) => {
      setError(null);
      try {
        const payload = await client.waterFlower(input);
        applyPayload(payload);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [client, applyPayload],
  );

  const unwaterFlower = useCallback(
    async (flowerId: string, eventId: string) => {
      setError(null);
      try {
        const payload = await client.unwaterFlower(flowerId, eventId);
        applyPayload(payload);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [client, applyPayload],
  );

  const snoozeFlower = useCallback(
    async (input: SnoozeFlowerInput): Promise<Flower | null> => {
      setError(null);
      try {
        const result = await client.snoozeFlower(input);
        applyPayload(result);
        return result.flower;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return null;
      }
    },
    [client, applyPayload],
  );

  const waterFlowersBatch = useCallback(
    async (input: WaterFlowersBatchInput): Promise<WaterBatchEventRef[]> => {
      setError(null);
      try {
        const result = await client.waterFlowersBatch(input);
        applyPayload(result);
        return result.watered;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return [];
      }
    },
    [client, applyPayload],
  );

  const unwaterFlowersBatch = useCallback(
    async (events: WaterBatchEventRef[]): Promise<number> => {
      setError(null);
      try {
        const result = await client.unwaterFlowersBatch(events);
        applyPayload(result);
        return result.removed_count;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return 0;
      }
    },
    [client, applyPayload],
  );

  const uploadPhoto = useCallback(
    async (flowerId: string, file: File): Promise<PlantPhoto | null> => {
      setError(null);
      try {
        const photo = await client.uploadPhoto(flowerId, file);
        const latest = await client.getState();
        applyPayload(latest);
        return photo;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return null;
      }
    },
    [client, applyPayload],
  );

  const updatePhoto = useCallback(
    async (input: UpdatePhotoInput): Promise<PlantPhoto | null> => {
      setError(null);
      try {
        const result = await client.updatePhoto(input);
        applyPayload(result);
        return result.photo;
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        return null;
      }
    },
    [client, applyPayload],
  );

  const deletePhoto = useCallback(
    async (photoId: string) => {
      setError(null);
      try {
        await client.deletePhoto(photoId);
        const latest = await client.getState();
        applyPayload(latest);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [client, applyPayload],
  );

  const getPhotoUrl = useCallback(
    async (photoId: string, size: "full" | "thumb" = "full") => {
      return client.getPhotoUrl(photoId, size);
    },
    [client],
  );

  const askAi = useCallback(
    async (input: AskAiInput): Promise<AiPlantResult | null> => {
      setError(null);
      try {
        const result = await client.askAi(input);
        const latest = await client.getState();
        applyPayload(latest);
        return result;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setError(message);
        throw new Error(message);
      }
    },
    [client, applyPayload],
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
    loading,
    error,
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
    snoozeFlower,
    waterFlowersBatch,
    unwaterFlowersBatch,
    uploadPhoto,
    updatePhoto,
    deletePhoto,
    getPhotoUrl,
    askAi,
    listMoistureSensors,
    listClimateSensors,
    listOpeningSensors,
  };
}
