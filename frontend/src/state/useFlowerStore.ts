import { useCallback, useEffect, useMemo, useState } from "react";
import type { ApiClient } from "../api/ApiClient";
import type {
  Floor,
  Flower,
  FlowerManagementStatePayload,
  UpsertFloorInput,
  ViewMode,
  WaterFlowerInput,
} from "../api/types";

export interface FlowerStore {
  state: FlowerManagementStatePayload | null;
  loading: boolean;
  error: string | null;
  activeView: ViewMode;
  setActiveView: (view: ViewMode) => void;
  activeFloorId: string | null;
  setActiveFloorId: (floorId: string) => void;
  activeFloor: Floor | null;
  activeFloorFlowers: Flower[];
  refresh: () => Promise<void>;
  upsertFloor: (input: UpsertFloorInput) => Promise<void>;
  waterFlower: (input: WaterFlowerInput) => Promise<void>;
}

export function useFlowerStore(client: ApiClient): FlowerStore {
  const [state, setState] = useState<FlowerManagementStatePayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<ViewMode>("editor");
  const [activeFloorId, setActiveFloorId] = useState<string | null>(null);

  const applyPayload = useCallback((payload: FlowerManagementStatePayload) => {
    setState(payload);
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

  return {
    state,
    loading,
    error,
    activeView,
    setActiveView,
    activeFloorId,
    setActiveFloorId,
    activeFloor,
    activeFloorFlowers,
    refresh,
    upsertFloor,
    waterFlower,
  };
}
