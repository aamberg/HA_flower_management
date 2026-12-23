import { ChevronLeft, ChevronRight, Sparkles, X } from "lucide-react";
import { useEffect, useRef } from "react";
import type { Language, PlantPhoto } from "../../api/types";
import type { Translator } from "../../i18n";

export interface PhotoLightboxProps {
  t: Translator;
  language: Language;
  /** Photos ordered as displayed in the timeline strip (newest first). */
  photos: PlantPhoto[];
  activePhotoId: string;
  fullImageUrl: string;
  thumbUrls: Record<string, string>;
  onSelectPhoto: (photoId: string) => void;
  onClose: () => void;
}

export function formatPhotoDateTime(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(language === "de" ? "de-DE" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** Format a compact date + time label for lightbox timeline thumbnails. */
export function formatPhotoTimelineLabel(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(language === "de" ? "de-DE" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Compute the adjacent photo ID when stepping backward (-1) or forward (+1).
 * Returns null if there are fewer than 2 photos.
 */
export function getAdjacentPhotoId(
  photos: readonly Pick<PlantPhoto, "id">[],
  activePhotoId: string,
  delta: -1 | 1,
): string | null {
  if (photos.length <= 1) return null;
  const idx = photos.findIndex((p) => p.id === activePhotoId);
  if (idx < 0) return photos[0]?.id ?? null;
  const nextIdx = (idx + delta + photos.length) % photos.length;
  return photos[nextIdx]?.id ?? null;
}

export function PhotoLightbox({
  t,
  language,
  photos,
  activePhotoId,
  fullImageUrl,
  thumbUrls,
  onSelectPhoto,
  onClose,
}: PhotoLightboxProps) {
  const activeThumbRef = useRef<HTMLButtonElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const activeIndex = Math.max(
    0,
    photos.findIndex((p) => p.id === activePhotoId),
  );
  const activePhoto = photos[activeIndex];
  const hasMultiple = photos.length > 1;

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  useEffect(() => {
    // Capture phase stops Escape from also closing the parent FlowerDetailsDrawer.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        onClose();
        return;
      }
      if (!hasMultiple) return;
      if (e.key === "ArrowLeft") {
        const prevId = getAdjacentPhotoId(photos, activePhotoId, -1);
        if (prevId) {
          e.stopPropagation();
          e.preventDefault();
          onSelectPhoto(prevId);
        }
      } else if (e.key === "ArrowRight") {
        const nextId = getAdjacentPhotoId(photos, activePhotoId, 1);
        if (nextId) {
          e.stopPropagation();
          e.preventDefault();
          onSelectPhoto(nextId);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [activePhotoId, hasMultiple, onClose, onSelectPhoto, photos]);

  useEffect(() => {
    if (!hasMultiple) return;
    activeThumbRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
      inline: "center",
    });
  }, [activePhotoId, hasMultiple]);

  if (!activePhoto) return null;

  const formattedDate = formatPhotoDateTime(activePhoto.timestamp, language);

  const handleStep = (delta: -1 | 1) => {
    const targetId = getAdjacentPhotoId(photos, activePhotoId, delta);
    if (targetId) {
      onSelectPhoto(targetId);
    }
  };

  return (
    <div
      className="fm-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={t("plant.photoLightboxAria")}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="fm-lightbox-topbar">
        <div className="fm-lightbox-meta">
          <span className="fm-lightbox-date">{formattedDate}</span>
          {hasMultiple && (
            <span className="fm-lightbox-counter">
              {t("plant.photoIndex", {
                current: activeIndex + 1,
                total: photos.length,
              })}
            </span>
          )}
        </div>
        <button
          ref={closeBtnRef}
          type="button"
          className="fm-lightbox-close"
          title={t("plant.photoLightboxClose")}
          aria-label={t("plant.photoLightboxClose")}
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div
        className="fm-lightbox-stage"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
      >
        {hasMultiple && (
          <button
            type="button"
            className="fm-lightbox-nav fm-lightbox-nav-prev"
            title={t("plant.photoPrev")}
            aria-label={t("plant.photoPrev")}
            onClick={() => handleStep(-1)}
          >
            <ChevronLeft size={26} aria-hidden="true" />
          </button>
        )}

        {fullImageUrl && (
          <img
            className="fm-lightbox-image"
            src={fullImageUrl}
            alt={formattedDate}
          />
        )}

        {hasMultiple && (
          <button
            type="button"
            className="fm-lightbox-nav fm-lightbox-nav-next"
            title={t("plant.photoNext")}
            aria-label={t("plant.photoNext")}
            onClick={() => handleStep(1)}
          >
            <ChevronRight size={26} aria-hidden="true" />
          </button>
        )}
      </div>

      {activePhoto.ai_health_note && (
        <div className="fm-lightbox-caption">
          <Sparkles size={15} aria-hidden="true" />
          <div>
            <strong>{t("plant.photoHealthNote")}: </strong>
            <span>{activePhoto.ai_health_note}</span>
          </div>
        </div>
      )}

      {hasMultiple && (
        <div
          className="fm-lightbox-timeline"
          role="list"
          aria-label={t("plant.photoTimelineAria")}
        >
          {photos.map((photo) => {
            const isActive = photo.id === activePhoto.id;
            const src = thumbUrls[photo.id];
            const fullLabel = formatPhotoDateTime(photo.timestamp, language);
            const shortLabel = formatPhotoTimelineLabel(
              photo.timestamp,
              language,
            );
            return (
              <button
                key={photo.id}
                ref={isActive ? activeThumbRef : null}
                type="button"
                role="listitem"
                aria-current={isActive ? "true" : undefined}
                className={`fm-lightbox-thumb ${isActive ? "fm-lightbox-thumb-active" : ""}`}
                title={fullLabel}
                onClick={() => onSelectPhoto(photo.id)}
              >
                <span className="fm-lightbox-thumb-frame">
                  {src && <img src={src} alt={fullLabel} />}
                  {photo.ai_health_note && (
                    <span
                      className="fm-photo-thumb-dot"
                      title={t("plant.photoHealthNote")}
                    />
                  )}
                </span>
                <span className="fm-lightbox-thumb-label">{shortLabel}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
