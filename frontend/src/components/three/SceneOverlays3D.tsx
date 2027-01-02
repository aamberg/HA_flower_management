import { Bug, CheckCircle2, Droplets, MapPin, Thermometer } from "lucide-react";
import type { RefObject } from "react";
import type {
  ComputedFlowerStatus,
  Floor,
  Flower,
  PlaceableItem,
  Room,
  RoomClimateReadings,
  Zone,
  ZoneClimateReadings,
} from "../../api/types";
import type { RankedSpotPin } from "../../geometry/spotSampler";
import { isDueForWateringRun } from "../../geometry/wateringRun";
import type { Translator } from "../../i18n";
import type { HoverTooltipState, SceneController } from "./SceneController";
import {
  CURRENT_SPOT_PIN_ID,
  extractActiveLabelClimate,
  formatClimateChipValue,
  type SceneBadgeEntry,
} from "./sceneView3dHelpers";
import {
  type FlowerCurrentFit,
  formatSpotLocationLabel,
  formatSpotPinBadgeLabel,
  getSpotScoreTier,
  type SpotFinderTarget,
} from "./spotFinderHelpers";

function LabelClimateLine({ climate }: { climate?: RoomClimateReadings }) {
  const active = extractActiveLabelClimate(climate);
  if (!active) return null;
  const { temp, hum } = active;

  return (
    <span className="fm-3d-label-climate">
      {temp && (
        <span className="fm-3d-label-chip">
          <Thermometer size={10} aria-hidden="true" />
          <span>{formatClimateChipValue(temp)}</span>
        </span>
      )}
      {temp && hum && (
        <span className="fm-3d-label-sep" aria-hidden="true">
          ·
        </span>
      )}
      {hum && (
        <span className="fm-3d-label-chip">
          <Droplets size={10} aria-hidden="true" />
          <span>{formatClimateChipValue(hum)}</span>
        </span>
      )}
    </span>
  );
}

function registerNode(
  map: Map<string, HTMLElement>,
  id: string,
  el: HTMLElement | null,
  register: (nodeId: string, nodeEl: HTMLElement | null) => void,
) {
  if (el) {
    map.set(id, el);
  } else {
    map.delete(id);
  }
  register(id, el);
}

export interface SceneOverlays3DProps {
  t: Translator;
  floor: Floor;
  placeables: PlaceableItem[];
  rooms: Room[];
  zones: Zone[];
  roomClimate: Record<string, RoomClimateReadings>;
  zoneClimate: Record<string, ZoneClimateReadings>;
  badgeEntries: SceneBadgeEntry[];
  flowerStatuses: Record<string, ComputedFlowerStatus>;
  spotFinderMode: boolean;
  wateringMode: boolean;
  sessionWateredIds: Set<string>;
  rankedSpotPins: RankedSpotPin[];
  currentSpotFlower: Flower | null;
  currentSpotFit: FlowerCurrentFit | null;
  activeSpotPinId: string | null;
  onToggleSpotPin: (pinId: string) => void;
  onSelectSpotTarget: (target: SpotFinderTarget) => void;
  onWaterPlantImmediate: (flowerId: string) => Promise<void>;
  onOpenFlowerDetails: (flowerId: string) => void;
  pickerHighlightFlower?: Flower | null;
  hover: HoverTooltipState | null;
  controllerRef: RefObject<SceneController | null>;
  roomLabelNodesRef: RefObject<Map<string, HTMLElement>>;
  zoneLabelNodesRef: RefObject<Map<string, HTMLElement>>;
  badgeNodesRef: RefObject<Map<string, HTMLElement>>;
  spotPinNodesRef: RefObject<Map<string, HTMLElement>>;
}

export function SceneOverlays3D({
  t,
  floor,
  placeables,
  rooms,
  zones,
  roomClimate,
  zoneClimate,
  badgeEntries,
  flowerStatuses,
  spotFinderMode,
  wateringMode,
  sessionWateredIds,
  rankedSpotPins,
  currentSpotFlower,
  currentSpotFit,
  activeSpotPinId,
  onToggleSpotPin,
  onSelectSpotTarget,
  onWaterPlantImmediate,
  onOpenFlowerDetails,
  pickerHighlightFlower = null,
  hover,
  controllerRef,
  roomLabelNodesRef,
  zoneLabelNodesRef,
  badgeNodesRef,
  spotPinNodesRef,
}: SceneOverlays3DProps) {
  const showSpotPins = spotFinderMode && (rankedSpotPins.length > 0 || Boolean(currentSpotFlower));

  return (
    <>
      {/* Projected 2D HTML Room & Zone Labels (positions updated imperatively by SceneController) */}
      <div className="fm-scene3d-overlay-layer" aria-hidden="true">
        {rooms.map((room) => (
          <div
            key={room.id}
            ref={(el) =>
              registerNode(roomLabelNodesRef.current, room.id, el, (id, node) =>
                controllerRef.current?.registerRoomLabelElement(id, node),
              )
            }
            className="fm-3d-room-label"
            style={{ visibility: "hidden" }}
          >
            <span className="fm-3d-label-name">{room.name}</span>
            <LabelClimateLine climate={roomClimate[room.id]} />
          </div>
        ))}
        {zones.map((zone) => (
          <div
            key={zone.id}
            ref={(el) =>
              registerNode(zoneLabelNodesRef.current, zone.id, el, (id, node) =>
                controllerRef.current?.registerZoneLabelElement(id, node),
              )
            }
            className="fm-3d-zone-label"
            style={{ visibility: "hidden" }}
          >
            <span className="fm-3d-label-name">{zone.name}</span>
            <LabelClimateLine climate={zoneClimate[zone.id]} />
          </div>
        ))}
      </div>

      {/* Projected 2D HTML Clickable Badges (water-droplet & Overview quarantine) */}
      <div className="fm-scene3d-badges-layer">
        {badgeEntries.map(({ flower, showDroplet, showQuarantine }) => {
          const state = flowerStatuses[flower.id]?.state ?? "overdue";
          return (
            <div
              key={flower.id}
              ref={(el) =>
                registerNode(badgeNodesRef.current, flower.id, el, (id, node) =>
                  controllerRef.current?.registerBadgeElement(id, node),
                )
              }
              className="fm-3d-badge-group"
              style={{ visibility: "hidden" }}
            >
              {showDroplet && (
                <button
                  type="button"
                  className={`fm-3d-droplet-badge fm-3d-droplet-${state}`}
                  title={`${flower.name} — ${t(`status.${state}`)}`}
                  aria-label={`${flower.name}: ${t(`status.${state}`)}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (spotFinderMode) {
                      onSelectSpotTarget({ kind: "flower", flowerId: flower.id });
                    } else if (wateringMode && isDueForWateringRun(flowerStatuses[flower.id])) {
                      void onWaterPlantImmediate(flower.id);
                    } else {
                      onOpenFlowerDetails(flower.id);
                    }
                  }}
                >
                  <Droplets size={14} aria-hidden="true" />
                </button>
              )}
              {showQuarantine && (
                <button
                  type="button"
                  className="fm-3d-droplet-badge fm-3d-quarantine-badge"
                  title={`${flower.name} — ${t("scene3d.quarantineBadgeLabel")}`}
                  aria-label={`${flower.name}: ${t("scene3d.quarantineBadgeLabel")}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenFlowerDetails(flower.id);
                  }}
                >
                  <Bug size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Projected 2D HTML Ranked Spot Finder Callout Pins & Current Spot Marker */}
      {showSpotPins && (
        <div className="fm-scene3d-spot-pins-layer">
          {currentSpotFlower && (
            <div
              key={CURRENT_SPOT_PIN_ID}
              ref={(el) =>
                registerNode(spotPinNodesRef.current, CURRENT_SPOT_PIN_ID, el, (id, node) =>
                  controllerRef.current?.registerSpotPinElement(id, node),
                )
              }
              className={`fm-spot-pin is-current ${
                currentSpotFit ? `fm-spot-tier-${getSpotScoreTier(currentSpotFit.score)}` : ""
              }`}
              style={{ visibility: "hidden" }}
              data-testid="spot-current-pin"
            >
              <span className="fm-spot-pin-pill">
                <MapPin size={13} aria-hidden="true" />
                <span>
                  {currentSpotFit
                    ? t("scene3d.spotFinderCurrentFit", { score: currentSpotFit.score })
                    : t("scene3d.spotPinCurrent")}
                </span>
              </span>
              <span className="fm-spot-pin-stem" aria-hidden="true" />
              <span className="fm-spot-pin-dot" aria-hidden="true" />
            </div>
          )}
          {rankedSpotPins.map((pin) => {
            const pinId = pin.sample.id;
            const isActive = activeSpotPinId === pinId;
            const isBest = pin.rank === 1;
            const badgeLabel = formatSpotPinBadgeLabel(pin, t);
            return (
              <button
                key={pinId}
                ref={(el) =>
                  registerNode(spotPinNodesRef.current, pinId, el, (id, node) =>
                    controllerRef.current?.registerSpotPinElement(id, node),
                  )
                }
                type="button"
                className={`fm-spot-pin ${isBest ? "is-best" : ""} ${isActive ? "is-active" : ""}`}
                style={{ visibility: "hidden" }}
                aria-pressed={isActive}
                aria-label={`${badgeLabel} — ${formatSpotLocationLabel(pin, floor, placeables, t)}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleSpotPin(pinId);
                }}
              >
                <span className="fm-spot-pin-pill">
                  {isBest && <CheckCircle2 size={13} aria-hidden="true" />}
                  <span>{badgeLabel}</span>
                </span>
                <span className="fm-spot-pin-stem" aria-hidden="true" />
                <span className="fm-spot-pin-dot" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}

      {/* Floating callout pin for the hovered/focused row in the 3D proximity plant picker */}
      {pickerHighlightFlower && (
        <div className="fm-scene3d-picker-pin-layer" aria-hidden="true">
          <div
            ref={(el) => controllerRef.current?.registerPickerHighlightPinElement(el)}
            className="fm-spot-pin is-picker-highlight"
            style={{ visibility: "hidden" }}
            data-testid="picker-highlight-pin"
          >
            <span className="fm-spot-pin-pill">
              <MapPin size={13} aria-hidden="true" />
              <span>{pickerHighlightFlower.name}</span>
            </span>
            <span className="fm-spot-pin-stem" aria-hidden="true" />
            <span className="fm-spot-pin-dot" aria-hidden="true" />
          </div>
        </div>
      )}

      {/* Desktop Hover Tooltip */}
      {hover && (
        <div
          className="fm-3d-tooltip"
          style={{
            transform: `translate3d(${hover.x + 14}px, ${hover.y + 14}px, 0)`,
          }}
          role="status"
        >
          <span>{hover.label}</span>
          {hover.statusState && (
            <span className={`fm-pill fm-pill-${hover.statusState}`}>
              {t(`status.${hover.statusState}`)}
            </span>
          )}
          {hover.isQuarantined && (
            <span className="fm-pill fm-3d-tooltip-quarantine">{t("care.pillQuarantine")}</span>
          )}
          {wateringMode &&
            !sessionWateredIds.has(hover.id) &&
            isDueForWateringRun(flowerStatuses[hover.id]) && (
              <span className="fm-3d-tooltip-hint">{t("scene3d.wateringTapToWater")}</span>
            )}
          {spotFinderMode && (
            <span className="fm-3d-tooltip-hint">{t("scene3d.spotFinderTapToSelect")}</span>
          )}
        </div>
      )}
    </>
  );
}
