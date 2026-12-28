import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type {
  Floor,
  Flower,
  HomeLocation,
  OpeningStateReading,
  PlaceableItem,
  RoomClimateReadings,
  ZoneClimateReadings,
} from "../../api/types";
import type { Translator } from "../../i18n";
import {
  CARE_PLACEMENT_HEALTH_COLLAPSED_LIMIT,
  buildCarePlacementHealthSummary,
  formatPlacementIssueSummary,
} from "../plant/placementHealthHelpers";

export interface PlacementHealthCardProps {
  t: Translator;
  floors: Floor[];
  selectedFloorId: string | null;
  flowers: Flower[];
  placeables: PlaceableItem[];
  roomClimate: Record<string, RoomClimateReadings>;
  zoneClimate: Record<string, ZoneClimateReadings>;
  openingStates: Record<string, OpeningStateReading>;
  location?: HomeLocation;
  onOpenFlowerDetails: (flowerId: string) => void;
  onFindBetterSpot: (flowerId: string) => void;
}

export function PlacementHealthCard({
  t,
  floors,
  selectedFloorId,
  flowers,
  placeables,
  roomClimate,
  zoneClimate,
  openingStates,
  location,
  onOpenFlowerDetails,
  onFindBetterSpot,
}: PlacementHealthCardProps) {
  const [expanded, setExpanded] = useState(false);

  // Reset expansion state when changing floor filter
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset collapse toggle on floor scope change
  useEffect(() => {
    setExpanded(false);
  }, [selectedFloorId]);

  const summary = useMemo(
    () =>
      buildCarePlacementHealthSummary({
        flowers,
        floors,
        selectedFloorId,
        placeables,
        roomClimate,
        zoneClimate,
        location,
        openingStates,
        unassignedLabel: t("care.unassignedGroup"),
      }),
    [
      flowers,
      floors,
      selectedFloorId,
      placeables,
      roomClimate,
      zoneClimate,
      location,
      openingStates,
      t,
    ],
  );

  const hasIssues = summary.issues.length > 0;
  const visibleIssues = expanded
    ? summary.issues
    : summary.issues.slice(0, CARE_PLACEMENT_HEALTH_COLLAPSED_LIMIT);
  const canToggleExpand = summary.issues.length > CARE_PLACEMENT_HEALTH_COLLAPSED_LIMIT;

  return (
    <section
      className="fm-care-health-card"
      aria-label={t("care.placementHealthTitle")}
      data-testid="care-placement-health-card"
    >
      <header className="fm-care-health-header">
        {hasIssues ? (
          <AlertTriangle size={16} className="fm-care-health-icon is-warn" aria-hidden="true" />
        ) : summary.evaluatedCount > 0 ? (
          <CheckCircle2 size={16} className="fm-care-health-icon is-ok" aria-hidden="true" />
        ) : (
          <Sparkles size={16} className="fm-care-health-icon is-muted" aria-hidden="true" />
        )}
        <h2>{t("care.placementHealthTitle")}</h2>
        {hasIssues && (
          <span className="fm-care-health-count" aria-label={String(summary.issues.length)}>
            {summary.issues.length}
          </span>
        )}
      </header>

      {hasIssues ? (
        <>
          <ul className="fm-care-health-list">
            {visibleIssues.map(({ flower, health, locationLabel, floorName }) => {
              const isCritical = health.suitability.warnings.some((w) => w.severity === "critical");
              const reasonText = formatPlacementIssueSummary(health.suitability, t);
              return (
                <li
                  key={flower.id}
                  className={`fm-care-health-item ${isCritical ? "is-critical" : ""}`}
                >
                  <div className="fm-care-health-item-head">
                    <button
                      type="button"
                      className="fm-care-health-item-title"
                      onClick={() => onOpenFlowerDetails(flower.id)}
                    >
                      <span className="fm-care-health-plant-name">{flower.name}</span>
                      <span className="fm-care-health-plant-loc"> · {locationLabel}</span>
                    </button>
                    {floorName && <span className="fm-care-health-floor">{floorName}</span>}
                  </div>
                  <p className="fm-care-health-reason">{reasonText}</p>
                  <button
                    type="button"
                    className="fm-btn fm-btn-secondary fm-care-health-cta"
                    onClick={() => onFindBetterSpot(flower.id)}
                  >
                    <span>{t("care.findBetterSpot")}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>

          {canToggleExpand && (
            <button
              type="button"
              className="fm-care-health-toggle"
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
            >
              {expanded ? (
                <>
                  <span>{t("care.placementHealthShowFewer")}</span>
                  <ChevronUp size={14} aria-hidden="true" />
                </>
              ) : (
                <>
                  <span>{t("care.placementHealthShowAll", { count: summary.issues.length })}</span>
                  <ChevronDown size={14} aria-hidden="true" />
                </>
              )}
            </button>
          )}
        </>
      ) : (
        <p className="fm-care-health-empty">
          {summary.evaluatedCount > 0
            ? t("care.placementHealthAllHealthy")
            : t("care.placementHealthUnconfigured")}
        </p>
      )}
    </section>
  );
}
