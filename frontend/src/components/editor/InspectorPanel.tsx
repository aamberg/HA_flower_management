import {
  ArrowLeftRight,
  Droplets,
  FlipHorizontal2,
  Info,
  RotateCcw,
  Thermometer,
  Trash2,
  X,
} from "lucide-react";
import { memo, useEffect, useState } from "react";
import type {
  BinarySensorOption,
  ClimateReading,
  ClimateSensorKind,
  ClimateSensorOption,
  ComputedFlowerStatus,
  Floor,
  Flower,
  OpeningStateReading,
  PlaceableItem,
  PlantArchetype,
  PotStyle,
  RoomClimateReadings,
  UpsertPlaceableInput,
  WallOpening,
  WallOpeningKind,
  Zone,
  ZoneClimateReadings,
} from "../../api/types";
import { getWallLength } from "../../geometry/planarGraph";
import { getRoomPolygon, polygonArea } from "../../geometry/pointInPolygon";
import { WaterNowButton } from "../plant/WaterNowButton";
import {
  DEFAULT_OPENING_DIMENSIONS,
  MAX_OPENING_WIDTH_M,
  MIN_OPENING_WIDTH_M,
} from "../../geometry/wallOpenings";
import type { Translator } from "../../i18n";
import { blurActiveInputInForm, blurOnEnter } from "../../utils/keyboard";
import {
  clampPlantHeight,
  getEffectivePlantHeightM,
  MAX_PLANT_HEIGHT_M,
  MIN_PLANT_HEIGHT_M,
  selectArchetype,
  selectPotStyle,
} from "../three/ProceduralPlantBuilder";
import { PlantAppearancePicker } from "../plant/PlantAppearancePicker";
import { ColorPickerField, FLOOR_COLOR_PRESETS, WALL_COLOR_PRESETS } from "./ColorPickerField";
import { FurnitureInspectorSection } from "./FurnitureInspectorSection";

export type EditorSelection =
  | { kind: "wall"; id: string }
  | { kind: "opening"; wallId: string; id: string }
  | { kind: "room"; id: string }
  | { kind: "zone"; id: string }
  | { kind: "furniture"; id: string }
  | { kind: "flower"; id: string }
  | null;

export interface InspectorPanelProps {
  t: Translator;
  floor: Floor;
  flowers: Flower[];
  placeables?: PlaceableItem[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  selection: EditorSelection;
  onClose: () => void;
  onResizeWall: (wallId: string, lengthM: number, keepRectAligned: boolean) => void;
  onDeleteWall: (wallId: string) => void;
  onSetWallColor: (wallId: string, color: string | undefined) => void;
  onSelectOpening?: (wallId: string, openingId: string) => void;
  onUpdateOpening?: (wallId: string, opening: WallOpening) => void;
  onDeleteOpening?: (wallId: string, openingId: string) => void;
  onRenameRoom: (roomId: string, name: string) => void;
  onSetRoomColor: (roomId: string, color: string | undefined) => void;
  onSetRoomClimate: (roomId: string, kind: ClimateSensorKind, entityId: string | null) => void;
  roomClimate: Record<string, RoomClimateReadings>;
  zoneClimate: Record<string, ZoneClimateReadings>;
  openingStates?: Record<string, OpeningStateReading>;
  temperatureSensors: ClimateSensorOption[];
  humiditySensors: ClimateSensorOption[];
  openingSensors?: BinarySensorOption[];
  onUpdateZone: (zone: Zone) => boolean;
  onDeleteZone: (zoneId: string) => void;
  zoneError?: string | null;
  onUpdateFlower: (
    flower: Flower,
    patch: {
      name?: string;
      diameter_m?: number;
      height_m?: number;
      z?: number;
      plant_archetype?: PlantArchetype | null;
      pot_style?: PotStyle | null;
      pot_color?: string | null;
    },
  ) => void;
  onWaterFlower: (flowerId: string) => Promise<void> | void;
  onDeleteFlower: (flowerId: string) => void;
  onOpenFlowerDetails?: (flowerId: string) => void;
  onUpsertPlaceable?: (input: UpsertPlaceableInput) => void;
  onDeletePlaceable?: (placeableId: string) => void;
}

function InspectorPanelInner({
  t,
  floor,
  flowers,
  placeables = [],
  flowerStatuses,
  selection,
  onClose,
  onResizeWall,
  onDeleteWall,
  onSetWallColor,
  onSelectOpening,
  onUpdateOpening,
  onDeleteOpening,
  onRenameRoom,
  onSetRoomColor,
  onSetRoomClimate,
  roomClimate,
  zoneClimate,
  openingStates = {},
  temperatureSensors,
  humiditySensors,
  openingSensors = [],
  onUpdateZone,
  onDeleteZone,
  zoneError,
  onUpdateFlower,
  onWaterFlower,
  onDeleteFlower,
  onOpenFlowerDetails,
  onUpsertPlaceable,
  onDeletePlaceable,
}: InspectorPanelProps) {
  const selectedWall = selection?.kind === "wall" ? floor.walls[selection.id] : undefined;
  const selectedOpeningWall =
    selection?.kind === "opening" ? floor.walls[selection.wallId] : undefined;
  const selectedOpening =
    selection?.kind === "opening"
      ? selectedOpeningWall?.openings?.find((op) => op.id === selection.id)
      : undefined;
  const selectedRoom = selection?.kind === "room" ? floor.rooms[selection.id] : undefined;
  const selectedZone = selection?.kind === "zone" ? floor.zones?.[selection.id] : undefined;
  const selectedFlower =
    selection?.kind === "flower" ? flowers.find((f) => f.id === selection.id) : undefined;
  const selectedFurniture =
    selection?.kind === "furniture" ? placeables.find((p) => p.id === selection.id) : undefined;

  const currentWallLength = selectedWall ? getWallLength(floor, selectedWall.id) : null;
  const openingWallLength = selectedOpeningWall
    ? getWallLength(floor, selectedOpeningWall.id)
    : null;

  const [wallLenDraft, setWallLenDraft] = useState("");
  const [keepRectAligned, setKeepRectAligned] = useState(true);
  const [openingWidthDraft, setOpeningWidthDraft] = useState("");
  const [openingOffsetDraft, setOpeningOffsetDraft] = useState("");
  const [openingHeightDraft, setOpeningHeightDraft] = useState("");
  const [openingSillDraft, setOpeningSillDraft] = useState("");
  const [roomNameDraft, setRoomNameDraft] = useState("");
  const [zoneNameDraft, setZoneNameDraft] = useState("");
  const [flowerNameDraft, setFlowerNameDraft] = useState("");
  const [flowerDiamDraft, setFlowerDiamDraft] = useState("0.35");
  const [flowerHeightDraft, setFlowerHeightDraft] = useState("0.50");
  const [flowerZDraft, setFlowerZDraft] = useState("0.00");

  useEffect(() => {
    if (currentWallLength !== null) {
      setWallLenDraft(currentWallLength.toFixed(2));
    }
  }, [currentWallLength]);

  useEffect(() => {
    if (selectedOpening) {
      setOpeningWidthDraft(selectedOpening.width_m.toFixed(2));
      setOpeningOffsetDraft(selectedOpening.offset_m.toFixed(2));
      setOpeningHeightDraft(
        selectedOpening.height_m !== undefined ? selectedOpening.height_m.toFixed(2) : "",
      );
      setOpeningSillDraft(
        selectedOpening.sill_height_m !== undefined ? selectedOpening.sill_height_m.toFixed(2) : "",
      );
    }
  }, [selectedOpening]);

  useEffect(() => {
    if (selectedRoom) {
      setRoomNameDraft(selectedRoom.name);
    }
  }, [selectedRoom]);

  useEffect(() => {
    if (selectedZone) {
      setZoneNameDraft(selectedZone.name);
    }
  }, [selectedZone]);

  useEffect(() => {
    if (selectedFlower) {
      setFlowerNameDraft(selectedFlower.name);
      setFlowerDiamDraft(selectedFlower.diameter_m.toFixed(2));
      setFlowerHeightDraft(getEffectivePlantHeightM(selectedFlower).toFixed(2));
      setFlowerZDraft((selectedFlower.z ?? 0).toFixed(2));
    }
  }, [selectedFlower]);

  const headerTitle = selectedWall
    ? t("inspector.wallTitle")
    : selectedOpening
      ? t("inspector.openingTitle")
      : selectedRoom
        ? t("inspector.roomTitle")
        : selectedZone
          ? t("inspector.zoneTitle")
          : selectedFlower
            ? t("inspector.flowerTitle")
            : selectedFurniture
              ? t("inspector.furnitureTitle")
              : null;

  if (!headerTitle) {
    return null;
  }

  return (
    <aside
      className="fm-inspector"
      aria-label={t("inspector.title")}
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="fm-inspector-topbar">
        <span className="fm-inspector-topbar-title">{headerTitle}</span>
        <button
          type="button"
          className="fm-inspector-close"
          onClick={onClose}
          aria-label={t("inspector.close")}
          title={t("inspector.close")}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="fm-inspector-body">
        {selectedWall && (
          <div key={selectedWall.id} className="fm-inspector-section">
            <div className="fm-inspector-heading">{t("inspector.wallTitle")}</div>
            <form
              className="fm-inspector-form"
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Number.parseFloat(wallLenDraft);
                if (Number.isFinite(parsed) && parsed >= 0.05) {
                  onResizeWall(selectedWall.id, parsed, keepRectAligned);
                }
                blurActiveInputInForm(e.currentTarget);
              }}
            >
              <label className="fm-field">
                <span>{t("inspector.wallLength")}</span>
                <input
                  type="number"
                  enterKeyHint="done"
                  className="fm-input"
                  min="0.05"
                  max="100"
                  step="0.05"
                  value={wallLenDraft}
                  onChange={(e) => setWallLenDraft(e.target.value)}
                />
              </label>
              <label className="fm-checkbox-row">
                <input
                  type="checkbox"
                  checked={keepRectAligned}
                  onChange={(e) => setKeepRectAligned(e.target.checked)}
                />
                <span>{t("inspector.keepRectAligned")}</span>
              </label>
              <button type="submit" className="fm-btn fm-btn-primary">
                {t("inspector.applyLength")}
              </button>
            </form>
            {selectedWall.openings && selectedWall.openings.length > 0 && (
              <div className="fm-field">
                <span>{t("inspector.wallOpenings")}</span>
                <div className="fm-opening-list">
                  {selectedWall.openings.map((op) => {
                    const kindLabel =
                      op.kind === "window"
                        ? t("editor.openingWindow")
                        : op.kind === "door"
                          ? t("editor.openingDoor")
                          : op.kind === "terrace_single"
                            ? t("editor.openingTerraceSingle")
                            : t("editor.openingTerraceDouble");
                    return (
                      <button
                        key={op.id}
                        type="button"
                        className="fm-btn fm-btn-compact"
                        onClick={() => onSelectOpening?.(selectedWall.id, op.id)}
                      >
                        <span>{kindLabel}</span>
                        <span className="fm-inspector-muted">
                          {op.width_m.toFixed(2)}m @ {op.offset_m.toFixed(2)}m
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <ColorPickerField
              label={t("inspector.wallColor")}
              value={selectedWall.color}
              defaultPreviewHex="#f1ede5"
              presets={WALL_COLOR_PRESETS}
              resetLabel={t("inspector.colorReset")}
              invalidHint={t("inspector.colorInvalid")}
              customAriaLabel={t("inspector.colorCustomAria")}
              onChange={(hex) => onSetWallColor(selectedWall.id, hex)}
            />

            <button
              type="button"
              className="fm-btn fm-btn-danger"
              onClick={() => onDeleteWall(selectedWall.id)}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>{t("inspector.deleteWall")}</span>
            </button>
          </div>
        )}

        {selectedOpening && selectedOpeningWall && onUpdateOpening && onDeleteOpening && (
          <div
            key={`${selectedOpeningWall.id}:${selectedOpening.id}`}
            className="fm-inspector-section"
          >
            <div className="fm-inspector-heading">{t("inspector.openingTitle")}</div>

            <label className="fm-field">
              <span>{t("inspector.openingKind")}</span>
              <select
                className="fm-input"
                value={selectedOpening.kind}
                onChange={(e) => {
                  const nextKind = e.target.value as WallOpeningKind;
                  const nextOp: WallOpening = {
                    ...selectedOpening,
                    kind: nextKind,
                  };
                  if (nextKind !== "window") {
                    nextOp.swing_side = nextOp.swing_side ?? "left";
                    nextOp.hinge = nextOp.hinge ?? "start";
                  }
                  onUpdateOpening(selectedOpeningWall.id, nextOp);
                }}
              >
                <option value="window">{t("editor.openingWindow")}</option>
                <option value="door">{t("editor.openingDoor")}</option>
                <option value="terrace_single">{t("editor.openingTerraceSingle")}</option>
                <option value="terrace_double">{t("editor.openingTerraceDouble")}</option>
              </select>
            </label>

            <div className="fm-field-row">
              <label className="fm-field">
                <span>{t("inspector.openingWidth")}</span>
                <input
                  type="number"
                  enterKeyHint="done"
                  className="fm-input"
                  min={MIN_OPENING_WIDTH_M}
                  max={Math.min(MAX_OPENING_WIDTH_M, openingWallLength ?? MAX_OPENING_WIDTH_M)}
                  step="0.05"
                  value={openingWidthDraft}
                  onChange={(e) => setOpeningWidthDraft(e.target.value)}
                  onBlur={() => {
                    const val = Number.parseFloat(openingWidthDraft);
                    if (Number.isFinite(val) && val >= MIN_OPENING_WIDTH_M) {
                      onUpdateOpening(selectedOpeningWall.id, {
                        ...selectedOpening,
                        width_m: val,
                      });
                    }
                  }}
                  onKeyDown={blurOnEnter}
                />
              </label>
              <label className="fm-field">
                <span>{t("inspector.openingOffset")}</span>
                <input
                  type="number"
                  enterKeyHint="done"
                  className="fm-input"
                  min="0"
                  max={openingWallLength ?? 100}
                  step="0.05"
                  value={openingOffsetDraft}
                  onChange={(e) => setOpeningOffsetDraft(e.target.value)}
                  onBlur={() => {
                    const val = Number.parseFloat(openingOffsetDraft);
                    if (Number.isFinite(val) && val >= 0) {
                      onUpdateOpening(selectedOpeningWall.id, {
                        ...selectedOpening,
                        offset_m: val,
                      });
                    }
                  }}
                  onKeyDown={blurOnEnter}
                />
              </label>
            </div>

            <div className="fm-field-row">
              <label className="fm-field">
                <span>{t("inspector.openingHeight")}</span>
                <input
                  type="number"
                  enterKeyHint="done"
                  className="fm-input"
                  min="0.1"
                  max={floor.wall_height_m}
                  step="0.05"
                  placeholder={t("inspector.openingDefaultPlaceholder", {
                    value: DEFAULT_OPENING_DIMENSIONS[selectedOpening.kind].height_m.toFixed(2),
                  })}
                  value={openingHeightDraft}
                  onChange={(e) => setOpeningHeightDraft(e.target.value)}
                  onBlur={() => {
                    const raw = openingHeightDraft.trim();
                    if (!raw) {
                      const next = { ...selectedOpening };
                      delete next.height_m;
                      onUpdateOpening(selectedOpeningWall.id, next);
                      return;
                    }
                    const val = Number.parseFloat(raw);
                    if (Number.isFinite(val) && val >= 0.1 && val <= floor.wall_height_m) {
                      onUpdateOpening(selectedOpeningWall.id, {
                        ...selectedOpening,
                        height_m: val,
                      });
                    }
                  }}
                  onKeyDown={blurOnEnter}
                />
              </label>
              <label className="fm-field">
                <span>{t("inspector.openingSill")}</span>
                <input
                  type="number"
                  enterKeyHint="done"
                  className="fm-input"
                  min="0"
                  max={Math.max(0, floor.wall_height_m - 0.1)}
                  step="0.05"
                  placeholder={t("inspector.openingDefaultPlaceholder", {
                    value:
                      DEFAULT_OPENING_DIMENSIONS[selectedOpening.kind].sill_height_m.toFixed(2),
                  })}
                  value={openingSillDraft}
                  onChange={(e) => setOpeningSillDraft(e.target.value)}
                  onBlur={() => {
                    const raw = openingSillDraft.trim();
                    if (!raw) {
                      const next = { ...selectedOpening };
                      delete next.sill_height_m;
                      onUpdateOpening(selectedOpeningWall.id, next);
                      return;
                    }
                    const val = Number.parseFloat(raw);
                    if (Number.isFinite(val) && val >= 0 && val < floor.wall_height_m) {
                      onUpdateOpening(selectedOpeningWall.id, {
                        ...selectedOpening,
                        sill_height_m: val,
                      });
                    }
                  }}
                  onKeyDown={blurOnEnter}
                />
              </label>
            </div>

            {(selectedOpening.height_m !== undefined ||
              selectedOpening.sill_height_m !== undefined) && (
              <button
                type="button"
                className="fm-btn fm-btn-compact"
                onClick={() => {
                  const next = { ...selectedOpening };
                  delete next.height_m;
                  delete next.sill_height_m;
                  onUpdateOpening(selectedOpeningWall.id, next);
                }}
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>{t("inspector.openingResetDefaults")}</span>
              </button>
            )}

            {selectedOpening.kind === "window" && (
              <label className="fm-checkbox-row">
                <input
                  type="checkbox"
                  checked={
                    selectedOpening.hinge !== undefined || selectedOpening.swing_side !== undefined
                  }
                  onChange={(e) => {
                    if (e.target.checked) {
                      onUpdateOpening(selectedOpeningWall.id, {
                        ...selectedOpening,
                        swing_side: selectedOpening.swing_side ?? "left",
                        hinge: selectedOpening.hinge ?? "start",
                      });
                    } else {
                      const next = { ...selectedOpening };
                      delete next.swing_side;
                      delete next.hinge;
                      onUpdateOpening(selectedOpeningWall.id, next);
                    }
                  }}
                />
                <span>{t("inspector.openingWindowHinged")}</span>
              </label>
            )}

            {(selectedOpening.kind !== "window" ||
              selectedOpening.hinge !== undefined ||
              selectedOpening.swing_side !== undefined) && (
              <div className="fm-field-row">
                <button
                  type="button"
                  className="fm-btn"
                  onClick={() =>
                    onUpdateOpening(selectedOpeningWall.id, {
                      ...selectedOpening,
                      swing_side: selectedOpening.swing_side === "right" ? "left" : "right",
                    })
                  }
                >
                  <FlipHorizontal2 size={14} aria-hidden="true" />
                  <span>{t("inspector.openingFlipSwing")}</span>
                </button>
                {selectedOpening.kind !== "terrace_double" && (
                  <button
                    type="button"
                    className="fm-btn"
                    onClick={() =>
                      onUpdateOpening(selectedOpeningWall.id, {
                        ...selectedOpening,
                        hinge: selectedOpening.hinge === "end" ? "start" : "end",
                      })
                    }
                  >
                    <ArrowLeftRight size={14} aria-hidden="true" />
                    <span>{t("inspector.openingFlipHinge")}</span>
                  </button>
                )}
              </div>
            )}

            <label className="fm-field">
              <span>{t("inspector.openingContactSensor")}</span>
              <select
                className="fm-select"
                value={selectedOpening.contact_entity_id ?? ""}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value) {
                    onUpdateOpening(selectedOpeningWall.id, {
                      ...selectedOpening,
                      contact_entity_id: value,
                    });
                  } else {
                    const next = { ...selectedOpening };
                    delete next.contact_entity_id;
                    onUpdateOpening(selectedOpeningWall.id, next);
                  }
                }}
              >
                <option value="">{t("inspector.openingContactNone")}</option>
                {openingSensors.map((sensor) => (
                  <option key={sensor.entity_id} value={sensor.entity_id}>
                    {sensor.friendly_name}
                    {sensor.device_class ? ` (${sensor.device_class})` : ""}
                  </option>
                ))}
              </select>
            </label>

            {(() => {
              const reading = openingStates[selectedOpening.id];
              const isOpen = reading ? reading.is_open : selectedOpening.kind === "door";
              const sourceKey =
                reading?.source === "sensor"
                  ? "inspector.openingStateSourceSensor"
                  : "inspector.openingStateSourceDefault";
              return (
                <div className="fm-inspector-kv">
                  <span>{t("inspector.openingStateLabel")}</span>
                  <span className="fm-opening-status-wrap">
                    <span className={`fm-pill ${isOpen ? "fm-pill-due_soon" : "fm-pill-ok"}`}>
                      {t(isOpen ? "inspector.openingStateOpen" : "inspector.openingStateClosed")}
                    </span>
                    <span className="fm-opening-state-source">({t(sourceKey)})</span>
                  </span>
                </div>
              );
            })()}

            <button
              type="button"
              className="fm-btn fm-btn-danger"
              onClick={() => onDeleteOpening(selectedOpeningWall.id, selectedOpening.id)}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>{t("inspector.deleteOpening")}</span>
            </button>
          </div>
        )}

        {selectedRoom && (
          <div key={selectedRoom.id} className="fm-inspector-section">
            <div className="fm-inspector-heading">{t("inspector.roomTitle")}</div>
            <div className="fm-inspector-kv">
              <span>{t("inspector.roomArea")}</span>
              <strong>
                {polygonArea(getRoomPolygon(selectedRoom, floor.vertices)).toFixed(2)} m²
              </strong>
            </div>
            <form
              className="fm-inspector-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (roomNameDraft.trim()) {
                  onRenameRoom(selectedRoom.id, roomNameDraft.trim());
                }
                blurActiveInputInForm(e.currentTarget);
              }}
            >
              <label className="fm-field">
                <span>{t("inspector.roomName")}</span>
                <input
                  type="text"
                  enterKeyHint="done"
                  className="fm-input"
                  value={roomNameDraft}
                  onChange={(e) => setRoomNameDraft(e.target.value)}
                />
              </label>
              <button type="submit" className="fm-btn fm-btn-primary">
                {t("inspector.saveRoom")}
              </button>
            </form>

            <ColorPickerField
              label={t("inspector.roomColor")}
              value={selectedRoom.floor_color}
              defaultPreviewHex="#f5efe6"
              presets={FLOOR_COLOR_PRESETS}
              resetLabel={t("inspector.colorReset")}
              invalidHint={t("inspector.colorInvalid")}
              customAriaLabel={t("inspector.colorCustomAria")}
              onChange={(hex) => onSetRoomColor(selectedRoom.id, hex)}
            />

            <ClimateSensorFields
              t={t}
              temperatureEntityId={selectedRoom.temperature_entity_id ?? null}
              humidityEntityId={selectedRoom.humidity_entity_id ?? null}
              temperatureReading={roomClimate[selectedRoom.id]?.temperature ?? null}
              humidityReading={roomClimate[selectedRoom.id]?.humidity ?? null}
              temperatureSensors={temperatureSensors}
              humiditySensors={humiditySensors}
              onChange={(kind, entityId) => onSetRoomClimate(selectedRoom.id, kind, entityId)}
            />
          </div>
        )}

        {selectedZone && (
          <div key={selectedZone.id} className="fm-inspector-section">
            <div className="fm-inspector-heading">{t("inspector.zoneTitle")}</div>
            <div className="fm-inspector-kv">
              <span>{t("inspector.zoneArea")}</span>
              <strong>{polygonArea(selectedZone.points).toFixed(2)} m²</strong>
            </div>
            <form
              className="fm-inspector-form"
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = zoneNameDraft.trim();
                if (trimmed && trimmed !== selectedZone.name) {
                  onUpdateZone({ ...selectedZone, name: trimmed });
                }
                blurActiveInputInForm(e.currentTarget);
              }}
            >
              <label className="fm-field">
                <span>{t("inspector.zoneName")}</span>
                <input
                  type="text"
                  enterKeyHint="done"
                  className="fm-input"
                  value={zoneNameDraft}
                  onChange={(e) => setZoneNameDraft(e.target.value)}
                  onBlur={() => {
                    const trimmed = zoneNameDraft.trim();
                    if (trimmed && trimmed !== selectedZone.name) {
                      onUpdateZone({ ...selectedZone, name: trimmed });
                    }
                  }}
                />
              </label>
              <button type="submit" className="fm-btn fm-btn-primary">
                {t("inspector.saveZone")}
              </button>
            </form>

            {zoneError && <div className="fm-error">{zoneError}</div>}

            <ColorPickerField
              label={t("inspector.zoneColor")}
              value={selectedZone.floor_color}
              defaultPreviewHex="#0d9488"
              presets={FLOOR_COLOR_PRESETS}
              resetLabel={t("inspector.colorReset")}
              invalidHint={t("inspector.colorInvalid")}
              customAriaLabel={t("inspector.colorCustomAria")}
              onChange={(hex) => {
                const next: Zone = { ...selectedZone };
                if (hex) {
                  next.floor_color = hex;
                } else {
                  delete next.floor_color;
                }
                onUpdateZone(next);
              }}
            />

            <ClimateSensorFields
              t={t}
              temperatureEntityId={selectedZone.temperature_entity_id ?? null}
              humidityEntityId={selectedZone.humidity_entity_id ?? null}
              temperatureReading={zoneClimate[selectedZone.id]?.temperature ?? null}
              humidityReading={zoneClimate[selectedZone.id]?.humidity ?? null}
              temperatureSensors={temperatureSensors}
              humiditySensors={humiditySensors}
              onChange={(kind, entityId) => {
                const next: Zone = { ...selectedZone };
                const field =
                  kind === "temperature" ? "temperature_entity_id" : "humidity_entity_id";
                if (entityId) {
                  next[field] = entityId;
                } else {
                  delete next[field];
                }
                onUpdateZone(next);
              }}
            />

            <div className="fm-field">
              <span>{t("inspector.zoneVertices")}</span>
              <div className="fm-zone-vertex-list">
                {selectedZone.points.map((pt, idx) => (
                  <div key={`${selectedZone.id}-pt-${pt.x}-${pt.y}`} className="fm-zone-vertex-row">
                    <span className="fm-zone-vertex-idx">{idx + 1}</span>
                    <input
                      type="number"
                      enterKeyHint="done"
                      className="fm-input"
                      step="0.05"
                      aria-label={`X ${idx + 1}`}
                      defaultValue={pt.x.toFixed(2)}
                      key={`${selectedZone.id}-x-${pt.x}-${pt.y}`}
                      onBlur={(e) => {
                        const val = Number.parseFloat(e.target.value);
                        if (!Number.isFinite(val) || val === pt.x) return;
                        const nextPoints = selectedZone.points.map((p, i) =>
                          i === idx ? { ...p, x: val } : p,
                        );
                        onUpdateZone({ ...selectedZone, points: nextPoints });
                      }}
                      onKeyDown={blurOnEnter}
                    />
                    <input
                      type="number"
                      enterKeyHint="done"
                      className="fm-input"
                      step="0.05"
                      aria-label={`Y ${idx + 1}`}
                      defaultValue={pt.y.toFixed(2)}
                      key={`${selectedZone.id}-y-${pt.x}-${pt.y}`}
                      onBlur={(e) => {
                        const val = Number.parseFloat(e.target.value);
                        if (!Number.isFinite(val) || val === pt.y) return;
                        const nextPoints = selectedZone.points.map((p, i) =>
                          i === idx ? { ...p, y: val } : p,
                        );
                        onUpdateZone({ ...selectedZone, points: nextPoints });
                      }}
                      onKeyDown={blurOnEnter}
                    />
                    <button
                      type="button"
                      className="fm-btn fm-btn-icon fm-btn-danger"
                      disabled={selectedZone.points.length <= 3}
                      title={t("inspector.zoneDeleteVertex")}
                      aria-label={t("inspector.zoneDeleteVertex")}
                      onClick={() => {
                        const nextPoints = selectedZone.points.filter((_, i) => i !== idx);
                        onUpdateZone({ ...selectedZone, points: nextPoints });
                      }}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="fm-btn fm-btn-danger"
              onClick={() => onDeleteZone(selectedZone.id)}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>{t("inspector.deleteZone")}</span>
            </button>
          </div>
        )}

        {selectedFlower && (
          <div key={selectedFlower.id} className="fm-inspector-section">
            <div className="fm-inspector-heading-row">
              <span className="fm-inspector-heading">{t("inspector.flowerTitle")}</span>
              <span
                className={`fm-pill fm-pill-${flowerStatuses[selectedFlower.id]?.state ?? "unknown"}`}
              >
                {t(`status.${flowerStatuses[selectedFlower.id]?.state ?? "unknown"}`)}
              </span>
            </div>

            <form
              className="fm-inspector-form"
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = flowerNameDraft.trim();
                if (trimmed && trimmed !== selectedFlower.name) {
                  onUpdateFlower(selectedFlower, { name: trimmed });
                }
                blurActiveInputInForm(e.currentTarget);
              }}
            >
              <label className="fm-field">
                <span>{t("inspector.flowerName")}</span>
                <input
                  type="text"
                  enterKeyHint="done"
                  className="fm-input"
                  value={flowerNameDraft}
                  onChange={(e) => setFlowerNameDraft(e.target.value)}
                  onBlur={() => {
                    const trimmed = flowerNameDraft.trim();
                    if (trimmed && trimmed !== selectedFlower.name) {
                      onUpdateFlower(selectedFlower, { name: trimmed });
                    }
                  }}
                  onKeyDown={blurOnEnter}
                />
              </label>
            </form>

            {selectedFlower.species && (
              <div className="fm-inspector-kv">
                <span>{t("inspector.flowerSpecies")}</span>
                <strong>{selectedFlower.species}</strong>
              </div>
            )}

            <div className="fm-inspector-kv">
              <span>
                {selectedFlower.zone_id && floor.zones?.[selectedFlower.zone_id]
                  ? t("inspector.flowerZone")
                  : t("inspector.flowerRoom")}
              </span>
              <strong>
                {selectedFlower.zone_id && floor.zones?.[selectedFlower.zone_id]
                  ? floor.zones[selectedFlower.zone_id]?.name
                  : selectedFlower.room_id && floor.rooms[selectedFlower.room_id]
                    ? floor.rooms[selectedFlower.room_id]?.name
                    : t("summary.unassigned")}
              </strong>
            </div>

            <div className="fm-inspector-kv">
              <span>{t("inspector.flowerPosition")}</span>
              <strong>
                {selectedFlower.x.toFixed(2)}, {selectedFlower.y.toFixed(2)} m
              </strong>
            </div>

            <label className="fm-field">
              <span>{t("inspector.flowerDiameter")}</span>
              <div className="fm-range-row">
                <input
                  type="range"
                  min="0.1"
                  max="2.0"
                  step="0.05"
                  value={selectedFlower.diameter_m}
                  onChange={(e) => {
                    const val = Number.parseFloat(e.target.value);
                    if (Number.isFinite(val)) {
                      setFlowerDiamDraft(val.toFixed(2));
                      onUpdateFlower(selectedFlower, { diameter_m: val });
                    }
                  }}
                />
                <input
                  type="number"
                  enterKeyHint="done"
                  className="fm-input fm-input-num"
                  min="0.05"
                  max="5.0"
                  step="0.05"
                  value={flowerDiamDraft}
                  onChange={(e) => {
                    setFlowerDiamDraft(e.target.value);
                    const val = Number.parseFloat(e.target.value);
                    if (Number.isFinite(val) && val >= 0.05 && val <= 5.0) {
                      onUpdateFlower(selectedFlower, { diameter_m: val });
                    }
                  }}
                  onKeyDown={blurOnEnter}
                />
              </div>
            </label>

            <label className="fm-field">
              <span>{t("inspector.flowerHeight")}</span>
              <div className="fm-range-row">
                <input
                  type="range"
                  min={MIN_PLANT_HEIGHT_M}
                  max={Math.min(MAX_PLANT_HEIGHT_M, 2.5)}
                  step="0.05"
                  value={Math.min(2.5, getEffectivePlantHeightM(selectedFlower))}
                  onChange={(e) => {
                    const val = Number.parseFloat(e.target.value);
                    if (Number.isFinite(val)) {
                      const clamped = clampPlantHeight(val);
                      setFlowerHeightDraft(clamped.toFixed(2));
                      onUpdateFlower(selectedFlower, { height_m: clamped });
                    }
                  }}
                />
                <input
                  type="number"
                  enterKeyHint="done"
                  className="fm-input fm-input-num"
                  min={MIN_PLANT_HEIGHT_M}
                  max={MAX_PLANT_HEIGHT_M}
                  step="0.05"
                  value={flowerHeightDraft}
                  onChange={(e) => {
                    setFlowerHeightDraft(e.target.value);
                    const val = Number.parseFloat(e.target.value);
                    if (
                      Number.isFinite(val) &&
                      val >= MIN_PLANT_HEIGHT_M &&
                      val <= MAX_PLANT_HEIGHT_M
                    ) {
                      onUpdateFlower(selectedFlower, {
                        height_m: clampPlantHeight(val),
                      });
                    }
                  }}
                  onKeyDown={blurOnEnter}
                />
              </div>
            </label>

            <label className="fm-field">
              <span>{t("plant.elevationLabel")}</span>
              <div className="fm-range-row">
                <input
                  type="range"
                  min="0"
                  max={floor.wall_height_m}
                  step="0.05"
                  value={selectedFlower.z ?? 0}
                  onChange={(e) => {
                    const val = Number.parseFloat(e.target.value);
                    if (Number.isFinite(val)) {
                      setFlowerZDraft(val.toFixed(2));
                      onUpdateFlower(selectedFlower, { z: val });
                    }
                  }}
                />
                <input
                  type="number"
                  enterKeyHint="done"
                  className="fm-input fm-input-num"
                  min="0"
                  max={floor.wall_height_m}
                  step="0.05"
                  value={flowerZDraft}
                  onChange={(e) => {
                    setFlowerZDraft(e.target.value);
                    const val = Number.parseFloat(e.target.value);
                    if (Number.isFinite(val) && val >= 0 && val <= floor.wall_height_m) {
                      onUpdateFlower(selectedFlower, { z: val });
                    }
                  }}
                  onKeyDown={blurOnEnter}
                />
              </div>
              <div className="fm-preset-row">
                {(
                  [
                    [0, "plant.elevationPresetFloor"],
                    [0.75, "plant.elevationPresetTable"],
                    [0.9, "plant.elevationPresetSill"],
                    [1.5, "plant.elevationPresetShelf"],
                  ] as const
                ).map(([presetM, labelKey]) => {
                  const isActive = Math.abs((selectedFlower.z ?? 0) - presetM) < 0.01;
                  return (
                    <button
                      key={presetM}
                      type="button"
                      className={`fm-preset-chip ${isActive ? "fm-preset-chip-active" : ""}`}
                      onClick={() => {
                        setFlowerZDraft(presetM.toFixed(2));
                        onUpdateFlower(selectedFlower, { z: presetM });
                      }}
                    >
                      {t(labelKey)}
                    </button>
                  );
                })}
              </div>
            </label>

            <div className="fm-inspector-appearance-section">
              <div className="fm-inspector-subheading">{t("plant.appearanceTitle")}</div>
              <PlantAppearancePicker
                t={t}
                variant="inspector"
                flowerId={selectedFlower.id}
                archetype={selectedFlower.plant_archetype}
                inferredArchetype={selectArchetype({
                  id: selectedFlower.id,
                  name: selectedFlower.name,
                  species: selectedFlower.species,
                  plant_archetype: undefined,
                })}
                potStyle={selectPotStyle(selectedFlower)}
                potColor={selectedFlower.pot_color}
                onChangeArchetype={(next) =>
                  onUpdateFlower(selectedFlower, { plant_archetype: next ?? null })
                }
                onChangePotStyle={(next) => onUpdateFlower(selectedFlower, { pot_style: next })}
                onChangePotColor={(next) =>
                  onUpdateFlower(selectedFlower, { pot_color: next ?? null })
                }
              />
            </div>

            <div className="fm-inspector-actions">
              {onOpenFlowerDetails && (
                <button
                  type="button"
                  className="fm-btn fm-btn-primary"
                  onClick={() => onOpenFlowerDetails(selectedFlower.id)}
                >
                  <Info size={14} aria-hidden="true" />
                  <span>{t("inspector.openPlantDetails")}</span>
                </button>
              )}
              <WaterNowButton
                resetKey={selectedFlower.id}
                label={t("summary.waterNow")}
                doneLabel={t("plant.wateredDone")}
                onWater={() => onWaterFlower(selectedFlower.id)}
              />
              <button
                type="button"
                className="fm-btn fm-btn-danger"
                onClick={() => onDeleteFlower(selectedFlower.id)}
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>{t("inspector.deleteFlower")}</span>
              </button>
            </div>
          </div>
        )}

        {selectedFurniture && onUpsertPlaceable && onDeletePlaceable && (
          <FurnitureInspectorSection
            key={selectedFurniture.id}
            t={t}
            item={selectedFurniture}
            onUpdate={onUpsertPlaceable}
            onDelete={onDeletePlaceable}
          />
        )}
      </div>
    </aside>
  );
}

interface ClimateSensorFieldsProps {
  t: Translator;
  temperatureEntityId: string | null;
  humidityEntityId: string | null;
  temperatureReading: ClimateReading | null;
  humidityReading: ClimateReading | null;
  temperatureSensors: ClimateSensorOption[];
  humiditySensors: ClimateSensorOption[];
  onChange: (kind: ClimateSensorKind, entityId: string | null) => void;
}

function formatClimateReadout(
  reading: ClimateReading | null,
  entityId: string | null,
  t: Translator,
): { text: string; unavailable: boolean } | null {
  if (!entityId) return null;
  if (!reading || !reading.available || reading.value === null) {
    return { text: t("inspector.sensorUnavailable"), unavailable: true };
  }
  const unitSuffix = reading.unit ? ` ${reading.unit}` : "";
  return {
    text: `${Number.isInteger(reading.value) ? reading.value : reading.value.toFixed(1)}${unitSuffix}`,
    unavailable: false,
  };
}

function ClimateSensorFields({
  t,
  temperatureEntityId,
  humidityEntityId,
  temperatureReading,
  humidityReading,
  temperatureSensors,
  humiditySensors,
  onChange,
}: ClimateSensorFieldsProps) {
  const tempReadout = formatClimateReadout(temperatureReading, temperatureEntityId, t);
  const humReadout = formatClimateReadout(humidityReading, humidityEntityId, t);

  const hasTempFallback =
    Boolean(temperatureEntityId) &&
    !temperatureSensors.some((s) => s.entity_id === temperatureEntityId);
  const hasHumFallback =
    Boolean(humidityEntityId) && !humiditySensors.some((s) => s.entity_id === humidityEntityId);

  return (
    <div className="fm-climate-fields">
      <div className="fm-inspector-subheading">{t("inspector.climateTitle")}</div>

      <label className="fm-field">
        <span className="fm-climate-label-row">
          <span className="fm-climate-label-name">
            <Thermometer size={12} aria-hidden="true" />
            <span>{t("inspector.temperatureSensor")}</span>
          </span>
          {tempReadout && (
            <strong
              className={`fm-climate-readout${tempReadout.unavailable ? " fm-climate-readout-unavailable" : ""}`}
            >
              {tempReadout.text}
            </strong>
          )}
        </span>
        <select
          className="fm-select fm-climate-select"
          value={temperatureEntityId ?? ""}
          onChange={(e) => onChange("temperature", e.target.value || null)}
        >
          <option value="">{t("inspector.sensorNone")}</option>
          {hasTempFallback && temperatureEntityId && (
            <option value={temperatureEntityId}>{temperatureEntityId}</option>
          )}
          {temperatureSensors.map((sensor) => (
            <option key={sensor.entity_id} value={sensor.entity_id}>
              {sensor.friendly_name}
              {sensor.state !== "unavailable" && sensor.state !== "unknown"
                ? ` (${sensor.state}${sensor.unit_of_measurement ? ` ${sensor.unit_of_measurement}` : ""})`
                : ""}
            </option>
          ))}
        </select>
      </label>

      <label className="fm-field">
        <span className="fm-climate-label-row">
          <span className="fm-climate-label-name">
            <Droplets size={12} aria-hidden="true" />
            <span>{t("inspector.humiditySensor")}</span>
          </span>
          {humReadout && (
            <strong
              className={`fm-climate-readout${humReadout.unavailable ? " fm-climate-readout-unavailable" : ""}`}
            >
              {humReadout.text}
            </strong>
          )}
        </span>
        <select
          className="fm-select fm-climate-select"
          value={humidityEntityId ?? ""}
          onChange={(e) => onChange("humidity", e.target.value || null)}
        >
          <option value="">{t("inspector.sensorNone")}</option>
          {hasHumFallback && humidityEntityId && (
            <option value={humidityEntityId}>{humidityEntityId}</option>
          )}
          {humiditySensors.map((sensor) => (
            <option key={sensor.entity_id} value={sensor.entity_id}>
              {sensor.friendly_name}
              {sensor.state !== "unavailable" && sensor.state !== "unknown"
                ? ` (${sensor.state}${sensor.unit_of_measurement ? ` ${sensor.unit_of_measurement}` : ""})`
                : ""}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

export const InspectorPanel = memo(InspectorPanelInner);
