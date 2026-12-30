import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ComputedFlowerStatus, Floor, Flower, WaterBatchEventRef } from "../../api/types";
import {
  computeWateringRunProgress,
  findNextFloorWithDuePlants,
  getDueFlowersOnFloor,
} from "../../geometry/wateringRun";
import { UNDO_TOAST_DURATION_MS } from "./sceneView3dHelpers";

export interface UndoToastState {
  flowerId: string;
  flowerName: string;
  eventId: string;
  key: number;
}

interface UseWateringRunSessionParams {
  wateringMode: boolean;
  floorId: string;
  allFloors: Floor[];
  allFlowers: Flower[];
  flowers: Flower[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  onOpenFlowerDetails: (flowerId: string) => void;
  onWaterFlowersBatch?: (flowerIds: string[]) => Promise<WaterBatchEventRef[]>;
  onUnwaterFlower?: (flowerId: string, eventId: string) => Promise<void>;
}

export function useWateringRunSession({
  wateringMode,
  floorId,
  allFloors,
  allFlowers,
  flowers,
  flowerStatuses,
  onOpenFlowerDetails,
  onWaterFlowersBatch,
  onUnwaterFlower,
}: UseWateringRunSessionParams) {
  const undoTimerRef = useRef<number | null>(null);
  const inFlightWaterIdsRef = useRef<Set<string>>(new Set());
  const [runSession, setRunSession] = useState<{
    floorId: string;
    totalDue: number;
    wateredIds: string[];
  } | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);

  const alertFlowers = useMemo(
    () => getDueFlowersOnFloor(flowers, flowerStatuses),
    [flowers, flowerStatuses],
  );
  const alertFlowersRef = useRef(alertFlowers);
  alertFlowersRef.current = alertFlowers;

  const flowerById = useMemo(() => {
    const map = new Map<string, Flower>();
    for (const f of flowers) map.set(f.id, f);
    return map;
  }, [flowers]);

  const sessionWateredIds = useMemo(
    () =>
      wateringMode && runSession?.floorId === floorId
        ? new Set(runSession.wateredIds)
        : new Set<string>(),
    [floorId, runSession, wateringMode],
  );

  const visibleAlertFlowers = useMemo(
    () => (wateringMode ? alertFlowers.filter((f) => !sessionWateredIds.has(f.id)) : alertFlowers),
    [alertFlowers, sessionWateredIds, wateringMode],
  );

  const clearUndoToast = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoToast(null);
  }, []);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  // Snapshot the floor's due count when entering Watering Run or switching floors
  useEffect(() => {
    if (!wateringMode) {
      setRunSession(null);
      clearUndoToast();
      return;
    }
    setRunSession((prev) => {
      if (prev && prev.floorId === floorId) return prev;
      return {
        floorId,
        totalDue: alertFlowersRef.current.length,
        wateredIds: [],
      };
    });
  }, [wateringMode, floorId, clearUndoToast]);

  const handleWaterPlantImmediate = useCallback(
    async (flowerId: string) => {
      if (!onWaterFlowersBatch) {
        onOpenFlowerDetails(flowerId);
        return;
      }
      if (inFlightWaterIdsRef.current.has(flowerId)) return;
      inFlightWaterIdsRef.current.add(flowerId);
      try {
        const refs = await onWaterFlowersBatch([flowerId]);
        const ref = refs.find((r) => r.flower_id === flowerId) ?? refs[0];
        setRunSession((prev) => {
          if (!prev || prev.floorId !== floorId) return prev;
          if (prev.wateredIds.includes(flowerId)) return prev;
          return { ...prev, wateredIds: [...prev.wateredIds, flowerId] };
        });
        if (ref) {
          if (undoTimerRef.current !== null) {
            window.clearTimeout(undoTimerRef.current);
          }
          const flowerName = flowerById.get(flowerId)?.name ?? "";
          setUndoToast({ flowerId, flowerName, eventId: ref.event_id, key: Date.now() });
          undoTimerRef.current = window.setTimeout(() => {
            undoTimerRef.current = null;
            setUndoToast(null);
          }, UNDO_TOAST_DURATION_MS);
        }
      } finally {
        inFlightWaterIdsRef.current.delete(flowerId);
      }
    },
    [floorId, flowerById, onOpenFlowerDetails, onWaterFlowersBatch],
  );

  const handleUndoToast = useCallback(async () => {
    if (!undoToast || !onUnwaterFlower) return;
    const { flowerId, eventId } = undoToast;
    clearUndoToast();
    await onUnwaterFlower(flowerId, eventId);
    setRunSession((prev) => {
      if (!prev || prev.floorId !== floorId) return prev;
      return { ...prev, wateredIds: prev.wateredIds.filter((id) => id !== flowerId) };
    });
  }, [clearUndoToast, floorId, onUnwaterFlower, undoToast]);

  const wateringProgress = useMemo(
    () =>
      computeWateringRunProgress(
        runSession?.floorId === floorId ? runSession.totalDue : alertFlowers.length,
        runSession?.floorId === floorId ? runSession.wateredIds.length : 0,
        visibleAlertFlowers.length,
      ),
    [alertFlowers.length, floorId, runSession, visibleAlertFlowers.length],
  );

  const nextDueFloor = useMemo(
    () => findNextFloorWithDuePlants(allFloors, allFlowers, flowerStatuses, floorId),
    [allFloors, allFlowers, flowerStatuses, floorId],
  );

  return {
    sessionWateredIds,
    visibleAlertFlowers,
    undoToast,
    wateringProgress,
    nextDueFloor,
    handleWaterPlantImmediate,
    handleUndoToast,
  };
}
