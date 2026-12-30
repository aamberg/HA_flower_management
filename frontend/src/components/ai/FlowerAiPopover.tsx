import { Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { extractErrorMessage } from "../../api/errors";
import type {
  AiPlantResult,
  ApplyAiResultInput,
  AskAiInput,
  Floor,
  Flower,
  Language,
} from "../../api/types";
import type { Translator } from "../../i18n";
import { AskAgainPopover } from "./AskAgainPopover";
import { FlowerAiAccordionItem } from "./FlowerAiAccordionItem";
import {
  type ApplyFieldSelection,
  buildApplyAiPayload,
  createInitialSession,
  type FlowerAiSession,
  type FlowerAiSource,
  getProgressCounts,
  hasUnsavedOrPendingWork,
  rejectItem,
  removeItem,
  requeueItemPriorityNext,
  resolveItem,
  startNextQueuedItem,
  toggleItemExpanded,
  toggleSelectionField,
} from "./flowerAiState";

export interface FlowerAiPopoverProps {
  flowerIds: readonly string[];
  source: FlowerAiSource;
  flowers: Record<string, Flower>;
  floors: readonly Floor[];
  language: Language;
  t: Translator;
  onAskAi: (input: AskAiInput) => Promise<AiPlantResult>;
  onApplyAiResult: (input: ApplyAiResultInput) => Promise<unknown>;
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  onClose: (outcome: { anySaved: boolean }) => void;
}

export function resolveFlowerLocationLabel(
  flower: Pick<Flower, "floor_id" | "room_id" | "zone_id">,
  floors: readonly Floor[],
  fallbackLabel: string,
): string {
  const floor = floors.find((entry) => entry.id === flower.floor_id);
  if (floor) {
    if (flower.zone_id) {
      const zone = floor.zones[flower.zone_id];
      if (zone?.name) return zone.name;
    }
    if (flower.room_id) {
      const room = floor.rooms[flower.room_id];
      if (room?.name) return room.name;
    }
  }
  return fallbackLabel;
}

function getLatestPhotoId(flower: Pick<Flower, "photos">): string | null {
  if (flower.photos.length === 0) return null;
  const latest = flower.photos[flower.photos.length - 1];
  return latest?.id || null;
}

let nextPopoverSessionId = 0;

export function FlowerAiPopover({
  flowerIds,
  source,
  flowers,
  floors,
  language,
  t,
  onAskAi,
  onApplyAiResult,
  getPhotoUrl,
  onClose,
}: FlowerAiPopoverProps) {
  const titleId = useId();

  const [session, setSession] = useState<FlowerAiSession>(() =>
    createInitialSession(flowerIds, source),
  );
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [askAgainFlowerId, setAskAgainFlowerId] = useState<string | null>(null);
  const [savingFlowerIds, setSavingFlowerIds] = useState<Record<string, boolean>>({});
  const [saveErrors, setSaveErrors] = useState<Record<string, string>>({});
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});

  const sessionRef = useRef<FlowerAiSession>(session);
  sessionRef.current = session;

  const flowersRef = useRef(flowers);
  flowersRef.current = flowers;

  const onAskAiRef = useRef(onAskAi);
  onAskAiRef.current = onAskAi;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const tRef = useRef(t);
  tRef.current = t;

  const mountedRef = useRef(true);
  const sessionIdRef = useRef(0);
  if (sessionIdRef.current === 0) {
    nextPopoverSessionId += 1;
    sessionIdRef.current = nextPopoverSessionId;
  }
  const closeOnceRef = useRef(false);
  const nextRequestIdRef = useRef(0);
  const startedRequestIdsRef = useRef<Set<number>>(new Set());
  const savingIdsRef = useRef<Set<string>>(new Set());
  const requestedThumbIdsRef = useRef<Set<string>>(new Set());
  const lastFlowersSnapshotRef = useRef<Record<string, Flower>>({});

  // Cache flower snapshots so removed/edited flowers don't break in-flight row rendering.
  for (const item of session.items) {
    const live = flowers[item.flowerId];
    if (live) {
      lastFlowersSnapshotRef.current[item.flowerId] = live;
    }
  }

  const commitSession = useCallback((next: FlowerAiSession) => {
    sessionRef.current = next;
    setSession(next);
  }, []);

  const closeOnce = useCallback((anySaved: boolean) => {
    if (closeOnceRef.current) return;
    closeOnceRef.current = true;
    onCloseRef.current({ anySaved });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Close immediately if initialized with zero valid flower IDs.
  useEffect(() => {
    if (sessionRef.current.items.length === 0) {
      closeOnce(sessionRef.current.anySaved);
    }
  }, [closeOnce]);

  const requestClose = useCallback(() => {
    if (hasUnsavedOrPendingWork(sessionRef.current)) {
      setConfirmCloseOpen(true);
      return;
    }
    closeOnce(sessionRef.current.anySaved);
  }, [closeOnce]);

  // Escape prompts close confirmation when pending/unsaved work remains.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (askAgainFlowerId !== null) return;
      event.stopPropagation();
      event.preventDefault();
      if (confirmCloseOpen) {
        setConfirmCloseOpen(false);
        return;
      }
      requestClose();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [askAgainFlowerId, confirmCloseOpen, requestClose]);

  // Step 1 of sequential runner: promote head of queue when nothing is analyzing.
  const analyzingItem = useMemo(
    () => session.items.find((item) => item.phase.status === "analyzing") ?? null,
    [session.items],
  );
  const queueLength = session.queue.length;

  useEffect(() => {
    if (analyzingItem || queueLength === 0) return;
    const nextRequestId = nextRequestIdRef.current + 1;
    nextRequestIdRef.current = nextRequestId;
    const next = startNextQueuedItem(sessionRef.current, nextRequestId);
    if (next !== sessionRef.current) {
      commitSession(next);
    }
  }, [analyzingItem, queueLength, commitSession]);

  // Step 2 of sequential runner: execute the single analyzing request once per requestId.
  const activeFlowerId = analyzingItem?.flowerId ?? null;
  const activeRequestId =
    analyzingItem && analyzingItem.phase.status === "analyzing"
      ? analyzingItem.phase.requestId
      : null;
  const activeHintName = analyzingItem?.phase.hintName;
  const activeHintSpecies = analyzingItem?.phase.hintSpecies;

  useEffect(() => {
    if (activeFlowerId === null || activeRequestId === null) return;
    if (startedRequestIdsRef.current.has(activeRequestId)) return;
    startedRequestIdsRef.current.add(activeRequestId);

    const capturedSessionId = sessionIdRef.current;
    const snapshot =
      flowersRef.current[activeFlowerId] ?? lastFlowersSnapshotRef.current[activeFlowerId];

    const input: AskAiInput = {
      flower_id: activeFlowerId,
      language,
      apply_care_info: false,
    };
    if (activeHintName) input.hint_name = activeHintName;
    if (activeHintSpecies) input.hint_species = activeHintSpecies;

    void onAskAiRef
      .current(input)
      .then((result) => {
        if (!mountedRef.current || sessionIdRef.current !== capturedSessionId) return;
        const targetFlower = flowersRef.current[activeFlowerId] ?? snapshot;
        if (!targetFlower) {
          const next = rejectItem(
            sessionRef.current,
            activeFlowerId,
            activeRequestId,
            tRef.current("plant.flowerAi.plantUnavailable"),
          );
          if (next !== sessionRef.current) commitSession(next);
          return;
        }
        const next = resolveItem(
          sessionRef.current,
          activeFlowerId,
          activeRequestId,
          targetFlower,
          result,
        );
        if (next !== sessionRef.current) commitSession(next);
      })
      .catch((err: unknown) => {
        if (!mountedRef.current || sessionIdRef.current !== capturedSessionId) return;
        const message = extractErrorMessage(err);
        const next = rejectItem(sessionRef.current, activeFlowerId, activeRequestId, message);
        if (next !== sessionRef.current) commitSession(next);
      });
  }, [activeFlowerId, activeRequestId, activeHintName, activeHintSpecies, language, commitSession]);

  // Deduplicated thumbnail fetches. Shared ObjectURLs are owned by HaApiClient and
  // revoked there on delete/dispose, so we intentionally do not revoke them on unmount.
  useEffect(() => {
    for (const item of session.items) {
      const flower = flowers[item.flowerId] ?? lastFlowersSnapshotRef.current[item.flowerId];
      if (!flower) continue;
      const photoId = getLatestPhotoId(flower);
      if (!photoId || requestedThumbIdsRef.current.has(photoId)) continue;
      requestedThumbIdsRef.current.add(photoId);

      const capturedSessionId = sessionIdRef.current;
      void getPhotoUrl(photoId, "thumb")
        .then((url) => {
          if (!mountedRef.current || sessionIdRef.current !== capturedSessionId || !url) return;
          setThumbUrls((prev) => (prev[photoId] === url ? prev : { ...prev, [photoId]: url }));
        })
        .catch(() => {
          // Keep failed photo IDs marked for this popover session so broken thumbnails
          // do not retry on every accordion toggle, checkbox change, or queue update.
        });
    }
  }, [session.items, flowers, getPhotoUrl]);

  const handleToggleExpanded = useCallback(
    (flowerId: string) => {
      const next = toggleItemExpanded(sessionRef.current, flowerId);
      if (next !== sessionRef.current) commitSession(next);
    },
    [commitSession],
  );

  const handleToggleField = useCallback(
    (flowerId: string, field: keyof ApplyFieldSelection) => {
      const next = toggleSelectionField(sessionRef.current, flowerId, field);
      if (next !== sessionRef.current) commitSession(next);
    },
    [commitSession],
  );

  const handleOpenAskAgain = useCallback((flowerId: string) => {
    if (savingIdsRef.current.has(flowerId)) return;
    setAskAgainFlowerId(flowerId);
  }, []);

  const handleAskAgainSubmit = useCallback(
    (flowerId: string, hintName?: string, hintSpecies?: string) => {
      setAskAgainFlowerId(null);
      setSaveErrors((prev) => {
        if (!(flowerId in prev)) return prev;
        const next = { ...prev };
        delete next[flowerId];
        return next;
      });
      const next = requeueItemPriorityNext(sessionRef.current, flowerId, hintName, hintSpecies);
      if (next !== sessionRef.current) commitSession(next);
    },
    [commitSession],
  );

  const handleCancelItem = useCallback(
    (flowerId: string) => {
      if (savingIdsRef.current.has(flowerId)) return;
      setSaveErrors((prev) => {
        if (!(flowerId in prev)) return prev;
        const next = { ...prev };
        delete next[flowerId];
        return next;
      });
      const next = removeItem(sessionRef.current, flowerId);
      commitSession(next);
      if (next.items.length === 0) {
        closeOnce(next.anySaved);
      }
    },
    [commitSession, closeOnce],
  );

  const handleSaveItem = useCallback(
    async (flowerId: string) => {
      if (savingIdsRef.current.has(flowerId)) return;
      const item = sessionRef.current.items.find((entry) => entry.flowerId === flowerId);
      const flower = flowersRef.current[flowerId] ?? lastFlowersSnapshotRef.current[flowerId];
      if (!item || !flower || item.phase.status !== "finished") return;

      let payload: ApplyAiResultInput;
      try {
        payload = buildApplyAiPayload(flower, item, language, new Date().toISOString());
      } catch (err) {
        setSaveErrors((prev) => ({ ...prev, [flowerId]: extractErrorMessage(err) }));
        return;
      }

      const capturedSessionId = sessionIdRef.current;
      savingIdsRef.current.add(flowerId);
      setSavingFlowerIds((prev) => ({ ...prev, [flowerId]: true }));
      setSaveErrors((prev) => {
        if (!(flowerId in prev)) return prev;
        const next = { ...prev };
        delete next[flowerId];
        return next;
      });

      try {
        await onApplyAiResult(payload);
        if (!mountedRef.current || sessionIdRef.current !== capturedSessionId) return;
        const next = removeItem(sessionRef.current, flowerId, { saved: true });
        commitSession(next);
        if (next.items.length === 0) {
          closeOnce(next.anySaved);
        }
      } catch (err) {
        if (!mountedRef.current || sessionIdRef.current !== capturedSessionId) return;
        setSaveErrors((prev) => ({ ...prev, [flowerId]: extractErrorMessage(err) }));
      } finally {
        savingIdsRef.current.delete(flowerId);
        if (mountedRef.current && sessionIdRef.current === capturedSessionId) {
          setSavingFlowerIds((prev) => {
            if (!prev[flowerId]) return prev;
            const next = { ...prev };
            delete next[flowerId];
            return next;
          });
        }
      }
    },
    [language, onApplyAiResult, commitSession, closeOnce],
  );

  const progress = getProgressCounts(session);
  const askAgainItem = askAgainFlowerId
    ? (session.items.find((entry) => entry.flowerId === askAgainFlowerId) ?? null)
    : null;
  const askAgainFlower = askAgainFlowerId
    ? (flowers[askAgainFlowerId] ?? lastFlowersSnapshotRef.current[askAgainFlowerId] ?? null)
    : null;
  const askAgainPhotoId = askAgainFlower ? getLatestPhotoId(askAgainFlower) : null;

  return (
    <>
      <div className="fm-ai-backdrop" role="presentation">
        <div className="fm-ai-popover" role="dialog" aria-modal="true" aria-labelledby={titleId}>
          <div className="fm-ai-header">
            <div className="fm-ai-header-text">
              <div className="fm-ai-title-row">
                <Sparkles size={18} className="fm-ai-title-icon" aria-hidden="true" />
                <h2 id={titleId} className="fm-ai-title">
                  {t("plant.flowerAi.title")}
                </h2>
              </div>
              <p className="fm-ai-subtitle">
                {t("plant.flowerAi.progressSubtitle", {
                  done: progress.done,
                  total: progress.total,
                })}
              </p>
            </div>

            <button
              type="button"
              className="fm-ai-close-btn"
              aria-label={t("plant.flowerAi.closeAria")}
              onClick={requestClose}
            >
              <X size={19} aria-hidden="true" />
            </button>
          </div>

          {confirmCloseOpen && (
            <div className="fm-ai-confirm-bar" role="alertdialog" aria-live="assertive">
              <div className="fm-ai-confirm-text">
                <strong>{t("plant.flowerAi.confirmCloseTitle")}</strong>
                <span>{t("plant.flowerAi.confirmCloseBody")}</span>
              </div>
              <div className="fm-ai-confirm-actions">
                <button
                  type="button"
                  className="fm-ai-btn fm-ai-btn-cancel"
                  onClick={() => setConfirmCloseOpen(false)}
                >
                  {t("plant.flowerAi.keepOpen")}
                </button>
                <button
                  type="button"
                  className="fm-ai-btn fm-ai-btn-danger"
                  onClick={() => closeOnce(sessionRef.current.anySaved)}
                >
                  {t("plant.flowerAi.discardAndClose")}
                </button>
              </div>
            </div>
          )}

          <div className="fm-ai-body">
            {session.items.map((item) => {
              const flower =
                flowers[item.flowerId] ?? lastFlowersSnapshotRef.current[item.flowerId];
              if (!flower) return null;
              const photoId = getLatestPhotoId(flower);
              const thumbUrl = photoId ? thumbUrls[photoId] : undefined;
              const locationLabel = resolveFlowerLocationLabel(
                flower,
                floors,
                t("plant.flowerAi.noLocation"),
              );
              return (
                <FlowerAiAccordionItem
                  key={item.flowerId}
                  item={item}
                  flower={flower}
                  locationLabel={locationLabel}
                  thumbUrl={thumbUrl}
                  saving={Boolean(savingFlowerIds[item.flowerId])}
                  saveError={saveErrors[item.flowerId] ?? null}
                  t={t}
                  onToggleExpanded={handleToggleExpanded}
                  onToggleField={handleToggleField}
                  onOpenAskAgain={handleOpenAskAgain}
                  onCancel={handleCancelItem}
                  onSave={(id) => {
                    void handleSaveItem(id);
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {askAgainFlower && askAgainItem && (
        <AskAgainPopover
          flower={askAgainFlower}
          initialHintName={askAgainItem.phase.hintName}
          initialHintSpecies={askAgainItem.phase.hintSpecies}
          thumbUrl={askAgainPhotoId ? thumbUrls[askAgainPhotoId] : undefined}
          t={t}
          onCancel={() => setAskAgainFlowerId(null)}
          onSubmit={(hintName, hintSpecies) =>
            handleAskAgainSubmit(askAgainFlower.id, hintName, hintSpecies)
          }
        />
      )}
    </>
  );
}
