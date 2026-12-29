import { Check, RotateCcw, Ruler, X } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import type { FloorBlueprint, UpdateBlueprintInput } from "../../api/types";
import { distance2D } from "../../geometry/pointInPolygon";
import type { Translator } from "../../i18n";
import type { BlueprintCalibrationState } from "./editorInteractionTypes";
import {
  CALIBRATION_MAX_METERS,
  CALIBRATION_MIN_METERS,
  CALIBRATION_MIN_WORLD_DIST_M,
  computeBlueprintCalibration,
} from "./editorMath";

export interface BlueprintCalibrationBarProps {
  t: Translator;
  floorId: string;
  blueprint: FloorBlueprint;
  calibration: BlueprintCalibrationState;
  onApply: (input: UpdateBlueprintInput) => Promise<FloorBlueprint | null>;
  onReset: () => void;
  onCancel: () => void;
}

const stopPointer = (e: ReactPointerEvent) => {
  e.stopPropagation();
};

const stopWheel = (e: ReactWheelEvent) => {
  e.stopPropagation();
};

export function BlueprintCalibrationBar({
  t,
  floorId,
  blueprint,
  calibration,
  onApply,
  onReset,
  onCancel,
}: BlueprintCalibrationBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const activeTargetKey = `${floorId}:${blueprint.id}`;
  const activeTargetRef = useRef(activeTargetKey);
  activeTargetRef.current = activeTargetKey;

  const [metersInput, setMetersInput] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  const prevStepRef = useRef<BlueprintCalibrationState["step"] | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Initialize & focus the meter input only when transitioning into "confirm"
  useEffect(() => {
    const prevStep = prevStepRef.current;
    prevStepRef.current = calibration.step;
    if (calibration.step === "confirm" && prevStep !== "confirm") {
      const currentDist = distance2D(calibration.pointA, calibration.pointB);
      setMetersInput(currentDist.toFixed(2));
      setErrorMessage(null);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    } else if (calibration.step !== "confirm" && errorMessage) {
      setErrorMessage(null);
    }
  }, [calibration, errorMessage]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (calibration.step !== "confirm" || applying) return;

    const currentDist = distance2D(calibration.pointA, calibration.pointB);
    if (currentDist < CALIBRATION_MIN_WORLD_DIST_M) {
      setErrorMessage(t("blueprint.calibratePointsTooClose"));
      return;
    }

    const parsed = Number.parseFloat(metersInput.trim().replace(",", "."));
    if (
      !Number.isFinite(parsed) ||
      parsed < CALIBRATION_MIN_METERS ||
      parsed > CALIBRATION_MAX_METERS
    ) {
      setErrorMessage(
        t("blueprint.calibrateInvalidDistance", {
          min: CALIBRATION_MIN_METERS.toFixed(2),
          max: CALIBRATION_MAX_METERS.toFixed(0),
        }),
      );
      return;
    }

    const computed = computeBlueprintCalibration(
      blueprint,
      calibration.pointA,
      calibration.pointB,
      parsed,
    );
    if (!computed || computed.clamped) {
      setErrorMessage(
        t("blueprint.calibrateInvalidDistance", {
          min: CALIBRATION_MIN_METERS.toFixed(2),
          max: CALIBRATION_MAX_METERS.toFixed(0),
        }),
      );
      return;
    }

    const targetKey = activeTargetKey;
    const targetFloorId = floorId;
    setApplying(true);
    setErrorMessage(null);
    try {
      const saved = await onApply({
        floor_id: targetFloorId,
        meters_per_px: computed.meters_per_px,
        offset_x_m: computed.offset_x_m,
        offset_y_m: computed.offset_y_m,
        calibrated: true,
        locked: true,
      });
      if (!mountedRef.current || activeTargetRef.current !== targetKey) return;
      if (saved) {
        onCancel();
      } else {
        setErrorMessage(t("blueprint.calibrateSaveError"));
      }
    } catch {
      if (!mountedRef.current || activeTargetRef.current !== targetKey) return;
      setErrorMessage(t("blueprint.calibrateSaveError"));
    } finally {
      if (mountedRef.current && activeTargetRef.current === targetKey) {
        setApplying(false);
      }
    }
  };

  const stepNumber = calibration.step === "pickingA" ? 1 : calibration.step === "pickingB" ? 2 : 3;

  return (
    <div
      className="fm-calibration-bar"
      role="region"
      aria-label={t("blueprint.calibrateBarAria")}
      onPointerDown={stopPointer}
      onWheel={stopWheel}
    >
      <div className="fm-calibration-bar-main">
        <span className="fm-calibration-step-badge">
          <Ruler size={13} aria-hidden="true" />
          <span>{stepNumber}/3</span>
        </span>

        {calibration.step === "pickingA" && (
          <span className="fm-calibration-prompt">{t("blueprint.calibrateStepA")}</span>
        )}

        {calibration.step === "pickingB" && (
          <span className="fm-calibration-prompt">{t("blueprint.calibrateStepB")}</span>
        )}

        {calibration.step === "confirm" && (
          <form className="fm-calibration-form" noValidate onSubmit={(e) => void handleSubmit(e)}>
            <label className="fm-calibration-input-wrap">
              <span className="fm-calibration-input-label">
                {t("blueprint.calibrateDistanceLabel")}
              </span>
              <input
                ref={inputRef}
                type="text"
                inputMode="decimal"
                value={metersInput}
                disabled={applying}
                className="fm-calibration-input"
                aria-label={t("blueprint.calibrateDistanceAria")}
                onChange={(e) => {
                  setMetersInput(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    onCancel();
                  }
                }}
              />
              <span className="fm-calibration-unit">m</span>
            </label>

            <button
              type="submit"
              className="fm-btn fm-btn-primary fm-calibration-apply-btn"
              disabled={applying}
            >
              <Check size={14} aria-hidden="true" />
              <span>{t("blueprint.calibrateApply")}</span>
            </button>
          </form>
        )}

        <div className="fm-calibration-actions">
          {calibration.step !== "pickingA" && (
            <button
              type="button"
              className="fm-calibration-icon-btn"
              disabled={applying}
              onClick={onReset}
              title={t("blueprint.calibrateReset")}
              aria-label={t("blueprint.calibrateReset")}
            >
              <RotateCcw size={14} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="fm-calibration-icon-btn"
            disabled={applying}
            onClick={onCancel}
            title={t("blueprint.calibrateCancel")}
            aria-label={t("blueprint.calibrateCancel")}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="fm-calibration-error" role="alert">
          {errorMessage}
        </div>
      )}
    </div>
  );
}
