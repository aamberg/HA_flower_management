import {
  Bug,
  CheckCircle2,
  Clock,
  Droplets,
  FlaskConical,
  Home,
  MapPin,
  RotateCcw,
  RotateCw,
  Sprout,
  SquareDashed,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  CareEvent,
  ComputedFlowerStatus,
  Floor,
  Flower,
  HomeLocation,
  Language,
  LogCareEventInput,
  OpeningStateReading,
  PlaceableItem,
  RoomClimateReadings,
  WaterBatchEventRef,
  ZoneClimateReadings,
} from "../../api/types";
import type { Translator } from "../../i18n";
import { AutoWateredTodayBar } from "./AutoWateredTodayBar";
import { getAutoWateredTodayItems } from "./careAutoWatered";
import { CareFilterSelector } from "./CareFilterSelector";
import { CareForecastCard } from "./CareForecastCard";
import { CareMassAiGroupList } from "./CareMassAiGroupList";
import {
  collectOrderedSelectedIds,
  pruneMassAiSelection,
  resolveMassAiSelectionAfterClose,
  toggleGroupMassAiSelection,
  toggleMassAiSelection,
} from "./massAiSelection";
import { MassAiSelectionBar } from "./MassAiSelectionBar";
import { PlacementHealthCard } from "./PlacementHealthCard";
import {
  computeCareFilterCounts,
  groupFlowersForCare,
  isCareTaskOverdue,
  type CareFilter,
  type CareGroup,
} from "./careGrouping";

export interface CareViewProps {
  t: Translator;
  language: Language;
  floors: Floor[];
  selectedFloorId: string | null;
  flowers: Flower[];
  placeables?: PlaceableItem[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  roomClimate?: Record<string, RoomClimateReadings>;
  zoneClimate?: Record<string, ZoneClimateReadings>;
  openingStates?: Record<string, OpeningStateReading>;
  location?: HomeLocation;
  onWaterFlower: (flowerId: string) => Promise<void>;
  onUnwaterFlower: (flowerId: string, eventId: string) => Promise<void>;
  onSnoozeFlower: (flowerId: string, days: number) => Promise<void>;
  onUnsnoozeFlower: (flowerId: string) => Promise<void>;
  onWaterFlowersBatch: (flowerIds: string[]) => Promise<WaterBatchEventRef[]>;
  onUnwaterFlowersBatch: (events: WaterBatchEventRef[]) => Promise<number>;
  onLogCareEvent: (input: LogCareEventInput) => Promise<CareEvent | null>;
  onDeleteCareEvent: (flowerId: string, eventId: string) => Promise<void>;
  onOpenFlowerDetails: (flowerId: string) => void;
  onFindBetterSpot?: (flowerId: string) => void;
  onStartMassAi?: (
    flowerIds: string[],
    options: { onClosed: (outcome: { anySaved: boolean }) => void },
  ) => void;
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
}

type CareToastState =
  | {
      kind: "batch_water";
      groupTitle: string;
      events: WaterBatchEventRef[];
    }
  | {
      kind: "care_event";
      flowerId: string;
      flowerName: string;
      eventId: string;
      taskType: "fertilize" | "rotate";
    };

function formatStatusBadge(t: Translator, status: ComputedFlowerStatus | undefined): string {
  if (status?.is_snoozed) {
    if (status.snoozed_until) {
      const remainingMs = new Date(status.snoozed_until).getTime() - Date.now();
      const remainingHours = Math.max(1, Math.round(remainingMs / 3_600_000));
      if (remainingHours >= 24) {
        return t("care.snoozedDaysLeft", {
          days: Math.round(remainingHours / 24),
        });
      }
      return t("care.snoozedHoursLeft", { hours: remainingHours });
    }
    return t("care.snoozedBadge");
  }
  const state = status?.state ?? "unknown";
  if (state === "overdue") {
    if (status?.reason === "low_moisture") {
      return t("status.lowMoisture");
    }
    if (status?.hours_until_water !== null && status?.hours_until_water !== undefined) {
      const overdueHours = Math.max(1, Math.round(Math.abs(status.hours_until_water)));
      if (overdueHours >= 24) {
        return t("care.overdueDays", { days: Math.round(overdueHours / 24) });
      }
      return t("care.overdueHours", { hours: overdueHours });
    }
    return t("status.overdue");
  }
  if (state === "due_soon") {
    if (status?.hours_until_water !== null && status?.hours_until_water !== undefined) {
      const hours = Math.max(1, Math.round(status.hours_until_water));
      return t("care.dueInHours", { hours });
    }
    return t("status.due_soon");
  }
  return t(`status.${state}`);
}

function formatCareHint(
  t: Translator,
  flower: Flower,
  status: ComputedFlowerStatus | undefined,
): string | null {
  const parts: string[] = [];
  if (status?.moisture_value !== null && status?.moisture_value !== undefined) {
    parts.push(
      t("care.soilMoistureHint", {
        value: Math.round(status.moisture_value),
      }),
    );
  }
  if (flower.watering_interval_days !== null) {
    if (
      flower.adaptive_watering_enabled &&
      status?.effective_interval_days !== null &&
      status?.effective_interval_days !== undefined
    ) {
      const formattedDays = Number(status.effective_interval_days.toFixed(1));
      parts.push(t("care.everyDaysAdaptiveHint", { days: formattedDays }));
    } else {
      parts.push(t("care.everyDaysHint", { days: flower.watering_interval_days }));
    }
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

function GroupIcon({ kind }: { kind: CareGroup["kind"] }) {
  if (kind === "zone") {
    return <SquareDashed size={15} className="fm-careview-group-icon" aria-hidden="true" />;
  }
  if (kind === "room") {
    return <Home size={15} className="fm-careview-group-icon" aria-hidden="true" />;
  }
  return <MapPin size={15} className="fm-careview-group-icon" aria-hidden="true" />;
}

export function CareView({
  t,
  language,
  floors,
  selectedFloorId,
  flowers,
  placeables = [],
  flowerStatuses,
  roomClimate = {},
  zoneClimate = {},
  openingStates = {},
  location,
  onWaterFlower,
  onUnwaterFlower,
  onSnoozeFlower,
  onUnsnoozeFlower,
  onWaterFlowersBatch,
  onUnwaterFlowersBatch,
  onLogCareEvent,
  onDeleteCareEvent,
  onOpenFlowerDetails,
  onFindBetterSpot,
  onStartMassAi,
  getPhotoUrl,
}: CareViewProps) {
  const [filter, setFilter] = useState<CareFilter>("all_due");
  const [selectedMassAiIds, setSelectedMassAiIds] = useState<Set<string>>(() => new Set());
  const [wateringIds, setWateringIds] = useState<Record<string, boolean>>({});
  const [snoozingIds, setSnoozingIds] = useState<Record<string, boolean>>({});
  const [busyCareTasks, setBusyCareTasks] = useState<Record<string, boolean>>({});
  const [batchWateringGroups, setBatchWateringGroups] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<CareToastState | null>(null);
  const [undoingToast, setUndoingToast] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const dismissToast = () => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  };

  const showToast = (nextToast: CareToastState) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast(nextToast);
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null;
      setToast(null);
    }, 6500);
  };

  const selectedFloor = useMemo(
    () => (selectedFloorId ? (floors.find((floor) => floor.id === selectedFloorId) ?? null) : null),
    [floors, selectedFloorId],
  );

  const scopedFlowers = useMemo(
    () =>
      selectedFloorId ? flowers.filter((flower) => flower.floor_id === selectedFloorId) : flowers,
    [flowers, selectedFloorId],
  );

  const counts = useMemo(
    () => computeCareFilterCounts(scopedFlowers, flowerStatuses),
    [scopedFlowers, flowerStatuses],
  );

  const autoWateredTodayItems = useMemo(
    () =>
      getAutoWateredTodayItems({
        floors,
        selectedFloorId,
        flowers,
        unassignedLabel: t("care.unassignedGroup"),
      }),
    [floors, selectedFloorId, flowers, t],
  );

  // If the user was viewing Unconfigured or Quarantine and its count drops to zero, fall back cleanly.
  useEffect(() => {
    if (
      (filter === "unknown" && counts.unknown === 0) ||
      (filter === "quarantine" && counts.quarantine === 0)
    ) {
      setFilter("all_due");
    }
  }, [filter, counts.unknown, counts.quarantine]);

  // Prune selections outside active floor scope or deleted flowers.
  useEffect(() => {
    setSelectedMassAiIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(scopedFlowers.map((flower) => flower.id));
      return pruneMassAiSelection(prev, validIds);
    });
  }, [scopedFlowers]);

  const handleFilterChange = (nextFilter: CareFilter) => {
    if (nextFilter !== "mass_ai") {
      setSelectedMassAiIds((prev) => (prev.size === 0 ? prev : new Set()));
    } else if (toast) {
      dismissToast();
    }
    setFilter(nextFilter);
  };

  const handleStartMassAi = () => {
    if (!onStartMassAi) return;
    const orderedIds = collectOrderedSelectedIds(groups, selectedMassAiIds);
    if (orderedIds.length === 0) return;
    onStartMassAi(orderedIds, {
      onClosed: ({ anySaved }) => {
        if (!mountedRef.current) return;
        setSelectedMassAiIds((prev) => resolveMassAiSelectionAfterClose(prev, anySaved));
      },
    });
  };

  const groups = useMemo(
    () =>
      groupFlowersForCare({
        floors,
        selectedFloorId,
        flowers,
        flowerStatuses,
        filter,
        unassignedLabel: t("care.unassignedGroup"),
      }),
    [floors, selectedFloorId, flowers, flowerStatuses, filter, t],
  );

  const mountedRef = useRef(true);
  const requestedThumbIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Load latest status-photo thumbnails for visible flowers (without thumbUrls in deps).
  useEffect(() => {
    const missing: string[] = [];
    for (const group of groups) {
      for (const item of group.items) {
        const latestPhoto =
          item.flower.photos.length > 0 ? item.flower.photos[item.flower.photos.length - 1] : null;
        if (latestPhoto && !requestedThumbIdsRef.current.has(latestPhoto.id)) {
          requestedThumbIdsRef.current.add(latestPhoto.id);
          missing.push(latestPhoto.id);
        }
      }
    }
    if (missing.length === 0) return;

    for (const photoId of missing) {
      void getPhotoUrl(photoId, "thumb")
        .then((url) => {
          if (!mountedRef.current || !url) return;
          setThumbUrls((prev) => (prev[photoId] === url ? prev : { ...prev, [photoId]: url }));
        })
        .catch(() => {
          requestedThumbIdsRef.current.delete(photoId);
        });
    }
  }, [groups, getPhotoUrl]);

  const handleWater = async (flowerId: string) => {
    if (wateringIds[flowerId]) return;
    setWateringIds((prev) => ({ ...prev, [flowerId]: true }));
    try {
      await onWaterFlower(flowerId);
    } finally {
      setWateringIds((prev) => {
        const next = { ...prev };
        delete next[flowerId];
        return next;
      });
    }
  };

  const handleSnooze = async (flowerId: string, days: number) => {
    if (snoozingIds[flowerId]) return;
    setSnoozingIds((prev) => ({ ...prev, [flowerId]: true }));
    try {
      await onSnoozeFlower(flowerId, days);
    } finally {
      setSnoozingIds((prev) => {
        const next = { ...prev };
        delete next[flowerId];
        return next;
      });
    }
  };

  const handleUnsnooze = async (flowerId: string) => {
    if (snoozingIds[flowerId]) return;
    setSnoozingIds((prev) => ({ ...prev, [flowerId]: true }));
    try {
      await onUnsnoozeFlower(flowerId);
    } finally {
      setSnoozingIds((prev) => {
        const next = { ...prev };
        delete next[flowerId];
        return next;
      });
    }
  };

  const handleWaterGroupBatch = async (group: CareGroup) => {
    if (batchWateringGroups[group.key]) return;
    const dueIds = group.items
      .filter((item) => !item.isSnoozed && (item.state === "overdue" || item.state === "due_soon"))
      .map((item) => item.flower.id);
    if (dueIds.length === 0) return;

    setBatchWateringGroups((prev) => ({ ...prev, [group.key]: true }));
    try {
      const watered = await onWaterFlowersBatch(dueIds);
      if (mountedRef.current && watered.length > 0) {
        showToast({ kind: "batch_water", groupTitle: group.title, events: watered });
      }
    } finally {
      if (mountedRef.current) {
        setBatchWateringGroups((prev) => {
          const next = { ...prev };
          delete next[group.key];
          return next;
        });
      }
    }
  };

  const handleLogQuickCareTask = async (flower: Flower, taskType: "fertilize" | "rotate") => {
    const busyKey = `${flower.id}:${taskType}`;
    if (busyCareTasks[busyKey]) return;
    setBusyCareTasks((prev) => ({ ...prev, [busyKey]: true }));
    try {
      const event = await onLogCareEvent({ flower_id: flower.id, care_type: taskType });
      if (mountedRef.current && event) {
        showToast({
          kind: "care_event",
          flowerId: flower.id,
          flowerName: flower.name,
          eventId: event.id,
          taskType,
        });
      }
    } finally {
      if (mountedRef.current) {
        setBusyCareTasks((prev) => {
          const next = { ...prev };
          delete next[busyKey];
          return next;
        });
      }
    }
  };

  const handleUndoToast = async () => {
    if (!toast || undoingToast) return;
    setUndoingToast(true);
    try {
      if (toast.kind === "batch_water") {
        await onUnwaterFlowersBatch(toast.events);
      } else {
        await onDeleteCareEvent(toast.flowerId, toast.eventId);
      }
      if (mountedRef.current) {
        dismissToast();
      }
    } finally {
      if (mountedRef.current) {
        setUndoingToast(false);
      }
    }
  };

  const isDueFilter = filter === "all_due" || filter === "overdue" || filter === "due_soon";
  const isMassAiMode = filter === "mass_ai";
  const emptyHint =
    filter === "snoozed"
      ? t("care.emptySnoozedHint")
      : filter === "quarantine"
        ? t("care.emptyQuarantineHint")
        : t("care.emptyFilterHint");
  const toastMessage = !toast
    ? ""
    : toast.kind === "batch_water"
      ? toast.events.length === 1
        ? t("care.batchWateredToastOne", { group: toast.groupTitle })
        : t("care.batchWateredToast", {
            count: toast.events.length,
            group: toast.groupTitle,
          })
      : toast.taskType === "fertilize"
        ? t("care.fertilizedToast", { name: toast.flowerName })
        : t("care.rotatedToast", { name: toast.flowerName });

  return (
    <main className="fm-main fm-careview">
      <div className="fm-careview-shell">
        <div className="fm-careview-main">
          <header className="fm-careview-header">
            <div>
              <h1>{t("care.title")}</h1>
              <p>
                {selectedFloor
                  ? t("care.subtitleFloor", { floor: selectedFloor.name })
                  : t("care.subtitleAllFloors")}
              </p>
            </div>
          </header>

          <CareFilterSelector t={t} value={filter} counts={counts} onChange={handleFilterChange} />

          {!isMassAiMode && (
            <AutoWateredTodayBar
              t={t}
              language={language}
              items={autoWateredTodayItems}
              onOpenFlowerDetails={onOpenFlowerDetails}
              onUnwaterFlower={onUnwaterFlower}
            />
          )}

          {groups.length === 0 ? (
            <section className="fm-careview-empty">
              <CheckCircle2 size={32} className="fm-careview-empty-icon" aria-hidden="true" />
              <h2>{isDueFilter ? t("care.allCaughtUp") : t("care.emptyFilterTitle")}</h2>
              <p>{isDueFilter ? t("care.allCaughtUpHint") : emptyHint}</p>
            </section>
          ) : isMassAiMode ? (
            <CareMassAiGroupList
              t={t}
              groups={groups}
              selectedIds={selectedMassAiIds}
              thumbUrls={thumbUrls}
              hasFloatingBar={selectedMassAiIds.size > 0}
              formatStatusBadge={(status) => formatStatusBadge(t, status)}
              onToggleFlower={(flowerId) =>
                setSelectedMassAiIds((prev) => toggleMassAiSelection(prev, flowerId))
              }
              onToggleGroup={(groupIds) =>
                setSelectedMassAiIds((prev) => toggleGroupMassAiSelection(prev, groupIds))
              }
            />
          ) : (
            <div className="fm-careview-groups">
              {groups.map((group) => {
                const dueCount = group.overdueCount + group.dueSoonCount;
                const isBatchWatering = Boolean(batchWateringGroups[group.key]);

                return (
                  <section key={group.key} className="fm-careview-group" aria-label={group.title}>
                    <header className="fm-careview-group-header">
                      <div className="fm-careview-group-title-wrap">
                        <GroupIcon kind={group.kind} />
                        <h2 className="fm-careview-group-title">{group.title}</h2>
                        {group.subtitle && (
                          <span className="fm-careview-group-sub">· {group.subtitle}</span>
                        )}
                      </div>
                      <div className="fm-careview-group-actions">
                        {isDueFilter && dueCount > 0 && (
                          <button
                            type="button"
                            className="fm-btn fm-btn-secondary fm-careview-batch-btn"
                            disabled={isBatchWatering}
                            aria-busy={isBatchWatering}
                            onClick={() => void handleWaterGroupBatch(group)}
                          >
                            <Droplets size={13} aria-hidden="true" />
                            <span>
                              {isBatchWatering
                                ? t("care.wateringAll")
                                : t("care.waterAllDue", { count: dueCount })}
                            </span>
                          </button>
                        )}
                        {group.floorName && (
                          <span className="fm-careview-group-floor">{group.floorName}</span>
                        )}
                      </div>
                    </header>

                    <ul className="fm-careview-list">
                      {group.items.map(
                        ({
                          flower,
                          status,
                          state,
                          isSnoozed,
                          isQuarantined,
                          fertilizeDue,
                          rotateDue,
                        }) => {
                          const latestPhoto =
                            flower.photos.length > 0
                              ? flower.photos[flower.photos.length - 1]
                              : null;
                          const thumbUrl = latestPhoto ? thumbUrls[latestPhoto.id] : undefined;
                          const hint = formatCareHint(t, flower, status);
                          const isWatering = Boolean(wateringIds[flower.id]);
                          const isSnoozing = Boolean(snoozingIds[flower.id]);
                          const isFertilizing = Boolean(busyCareTasks[`${flower.id}:fertilize`]);
                          const isRotating = Boolean(busyCareTasks[`${flower.id}:rotate`]);
                          const fertOverdue = isCareTaskOverdue(status?.fertilize_status);
                          const rotOverdue = isCareTaskOverdue(status?.rotate_status);
                          const isDue = !isSnoozed && (state === "overdue" || state === "due_soon");

                          return (
                            <li key={flower.id} className="fm-careview-row">
                              <button
                                type="button"
                                className="fm-careview-row-main"
                                onClick={() => onOpenFlowerDetails(flower.id)}
                              >
                                <span className="fm-careview-thumb" aria-hidden="true">
                                  {thumbUrl ? (
                                    <img src={thumbUrl} alt="" className="fm-careview-thumb-img" />
                                  ) : (
                                    <Sprout size={18} />
                                  )}
                                </span>

                                <span className="fm-careview-row-body">
                                  <span className="fm-careview-row-title-line">
                                    <span className="fm-careview-row-title">{flower.name}</span>
                                    {flower.species && (
                                      <span className="fm-careview-row-species">
                                        · {flower.species}
                                      </span>
                                    )}
                                  </span>
                                  <span className="fm-careview-row-meta">
                                    <span
                                      className={`fm-pill ${isSnoozed ? "fm-pill-snoozed" : `fm-pill-${state}`}`}
                                    >
                                      {formatStatusBadge(t, status)}
                                    </span>
                                    {isQuarantined && (
                                      <span className="fm-pill fm-care-pill-quarantine">
                                        <Bug size={11} aria-hidden="true" />
                                        <span>{t("care.pillQuarantine")}</span>
                                      </span>
                                    )}
                                    {fertilizeDue && (
                                      <span
                                        className={`fm-pill ${fertOverdue ? "fm-care-pill-task-overdue" : "fm-care-pill-task-due"}`}
                                      >
                                        <FlaskConical size={11} aria-hidden="true" />
                                        <span>{t("care.pillFertilizeDue")}</span>
                                      </span>
                                    )}
                                    {rotateDue && (
                                      <span
                                        className={`fm-pill ${rotOverdue ? "fm-care-pill-task-overdue" : "fm-care-pill-task-due"}`}
                                      >
                                        <RotateCw size={11} aria-hidden="true" />
                                        <span>{t("care.pillRotateDue")}</span>
                                      </span>
                                    )}
                                    {hint && <span className="fm-careview-row-hint">{hint}</span>}
                                  </span>
                                </span>
                              </button>

                              <div className="fm-careview-row-actions">
                                {fertilizeDue && (
                                  <button
                                    type="button"
                                    className="fm-btn fm-btn-secondary fm-careview-task-btn"
                                    disabled={isFertilizing}
                                    aria-busy={isFertilizing}
                                    aria-label={t("care.fertilizeAction")}
                                    title={t("care.fertilizeAction")}
                                    onClick={() => void handleLogQuickCareTask(flower, "fertilize")}
                                  >
                                    <FlaskConical size={13} aria-hidden="true" />
                                    <span className="fm-careview-action-label-desktop">
                                      {isFertilizing
                                        ? t("care.fertilizing")
                                        : t("care.fertilizeAction")}
                                    </span>
                                  </button>
                                )}
                                {rotateDue && (
                                  <button
                                    type="button"
                                    className="fm-btn fm-btn-secondary fm-careview-task-btn"
                                    disabled={isRotating}
                                    aria-busy={isRotating}
                                    aria-label={t("care.rotateAction")}
                                    title={t("care.rotateAction")}
                                    onClick={() => void handleLogQuickCareTask(flower, "rotate")}
                                  >
                                    <RotateCw size={13} aria-hidden="true" />
                                    <span className="fm-careview-action-label-desktop">
                                      {isRotating ? t("care.rotating") : t("care.rotateAction")}
                                    </span>
                                  </button>
                                )}
                                {isDue && (
                                  <button
                                    type="button"
                                    className="fm-btn fm-btn-secondary fm-careview-snooze-btn"
                                    disabled={isSnoozing || isWatering}
                                    aria-busy={isSnoozing}
                                    aria-label={t("care.stillMoist2d")}
                                    title={t("care.stillMoist2d")}
                                    onClick={() => void handleSnooze(flower.id, 2)}
                                  >
                                    <Clock size={13} aria-hidden="true" />
                                    <span className="fm-careview-action-label-desktop">
                                      {isSnoozing ? t("care.snoozing") : t("care.stillMoist2d")}
                                    </span>
                                    <span className="fm-careview-action-label-mobile">
                                      {isSnoozing ? "…" : t("care.stillMoist2dShort")}
                                    </span>
                                  </button>
                                )}
                                {isSnoozed && (
                                  <button
                                    type="button"
                                    className="fm-btn fm-btn-secondary fm-careview-snooze-btn"
                                    disabled={isSnoozing || isWatering}
                                    aria-busy={isSnoozing}
                                    aria-label={t("care.unsnooze")}
                                    title={t("care.unsnooze")}
                                    onClick={() => void handleUnsnooze(flower.id)}
                                  >
                                    <RotateCcw size={13} aria-hidden="true" />
                                    <span className="fm-careview-action-label-desktop">
                                      {isSnoozing ? t("care.unsnoozing") : t("care.unsnooze")}
                                    </span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="fm-btn fm-btn-primary fm-careview-water-btn"
                                  disabled={isWatering || isSnoozing}
                                  aria-busy={isWatering}
                                  onClick={() => void handleWater(flower.id)}
                                >
                                  <Droplets size={14} aria-hidden="true" />
                                  <span>
                                    {isWatering ? t("care.watering") : t("care.waterNow")}
                                  </span>
                                </button>
                              </div>
                            </li>
                          );
                        },
                      )}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        <aside className="fm-careview-sidebar">
          {onFindBetterSpot && (
            <PlacementHealthCard
              t={t}
              floors={floors}
              selectedFloorId={selectedFloorId}
              flowers={flowers}
              placeables={placeables}
              roomClimate={roomClimate}
              zoneClimate={zoneClimate}
              openingStates={openingStates}
              location={location}
              onOpenFlowerDetails={onOpenFlowerDetails}
              onFindBetterSpot={onFindBetterSpot}
            />
          )}
          <CareForecastCard
            t={t}
            language={language}
            flowers={flowers}
            flowerStatuses={flowerStatuses}
            selectedFloorId={selectedFloorId}
            onOpenFlowerDetails={onOpenFlowerDetails}
          />
        </aside>
      </div>

      {isMassAiMode && (
        <MassAiSelectionBar
          t={t}
          selectedCount={selectedMassAiIds.size}
          onClear={() => setSelectedMassAiIds(new Set())}
          onAskAi={handleStartMassAi}
        />
      )}

      {!isMassAiMode && toast && (
        <div className="fm-careview-toast" role="status" aria-live="polite">
          <CheckCircle2 size={16} className="fm-careview-toast-icon" aria-hidden="true" />
          <span className="fm-careview-toast-msg">{toastMessage}</span>
          <button
            type="button"
            className="fm-careview-toast-undo"
            disabled={undoingToast}
            onClick={() => void handleUndoToast()}
          >
            {t("care.undo")}
          </button>
          <button
            type="button"
            className="fm-careview-toast-close"
            aria-label={t("care.dismissToast")}
            onClick={dismissToast}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}
    </main>
  );
}
