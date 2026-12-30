import { AlertCircle, ClipboardList, ImageIcon, Printer, RotateCcw, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type {
  ComputedFlowerStatus,
  Floor,
  Flower,
  HomeLocation,
  Language,
  PlaceableItem,
} from "../../api/types";
import type { Translator } from "../../i18n";
import { buildSitterGuideHtml } from "./sitterHtml";
import { loadSitterPhotoDataUrls } from "./sitterPhotos";
import { buildSitterGuideModel } from "./sitterSchedule";

export interface PlantSitterDialogProps {
  t: Translator;
  language: Language;
  floors: Floor[];
  flowers: Flower[];
  placeables: PlaceableItem[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  location?: HomeLocation;
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  onClose: () => void;
}

type PhotoLoadState =
  | { kind: "idle" }
  | { kind: "loading"; loaded: number; total: number }
  | { kind: "ready"; loaded: number; total: number };

const PRINT_CLEANUP_FALLBACK_MS = 60_000;

export function PlantSitterDialog({
  t,
  language,
  floors,
  flowers,
  placeables,
  flowerStatuses,
  location,
  getPhotoUrl,
  onClose,
}: PlantSitterDialogProps) {
  const titleId = useId();
  const scopeId = useId();
  const startId = useId();
  const endId = useId();
  const notesId = useId();

  const [selectedFloorId, setSelectedFloorId] = useState<string>("all");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [photoDataUrls, setPhotoDataUrls] = useState<Record<string, string>>({});
  const [photoState, setPhotoState] = useState<PhotoLoadState>({ kind: "idle" });
  const [isPrinting, setIsPrinting] = useState(false);

  const generatedAt = useMemo(() => new Date(), []);
  const printFrameRef = useRef<HTMLIFrameElement | null>(null);
  const printTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
        printTimerRef.current = null;
      }
      if (printFrameRef.current) {
        printFrameRef.current.remove();
        printFrameRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  const sortedFloors = useMemo(
    () => [...floors].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
    [floors],
  );

  const effectiveFloorId =
    selectedFloorId !== "all" && sortedFloors.some((f) => f.id === selectedFloorId)
      ? selectedFloorId
      : null;

  const scopedFlowers = useMemo(
    () =>
      effectiveFloorId !== null
        ? flowers.filter((flower) => flower.floor_id === effectiveFloorId)
        : flowers,
    [flowers, effectiveFloorId],
  );

  const photoSignature = useMemo(
    () =>
      scopedFlowers
        .map((f) => {
          const latestId = f.photos?.[f.photos.length - 1]?.id ?? "";
          return latestId ? `${f.id}:${latestId}` : "";
        })
        .filter(Boolean)
        .sort()
        .join("|"),
    [scopedFlowers],
  );

  const scopedFlowersRef = useRef(scopedFlowers);
  scopedFlowersRef.current = scopedFlowers;

  // Fetch thumbnails as validated data: URLs keyed on (flowerId, latestPhotoId) pairs
  // so unrelated live sensor updates don't refetch, and deleted photos are pruned.
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally keyed on photoSignature
  useEffect(() => {
    let cancelled = false;
    const currentFlowers = scopedFlowersRef.current;
    const activePhotoFlowerIds = new Set(
      currentFlowers.filter((f) => (f.photos?.length ?? 0) > 0).map((f) => f.id),
    );
    const totalWithPhotos = activePhotoFlowerIds.size;

    setPhotoDataUrls((prev) => {
      let changed = false;
      const next: Record<string, string> = {};
      for (const [id, dataUrl] of Object.entries(prev)) {
        if (activePhotoFlowerIds.has(id)) {
          next[id] = dataUrl;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    if (totalWithPhotos === 0) {
      setPhotoState({ kind: "ready", loaded: 0, total: 0 });
      return;
    }

    setPhotoState({ kind: "loading", loaded: 0, total: totalWithPhotos });
    void loadSitterPhotoDataUrls({
      flowers: currentFlowers,
      getPhotoUrl,
      isCancelled: () => cancelled || !mountedRef.current,
      onProgress: (loaded, total) => {
        if (!cancelled && mountedRef.current) {
          setPhotoState(
            loaded >= total ? { kind: "ready", loaded, total } : { kind: "loading", loaded, total },
          );
        }
      },
    }).then((loadedMap) => {
      if (cancelled || !mountedRef.current) return;
      setPhotoDataUrls(loadedMap);
    });

    return () => {
      cancelled = true;
    };
  }, [photoSignature, getPhotoUrl]);

  const model = useMemo(
    () =>
      buildSitterGuideModel({
        floors,
        flowers,
        placeables,
        flowerStatuses,
        options: {
          floorId: effectiveFloorId,
          startDate: startDate || null,
          endDate: endDate || null,
          notes,
          generatedAt,
          language,
          latitude: location?.latitude ?? null,
          photoDataUrls,
        },
        allFloorsLabel: t("floors.allFloors"),
        unassignedLabel: t("summary.unassigned"),
      }),
    [
      floors,
      flowers,
      placeables,
      flowerStatuses,
      effectiveFloorId,
      startDate,
      endDate,
      notes,
      generatedAt,
      language,
      location?.latitude,
      photoDataUrls,
      t,
    ],
  );

  const previewHtml = useMemo(
    () =>
      buildSitterGuideHtml({
        model,
        photoDataUrls,
        t,
        language,
      }),
    [model, photoDataUrls, t, language],
  );

  const handlePrint = () => {
    if (isPrinting) return;
    setIsPrinting(true);

    // Clean up any previous print frame before mounting a fresh one
    if (printTimerRef.current !== null) {
      window.clearTimeout(printTimerRef.current);
      printTimerRef.current = null;
    }
    if (printFrameRef.current) {
      printFrameRef.current.remove();
      printFrameRef.current = null;
    }

    const iframe = document.createElement("iframe");
    iframe.setAttribute("sandbox", "allow-same-origin allow-modals");
    iframe.setAttribute("aria-hidden", "true");
    iframe.setAttribute("tabindex", "-1");
    iframe.style.position = "fixed";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.opacity = "0";
    iframe.style.pointerEvents = "none";
    iframe.srcdoc = previewHtml;
    printFrameRef.current = iframe;

    const cleanup = () => {
      if (printTimerRef.current !== null) {
        window.clearTimeout(printTimerRef.current);
        printTimerRef.current = null;
      }
      if (printFrameRef.current === iframe) {
        iframe.remove();
        printFrameRef.current = null;
      }
      if (mountedRef.current) {
        setIsPrinting(false);
      }
    };

    iframe.addEventListener(
      "load",
      () => {
        const win = iframe.contentWindow;
        if (!win) {
          cleanup();
          return;
        }
        win.addEventListener("afterprint", cleanup, { once: true });
        printTimerRef.current = window.setTimeout(cleanup, PRINT_CLEANUP_FALLBACK_MS);
        try {
          win.focus();
          win.print();
        } catch {
          cleanup();
        }
      },
      { once: true },
    );

    document.body.appendChild(iframe);
  };

  const hasAnyDateInput = Boolean(startDate || endDate);

  return (
    <div
      className="fm-sitter-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="fm-sitter-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="fm-sitter-header">
          <div className="fm-sitter-title-wrap">
            <ClipboardList size={18} className="fm-sitter-title-icon" aria-hidden="true" />
            <div>
              <h2 id={titleId} className="fm-sitter-title">
                {t("sitter.title")}
              </h2>
              <p className="fm-sitter-subtitle">{t("sitter.dialogSubtitle")}</p>
            </div>
          </div>
          <button
            type="button"
            className="fm-btn fm-btn-icon"
            onClick={onClose}
            aria-label={t("sitter.close")}
            title={t("sitter.close")}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="fm-sitter-body">
          <aside className="fm-sitter-controls">
            <div className="fm-sitter-field">
              <label htmlFor={scopeId} className="fm-sitter-label">
                {t("sitter.scopeLabel")}
              </label>
              <select
                id={scopeId}
                className="fm-input fm-sitter-select"
                value={effectiveFloorId ?? "all"}
                onChange={(e) => setSelectedFloorId(e.target.value)}
              >
                <option value="all">{t("floors.allFloors")}</option>
                {sortedFloors.map((floor) => (
                  <option key={floor.id} value={floor.id}>
                    {floor.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="fm-sitter-field">
              <div className="fm-sitter-label-row">
                <span className="fm-sitter-label">{t("sitter.vacationDatesLabel")}</span>
                {hasAnyDateInput && (
                  <button
                    type="button"
                    className="fm-sitter-clear-btn"
                    onClick={() => {
                      setStartDate("");
                      setEndDate("");
                    }}
                  >
                    <RotateCcw size={11} aria-hidden="true" />
                    <span>{t("sitter.clearDates")}</span>
                  </button>
                )}
              </div>
              <div className="fm-sitter-date-grid">
                <div className="fm-sitter-date-cell">
                  <label htmlFor={startId} className="fm-sitter-mini-label">
                    {t("sitter.startDate")}
                  </label>
                  <input
                    id={startId}
                    type="date"
                    className="fm-input"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
                <div className="fm-sitter-date-cell">
                  <label htmlFor={endId} className="fm-sitter-mini-label">
                    {t("sitter.endDate")}
                  </label>
                  <input
                    id={endId}
                    type="date"
                    className="fm-input"
                    value={endDate}
                    min={startDate || undefined}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                </div>
              </div>
              {model.dateRangeInvalid ? (
                <p className="fm-sitter-warn" role="alert">
                  <AlertCircle size={13} aria-hidden="true" />
                  <span>{t("sitter.invalidDateRange")}</span>
                </p>
              ) : (
                <p className="fm-sitter-hint">{t("sitter.datesHint")}</p>
              )}
            </div>

            <div className="fm-sitter-field">
              <label htmlFor={notesId} className="fm-sitter-label">
                {t("sitter.notesLabel")}
              </label>
              <textarea
                id={notesId}
                className="fm-input fm-sitter-textarea"
                rows={4}
                maxLength={1000}
                placeholder={t("sitter.notesPlaceholder")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div className="fm-sitter-status-row">
              {photoState.kind === "loading" && (
                <span className="fm-sitter-photo-status">
                  <ImageIcon size={13} aria-hidden="true" />
                  <span>
                    {t("sitter.loadingPhotos", {
                      loaded: photoState.loaded,
                      total: photoState.total,
                    })}
                  </span>
                </span>
              )}
              {photoState.kind === "ready" && photoState.total > 0 && (
                <span className="fm-sitter-photo-status fm-sitter-photo-status-ready">
                  <ImageIcon size={13} aria-hidden="true" />
                  <span>
                    {t("sitter.photosReady", {
                      loaded: Object.keys(photoDataUrls).filter((id) =>
                        scopedFlowers.some((f) => f.id === id && (f.photos?.length ?? 0) > 0),
                      ).length,
                      total: photoState.total,
                    })}
                  </span>
                </span>
              )}
            </div>
          </aside>

          <section className="fm-sitter-preview-pane" aria-label={t("sitter.previewAria")}>
            <div className="fm-sitter-preview-bar">
              <span>{t("sitter.previewLabel")}</span>
              <span className="fm-sitter-preview-meta">
                {model.scopeLabel} · {t("sitter.plantCount", { count: model.totalPlants })}
              </span>
            </div>
            <div className="fm-sitter-preview-scroll">
              <iframe
                sandbox=""
                srcDoc={previewHtml}
                title={t("sitter.previewAria")}
                className="fm-sitter-preview-frame"
              />
            </div>
          </section>
        </div>

        <footer className="fm-sitter-footer">
          <span className="fm-sitter-footer-hint">{t("sitter.printHint")}</span>
          <div className="fm-sitter-footer-actions">
            <button type="button" className="fm-btn" onClick={onClose}>
              {t("sitter.closeShort")}
            </button>
            <button
              type="button"
              className="fm-btn fm-btn-primary"
              onClick={handlePrint}
              disabled={isPrinting || model.dateRangeInvalid}
            >
              <Printer size={14} aria-hidden="true" />
              <span>{isPrinting ? t("sitter.preparingPrint") : t("sitter.printAction")}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
