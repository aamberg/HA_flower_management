import { ArrowRight, Check, Droplets, Home, Moon, Sparkles, Sun, Undo2, X } from "lucide-react";
import type { Floor, HomeLocation } from "../../api/types";
import { formatTimeMinutes } from "../../geometry/sunPosition";
import type { Translator } from "../../i18n";
import type { SceneLens } from "./sceneView3dHelpers";
import type { UndoToastState } from "./useWateringRunSession";

export interface SceneLensDockProps {
  t: Translator;
  activeLens: SceneLens;
  onSelectLens: (lens: SceneLens) => void;
  spotToast: string | null;
  undoToast: UndoToastState | null;
  onUndoToast?: () => Promise<void>;
  visibleAlertCount: number;
  wateringProgress: { completed: number; total: number; ratio: number };
  nextDueFloor: { floor: Floor; dueCount: number } | null;
  onSwitchFloor?: (floorId: string) => void;
  sunDateIso: string;
  onChangeSunDateIso: (dateIso: string) => void;
  sunMinutes: number;
  onChangeSunMinutes: (minutes: number) => void;
  onSunScrubbingChange: (scrubbing: boolean) => void;
  onResetSunNow: () => void;
  isTouchDevice: boolean;
  realisticLight: boolean;
  onToggleRealisticLight: () => void;
  solarPos: { isDaylight: boolean; elevationDeg: number; azimuthDeg: number };
  effectiveLocation: HomeLocation;
}

export function SceneLensDock({
  t,
  activeLens,
  onSelectLens,
  spotToast,
  undoToast,
  onUndoToast,
  visibleAlertCount,
  wateringProgress,
  nextDueFloor,
  onSwitchFloor,
  sunDateIso,
  onChangeSunDateIso,
  sunMinutes,
  onChangeSunMinutes,
  onSunScrubbingChange,
  onResetSunNow,
  isTouchDevice,
  realisticLight,
  onToggleRealisticLight,
  solarPos,
  effectiveLocation,
}: SceneLensDockProps) {
  const wateringMode = activeLens === "watering";
  const sunMode = activeLens === "sun";

  return (
    <div className="fm-3d-bottom-dock">
      {spotToast && (
        <div className="fm-watering-toast" role="status" aria-live="polite">
          <span className="fm-watering-toast-text">{spotToast}</span>
        </div>
      )}
      {undoToast && (
        <div className="fm-watering-toast" role="status" aria-live="polite">
          <span className="fm-watering-toast-text">
            {t("scene3d.wateringToast", { name: undoToast.flowerName })}
          </span>
          {onUndoToast && (
            <button
              type="button"
              className="fm-watering-toast-undo"
              onClick={() => void onUndoToast()}
            >
              <Undo2 size={13} aria-hidden="true" />
              <span>{t("scene3d.wateringUndo")}</span>
            </button>
          )}
        </div>
      )}

      {wateringMode && (
        <div
          className="fm-watering-bar"
          role="region"
          aria-label={t("scene3d.wateringControlsAria")}
        >
          {visibleAlertCount > 0 ? (
            <>
              <span className="fm-watering-bar-icon" aria-hidden="true">
                <Droplets size={15} />
              </span>
              <div className="fm-watering-progress-wrap">
                <span className="fm-watering-progress-label">
                  {t("scene3d.wateringProgress", {
                    done: wateringProgress.completed,
                    total: wateringProgress.total,
                  })}
                </span>
                <div className="fm-watering-progress-track" aria-hidden="true">
                  {wateringProgress.completed > 0 && (
                    <div
                      className="fm-watering-progress-fill"
                      style={{ width: `${Math.round(wateringProgress.ratio * 100)}%` }}
                    />
                  )}
                </div>
              </div>
              <button
                type="button"
                className="fm-watering-bar-btn fm-watering-bar-close"
                onClick={() => onSelectLens("overview")}
                aria-label={t("scene3d.wateringDone")}
                title={t("scene3d.wateringDone")}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <span className="fm-watering-bar-icon fm-watering-bar-icon-done" aria-hidden="true">
                <Check size={15} />
              </span>
              <span className="fm-watering-caught-up">{t("scene3d.wateringCaughtUp")}</span>
              {nextDueFloor && onSwitchFloor && (
                <button
                  type="button"
                  className="fm-watering-bar-btn fm-watering-bar-next"
                  onClick={() => onSwitchFloor(nextDueFloor.floor.id)}
                >
                  <span>{t("scene3d.wateringNextFloor", { count: nextDueFloor.dueCount })}</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                className="fm-watering-bar-btn"
                onClick={() => onSelectLens("overview")}
              >
                {t("scene3d.wateringDone")}
              </button>
            </>
          )}
        </div>
      )}

      {sunMode && (
        <div className="fm-sun-bar" role="region" aria-label={t("scene3d.sunControlsAria")}>
          <input
            type="date"
            className="fm-sun-date"
            value={sunDateIso}
            aria-label={t("scene3d.sunDateAria")}
            onChange={(e) => {
              if (e.target.value) onChangeSunDateIso(e.target.value);
            }}
          />
          <div className="fm-sun-slider-wrap">
            <input
              type="range"
              className="fm-sun-slider"
              min={0}
              max={1435}
              step={5}
              value={sunMinutes}
              aria-label={t("scene3d.sunTimeAria")}
              onPointerDown={() => onSunScrubbingChange(true)}
              onPointerUp={() => onSunScrubbingChange(false)}
              onPointerCancel={() => onSunScrubbingChange(false)}
              onBlur={() => onSunScrubbingChange(false)}
              onChange={(e) => onChangeSunMinutes(Number(e.target.value))}
            />
            <span className="fm-sun-time">{formatTimeMinutes(sunMinutes)}</span>
          </div>
          <button type="button" className="fm-sun-now-btn" onClick={onResetSunNow}>
            {t("scene3d.sunNow")}
          </button>
          {!isTouchDevice && (
            <button
              type="button"
              className={`fm-sun-now-btn ${realisticLight ? "fm-sun-btn-active" : ""}`}
              aria-pressed={realisticLight}
              title={t("scene3d.realisticLightTooltip")}
              onClick={onToggleRealisticLight}
            >
              <Sparkles size={12} aria-hidden="true" />
              <span>{t("scene3d.realisticLight")}</span>
            </button>
          )}
          <span className={`fm-sun-readout ${!solarPos.isDaylight ? "is-night" : ""}`}>
            {solarPos.isDaylight ? (
              <>
                <Sun size={12} aria-hidden="true" />
                <span>
                  {Math.round(solarPos.elevationDeg)}° · {Math.round(solarPos.azimuthDeg)}°
                </span>
              </>
            ) : (
              <>
                <Moon size={12} aria-hidden="true" />
                <span>{t("scene3d.sunNight")}</span>
              </>
            )}
          </span>
          {!effectiveLocation.configured && (
            <span className="fm-sun-fallback-badge" title={t("scene3d.sunLocationFallback")}>
              {t("scene3d.sunLocationFallbackShort")}
            </span>
          )}
        </div>
      )}

      <div
        className="fm-3d-lens-switcher"
        role="tablist"
        aria-label={t("scene3d.lensSwitcherAria")}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeLens === "overview"}
          className={`fm-3d-lens-btn ${activeLens === "overview" ? "fm-3d-lens-btn-active" : ""}`}
          onClick={() => onSelectLens("overview")}
        >
          <Home size={14} aria-hidden="true" />
          <span>{t("scene3d.lensOverview")}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeLens === "sun"}
          className={`fm-3d-lens-btn ${activeLens === "sun" ? "fm-3d-lens-btn-active" : ""}`}
          onClick={() => onSelectLens("sun")}
        >
          {activeLens === "sun" && !solarPos.isDaylight ? (
            <Moon size={14} aria-hidden="true" />
          ) : (
            <Sun size={14} aria-hidden="true" />
          )}
          <span>{t("scene3d.lensSun")}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeLens === "watering"}
          className={`fm-3d-lens-btn ${activeLens === "watering" ? "fm-3d-lens-btn-active" : ""}`}
          onClick={() => onSelectLens("watering")}
        >
          <Droplets size={14} aria-hidden="true" />
          <span>{t("scene3d.lensWatering")}</span>
          {visibleAlertCount > 0 && <span className="fm-3d-lens-badge">{visibleAlertCount}</span>}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeLens === "spot_finder"}
          className={`fm-3d-lens-btn ${activeLens === "spot_finder" ? "fm-3d-lens-btn-active" : ""}`}
          onClick={() => onSelectLens("spot_finder")}
        >
          <Sparkles size={14} aria-hidden="true" />
          <span>{t("scene3d.lensSpotFinder")}</span>
        </button>
      </div>
    </div>
  );
}
