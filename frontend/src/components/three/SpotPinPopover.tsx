import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Move,
  Plus,
  Sun,
  Thermometer,
  X,
} from "lucide-react";
import { useEffect } from "react";
import type { Floor, Language, PlaceableItem } from "../../api/types";
import type { RankedSpotPin } from "../../geometry/spotSampler";
import type { PlacementWarningCode } from "../../geometry/spotSuitability";
import type { Translator } from "../../i18n";
import {
  type ResolvedSpotFinderTarget,
  formatSpotLocationLabel,
  getPresetLocalizedName,
} from "./spotFinderHelpers";

export interface SpotPinPopoverProps {
  t: Translator;
  language: Language;
  pin: RankedSpotPin;
  floor: Floor;
  placeables: PlaceableItem[];
  resolvedTarget: ResolvedSpotFinderTarget | null;
  busy: boolean;
  onMoveHere?: () => void;
  onAddHere?: () => void;
  onClose: () => void;
}

function warningLabelKey(code: PlacementWarningCode) {
  switch (code) {
    case "too_dark":
      return "scene3d.spotWarningTooDark" as const;
    case "harsh_direct_sun":
      return "scene3d.spotWarningHarshSun" as const;
    case "too_dry":
      return "scene3d.spotWarningTooDry" as const;
    case "too_humid":
      return "scene3d.spotWarningTooHumid" as const;
    case "too_cold":
      return "scene3d.spotWarningTooCold" as const;
    case "too_warm":
      return "scene3d.spotWarningTooWarm" as const;
  }
}

export function SpotPinPopover({
  t,
  language,
  pin,
  floor,
  placeables,
  resolvedTarget,
  busy,
  onMoveHere,
  onAddHere,
  onClose,
}: SpotPinPopoverProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const locationLabel = formatSpotLocationLabel(pin, floor, placeables, t);
  const { sample } = pin;
  const factors = sample.suitability.factors;
  const warnings = sample.suitability.warnings;
  const surfaceLabel =
    sample.surface === "furniture"
      ? t("scene3d.spotSurfaceFurniture")
      : t("scene3d.spotSurfaceFloor");

  const selectedFlower = resolvedTarget?.flower ?? null;
  const selectedPreset = resolvedTarget?.preset ?? null;

  return (
    <aside
      className="fm-spot-popover"
      role="dialog"
      aria-label={t("scene3d.spotPopoverAria")}
      data-testid="spot-pin-popover"
    >
      <div className="fm-spot-popover-header">
        <div className="fm-spot-popover-title-wrap">
          <span className={`fm-spot-popover-rank ${pin.rank === 1 ? "is-best" : ""}`}>
            {pin.rank === 1 && <CheckCircle2 size={13} aria-hidden="true" />}
            <span>
              {pin.rank === 1
                ? t("scene3d.spotPinBest", { score: pin.score })
                : t("scene3d.spotPopoverRank", { rank: pin.rank, score: pin.score })}
            </span>
          </span>
          <span className="fm-spot-popover-surface">{surfaceLabel}</span>
        </div>
        <button
          type="button"
          className="fm-spot-card-close"
          onClick={onClose}
          aria-label={t("scene3d.spotPopoverClose")}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="fm-spot-popover-location">{locationLabel}</div>

      {factors && (
        <div className="fm-spot-breakdown">
          <div className="fm-spot-breakdown-row">
            <span className="fm-spot-breakdown-label">
              <Sun size={13} aria-hidden="true" />
              <span>{t("scene3d.spotFactorLight")}</span>
            </span>
            <span className="fm-spot-breakdown-value">
              {t(`plant.lightLevel.${factors.light.observed_level}`)} ·{" "}
              {t("scene3d.spotFactorLightHours", {
                direct: (factors.light.avg_direct_min / 60).toFixed(1),
                indirect: (factors.light.avg_indirect_min / 60).toFixed(1),
              })}
            </span>
          </div>

          {factors.temperature && (
            <div className="fm-spot-breakdown-row">
              <span className="fm-spot-breakdown-label">
                <Thermometer size={13} aria-hidden="true" />
                <span>{t("scene3d.spotFactorTemp")}</span>
              </span>
              <span className="fm-spot-breakdown-value">
                {factors.temperature.observed_c.toFixed(1)} °C{" "}
                <span className="fm-spot-breakdown-target">
                  ({Math.round(factors.temperature.target_min_c)}–
                  {Math.round(factors.temperature.target_max_c)} °C)
                </span>
              </span>
            </div>
          )}

          {factors.humidity && (
            <div className="fm-spot-breakdown-row">
              <span className="fm-spot-breakdown-label">
                <Droplets size={13} aria-hidden="true" />
                <span>{t("scene3d.spotFactorHumidity")}</span>
              </span>
              <span className="fm-spot-breakdown-value">
                {Math.round(factors.humidity.observed_pct)}%{" "}
                <span className="fm-spot-breakdown-target">
                  ({Math.round(factors.humidity.target_min_pct)}–
                  {Math.round(factors.humidity.target_max_pct)}%)
                </span>
              </span>
            </div>
          )}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="fm-spot-warnings">
          {warnings.map((w) => (
            <span key={w.code} className="fm-spot-warning-chip">
              <AlertTriangle size={12} aria-hidden="true" />
              <span>{t(warningLabelKey(w.code))}</span>
            </span>
          ))}
        </div>
      )}

      {selectedFlower && onMoveHere && (
        <button type="button" className="fm-spot-action-btn" disabled={busy} onClick={onMoveHere}>
          <Move size={14} aria-hidden="true" />
          <span>{t("scene3d.spotMoveHere", { name: selectedFlower.name })}</span>
        </button>
      )}

      {selectedPreset && onAddHere && (
        <button type="button" className="fm-spot-action-btn" disabled={busy} onClick={onAddHere}>
          <Plus size={14} aria-hidden="true" />
          <span>
            {t("scene3d.spotAddHere", { name: getPresetLocalizedName(selectedPreset, language) })}
          </span>
        </button>
      )}
    </aside>
  );
}
