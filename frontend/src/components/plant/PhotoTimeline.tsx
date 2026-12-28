import {
  Camera,
  Images,
  Maximize2,
  Pin,
  PinOff,
  Sparkles,
  SplitSquareHorizontal,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  MAX_MILESTONE_LABEL_LENGTH,
  MAX_MILESTONE_PHOTOS_PER_FLOWER,
  MAX_PHOTOS_PER_FLOWER,
} from "../../api/MockApiClient";
import type { Language, PlantPhoto, UpdatePhotoInput } from "../../api/types";
import type { Translator } from "../../i18n";
import {
  formatPhotoOptionLabel,
  getDefaultComparePhotoIds,
  getMilestonePhotos,
} from "./growthComparison";
import { GrowthComparisonSlider } from "./GrowthComparisonSlider";
import { formatPhotoDateTime, PhotoLightbox } from "./PhotoLightbox";

export interface PhotoTimelineProps {
  t: Translator;
  language: Language;
  flowerId: string;
  photos: PlantPhoto[];
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  onUploadPhoto: (flowerId: string, file: File) => Promise<void>;
  onUpdatePhoto: (input: UpdatePhotoInput) => Promise<void>;
  onDeletePhoto: (photoId: string) => Promise<void>;
}

type PhotoTimelineMode = "timeline" | "lightbox" | "compare";

export function PhotoTimeline({
  t,
  language,
  flowerId,
  photos,
  getPhotoUrl,
  onUploadPhoto,
  onUpdatePhoto,
  onDeletePhoto,
}: PhotoTimelineProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const activeFlowerIdRef = useRef(flowerId);
  activeFlowerIdRef.current = flowerId;
  const requestedThumbIdsRef = useRef<Set<string>>(new Set());
  const pinActionInFlightRef = useRef(false);
  const unpinIntentRef = useRef(false);

  const [selectedId, setSelectedId] = useState<string | null>(
    photos.length > 0 ? (photos[photos.length - 1]?.id ?? null) : null,
  );
  const [heroUrl, setHeroUrl] = useState<string>("");
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [updatingPin, setUpdatingPin] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);
  const [mode, setMode] = useState<PhotoTimelineMode>("timeline");
  const [compareBeforeId, setCompareBeforeId] = useState<string | null>(null);
  const [compareAfterId, setCompareAfterId] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState("");

  const lightboxOpen = mode === "lightbox";
  const compareMode = mode === "compare";

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const milestones = useMemo(() => getMilestonePhotos(photos), [photos]);
  const unpinnedCount = photos.length - milestones.length;
  const atMilestoneCap = milestones.length >= MAX_MILESTONE_PHOTOS_PER_FLOWER;

  // Keep selectedId pointing to latest photo when a new one is uploaded or current deleted
  useEffect(() => {
    if (photos.length === 0) {
      setSelectedId(null);
      setMode("timeline");
      return;
    }
    if (photos.length < 2) {
      setMode((prev) => (prev === "compare" ? "timeline" : prev));
    }
    setSelectedId((prev) => {
      if (prev && photos.some((p) => p.id === prev)) {
        return prev;
      }
      return photos[photos.length - 1]?.id ?? null;
    });
  }, [photos]);

  // Keep compare IDs valid when photos change
  useEffect(() => {
    if (photos.length < 2) {
      setCompareBeforeId(null);
      setCompareAfterId(null);
      return;
    }
    const defaults = getDefaultComparePhotoIds(photos);
    setCompareBeforeId((prev) =>
      prev && photos.some((p) => p.id === prev) ? prev : defaults.beforeId,
    );
    setCompareAfterId((prev) =>
      prev && photos.some((p) => p.id === prev) ? prev : defaults.afterId,
    );
  }, [photos]);

  // Cleanly reset all transient gallery state when switching flowers
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset gallery state only when flowerId changes
  useEffect(() => {
    requestedThumbIdsRef.current.clear();
    unpinIntentRef.current = false;
    setMode("timeline");
    setHeroUrl("");
    setThumbUrls({});
    setSelectedId(photos.length > 0 ? (photos[photos.length - 1]?.id ?? null) : null);
    const defaults = getDefaultComparePhotoIds(photos);
    setCompareBeforeId(defaults.beforeId);
    setCompareAfterId(defaults.afterId);
  }, [flowerId]);

  const activePhoto =
    photos.find((p) => p.id === selectedId) ??
    (photos.length > 0 ? photos[photos.length - 1] : undefined);
  const activePhotoId = activePhoto?.id ?? null;
  const activeMilestoneLabel = activePhoto?.milestone_label ?? "";

  useEffect(() => {
    setLabelDraft(activeMilestoneLabel);
  }, [activeMilestoneLabel]);

  useEffect(() => {
    let cancelled = false;
    if (!activePhotoId) {
      setHeroUrl("");
      return;
    }
    void getPhotoUrl(activePhotoId, "full")
      .then((url) => {
        if (!cancelled) {
          setHeroUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHeroUrl("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activePhotoId, getPhotoUrl]);

  useEffect(() => {
    const targetFlowerId = flowerId;
    for (const photo of photos) {
      if (requestedThumbIdsRef.current.has(photo.id)) continue;
      requestedThumbIdsRef.current.add(photo.id);
      void getPhotoUrl(photo.id, "thumb")
        .then((url) => {
          if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !url) return;
          setThumbUrls((prev) => (prev[photo.id] === url ? prev : { ...prev, [photo.id]: url }));
        })
        .catch(() => {
          if (activeFlowerIdRef.current === targetFlowerId) {
            requestedThumbIdsRef.current.delete(photo.id);
          }
        });
    }
  }, [flowerId, photos, getPhotoUrl]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      await onUploadPhoto(flowerId, file);
    } finally {
      setUploading(false);
    }
  };

  const handleToggleMilestone = async () => {
    unpinIntentRef.current = false;
    if (!activePhoto || updatingPin || pinActionInFlightRef.current) return;
    const nextPinned = !activePhoto.is_milestone;
    if (nextPinned && atMilestoneCap) return;
    pinActionInFlightRef.current = true;
    setUpdatingPin(true);
    try {
      await onUpdatePhoto({
        photo_id: activePhoto.id,
        is_milestone: nextPinned,
      });
    } finally {
      pinActionInFlightRef.current = false;
      if (mountedRef.current) {
        setUpdatingPin(false);
      }
    }
  };

  const handleSaveMilestoneLabel = async () => {
    if (
      !activePhoto ||
      !activePhoto.is_milestone ||
      updatingPin ||
      pinActionInFlightRef.current ||
      unpinIntentRef.current
    ) {
      return;
    }
    const trimmed = labelDraft.trim().slice(0, MAX_MILESTONE_LABEL_LENGTH);
    const current = activePhoto.milestone_label ?? "";
    if (trimmed === current) return;
    pinActionInFlightRef.current = true;
    setUpdatingPin(true);
    try {
      await onUpdatePhoto({
        photo_id: activePhoto.id,
        is_milestone: true,
        milestone_label: trimmed || null,
      });
    } finally {
      pinActionInFlightRef.current = false;
      if (mountedRef.current) {
        setUpdatingPin(false);
      }
    }
  };

  const handleDeleteActivePhoto = async (photoId: string) => {
    if (deletingPhotoId !== null) return;
    setDeletingPhotoId(photoId);
    try {
      await onDeletePhoto(photoId);
    } finally {
      if (mountedRef.current) {
        setDeletingPhotoId(null);
      }
    }
  };

  const handleToggleCompareMode = () => {
    if (photos.length < 2) return;
    if (mode !== "compare") {
      const defaults = getDefaultComparePhotoIds(photos);
      setCompareBeforeId((prev) =>
        prev && photos.some((p) => p.id === prev) ? prev : defaults.beforeId,
      );
      setCompareAfterId((prev) =>
        prev && photos.some((p) => p.id === prev) ? prev : defaults.afterId,
      );
      setMode("compare");
    } else {
      setMode("timeline");
    }
  };

  const handleSwapCompare = () => {
    setCompareBeforeId(compareAfterId);
    setCompareAfterId(compareBeforeId);
  };

  const handleSelectPhoto = (photoId: string) => {
    setSelectedId(photoId);
    setMode("timeline");
  };

  // Display newest first in timeline strip
  const newestFirst = [...photos].reverse();
  const canCompare = photos.length >= 2;
  const isPinned = Boolean(activePhoto?.is_milestone);
  const pinDisabled = updatingPin || (!isPinned && atMilestoneCap);

  return (
    <section className="fm-drawer-section">
      <div className="fm-photo-toolbar">
        {canCompare ? (
          <div className="fm-photo-mode-switch" role="group" aria-label={t("plant.photosTitle")}>
            <button
              type="button"
              className={`fm-photo-mode-btn ${!compareMode ? "is-active" : ""}`}
              aria-pressed={!compareMode}
              onClick={() => setMode("timeline")}
            >
              <Images size={13} aria-hidden="true" />
              <span>{t("plant.photoModeTimeline")}</span>
            </button>
            <button
              type="button"
              className={`fm-photo-mode-btn ${compareMode ? "is-active" : ""}`}
              aria-pressed={compareMode}
              onClick={() => {
                if (!compareMode) {
                  handleToggleCompareMode();
                }
              }}
            >
              <SplitSquareHorizontal size={13} aria-hidden="true" />
              <span>{t("plant.photoModeCompare")}</span>
            </button>
          </div>
        ) : (
          <span className="fm-photo-toolbar-spacer" />
        )}
        <button
          type="button"
          className="fm-btn fm-btn-compact fm-photo-upload-btn"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          <Camera size={14} aria-hidden="true" />
          <span>{uploading ? t("plant.uploadingPhoto") : t("plant.uploadShort")}</span>
        </button>
      </div>

      {compareMode && canCompare && compareBeforeId && compareAfterId ? (
        <GrowthComparisonSlider
          t={t}
          language={language}
          photos={photos}
          beforeId={compareBeforeId}
          afterId={compareAfterId}
          onChangeBefore={setCompareBeforeId}
          onChangeAfter={setCompareAfterId}
          onSwap={handleSwapCompare}
          getPhotoUrl={getPhotoUrl}
        />
      ) : (
        <div className="fm-photo-hero">
          {activePhoto && heroUrl ? (
            <>
              <button
                type="button"
                className="fm-photo-hero-trigger"
                title={t("plant.photoOpenFullscreen")}
                aria-label={t("plant.photoOpenFullscreen")}
                onClick={() => setMode("lightbox")}
              >
                <img src={heroUrl} alt={formatPhotoDateTime(activePhoto.timestamp, language)} />
                <span className="fm-photo-expand-badge" aria-hidden="true">
                  <Maximize2 size={14} />
                </span>
              </button>
              <div className="fm-photo-hero-overlay">
                <span className="fm-photo-date-badge">
                  {isPinned && <Pin size={11} className="fm-photo-date-pin" aria-hidden="true" />}
                  {formatPhotoDateTime(activePhoto.timestamp, language)}
                </span>
                <div className="fm-photo-hero-btns">
                  <button
                    type="button"
                    className={`fm-icon-btn fm-photo-pin-btn ${isPinned ? "is-pinned" : ""}`}
                    disabled={pinDisabled}
                    aria-pressed={isPinned}
                    title={
                      !isPinned && atMilestoneCap
                        ? t("plant.milestoneCapReached", {
                            max: MAX_MILESTONE_PHOTOS_PER_FLOWER,
                          })
                        : isPinned
                          ? t("plant.milestoneUnpin")
                          : t("plant.milestonePin")
                    }
                    aria-label={isPinned ? t("plant.milestoneUnpin") : t("plant.milestonePin")}
                    onPointerDown={() => {
                      if (isPinned) {
                        unpinIntentRef.current = true;
                      }
                    }}
                    onClick={() => void handleToggleMilestone()}
                  >
                    {isPinned ? <PinOff size={14} /> : <Pin size={14} />}
                  </button>
                  <button
                    type="button"
                    className="fm-icon-btn"
                    disabled={deletingPhotoId !== null}
                    title={t("plant.photoDelete")}
                    aria-label={t("plant.photoDelete")}
                    onClick={() => void handleDeleteActivePhoto(activePhoto.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="fm-photo-hero-empty">
              <Camera size={24} aria-hidden="true" />
              <span>{t("plant.photosEmpty")}</span>
            </div>
          )}
        </div>
      )}

      {!compareMode && activePhoto && isPinned && (
        <div className="fm-milestone-label-row">
          <Pin size={13} className="fm-milestone-label-icon" aria-hidden="true" />
          <input
            type="text"
            className="fm-input fm-milestone-label-input"
            maxLength={MAX_MILESTONE_LABEL_LENGTH}
            value={labelDraft}
            placeholder={t("plant.milestoneLabelPlaceholder")}
            aria-label={t("plant.milestoneLabelAria")}
            disabled={updatingPin}
            onChange={(e) => setLabelDraft(e.target.value)}
            onBlur={() => void handleSaveMilestoneLabel()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.currentTarget.blur();
              }
            }}
          />
        </div>
      )}

      {!compareMode && activePhoto && !isPinned && atMilestoneCap && (
        <p className="fm-milestone-cap-hint">
          {t("plant.milestoneCapReached", {
            max: MAX_MILESTONE_PHOTOS_PER_FLOWER,
          })}
        </p>
      )}

      {!compareMode && activePhoto?.ai_health_note && (
        <div className="fm-photo-health-note">
          <Sparkles size={15} aria-hidden="true" />
          <div>
            <strong>{t("plant.photoHealthNote")}: </strong>
            <span>{activePhoto.ai_health_note}</span>
          </div>
        </div>
      )}

      {milestones.length > 0 && (
        <div className="fm-milestones-section">
          <div className="fm-milestones-header">
            <Pin size={12} aria-hidden="true" />
            <span>
              {t("plant.milestonesTitle", {
                count: milestones.length,
                max: MAX_MILESTONE_PHOTOS_PER_FLOWER,
              })}
            </span>
          </div>
          <div className="fm-photo-strip" role="list" aria-label={t("plant.milestonesStripAria")}>
            {milestones.map((photo) => {
              const isActive = !compareMode && photo.id === activePhoto?.id;
              const src = thumbUrls[photo.id];
              const tooltip = formatPhotoOptionLabel(photo, language);
              return (
                <button
                  key={photo.id}
                  type="button"
                  role="listitem"
                  className={`fm-photo-thumb fm-photo-thumb-milestone ${isActive ? "fm-photo-thumb-active" : ""}`}
                  title={tooltip}
                  aria-label={tooltip}
                  onClick={() => handleSelectPhoto(photo.id)}
                >
                  {src && <img src={src} alt={tooltip} />}
                  <span className="fm-photo-pin-badge" aria-hidden="true">
                    <Pin size={10} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {newestFirst.length > 0 && (
        <div className="fm-milestones-section">
          <div className="fm-photo-group-header">
            <Images size={13} aria-hidden="true" />
            <span>
              {t("plant.recentPhotosTitle", {
                count: unpinnedCount,
                max: MAX_PHOTOS_PER_FLOWER,
              })}
            </span>
          </div>
          <div className="fm-photo-strip" role="list">
            {newestFirst.map((photo) => {
              const isActive = !compareMode && photo.id === activePhoto?.id;
              const src = thumbUrls[photo.id];
              return (
                <button
                  key={photo.id}
                  type="button"
                  role="listitem"
                  className={`fm-photo-thumb ${isActive ? "fm-photo-thumb-active" : ""}`}
                  title={formatPhotoOptionLabel(photo, language)}
                  onClick={() => handleSelectPhoto(photo.id)}
                >
                  {src && <img src={src} alt={formatPhotoDateTime(photo.timestamp, language)} />}
                  {photo.is_milestone && (
                    <span
                      className="fm-photo-pin-badge"
                      title={t("plant.milestoneBadge")}
                      aria-hidden="true"
                    >
                      <Pin size={10} />
                    </span>
                  )}
                  {photo.ai_health_note && (
                    <span className="fm-photo-thumb-dot" title={t("plant.photoHealthNote")} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => void handleFileChange(e)}
      />

      {lightboxOpen && activePhoto && (
        <PhotoLightbox
          t={t}
          language={language}
          photos={newestFirst}
          activePhotoId={activePhoto.id}
          fullImageUrl={heroUrl}
          thumbUrls={thumbUrls}
          onSelectPhoto={setSelectedId}
          onClose={() => setMode("timeline")}
        />
      )}
    </section>
  );
}
