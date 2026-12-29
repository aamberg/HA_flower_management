import {
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
  RotateCw,
  Ruler,
  Trash2,
  Unlock,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import type { BlueprintRotationDeg, FloorBlueprint, UpdateBlueprintInput } from "../../api/types";
import type { Translator } from "../../i18n";

export interface BlueprintPopoverProps {
  t: Translator;
  floorId: string;
  blueprint: FloorBlueprint | null | undefined;
  onClose: () => void;
  onUploadBlueprint: (floorId: string, file: File) => Promise<FloorBlueprint | null>;
  onUpdateBlueprint: (input: UpdateBlueprintInput) => Promise<FloorBlueprint | null>;
  onDeleteBlueprint: (floorId: string) => Promise<void>;
  onPreviewOpacity?: (opacity: number | null) => void;
  onStartCalibration?: () => void;
}

const ACCEPTED_BLUEPRINT_TYPES = "image/png,image/jpeg,image/webp";

export function nextBlueprintRotation(current: BlueprintRotationDeg): BlueprintRotationDeg {
  const next = (current + 90) % 360;
  if (next === 90 || next === 180 || next === 270) {
    return next;
  }
  return 0;
}

interface BlueprintLoadedControlsProps {
  t: Translator;
  floorId: string;
  blueprint: FloorBlueprint;
  uploading: boolean;
  removing: boolean;
  confirmRemove: boolean;
  onSetConfirmRemove: (next: boolean) => void;
  onTriggerFilePicker: () => void;
  onUpdateBlueprint: (input: UpdateBlueprintInput) => Promise<FloorBlueprint | null>;
  onConfirmRemove: () => Promise<void>;
  onPreviewOpacity?: (opacity: number | null) => void;
  onStartCalibration?: () => void;
  onClose: () => void;
}

function BlueprintLoadedControls({
  t,
  floorId,
  blueprint,
  uploading,
  removing,
  confirmRemove,
  onSetConfirmRemove,
  onTriggerFilePicker,
  onUpdateBlueprint,
  onConfirmRemove,
  onPreviewOpacity,
  onStartCalibration,
  onClose,
}: BlueprintLoadedControlsProps) {
  const mountedRef = useRef(true);
  const opacityCommitTimerRef = useRef<number | null>(null);
  const draggingOpacityRef = useRef(false);
  const pendingOpacityRef = useRef<number | null>(null);
  const latestPropsRef = useRef({
    floorId,
    blueprintId: blueprint.id,
    blueprintOpacity: blueprint.opacity,
    onUpdateBlueprint,
    onPreviewOpacity,
  });
  latestPropsRef.current = {
    floorId,
    blueprintId: blueprint.id,
    blueprintOpacity: blueprint.opacity,
    onUpdateBlueprint,
    onPreviewOpacity,
  };
  const [opacityPct, setOpacityPct] = useState<number>(() => Math.round(blueprint.opacity * 100));

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (opacityCommitTimerRef.current !== null) {
        window.clearTimeout(opacityCommitTimerRef.current);
        opacityCommitTimerRef.current = null;
      }
      const pending = pendingOpacityRef.current;
      pendingOpacityRef.current = null;
      const latest = latestPropsRef.current;
      if (pending !== null && Math.abs(pending - latest.blueprintOpacity) >= 0.005) {
        void latest.onUpdateBlueprint({ floor_id: latest.floorId, opacity: pending });
      }
      latest.onPreviewOpacity?.(null);
    };
  }, []);

  useEffect(() => {
    if (draggingOpacityRef.current) return;
    setOpacityPct(Math.round(blueprint.opacity * 100));
  }, [blueprint.opacity]);

  const commitOpacity = (pct: number) => {
    if (opacityCommitTimerRef.current !== null) {
      window.clearTimeout(opacityCommitTimerRef.current);
      opacityCommitTimerRef.current = null;
    }
    const clamped = Math.max(5, Math.min(100, Math.round(pct)));
    const nextOpacity = clamped / 100;
    pendingOpacityRef.current = null;
    const targetFloorId = floorId;
    const targetBlueprintId = blueprint.id;

    if (Math.abs(nextOpacity - blueprint.opacity) < 0.005) {
      onPreviewOpacity?.(null);
      return;
    }

    void onUpdateBlueprint({ floor_id: targetFloorId, opacity: nextOpacity }).finally(() => {
      if (
        mountedRef.current &&
        latestPropsRef.current.floorId === targetFloorId &&
        latestPropsRef.current.blueprintId === targetBlueprintId &&
        pendingOpacityRef.current === null
      ) {
        latestPropsRef.current.onPreviewOpacity?.(null);
      }
    });
  };

  const handleOpacityChange = (e: ChangeEvent<HTMLInputElement>) => {
    const pct = Number.parseInt(e.target.value, 10);
    if (!Number.isFinite(pct)) return;
    const clamped = Math.max(5, Math.min(100, pct));
    setOpacityPct(clamped);
    pendingOpacityRef.current = clamped / 100;
    onPreviewOpacity?.(clamped / 100);
    if (opacityCommitTimerRef.current !== null) {
      window.clearTimeout(opacityCommitTimerRef.current);
    }
    opacityCommitTimerRef.current = window.setTimeout(() => {
      opacityCommitTimerRef.current = null;
      draggingOpacityRef.current = false;
      commitOpacity(clamped);
    }, 150);
  };

  const handleOpacityCommit = () => {
    draggingOpacityRef.current = false;
    commitOpacity(opacityPct);
  };

  return (
    <div className="fm-blueprint-controls">
      <div className="fm-blueprint-quick-row">
        <button
          type="button"
          className={`fm-blueprint-toggle-btn ${blueprint.visible ? "is-active" : ""}`}
          aria-pressed={blueprint.visible}
          onClick={() => void onUpdateBlueprint({ floor_id: floorId, visible: !blueprint.visible })}
          title={blueprint.visible ? t("blueprint.hide") : t("blueprint.show")}
        >
          {blueprint.visible ? (
            <Eye size={14} aria-hidden="true" />
          ) : (
            <EyeOff size={14} aria-hidden="true" />
          )}
          <span>{blueprint.visible ? t("blueprint.visible") : t("blueprint.hidden")}</span>
        </button>

        <button
          type="button"
          className={`fm-blueprint-toggle-btn ${!blueprint.locked ? "is-unlocked" : ""}`}
          aria-pressed={blueprint.locked}
          onClick={() => void onUpdateBlueprint({ floor_id: floorId, locked: !blueprint.locked })}
          title={blueprint.locked ? t("blueprint.unlock") : t("blueprint.lock")}
        >
          {blueprint.locked ? (
            <Lock size={14} aria-hidden="true" />
          ) : (
            <Unlock size={14} aria-hidden="true" />
          )}
          <span>{blueprint.locked ? t("blueprint.locked") : t("blueprint.unlocked")}</span>
        </button>

        <button
          type="button"
          className="fm-blueprint-toggle-btn fm-blueprint-rotate-btn"
          onClick={() =>
            void onUpdateBlueprint({
              floor_id: floorId,
              rotation_deg: nextBlueprintRotation(blueprint.rotation_deg),
            })
          }
          title={t("blueprint.rotateTooltip", { deg: blueprint.rotation_deg })}
          aria-label={t("blueprint.rotate90")}
        >
          <RotateCw size={14} aria-hidden="true" />
          <span>{t("blueprint.rotateShort")}</span>
        </button>
      </div>

      <label className="fm-blueprint-slider-field">
        <span className="fm-blueprint-slider-label">
          <span>{t("blueprint.opacity")}</span>
          <span className="fm-blueprint-slider-value">{opacityPct}%</span>
        </span>
        <input
          type="range"
          min={5}
          max={100}
          step={1}
          value={opacityPct}
          className="fm-blueprint-slider"
          aria-label={t("blueprint.opacity")}
          onPointerDown={() => {
            draggingOpacityRef.current = true;
          }}
          onChange={handleOpacityChange}
          onPointerUp={handleOpacityCommit}
          onBlur={handleOpacityCommit}
        />
      </label>

      {!blueprint.locked && blueprint.visible && (
        <p className="fm-blueprint-drag-hint">{t("blueprint.dragHint")}</p>
      )}

      <button
        type="button"
        className={`fm-blueprint-calibrate-btn ${!blueprint.calibrated ? "is-attention" : ""}`}
        disabled={!onStartCalibration}
        onClick={() => {
          onStartCalibration?.();
          onClose();
        }}
        title={
          onStartCalibration ? t("blueprint.calibrateScale") : t("blueprint.calibrateComingSoon")
        }
      >
        <Ruler size={14} aria-hidden="true" />
        <span>{t("blueprint.calibrateScale")}</span>
        {!blueprint.calibrated && (
          <span className="fm-blueprint-calibrate-dot" aria-hidden="true" />
        )}
      </button>

      <div className="fm-blueprint-footer-row">
        {confirmRemove ? (
          <div className="fm-blueprint-confirm-row">
            <span className="fm-blueprint-confirm-text">{t("blueprint.confirmRemove")}</span>
            <button
              type="button"
              className="fm-blueprint-action-btn fm-blueprint-danger-btn"
              disabled={removing}
              onClick={() => void onConfirmRemove()}
            >
              {t("blueprint.removeConfirmAction")}
            </button>
            <button
              type="button"
              className="fm-blueprint-action-btn"
              disabled={removing}
              onClick={() => onSetConfirmRemove(false)}
            >
              {t("floors.cancel")}
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              className="fm-blueprint-action-btn"
              disabled={uploading || removing}
              onClick={onTriggerFilePicker}
            >
              <RefreshCw size={13} aria-hidden="true" />
              <span>{uploading ? t("blueprint.uploading") : t("blueprint.replace")}</span>
            </button>
            <button
              type="button"
              className="fm-blueprint-action-btn fm-blueprint-danger-btn"
              disabled={uploading || removing}
              onClick={() => onSetConfirmRemove(true)}
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>{t("blueprint.remove")}</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export function BlueprintPopover({
  t,
  floorId,
  blueprint,
  onClose,
  onUploadBlueprint,
  onUpdateBlueprint,
  onDeleteBlueprint,
  onPreviewOpacity,
  onStartCalibration,
}: BlueprintPopoverProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const activeFloorIdRef = useRef(floorId);
  activeFloorIdRef.current = floorId;
  const activeTargetKey = `${floorId}:${blueprint?.id ?? "none"}`;
  const lastTargetKeyRef = useRef(activeTargetKey);

  const [uploadingFloorId, setUploadingFloorId] = useState<string | null>(null);
  const [removingFloorId, setRemovingFloorId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  if (lastTargetKeyRef.current !== activeTargetKey) {
    lastTargetKeyRef.current = activeTargetKey;
    if (confirmRemove) setConfirmRemove(false);
    if (errorMessage) setErrorMessage(null);
  }

  const uploading = uploadingFloorId === floorId;
  const removing = removingFloorId === floorId;

  const triggerFilePicker = () => {
    setErrorMessage(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const targetFloorId = floorId;
    setUploadingFloorId(targetFloorId);
    setErrorMessage(null);
    setConfirmRemove(false);
    try {
      const created = await onUploadBlueprint(targetFloorId, file);
      if (!mountedRef.current || activeFloorIdRef.current !== targetFloorId) return;
      if (!created) {
        setErrorMessage(t("blueprint.uploadError"));
      }
    } catch (err) {
      if (!mountedRef.current || activeFloorIdRef.current !== targetFloorId) return;
      const msg = err instanceof Error && err.message ? err.message : t("blueprint.uploadError");
      setErrorMessage(msg);
    } finally {
      if (mountedRef.current) {
        setUploadingFloorId((prev) => (prev === targetFloorId ? null : prev));
      }
    }
  };

  const handleConfirmRemove = async () => {
    const targetFloorId = floorId;
    setRemovingFloorId(targetFloorId);
    setErrorMessage(null);
    try {
      await onDeleteBlueprint(targetFloorId);
      if (!mountedRef.current || activeFloorIdRef.current !== targetFloorId) return;
      setConfirmRemove(false);
      onPreviewOpacity?.(null);
    } catch (err) {
      if (!mountedRef.current || activeFloorIdRef.current !== targetFloorId) return;
      const msg = err instanceof Error && err.message ? err.message : t("blueprint.deleteError");
      setErrorMessage(msg);
    } finally {
      if (mountedRef.current) {
        setRemovingFloorId((prev) => (prev === targetFloorId ? null : prev));
      }
    }
  };

  return (
    <div className="fm-blueprint-popover" role="dialog" aria-label={t("blueprint.popoverAria")}>
      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPTED_BLUEPRINT_TYPES}
        className="fm-visually-hidden"
        onChange={(e) => void handleFileChange(e)}
      />

      <div className="fm-blueprint-popover-header">
        <div className="fm-blueprint-popover-title-wrap">
          <span className="fm-blueprint-popover-title">{t("blueprint.title")}</span>
          {blueprint && !blueprint.calibrated && (
            <span className="fm-blueprint-badge fm-blueprint-badge-warn">
              {t("blueprint.uncalibrated")}
            </span>
          )}
        </div>
        <button
          type="button"
          className="fm-blueprint-popover-close"
          onClick={onClose}
          aria-label={t("blueprint.close")}
          title={t("blueprint.close")}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      {errorMessage && (
        <div className="fm-blueprint-error" role="alert">
          {errorMessage}
        </div>
      )}

      {!blueprint ? (
        <div className="fm-blueprint-empty">
          <p className="fm-blueprint-hint">{t("blueprint.emptyHint")}</p>
          <button
            type="button"
            className="fm-btn fm-btn-primary fm-blueprint-upload-btn"
            disabled={uploading}
            onClick={triggerFilePicker}
          >
            <Upload size={14} aria-hidden="true" />
            <span>{uploading ? t("blueprint.uploading") : t("blueprint.upload")}</span>
          </button>
        </div>
      ) : (
        <BlueprintLoadedControls
          key={`${floorId}:${blueprint.id}`}
          t={t}
          floorId={floorId}
          blueprint={blueprint}
          uploading={uploading}
          removing={removing}
          confirmRemove={confirmRemove}
          onSetConfirmRemove={setConfirmRemove}
          onTriggerFilePicker={triggerFilePicker}
          onUpdateBlueprint={onUpdateBlueprint}
          onConfirmRemove={handleConfirmRemove}
          onPreviewOpacity={onPreviewOpacity}
          onStartCalibration={onStartCalibration}
          onClose={onClose}
        />
      )}
    </div>
  );
}
