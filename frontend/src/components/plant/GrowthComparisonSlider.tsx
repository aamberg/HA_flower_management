import { ArrowLeftRight, Pin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Language, PlantPhoto } from "../../api/types";
import type { Translator } from "../../i18n";
import {
  clampComparePercent,
  formatPhotoOptionLabel,
  formatShortPhotoDate,
} from "./growthComparison";

export interface GrowthComparisonSliderProps {
  t: Translator;
  language: Language;
  /** Photos in chronological order (oldest first). */
  photos: PlantPhoto[];
  beforeId: string;
  afterId: string;
  onChangeBefore: (photoId: string) => void;
  onChangeAfter: (photoId: string) => void;
  onSwap: () => void;
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
}

export function GrowthComparisonSlider({
  t,
  language,
  photos,
  beforeId,
  afterId,
  onChangeBefore,
  onChangeAfter,
  onSwap,
  getPhotoUrl,
}: GrowthComparisonSliderProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [splitPct, setSplitPct] = useState(50);
  const [beforeUrl, setBeforeUrl] = useState("");
  const [afterUrl, setAfterUrl] = useState("");

  const beforePhoto = photos.find((p) => p.id === beforeId) ?? photos[0];
  const afterPhoto = photos.find((p) => p.id === afterId) ?? photos[photos.length - 1];
  const beforePhotoId = beforePhoto?.id ?? null;
  const afterPhotoId = afterPhoto?.id ?? null;

  useEffect(() => {
    let cancelled = false;
    if (!beforePhotoId) {
      setBeforeUrl("");
      return;
    }
    void getPhotoUrl(beforePhotoId, "full")
      .then((url) => {
        if (!cancelled) setBeforeUrl(url);
      })
      .catch(() => {
        if (!cancelled) setBeforeUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [beforePhotoId, getPhotoUrl]);

  useEffect(() => {
    let cancelled = false;
    if (!afterPhotoId) {
      setAfterUrl("");
      return;
    }
    void getPhotoUrl(afterPhotoId, "full")
      .then((url) => {
        if (!cancelled) setAfterUrl(url);
      })
      .catch(() => {
        if (!cancelled) setAfterUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [afterPhotoId, getPhotoUrl]);

  const updateSplitFromClientX = (clientX: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(clampComparePercent(pct));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateSplitFromClientX(e.clientX);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const handleSliderKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 1 : 5;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSplitPct((prev) => clampComparePercent(prev - step));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setSplitPct((prev) => clampComparePercent(prev + step));
    } else if (e.key === "Home") {
      e.preventDefault();
      setSplitPct(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setSplitPct(100);
    }
  };

  const roundedPct = Math.round(splitPct);
  const beforeBadgeLabel = beforePhoto
    ? beforePhoto.milestone_label?.trim() || formatShortPhotoDate(beforePhoto.timestamp, language)
    : "";
  const afterBadgeLabel = afterPhoto
    ? afterPhoto.milestone_label?.trim() || formatShortPhotoDate(afterPhoto.timestamp, language)
    : "";

  return (
    <div className="fm-compare-wrap">
      <div
        ref={stageRef}
        className="fm-compare-stage"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div className="fm-compare-media">
          {beforeUrl && (
            <img
              src={beforeUrl}
              alt={t("plant.compareBefore")}
              className="fm-compare-img fm-compare-img-before"
              draggable={false}
            />
          )}
          {afterUrl && (
            <img
              src={afterUrl}
              alt={t("plant.compareAfter")}
              className="fm-compare-img fm-compare-img-after"
              style={{ clipPath: `inset(0 0 0 ${splitPct}%)` }}
              draggable={false}
            />
          )}

          <span className="fm-compare-badge fm-compare-badge-before">
            {beforePhoto?.is_milestone && <Pin size={10} aria-hidden="true" />}
            <strong>{t("plant.compareBefore")}</strong>
            {beforeBadgeLabel ? ` · ${beforeBadgeLabel}` : ""}
          </span>
          <span className="fm-compare-badge fm-compare-badge-after">
            {afterPhoto?.is_milestone && <Pin size={10} aria-hidden="true" />}
            <strong>{t("plant.compareAfter")}</strong>
            {afterBadgeLabel ? ` · ${afterBadgeLabel}` : ""}
          </span>
        </div>

        <div className="fm-compare-divider" style={{ left: `${splitPct}%` }}>
          <div
            role="slider"
            tabIndex={0}
            className="fm-compare-handle"
            aria-label={t("plant.compareSliderAria")}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={roundedPct}
            onKeyDown={handleSliderKeyDown}
          >
            <ArrowLeftRight size={14} aria-hidden="true" />
          </div>
        </div>
      </div>

      <div className="fm-compare-pickers">
        <label className="fm-compare-picker">
          <span className="fm-compare-picker-label">{t("plant.compareBefore")}</span>
          <select
            className="fm-select fm-compare-select"
            value={beforePhoto?.id ?? ""}
            aria-label={t("plant.compareBeforeAria")}
            onChange={(e) => onChangeBefore(e.target.value)}
          >
            {photos.map((photo) => (
              <option key={photo.id} value={photo.id}>
                {photo.is_milestone ? "★ " : ""}
                {formatPhotoOptionLabel(photo, language)}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="fm-icon-btn fm-compare-swap-btn"
          title={t("plant.compareSwap")}
          aria-label={t("plant.compareSwap")}
          onClick={onSwap}
        >
          <ArrowLeftRight size={14} aria-hidden="true" />
        </button>

        <label className="fm-compare-picker">
          <span className="fm-compare-picker-label">{t("plant.compareAfter")}</span>
          <select
            className="fm-select fm-compare-select"
            value={afterPhoto?.id ?? ""}
            aria-label={t("plant.compareAfterAria")}
            onChange={(e) => onChangeAfter(e.target.value)}
          >
            {photos.map((photo) => (
              <option key={photo.id} value={photo.id}>
                {photo.is_milestone ? "★ " : ""}
                {formatPhotoOptionLabel(photo, language)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}
