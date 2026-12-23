import {
  Camera,
  Droplets,
  Info,
  Minus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type {
  ComputedFlowerStatus,
  Flower,
  ViewMode,
} from "../../api/types";
import type { Translator } from "../../i18n";
import {
  clampPlantHeight,
  getEffectivePlantHeightM,
} from "../three/ProceduralPlantBuilder";

export interface FlowerQuickMenuProps {
  t: Translator;
  flower: Flower;
  roomName: string;
  status: ComputedFlowerStatus | undefined;
  viewMode: ViewMode;
  anchor: { x: number; y: number };
  onClose: () => void;
  onWaterNow: (flowerId: string) => Promise<void>;
  onUploadPhoto: (flowerId: string, file: File) => Promise<void>;
  onRename: (flower: Flower, newName: string) => Promise<void>;
  onShowDetails: (flowerId: string) => void;
  onResizeDiameter?: (flower: Flower, diameterM: number) => Promise<void>;
  onResizeHeight?: (flower: Flower, heightM: number) => Promise<void>;
  onDeleteFlower?: (flowerId: string) => Promise<void>;
}

const MENU_WIDTH = 268;
const MENU_HEIGHT_ESTIMATE = 320;

export function FlowerQuickMenu({
  t,
  flower,
  roomName,
  status,
  viewMode,
  anchor,
  onClose,
  onWaterNow,
  onUploadPhoto,
  onRename,
  onShowDetails,
  onResizeDiameter,
  onResizeHeight,
  onDeleteFlower,
}: FlowerQuickMenuProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(flower.name);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setNameDraft(flower.name);
  }, [flower.id, flower.name]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const left = Math.max(12, Math.min(anchor.x + 8, vw - MENU_WIDTH - 12));
  const top = Math.max(12, Math.min(anchor.y + 8, vh - MENU_HEIGHT_ESTIMATE - 12));

  const stateKey = status?.state ?? "unknown";

  const handleRenameSubmit = async () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) return;
    await onRename(flower, trimmed);
    setRenaming(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      await onUploadPhoto(flower.id, file);
    } finally {
      setUploading(false);
    }
  };

  const effectiveHeight = getEffectivePlantHeightM(flower);

  const stepDiameter = (delta: number) => {
    if (!onResizeDiameter) return;
    const next = Math.max(
      0.1,
      Math.min(3.0, Math.round((flower.diameter_m + delta) * 100) / 100),
    );
    void onResizeDiameter(flower, next);
  };

  const stepHeight = (delta: number) => {
    if (!onResizeHeight) return;
    const next = clampPlantHeight(
      Math.round((effectiveHeight + delta) * 100) / 100,
    );
    void onResizeHeight(flower, next);
  };

  return (
    <>
      <div
        className="fm-quickmenu-backdrop"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="fm-quickmenu"
        role="dialog"
        aria-label={t("plant.quickMenuAria")}
        style={{ left, top }}
      >
        <div className="fm-quickmenu-header">
          <div>
            <h3 className="fm-quickmenu-title">{flower.name}</h3>
            <p className="fm-quickmenu-sub">
              {flower.species ? `${flower.species} · ` : ""}
              {roomName}
            </p>
          </div>
          <span className={`fm-pill fm-pill-${stateKey}`}>
            {t(`status.${stateKey}`)}
          </span>
        </div>

        {renaming ? (
          <div className="fm-quickmenu-rename">
            <input
              type="text"
              className="fm-input"
              value={nameDraft}
              autoFocus
              aria-label={t("inspector.flowerName")}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void handleRenameSubmit();
                } else if (e.key === "Escape") {
                  setRenaming(false);
                  setNameDraft(flower.name);
                }
              }}
            />
            <div className="fm-quickmenu-rename-actions">
              <button
                type="button"
                className="fm-btn fm-btn-primary"
                onClick={() => void handleRenameSubmit()}
              >
                {t("floors.saveName")}
              </button>
              <button
                type="button"
                className="fm-btn"
                onClick={() => {
                  setRenaming(false);
                  setNameDraft(flower.name);
                }}
              >
                {t("floors.cancel")}
              </button>
            </div>
          </div>
        ) : (
          <div className="fm-quickmenu-actions">
            <button
              type="button"
              className="fm-quickmenu-btn fm-quickmenu-btn-primary"
              onClick={() => {
                void onWaterNow(flower.id);
                onClose();
              }}
            >
              <Droplets size={15} aria-hidden="true" />
              <span>{t("summary.waterNow")}</span>
            </button>

            <button
              type="button"
              className="fm-quickmenu-btn"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Camera size={15} aria-hidden="true" />
              <span>
                {uploading ? t("plant.uploadingPhoto") : t("plant.uploadPhoto")}
              </span>
            </button>

            <button
              type="button"
              className="fm-quickmenu-btn"
              onClick={() => setRenaming(true)}
            >
              <Pencil size={15} aria-hidden="true" />
              <span>{t("plant.rename")}</span>
            </button>

            <button
              type="button"
              className="fm-quickmenu-btn"
              onClick={() => {
                onClose();
                onShowDetails(flower.id);
              }}
            >
              <Info size={15} aria-hidden="true" />
              <span>{t("plant.showDetails")}</span>
            </button>

            {onResizeHeight && (
              <>
                <div className="fm-quickmenu-divider" />
                <div className="fm-quickmenu-size-row">
                  <span>{t("plant.heightStep")}</span>
                  <div className="fm-quickmenu-stepper">
                    <button
                      type="button"
                      className="fm-icon-btn"
                      aria-label={t("plant.decreaseHeight")}
                      onClick={() => stepHeight(-0.05)}
                    >
                      <Minus size={13} />
                    </button>
                    <strong>{effectiveHeight.toFixed(2)} m</strong>
                    <button
                      type="button"
                      className="fm-icon-btn"
                      aria-label={t("plant.increaseHeight")}
                      onClick={() => stepHeight(0.05)}
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                </div>
              </>
            )}

            {viewMode === "editor" && (
              <>
                <div className="fm-quickmenu-divider" />
                {onResizeDiameter && (
                  <div className="fm-quickmenu-size-row">
                    <span>{t("plant.sizeStep")}</span>
                    <div className="fm-quickmenu-stepper">
                      <button
                        type="button"
                        className="fm-icon-btn"
                        aria-label={t("plant.decreaseDiameter")}
                        onClick={() => stepDiameter(-0.05)}
                      >
                        <Minus size={13} />
                      </button>
                      <strong>{flower.diameter_m.toFixed(2)} m</strong>
                      <button
                        type="button"
                        className="fm-icon-btn"
                        aria-label={t("plant.increaseDiameter")}
                        onClick={() => stepDiameter(0.05)}
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>
                )}

                {onDeleteFlower && (
                  <button
                    type="button"
                    className="fm-quickmenu-btn fm-quickmenu-btn-danger"
                    onClick={() => {
                      void onDeleteFlower(flower.id);
                      onClose();
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    <span>{t("inspector.deleteFlower")}</span>
                  </button>
                )}
              </>
            )}
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => void handleFileChange(e)}
        />
      </div>
    </>
  );
}
