import { ArrowUpRight, Check, ChevronDown, Search, Sparkles, Sprout, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  Floor,
  Flower,
  HomeLocation,
  Language,
  OpeningStateReading,
  PlaceableItem,
  RoomClimateReadings,
  ZoneClimateReadings,
} from "../../api/types";
import type { PlantEnvironmentNeeds } from "../../geometry/plantNeeds";
import type { FloorSpotMap } from "../../geometry/spotSampler";
import type { Translator } from "../../i18n";
import {
  type BestMatchSummary,
  type FilteredSpotFinderOptions,
  type ResolvedSpotFinderTarget,
  type SpotFinderTarget,
  computeAllFlowerFitScores,
  computeFlowerCurrentFit,
  filterSpotFinderOptions,
  formatBestMatchSummary,
  getPresetLocalizedName,
  getSpotScoreTier,
} from "./spotFinderHelpers";
import type { OffFloorScanStatus, SpotGridState } from "./useSpotFinderGrid";

export interface SpotFinderCardProps {
  t: Translator;
  language: Language;
  floor: Floor;
  allFloors: Floor[];
  allFlowers: Flower[];
  placeables: PlaceableItem[];
  allPlaceables?: PlaceableItem[];
  openingStates?: Record<string, OpeningStateReading>;
  location?: HomeLocation;
  roomClimate: Record<string, RoomClimateReadings>;
  zoneClimate: Record<string, ZoneClimateReadings>;
  resolvedTarget: ResolvedSpotFinderTarget | null;
  gridState: SpotGridState;
  spotMap: FloorSpotMap | null;
  bestMatchOverride?: BestMatchSummary | null;
  offFloorScanStatus?: OffFloorScanStatus;
  onSwitchFloor?: (floorId: string) => void;
  getPhotoUrl?: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  onSelectTarget: (target: SpotFinderTarget) => void;
  onOpenFlowerDetails?: (flowerId: string) => void;
  onClose: () => void;
}

function SpotFinderNeedsRow({
  t,
  needs,
  hasTarget,
}: {
  t: Translator;
  needs: PlantEnvironmentNeeds | null;
  hasTarget: boolean;
}) {
  if (!needs) {
    return hasTarget ? (
      <p className="fm-spot-needs-missing">{t("scene3d.spotFinderNeedsUnknown")}</p>
    ) : null;
  }

  return (
    <div className="fm-spot-needs-row">
      <span className="fm-spot-need-pill">{t(`plant.lightLevel.${needs.light_level}`)}</span>
      {needs.humidity_min_pct !== undefined && (
        <span className="fm-spot-need-pill">
          {t("scene3d.spotFinderNeedHumidity", { min: Math.round(needs.humidity_min_pct) })}
        </span>
      )}
      {needs.temp_min_c !== undefined && needs.temp_max_c !== undefined && (
        <span className="fm-spot-need-pill">
          {t("scene3d.spotFinderNeedTemp", {
            min: Math.round(needs.temp_min_c),
            max: Math.round(needs.temp_max_c),
          })}
        </span>
      )}
    </div>
  );
}

function SpotFinderSummary({
  t,
  gridState,
  bestMatch,
  offFloorScanStatus = "idle",
  onSwitchFloor,
}: {
  t: Translator;
  gridState: SpotGridState;
  bestMatch: BestMatchSummary | null;
  offFloorScanStatus?: OffFloorScanStatus;
  onSwitchFloor?: (floorId: string) => void;
}) {
  if (gridState.status === "unconfigured") {
    return (
      <div className="fm-spot-summary">
        <span className="fm-spot-summary-warn">{t("scene3d.spotFinderUnconfigured")}</span>
      </div>
    );
  }

  if (gridState.status === "computing") {
    const pct = gridState.total > 0 ? Math.round((gridState.completed / gridState.total) * 100) : 0;
    return (
      <div className="fm-spot-summary">
        <div className="fm-spot-progress">
          <span className="fm-spot-summary-muted">{t("scene3d.spotFinderComputing", { pct })}</span>
          <div className="fm-spot-progress-track" aria-hidden="true">
            <div className="fm-spot-progress-fill" style={{ width: `${Math.max(8, pct)}%` }} />
          </div>
        </div>
      </div>
    );
  }

  const scanningNote =
    offFloorScanStatus === "scanning" ? (
      <span className="fm-spot-scanning-note" data-testid="spot-finder-scanning-floors">
        {t("scene3d.spotFinderCheckingFloors")}
      </span>
    ) : null;

  if (bestMatch) {
    const content = (
      <>
        <span className="fm-spot-best-text">
          <strong>{t("scene3d.spotFinderBestMatchPrefix")}</strong> {bestMatch.location}
          {bestMatch.metrics ? ` (${bestMatch.metrics})` : ""}
        </span>
        <span className="fm-spot-best-trailing">
          <span className="fm-spot-best-score">{bestMatch.score}%</span>
          {bestMatch.isOtherFloor && onSwitchFloor && (
            <ArrowUpRight size={14} className="fm-spot-best-arrow" aria-hidden="true" />
          )}
        </span>
      </>
    );

    if (bestMatch.isOtherFloor && onSwitchFloor) {
      const switchLabel = t("scene3d.spotFinderSwitchFloorAria", { floor: bestMatch.floorName });
      return (
        <div className="fm-spot-summary">
          <button
            type="button"
            className="fm-spot-best-row fm-spot-best-btn"
            data-testid="spot-finder-best-match-btn"
            aria-label={switchLabel}
            title={switchLabel}
            onClick={() => onSwitchFloor(bestMatch.floorId)}
          >
            {content}
          </button>
          {scanningNote}
        </div>
      );
    }

    return (
      <div className="fm-spot-summary">
        <div className="fm-spot-best-row">{content}</div>
        {scanningNote}
      </div>
    );
  }

  if (gridState.status === "empty") {
    return (
      <div className="fm-spot-summary">
        <span className="fm-spot-summary-muted">{t("scene3d.spotFinderNoFloor")}</span>
        {scanningNote}
      </div>
    );
  }

  return (
    <div className="fm-spot-summary">
      <span className="fm-spot-summary-muted">{t("scene3d.spotFinderNoScoredSpots")}</span>
      {scanningNote}
    </div>
  );
}

function SpotFinderDropdown({
  t,
  language,
  searchQuery,
  filtered,
  selectedTarget,
  searchInputRef,
  onSearchChange,
  onSelect,
}: {
  t: Translator;
  language: Language;
  searchQuery: string;
  filtered: FilteredSpotFinderOptions;
  selectedTarget: SpotFinderTarget | null;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSearchChange: (q: string) => void;
  onSelect: (target: SpotFinderTarget) => void;
}) {
  return (
    <div className="fm-spot-dropdown" role="listbox" aria-label={t("scene3d.spotFinderPickAria")}>
      <div className="fm-spot-search-wrap">
        <Search size={14} className="fm-spot-search-icon" aria-hidden="true" />
        <input
          ref={searchInputRef}
          type="text"
          className="fm-spot-search-input"
          value={searchQuery}
          placeholder={t("scene3d.spotFinderSearchPlaceholder")}
          aria-label={t("scene3d.spotFinderSearchPlaceholder")}
          onChange={(e) => onSearchChange(e.target.value)}
        />
        {searchQuery && (
          <button
            type="button"
            className="fm-spot-search-clear"
            aria-label={t("scene3d.spotFinderClearSearch")}
            onClick={() => onSearchChange("")}
          >
            <X size={12} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="fm-spot-dropdown-list">
        {filtered.plants.length > 0 && (
          <div className="fm-spot-group">
            <div className="fm-spot-group-label">{t("scene3d.spotFinderGroupPlants")}</div>
            {filtered.plants.map((opt) => {
              const isSelected =
                selectedTarget?.kind === "flower" && selectedTarget.flowerId === opt.flower.id;
              const meta = [
                opt.locationLabel,
                !opt.isCurrentFloor && opt.floorName ? opt.floorName : null,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <button
                  key={opt.flower.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`fm-spot-option ${isSelected ? "is-selected" : ""}`}
                  onClick={() => onSelect({ kind: "flower", flowerId: opt.flower.id })}
                >
                  <span className="fm-spot-option-main">
                    <span className="fm-spot-option-name">{opt.flower.name}</span>
                    {meta && <span className="fm-spot-option-meta">{meta}</span>}
                  </span>
                  {opt.score !== null && (
                    <span
                      className={`fm-spot-option-score fm-spot-tier-${getSpotScoreTier(opt.score)}`}
                      aria-label={`${opt.score}%`}
                    >
                      {opt.score}
                    </span>
                  )}
                  <span className="fm-spot-option-check-slot" aria-hidden="true">
                    {isSelected && <Check size={14} className="fm-spot-option-check" />}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {filtered.presets.length > 0 && (
          <div className="fm-spot-group">
            <div className="fm-spot-group-label">{t("scene3d.spotFinderGroupSpecies")}</div>
            {filtered.presets.map((preset) => {
              const isSelected =
                selectedTarget?.kind === "species" && selectedTarget.presetId === preset.id;
              const localized = getPresetLocalizedName(preset, language);
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`fm-spot-option ${isSelected ? "is-selected" : ""}`}
                  onClick={() => onSelect({ kind: "species", presetId: preset.id })}
                >
                  <span className="fm-spot-option-main">
                    <span className="fm-spot-option-name">{localized}</span>
                    {preset.botanical_name !== localized && (
                      <span className="fm-spot-option-meta">{preset.botanical_name}</span>
                    )}
                  </span>
                  {isSelected && (
                    <Check size={14} className="fm-spot-option-check" aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {filtered.plants.length === 0 && filtered.presets.length === 0 && (
          <div className="fm-spot-dropdown-empty">{t("scene3d.spotFinderNoMatches")}</div>
        )}
      </div>
    </div>
  );
}

export function SpotFinderCard({
  t,
  language,
  floor,
  allFloors,
  allFlowers,
  placeables,
  allPlaceables,
  openingStates,
  location,
  roomClimate,
  zoneClimate,
  resolvedTarget,
  gridState,
  spotMap,
  bestMatchOverride,
  offFloorScanStatus = "idle",
  onSwitchFloor,
  getPhotoUrl,
  onSelectTarget,
  onOpenFlowerDetails,
  onClose,
}: SpotFinderCardProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const selectedFlower = resolvedTarget?.flower ?? null;
  const latestPhotoId =
    selectedFlower && selectedFlower.photos.length > 0
      ? selectedFlower.photos[selectedFlower.photos.length - 1]!.id
      : null;

  useEffect(() => {
    if (!selectedFlower || !latestPhotoId || !getPhotoUrl) {
      setThumbUrl(null);
      return;
    }
    let cancelled = false;
    let createdBlobUrl: string | null = null;
    void getPhotoUrl(latestPhotoId, "thumb")
      .then((url) => {
        if (cancelled) {
          if (url.startsWith("blob:")) URL.revokeObjectURL(url);
          return;
        }
        if (url.startsWith("blob:")) createdBlobUrl = url;
        setThumbUrl(url);
      })
      .catch(() => {
        if (!cancelled) setThumbUrl(null);
      });

    return () => {
      cancelled = true;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [selectedFlower, latestPhotoId, getPhotoUrl]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const path = typeof e.composedPath === "function" ? e.composedPath() : [];
      if (
        pickerRef.current &&
        !path.includes(pickerRef.current) &&
        !pickerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [dropdownOpen]);

  useEffect(() => {
    if (dropdownOpen) {
      searchInputRef.current?.focus();
    } else {
      setSearchQuery("");
    }
  }, [dropdownOpen]);

  const flowerScores = useMemo(
    () =>
      computeAllFlowerFitScores(allFlowers, spotMap, roomClimate, zoneClimate, {
        allFloors,
        allPlaceables: allPlaceables ?? placeables,
        location,
        openingStates,
      }),
    [
      allFlowers,
      spotMap,
      roomClimate,
      zoneClimate,
      allFloors,
      allPlaceables,
      placeables,
      location,
      openingStates,
    ],
  );

  const filtered = useMemo(
    () =>
      filterSpotFinderOptions(searchQuery, allFlowers, allFloors, floor.id, language, flowerScores),
    [searchQuery, allFlowers, allFloors, floor.id, language, flowerScores],
  );

  const bestMatch = useMemo<BestMatchSummary | null>(() => {
    if (bestMatchOverride !== undefined) return bestMatchOverride;
    if (gridState.status !== "ready") return null;
    const summary = formatBestMatchSummary(spotMap, floor, placeables, roomClimate, zoneClimate, t);
    return summary
      ? { ...summary, floorId: floor.id, floorName: floor.name, isOtherFloor: false }
      : null;
  }, [
    bestMatchOverride,
    gridState.status,
    spotMap,
    floor,
    placeables,
    roomClimate,
    zoneClimate,
    t,
  ]);

  const currentFit = useMemo(
    () =>
      computeFlowerCurrentFit(
        selectedFlower,
        resolvedTarget?.needs ?? null,
        spotMap,
        roomClimate,
        zoneClimate,
      ),
    [selectedFlower, resolvedTarget?.needs, spotMap, roomClimate, zoneClimate],
  );

  return (
    <section
      className="fm-spot-card"
      aria-label={t("scene3d.spotFinderCardAria")}
      data-testid="spot-finder-card"
    >
      <div className="fm-spot-card-header">
        <span className="fm-spot-card-title">
          <Sparkles size={16} className="fm-spot-card-title-icon" aria-hidden="true" />
          <span>{t("scene3d.lensSpotFinder")}</span>
        </span>
        <button
          type="button"
          className="fm-spot-card-close"
          onClick={onClose}
          aria-label={t("scene3d.spotFinderClose")}
          title={t("scene3d.spotFinderClose")}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="fm-spot-picker" ref={pickerRef}>
        <button
          type="button"
          className="fm-spot-picker-trigger"
          aria-expanded={dropdownOpen}
          aria-haspopup="listbox"
          onClick={() => setDropdownOpen((prev) => !prev)}
        >
          <span className="fm-spot-picker-avatar" aria-hidden="true">
            {thumbUrl ? (
              <img src={thumbUrl} alt="" className="fm-spot-picker-thumb" />
            ) : (
              <Sprout size={16} />
            )}
          </span>
          <span className="fm-spot-picker-label-wrap">
            <span className="fm-spot-picker-label">
              {resolvedTarget?.label ?? t("scene3d.spotFinderPickPlaceholder")}
            </span>
            {resolvedTarget?.subtitle && (
              <span className="fm-spot-picker-subtitle">{resolvedTarget.subtitle}</span>
            )}
          </span>
          <ChevronDown
            size={15}
            className={`fm-spot-picker-chevron ${dropdownOpen ? "is-open" : ""}`}
            aria-hidden="true"
          />
        </button>

        {dropdownOpen && (
          <SpotFinderDropdown
            t={t}
            language={language}
            searchQuery={searchQuery}
            filtered={filtered}
            selectedTarget={resolvedTarget?.target ?? null}
            searchInputRef={searchInputRef}
            onSearchChange={setSearchQuery}
            onSelect={(target) => {
              onSelectTarget(target);
              setDropdownOpen(false);
            }}
          />
        )}

        <SpotFinderNeedsRow
          t={t}
          needs={resolvedTarget?.needs ?? null}
          hasTarget={resolvedTarget !== null}
        />

        {selectedFlower && (currentFit || onOpenFlowerDetails) && (
          <div className="fm-spot-flower-footer">
            {currentFit && (
              <span
                className={`fm-spot-current-fit fm-spot-tier-${getSpotScoreTier(currentFit.score)}`}
                data-testid="spot-finder-current-fit"
              >
                {t("scene3d.spotFinderCurrentFit", { score: currentFit.score })}
              </span>
            )}
            {onOpenFlowerDetails && (
              <button
                type="button"
                className="fm-spot-details-btn"
                onClick={() => onOpenFlowerDetails(selectedFlower.id)}
              >
                <span>{t("scene3d.spotFinderOpenDetails")}</span>
                <ArrowUpRight size={13} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      <SpotFinderSummary
        t={t}
        gridState={gridState}
        bestMatch={bestMatch}
        offFloorScanStatus={offFloorScanStatus}
        onSwitchFloor={onSwitchFloor}
      />
    </section>
  );
}
