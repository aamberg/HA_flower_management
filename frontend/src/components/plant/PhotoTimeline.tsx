import { Camera, Maximize2, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Language, PlantPhoto } from "../../api/types";
import type { Translator } from "../../i18n";
import { formatPhotoDateTime, PhotoLightbox } from "./PhotoLightbox";

export interface PhotoTimelineProps {
  t: Translator;
  language: Language;
  flowerId: string;
  photos: PlantPhoto[];
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  onUploadPhoto: (flowerId: string, file: File) => Promise<void>;
  onDeletePhoto: (photoId: string) => Promise<void>;
}

export function PhotoTimeline({
  t,
  language,
  flowerId,
  photos,
  getPhotoUrl,
  onUploadPhoto,
  onDeletePhoto,
}: PhotoTimelineProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(
    photos.length > 0 ? (photos[photos.length - 1]?.id ?? null) : null,
  );
  const [heroUrl, setHeroUrl] = useState<string>("");
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // Keep selectedId pointing to latest photo when a new one is uploaded or current deleted
  useEffect(() => {
    if (photos.length === 0) {
      setSelectedId(null);
      setLightboxOpen(false);
      return;
    }
    setSelectedId((prev) => {
      if (prev && photos.some((p) => p.id === prev)) {
        return prev;
      }
      return photos[photos.length - 1]?.id ?? null;
    });
  }, [photos]);

  const activePhoto =
    photos.find((p) => p.id === selectedId) ??
    (photos.length > 0 ? photos[photos.length - 1] : undefined);

  useEffect(() => {
    let cancelled = false;
    if (!activePhoto) {
      setHeroUrl("");
      return;
    }
    void getPhotoUrl(activePhoto.id, "full").then((url) => {
      if (!cancelled) {
        setHeroUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activePhoto?.id, getPhotoUrl]);

  useEffect(() => {
    let cancelled = false;
    for (const photo of photos) {
      if (thumbUrls[photo.id]) continue;
      void getPhotoUrl(photo.id, "thumb").then((url) => {
        if (!cancelled && url) {
          setThumbUrls((prev) => ({ ...prev, [photo.id]: url }));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [photos, getPhotoUrl, thumbUrls]);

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

  // Display newest first in timeline strip
  const newestFirst = [...photos].reverse();

  return (
    <section className="fm-drawer-section">
      <div className="fm-drawer-section-header">
        <h3 className="fm-drawer-section-title">
          {t("plant.photosTitle")}
          {photos.length > 0
            ? ` · ${t("plant.photoCount", { count: photos.length })}`
            : ""}
        </h3>
        <button
          type="button"
          className="fm-btn"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          <Camera size={14} aria-hidden="true" />
          <span>
            {uploading ? t("plant.uploadingPhoto") : t("plant.uploadPhoto")}
          </span>
        </button>
      </div>

      <div className="fm-photo-hero">
        {activePhoto && heroUrl ? (
          <>
            <button
              type="button"
              className="fm-photo-hero-trigger"
              title={t("plant.photoOpenFullscreen")}
              aria-label={t("plant.photoOpenFullscreen")}
              onClick={() => setLightboxOpen(true)}
            >
              <img
                src={heroUrl}
                alt={formatPhotoDateTime(activePhoto.timestamp, language)}
              />
              <span className="fm-photo-expand-badge" aria-hidden="true">
                <Maximize2 size={14} />
              </span>
            </button>
            <div className="fm-photo-hero-overlay">
              <span className="fm-photo-date-badge">
                {formatPhotoDateTime(activePhoto.timestamp, language)}
              </span>
              <button
                type="button"
                className="fm-icon-btn"
                title={t("plant.photoDelete")}
                aria-label={t("plant.photoDelete")}
                onClick={() => void onDeletePhoto(activePhoto.id)}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </>
        ) : (
          <div className="fm-photo-hero-empty">
            <Camera size={24} aria-hidden="true" />
            <span>{t("plant.photosEmpty")}</span>
          </div>
        )}
      </div>

      {activePhoto?.ai_health_note && (
        <div className="fm-photo-health-note">
          <Sparkles size={15} aria-hidden="true" />
          <div>
            <strong>{t("plant.photoHealthNote")}: </strong>
            <span>{activePhoto.ai_health_note}</span>
          </div>
        </div>
      )}

      {newestFirst.length > 1 && (
        <div className="fm-photo-strip" role="list">
          {newestFirst.map((photo) => {
            const isActive = photo.id === activePhoto?.id;
            const src = thumbUrls[photo.id];
            return (
              <button
                key={photo.id}
                type="button"
                role="listitem"
                className={`fm-photo-thumb ${isActive ? "fm-photo-thumb-active" : ""}`}
                title={formatPhotoDateTime(photo.timestamp, language)}
                onClick={() => setSelectedId(photo.id)}
              >
                {src && (
                  <img
                    src={src}
                    alt={formatPhotoDateTime(photo.timestamp, language)}
                  />
                )}
                {photo.ai_health_note && (
                  <span
                    className="fm-photo-thumb-dot"
                    title={t("plant.photoHealthNote")}
                  />
                )}
              </button>
            );
          })}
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
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </section>
  );
}
