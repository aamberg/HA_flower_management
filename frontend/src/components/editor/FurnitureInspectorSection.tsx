import { RotateCcw, RotateCw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { PlaceableItem, UpsertPlaceableInput } from "../../api/types";
import { getFurnitureItem } from "../../furniture/catalog";
import { normalizeAngleRad } from "../../geometry/furnitureSnap";
import type { Translator } from "../../i18n";
import { ColorPickerField, type ColorPreset } from "./ColorPickerField";

const FURNITURE_COLOR_PRESETS: ReadonlyArray<ColorPreset> = [
  { hex: "#a47a51", label: "Warm Oak" },
  { hex: "#8c6d50", label: "Walnut" },
  { hex: "#c2a27d", label: "Natural Birch" },
  { hex: "#d6cfc4", label: "Stone" },
  { hex: "#5c646e", label: "Graphite" },
  { hex: "#6d8278", label: "Sage Fabric" },
  { hex: "#8c9bb0", label: "Slate Blue" },
  { hex: "#b8825e", label: "Cognac" },
];

export interface FurnitureInspectorSectionProps {
  t: Translator;
  item: PlaceableItem;
  onUpdate: (input: UpsertPlaceableInput) => void;
  onDelete: (placeableId: string) => void;
}

export function FurnitureInspectorSection({
  t,
  item,
  onUpdate,
  onDelete,
}: FurnitureInspectorSectionProps) {
  const catalog = getFurnitureItem(item.catalog_id);
  const [labelDraft, setLabelDraft] = useState(item.label ?? "");
  const [widthDraft, setWidthDraft] = useState(item.width_m.toFixed(2));
  const [depthDraft, setDepthDraft] = useState(item.depth_m.toFixed(2));
  const [heightDraft, setHeightDraft] = useState(item.height_m.toFixed(2));
  const [zDraft, setZDraft] = useState((item.z ?? 0).toFixed(2));
  const [angleDraft, setAngleDraft] = useState(
    String(Math.round((item.rotation_rad * 180) / Math.PI)),
  );

  useEffect(() => {
    setLabelDraft(item.label ?? "");
    setWidthDraft(item.width_m.toFixed(2));
    setDepthDraft(item.depth_m.toFixed(2));
    setHeightDraft(item.height_m.toFixed(2));
    setZDraft((item.z ?? 0).toFixed(2));
    setAngleDraft(String(Math.round((item.rotation_rad * 180) / Math.PI)));
  }, [
    item.id,
    item.label,
    item.width_m,
    item.depth_m,
    item.height_m,
    item.z,
    item.rotation_rad,
  ]);

  const emitPatch = (patch: Partial<UpsertPlaceableInput>) => {
    onUpdate({
      placeable_id: item.id,
      kind: item.kind,
      floor_id: item.floor_id,
      catalog_id: item.catalog_id ?? null,
      x: item.x,
      y: item.y,
      z: item.z ?? 0,
      rotation_rad: item.rotation_rad,
      width_m: item.width_m,
      depth_m: item.depth_m,
      height_m: item.height_m,
      color: item.color ?? null,
      can_place_flowers: item.can_place_flowers,
      can_wall_mount: item.can_wall_mount,
      label: item.label ?? null,
      metadata: item.metadata,
      ...patch,
    });
  };

  const commitDimension = (
    field: "width_m" | "depth_m" | "height_m",
    raw: string,
    min: number,
    max: number,
  ) => {
    const val = Number.parseFloat(raw);
    if (!Number.isFinite(val)) return;
    const clamped = Math.max(min, Math.min(max, val));
    emitPatch({ [field]: clamped });
  };

  const commitAngleDeg = (deg: number) => {
    if (!Number.isFinite(deg)) return;
    emitPatch({ rotation_rad: normalizeAngleRad((deg * Math.PI) / 180) });
  };

  const stepAngle = (deltaDeg: number) => {
    const currentDeg = (item.rotation_rad * 180) / Math.PI;
    commitAngleDeg(Math.round(currentDeg + deltaDeg));
  };

  return (
    <div className="fm-inspector-section">
      <h3>{catalog ? t(catalog.labelKey) : t("inspector.furnitureTitle")}</h3>

      <label className="fm-field">
        <span>{t("inspector.furnitureLabel")}</span>
        <input
          type="text"
          className="fm-input"
          value={labelDraft}
          placeholder={catalog ? t(catalog.labelKey) : ""}
          onChange={(e) => setLabelDraft(e.target.value)}
          onBlur={() => emitPatch({ label: labelDraft.trim() || null })}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              emitPatch({ label: labelDraft.trim() || null });
            }
          }}
        />
      </label>

      <div className="fm-dim-grid">
        <label className="fm-field">
          <span>{t("inspector.furnitureWidth")}</span>
          <input
            type="number"
            step="0.05"
            min="0.1"
            max="10"
            className="fm-input"
            value={widthDraft}
            onChange={(e) => setWidthDraft(e.target.value)}
            onBlur={() => commitDimension("width_m", widthDraft, 0.1, 10)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitDimension("width_m", widthDraft, 0.1, 10);
              }
            }}
          />
        </label>
        <label className="fm-field">
          <span>{t("inspector.furnitureDepth")}</span>
          <input
            type="number"
            step="0.05"
            min="0.1"
            max="10"
            className="fm-input"
            value={depthDraft}
            onChange={(e) => setDepthDraft(e.target.value)}
            onBlur={() => commitDimension("depth_m", depthDraft, 0.1, 10)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitDimension("depth_m", depthDraft, 0.1, 10);
              }
            }}
          />
        </label>
        <label className="fm-field">
          <span>{t("inspector.furnitureHeight")}</span>
          <input
            type="number"
            step="0.05"
            min="0.05"
            max="4"
            className="fm-input"
            value={heightDraft}
            onChange={(e) => setHeightDraft(e.target.value)}
            onBlur={() => commitDimension("height_m", heightDraft, 0.05, 4)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitDimension("height_m", heightDraft, 0.05, 4);
              }
            }}
          />
        </label>
      </div>

      <div className="fm-field">
        <span>{t("inspector.furnitureRotation")}</span>
        <div className="fm-rotation-row">
          <button
            type="button"
            className="fm-btn fm-btn-compact"
            onClick={() => stepAngle(-90)}
            title="-90°"
            aria-label={t("inspector.furnitureRotateLeft")}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>-90°</span>
          </button>
          <input
            type="number"
            step="15"
            className="fm-input fm-rotation-input"
            value={angleDraft}
            onChange={(e) => setAngleDraft(e.target.value)}
            onBlur={() => commitAngleDeg(Number.parseFloat(angleDraft))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                commitAngleDeg(Number.parseFloat(angleDraft));
              }
            }}
          />
          <button
            type="button"
            className="fm-btn fm-btn-compact"
            onClick={() => stepAngle(90)}
            title="+90°"
            aria-label={t("inspector.furnitureRotateRight")}
          >
            <RotateCw size={13} aria-hidden="true" />
            <span>+90°</span>
          </button>
        </div>
      </div>

      <ColorPickerField
        label={t("inspector.furnitureColor")}
        value={item.color}
        defaultPreviewHex={catalog?.defaultColor ?? "#a47a51"}
        presets={FURNITURE_COLOR_PRESETS}
        resetLabel={t("inspector.colorReset")}
        invalidHint={t("inspector.colorInvalid")}
        customAriaLabel={t("inspector.colorCustomAria")}
        onChange={(hex) =>
          emitPatch({ color: hex ?? catalog?.defaultColor ?? null })
        }
      />

      <label className="fm-checkbox-row">
        <input
          type="checkbox"
          checked={item.can_place_flowers}
          onChange={(e) => emitPatch({ can_place_flowers: e.target.checked })}
        />
        <span>{t("inspector.furnitureCanPlaceFlowers")}</span>
      </label>

      <label className="fm-checkbox-row">
        <input
          type="checkbox"
          checked={item.can_wall_mount}
          onChange={(e) => emitPatch({ can_wall_mount: e.target.checked })}
        />
        <span>{t("inspector.furnitureCanWallMount")}</span>
      </label>

      {item.can_wall_mount && (
        <div className="fm-field">
          <span>{t("inspector.furnitureElevation")}</span>
          <input
            type="number"
            step="0.05"
            min="0"
            max="20"
            className="fm-input"
            value={zDraft}
            onChange={(e) => setZDraft(e.target.value)}
            onBlur={() => {
              const val = Number.parseFloat(zDraft);
              if (Number.isFinite(val)) {
                emitPatch({ z: Math.max(0, Math.min(20, val)) });
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const val = Number.parseFloat(zDraft);
                if (Number.isFinite(val)) {
                  emitPatch({ z: Math.max(0, Math.min(20, val)) });
                }
              }
            }}
          />
          <div className="fm-preset-row">
            <button
              type="button"
              className="fm-btn fm-btn-compact"
              onClick={() => emitPatch({ z: 0 })}
            >
              {t("inspector.furnitureElevationFloor")}
            </button>
            <button
              type="button"
              className="fm-btn fm-btn-compact"
              onClick={() => emitPatch({ z: 1.2 })}
            >
              {t("inspector.furnitureElevationEye")}
            </button>
            <button
              type="button"
              className="fm-btn fm-btn-compact"
              onClick={() => emitPatch({ z: 1.6 })}
            >
              {t("inspector.furnitureElevationHigh")}
            </button>
          </div>
        </div>
      )}

      <div className="fm-inspector-actions">
        <button
          type="button"
          className="fm-btn fm-btn-danger"
          onClick={() => onDelete(item.id)}
        >
          <Trash2 size={14} aria-hidden="true" />
          <span>{t("inspector.furnitureDelete")}</span>
        </button>
      </div>
    </div>
  );
}
