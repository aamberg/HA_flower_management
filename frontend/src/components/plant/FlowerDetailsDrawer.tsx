import {
  Camera,
  Check,
  ChevronDown,
  Clock,
  CloudSun,
  Droplets,
  Link2,
  Loader2,
  Maximize2,
  Nfc,
  Pencil,
  RotateCcw,
  Sparkles,
  Sprout,
  Sun,
  Thermometer,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AiPlantResult,
  AskAiInput,
  ComputedFlowerStatus,
  Floor,
  Flower,
  HomeLocation,
  Language,
  LastScannedTag,
  MoistureSensorOption,
  OpeningStateReading,
  PlaceableItem,
  RoomClimateReadings,
  UpdatePhotoInput,
  UpsertFlowerInput,
} from "../../api/types";
import {
  estimatePlantSeasonalSunlight,
  formatSunlightHours,
} from "../../geometry/sunlightEstimate";
import type { Translator } from "../../i18n";
import {
  clampPlantHeight,
  getEffectivePlantHeightM,
  MAX_PLANT_HEIGHT_M,
  MIN_PLANT_HEIGHT_M,
} from "../three/ProceduralPlantBuilder";
import {
  computeSunlightBarPercents,
  formatClimateReading,
  formatDrawerStatusPill,
  resolveFlowerLocationSubtitle,
} from "./flowerDetailsHelpers";
import { PhotoLightbox } from "./PhotoLightbox";
import { PhotoTimeline } from "./PhotoTimeline";
import {
  buildPlantDeepLink,
  findConflictingNfcTagFlower,
} from "./plantDeepLink";

export type DrawerTab = "overview" | "photos" | "setup";

export interface FlowerDetailsDrawerProps {
  t: Translator;
  language: Language;
  flower: Flower;
  floor?: Floor | null;
  placeables?: PlaceableItem[];
  openingStates?: Record<string, OpeningStateReading>;
  location?: HomeLocation;
  roomName: string;
  climate?: RoomClimateReadings | null;
  status: ComputedFlowerStatus | undefined;
  aiAvailable: boolean;
  moistureSensors: MoistureSensorOption[];
  initialTab?: DrawerTab;
  allFlowers?: Flower[];
  lastScannedTag?: LastScannedTag | null;
  onSimulateTagScan?: (tagId: string) => void;
  onClose: () => void;
  onUpsertFlower: (input: UpsertFlowerInput) => Promise<Flower | null>;
  onWaterFlower: (flowerId: string, note?: string) => Promise<void>;
  onUnwaterFlower: (flowerId: string, eventId: string) => Promise<void>;
  onSnoozeFlower: (flowerId: string, days: number) => Promise<void>;
  onUnsnoozeFlower: (flowerId: string) => Promise<void>;
  onUploadPhoto: (flowerId: string, file: File) => Promise<void>;
  onUpdatePhoto: (input: UpdatePhotoInput) => Promise<void>;
  onDeletePhoto: (photoId: string) => Promise<void>;
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  onAskAi: (input: AskAiInput) => Promise<AiPlantResult | null>;
}

const MIN_DIAMETER_M = 0.05;
const MAX_DIAMETER_M = 3.0;

function formatDateTime(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(language === "de" ? "de-DE" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function FlowerDetailsDrawer({
  t,
  language,
  flower,
  floor,
  placeables = [],
  openingStates,
  location,
  roomName,
  climate,
  status,
  aiAvailable,
  moistureSensors,
  initialTab = "overview",
  allFlowers = [],
  lastScannedTag = null,
  onSimulateTagScan,
  onClose,
  onUpsertFlower,
  onWaterFlower,
  onUnwaterFlower,
  onSnoozeFlower,
  onUnsnoozeFlower,
  onUploadPhoto,
  onUpdatePhoto,
  onDeletePhoto,
  getPhotoUrl,
  onAskAi,
}: FlowerDetailsDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>(initialTab);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(flower.name);
  const [speciesDraft, setSpeciesDraft] = useState(flower.species ?? "");

  const [intervalDraft, setIntervalDraft] = useState(
    flower.watering_interval_days !== null
      ? String(flower.watering_interval_days)
      : "",
  );
  const [dueSoonDraft, setDueSoonDraft] = useState(
    String(flower.due_soon_hours),
  );
  const [moistureEntityDraft, setMoistureEntityDraft] = useState(
    flower.moisture_entity_id ?? "",
  );
  const [moistureThresholdDraft, setMoistureThresholdDraft] = useState(
    flower.moisture_low_threshold !== null
      ? String(flower.moisture_low_threshold)
      : "",
  );
  const [diameterDraft, setDiameterDraft] = useState(
    flower.diameter_m.toFixed(2),
  );
  const [heightDraft, setHeightDraft] = useState(
    getEffectivePlantHeightM(flower).toFixed(2),
  );
  const [zDraft, setZDraft] = useState((flower.z ?? 0).toFixed(2));
  const [nfcTagDraft, setNfcTagDraft] = useState(flower.nfc_tag_id ?? "");
  const [scanningNfc, setScanningNfc] = useState(false);
  const scanBaselineRef = useRef<string | null>(null);
  const [nfcSaveError, setNfcSaveError] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const [waterNote, setWaterNote] = useState("");

  const [watering, setWatering] = useState(false);
  const [snoozing, setSnoozing] = useState(false);
  const [snoozeMenuOpen, setSnoozeMenuOpen] = useState(false);
  const snoozeMenuRef = useRef<HTMLDivElement | null>(null);
  const [savingSetup, setSavingSetup] = useState(false);
  const [askingAi, setAskingAi] = useState(false);
  const [calculatingSun, setCalculatingSun] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [lastAiResult, setLastAiResult] = useState<AiPlantResult | null>(null);

  // Hero photo + lightbox state
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingHero, setUploadingHero] = useState(false);
  const [heroUrl, setHeroUrl] = useState("");
  const [heroLightboxOpen, setHeroLightboxOpen] = useState(false);
  const [heroLightboxId, setHeroLightboxId] = useState<string | null>(null);
  const [heroLightboxUrl, setHeroLightboxUrl] = useState("");
  const [heroThumbUrls, setHeroThumbUrls] = useState<Record<string, string>>(
    {},
  );

  const latestPhoto =
    flower.photos.length > 0
      ? flower.photos[flower.photos.length - 1]
      : undefined;
  const photosNewestFirst = useMemo(
    () => [...flower.photos].reverse(),
    [flower.photos],
  );

  useEffect(() => {
    setNameDraft(flower.name);
    setSpeciesDraft(flower.species ?? "");
    setIntervalDraft(
      flower.watering_interval_days !== null
        ? String(flower.watering_interval_days)
        : "",
    );
    setDueSoonDraft(String(flower.due_soon_hours));
    setMoistureEntityDraft(flower.moisture_entity_id ?? "");
    setMoistureThresholdDraft(
      flower.moisture_low_threshold !== null
        ? String(flower.moisture_low_threshold)
        : "",
    );
    setDiameterDraft(flower.diameter_m.toFixed(2));
    setHeightDraft(getEffectivePlantHeightM(flower).toFixed(2));
    setZDraft((flower.z ?? 0).toFixed(2));
    setNfcTagDraft(flower.nfc_tag_id ?? "");
    setNfcSaveError(null);
  }, [
    flower.id,
    flower.name,
    flower.species,
    flower.watering_interval_days,
    flower.due_soon_hours,
    flower.moisture_entity_id,
    flower.moisture_low_threshold,
    flower.diameter_m,
    flower.height_m,
    flower.z,
    flower.nfc_tag_id,
  ]);

  // Reset tab, AI transient state, inline rename, and hero lightbox when switching plants
  useEffect(() => {
    setActiveTab(initialTab);
    setLastAiResult(null);
    setAiError(null);
    setEditingName(false);
    setSnoozeMenuOpen(false);
    setScanningNfc(false);
    setNfcSaveError(null);
    setLinkCopied(false);
    setHeroLightboxOpen(false);
    setHeroLightboxId(null);
    setHeroThumbUrls({});
  }, [flower.id, initialTab]);

  // Capture incoming NFC tag scan when actively listening
  useEffect(() => {
    if (!scanningNfc || !lastScannedTag?.tag_id) return;
    if (lastScannedTag.scanned_at !== scanBaselineRef.current) {
      setNfcTagDraft(lastScannedTag.tag_id);
      setNfcSaveError(null);
      setScanningNfc(false);
    }
  }, [scanningNfc, lastScannedTag]);

  const conflictingNfcFlower = useMemo(
    () => findConflictingNfcTagFlower(allFlowers, flower.id, nfcTagDraft),
    [allFlowers, flower.id, nfcTagDraft],
  );

  // Close Still Moist popover on outside click or Escape
  useEffect(() => {
    if (!snoozeMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (
        snoozeMenuRef.current &&
        target &&
        !snoozeMenuRef.current.contains(target)
      ) {
        setSnoozeMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSnoozeMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [snoozeMenuOpen]);

  const handleSnoozeOption = async (days: number) => {
    setSnoozeMenuOpen(false);
    if (snoozing) return;
    setSnoozing(true);
    try {
      await onSnoozeFlower(flower.id, days);
    } finally {
      setSnoozing(false);
    }
  };

  const handleClearSnooze = async () => {
    setSnoozeMenuOpen(false);
    if (snoozing) return;
    setSnoozing(true);
    try {
      await onUnsnoozeFlower(flower.id);
    } finally {
      setSnoozing(false);
    }
  };

  // Load latest photo for Sticky Hero Header
  useEffect(() => {
    let cancelled = false;
    if (!latestPhoto) {
      setHeroUrl("");
      setHeroLightboxOpen(false);
      return;
    }
    void getPhotoUrl(latestPhoto.id, "full").then((url) => {
      if (!cancelled) {
        setHeroUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [latestPhoto?.id, getPhotoUrl]);

  // Load active full image & thumbnails when hero lightbox is open
  useEffect(() => {
    if (!heroLightboxOpen) return;
    let cancelled = false;
    const targetId = heroLightboxId ?? latestPhoto?.id ?? null;
    if (targetId) {
      void getPhotoUrl(targetId, "full").then((url) => {
        if (!cancelled) setHeroLightboxUrl(url);
      });
    }
    for (const photo of flower.photos) {
      if (heroThumbUrls[photo.id]) continue;
      void getPhotoUrl(photo.id, "thumb").then((url) => {
        if (!cancelled && url) {
          setHeroThumbUrls((prev) => ({ ...prev, [photo.id]: url }));
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [
    heroLightboxOpen,
    heroLightboxId,
    latestPhoto?.id,
    flower.photos,
    getPhotoUrl,
    heroThumbUrls,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !heroLightboxOpen) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, heroLightboxOpen]);

  const buildUpsertPayload = (
    overrides: Partial<UpsertFlowerInput>,
  ): UpsertFlowerInput => ({
    flower_id: flower.id,
    floor_id: flower.floor_id,
    name: flower.name,
    species: flower.species ?? null,
    x: flower.x,
    y: flower.y,
    z: flower.z,
    diameter_m: flower.diameter_m,
    height_m: flower.height_m ?? null,
    watering_interval_days: flower.watering_interval_days,
    due_soon_hours: flower.due_soon_hours,
    moisture_entity_id: flower.moisture_entity_id,
    moisture_low_threshold: flower.moisture_low_threshold,
    care_info: flower.care_info,
    ...overrides,
  });

  const handleSaveName = async () => {
    const trimmed = nameDraft.trim();
    if (!trimmed) return;
    await onUpsertFlower(
      buildUpsertPayload({
        name: trimmed,
        species: speciesDraft.trim() || null,
      }),
    );
    setEditingName(false);
  };

  const handleSaveSetup = async () => {
    if (conflictingNfcFlower) {
      setNfcSaveError(
        t("plant.nfcDuplicateError", { name: conflictingNfcFlower.name }),
      );
      return;
    }
    setSavingSetup(true);
    setNfcSaveError(null);
    try {
      const parsedInterval = intervalDraft.trim()
        ? Number.parseFloat(intervalDraft)
        : null;
      const parsedDueSoon = Number.parseFloat(dueSoonDraft);
      const parsedThreshold = moistureThresholdDraft.trim()
        ? Number.parseFloat(moistureThresholdDraft)
        : null;
      const parsedDiameter = Number.parseFloat(diameterDraft);
      const parsedHeight = Number.parseFloat(heightDraft);
      const parsedZ = Number.parseFloat(zDraft);
      const trimmedNfc = nfcTagDraft.trim();

      await onUpsertFlower(
        buildUpsertPayload({
          diameter_m:
            Number.isFinite(parsedDiameter) && parsedDiameter >= MIN_DIAMETER_M
              ? Math.min(
                  MAX_DIAMETER_M,
                  Math.round(parsedDiameter * 1000) / 1000,
                )
              : flower.diameter_m,
          height_m:
            Number.isFinite(parsedHeight) &&
            parsedHeight >= MIN_PLANT_HEIGHT_M &&
            parsedHeight <= MAX_PLANT_HEIGHT_M
              ? clampPlantHeight(parsedHeight)
              : (flower.height_m ?? null),
          z:
            Number.isFinite(parsedZ) && parsedZ >= 0
              ? Math.min(20, parsedZ)
              : flower.z,
          watering_interval_days:
            parsedInterval !== null &&
            Number.isFinite(parsedInterval) &&
            parsedInterval > 0
              ? parsedInterval
              : null,
          due_soon_hours:
            Number.isFinite(parsedDueSoon) && parsedDueSoon >= 0
              ? parsedDueSoon
              : flower.due_soon_hours,
          moisture_entity_id: moistureEntityDraft || null,
          moisture_low_threshold:
            parsedThreshold !== null && Number.isFinite(parsedThreshold)
              ? Math.max(0, Math.min(100, parsedThreshold))
              : null,
          nfc_tag_id: trimmedNfc || null,
        }),
      );
    } catch (err) {
      setNfcSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingSetup(false);
    }
  };

  const handleToggleScanNfc = () => {
    if (scanningNfc) {
      setScanningNfc(false);
      return;
    }
    scanBaselineRef.current = lastScannedTag?.scanned_at ?? null;
    setNfcSaveError(null);
    setScanningNfc(true);
  };

  const handleCopyPlantLink = async () => {
    const relativePath = buildPlantDeepLink(flower.id);
    const fullUrl =
      typeof window !== "undefined" && window.location?.origin
        ? `${window.location.origin}${relativePath}`
        : relativePath;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
      }
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setLinkCopied(false);
    }
  };

  const handleAskAi = async () => {
    setAskingAi(true);
    setAiError(null);
    try {
      const result = await onAskAi({
        flower_id: flower.id,
        language,
        apply_care_info: true,
      });
      setLastAiResult(result);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAskingAi(false);
    }
  };

  const handleApplySuggestedName = async (suggested: string) => {
    await onUpsertFlower(
      buildUpsertPayload({
        name: suggested,
        species: lastAiResult?.identified_species ?? flower.species ?? null,
      }),
    );
    setLastAiResult((prev) =>
      prev ? { ...prev, suggested_name: undefined } : null,
    );
  };

  const handleApplySuggestedInterval = async (days: number) => {
    setIntervalDraft(String(days));
    await onUpsertFlower(
      buildUpsertPayload({
        watering_interval_days: days,
      }),
    );
  };

  const handleWaterNow = async (includeNote = false) => {
    setWatering(true);
    try {
      await onWaterFlower(
        flower.id,
        includeNote ? waterNote.trim() || undefined : undefined,
      );
      if (includeNote) {
        setWaterNote("");
      }
    } finally {
      setWatering(false);
    }
  };

  const handleHeroFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingHero(true);
    try {
      await onUploadPhoto(flower.id, file);
    } finally {
      setUploadingHero(false);
    }
  };

  const handleOpenHeroLightbox = () => {
    if (!latestPhoto) return;
    setHeroLightboxId(latestPhoto.id);
    setHeroLightboxUrl(heroUrl);
    setHeroLightboxOpen(true);
  };

  const handleCalculateSunlight = async () => {
    if (!floor) return;
    setCalculatingSun(true);
    try {
      const effectiveLocation: HomeLocation = location ?? {
        latitude: 52.52,
        longitude: 13.405,
        time_zone: "UTC",
        configured: false,
      };
      const estimate = estimatePlantSeasonalSunlight(
        flower,
        floor,
        placeables,
        effectiveLocation,
        openingStates,
        { effectiveHeightM: getEffectivePlantHeightM(flower) },
      );
      await onUpsertFlower(
        buildUpsertPayload({ sunlight_estimate: estimate }),
      );
    } finally {
      setCalculatingSun(false);
    }
  };

  const stateKey = status?.state ?? "unknown";
  const isSnoozed = Boolean(status?.is_snoozed);
  const statusPillText = formatDrawerStatusPill(t, status, language);
  const locationSubtitle = resolveFlowerLocationSubtitle(
    flower,
    floor,
    roomName || t("summary.unassigned"),
  );

  const suggestedInterval =
    lastAiResult?.suggested_watering_interval_days ??
    flower.care_info?.suggested_watering_interval_days;
  const showIntervalSuggestion =
    typeof suggestedInterval === "number" &&
    suggestedInterval > 0 &&
    suggestedInterval !== flower.watering_interval_days;

  const showNameSuggestion =
    Boolean(lastAiResult?.suggested_name) &&
    lastAiResult?.suggested_name?.trim().toLowerCase() !==
      flower.name.trim().toLowerCase();

  const historyNewestFirst = [...flower.watering_history].reverse();

  const activeTemp =
    climate?.temperature?.available && climate.temperature.value !== null
      ? climate.temperature
      : null;
  const activeHumidity =
    climate?.humidity?.available && climate.humidity.value !== null
      ? climate.humidity
      : null;
  const hasClimate = Boolean(activeTemp || activeHumidity);

  return (
    <div
      className="fm-drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className="fm-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={flower.name}
      >
        {/* Sticky Hero Header (always visible above scrolling tab body) */}
        <header className="fm-drawer-sticky-header">
          {/* Decorative grab-bar pill (visible on mobile < 768px only) */}
          <div className="fm-drawer-sheet-handle" aria-hidden="true" />

          {/* Compact Rounded Hero Photo Banner */}
          <div className="fm-drawer-hero">
            {latestPhoto && heroUrl ? (
              <>
                <button
                  type="button"
                  className="fm-drawer-hero-photo-btn"
                  title={t("plant.photoOpenFullscreen")}
                  aria-label={t("plant.photoOpenFullscreen")}
                  onClick={handleOpenHeroLightbox}
                >
                  <img src={heroUrl} alt={flower.name} />
                  <span className="fm-drawer-hero-expand" aria-hidden="true">
                    <Maximize2 size={13} />
                  </span>
                </button>
                <button
                  type="button"
                  className="fm-drawer-hero-camera-btn"
                  disabled={uploadingHero}
                  title={t("plant.uploadPhoto")}
                  aria-label={t("plant.uploadPhoto")}
                  onClick={() => heroFileInputRef.current?.click()}
                >
                  {uploadingHero ? (
                    <Loader2 size={14} className="fm-spin" aria-hidden="true" />
                  ) : (
                    <Camera size={14} aria-hidden="true" />
                  )}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="fm-drawer-hero-empty"
                disabled={uploadingHero}
                onClick={() => heroFileInputRef.current?.click()}
              >
                {uploadingHero ? (
                  <Loader2 size={20} className="fm-spin" aria-hidden="true" />
                ) : (
                  <Camera size={20} aria-hidden="true" />
                )}
                <span>
                  {uploadingHero
                    ? t("plant.uploadingPhoto")
                    : t("plant.addHeroPhoto")}
                </span>
              </button>
            )}

            <button
              type="button"
              className={`fm-drawer-close-btn ${latestPhoto && heroUrl ? "is-over-photo" : ""}`}
              aria-label={t("plant.closeDetails")}
              onClick={onClose}
            >
              <X size={16} />
            </button>

            <input
              ref={heroFileInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => void handleHeroFileChange(e)}
            />
          </div>

          {/* Plant Identity: Name + inline Rename/Species + Zone · Room + Live Status Pill */}
          <div className="fm-drawer-identity">
            {editingName ? (
              <div className="fm-quickmenu-rename">
                <input
                  type="text"
                  className="fm-input"
                  value={nameDraft}
                  autoFocus
                  aria-label={t("inspector.flowerName")}
                  onChange={(e) => setNameDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSaveName();
                  }}
                />
                <input
                  type="text"
                  className="fm-input"
                  value={speciesDraft}
                  placeholder={t("plant.speciesPlaceholder")}
                  aria-label={t("inspector.flowerSpecies")}
                  onChange={(e) => setSpeciesDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSaveName();
                  }}
                />
                <div className="fm-quickmenu-rename-actions">
                  <button
                    type="button"
                    className="fm-btn fm-btn-primary"
                    onClick={() => void handleSaveName()}
                  >
                    <Check size={14} aria-hidden="true" />
                    <span>{t("floors.saveName")}</span>
                  </button>
                  <button
                    type="button"
                    className="fm-btn"
                    onClick={() => {
                      setEditingName(false);
                      setNameDraft(flower.name);
                      setSpeciesDraft(flower.species ?? "");
                    }}
                  >
                    {t("floors.cancel")}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="fm-drawer-identity-top">
                  <div className="fm-drawer-name-group">
                    <h2 className="fm-drawer-title">{flower.name}</h2>
                    <button
                      type="button"
                      className="fm-icon-btn fm-drawer-edit-btn"
                      title={t("plant.rename")}
                      aria-label={t("plant.rename")}
                      onClick={() => setEditingName(true)}
                    >
                      <Pencil size={13} />
                    </button>
                  </div>
                  <span
                    className={`fm-pill ${isSnoozed ? "fm-pill-snoozed" : `fm-pill-${stateKey}`}`}
                  >
                    {statusPillText}
                  </span>
                </div>
                <div className="fm-drawer-sub">
                  <span>{locationSubtitle}</span>
                  {flower.species && (
                    <span className="fm-drawer-species">· {flower.species}</span>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Primary Action Row: Water Now + Still Moist ▾ + AskAI */}
          <div className="fm-drawer-actions">
            <button
              type="button"
              className="fm-btn fm-btn-primary fm-drawer-action-water"
              disabled={watering}
              onClick={() => void handleWaterNow(false)}
            >
              {watering ? (
                <Loader2 size={15} className="fm-spin" aria-hidden="true" />
              ) : (
                <Droplets size={15} aria-hidden="true" />
              )}
              <span>
                {watering ? t("care.watering") : t("plant.waterNowAction")}
              </span>
            </button>

            <div className="fm-drawer-snooze-wrap" ref={snoozeMenuRef}>
              <button
                type="button"
                className={`fm-btn fm-btn-secondary fm-drawer-action-snooze ${isSnoozed ? "is-snoozed" : ""}`}
                disabled={snoozing}
                aria-haspopup="menu"
                aria-expanded={snoozeMenuOpen}
                onClick={() => setSnoozeMenuOpen((open) => !open)}
              >
                {snoozing ? (
                  <Loader2 size={14} className="fm-spin" aria-hidden="true" />
                ) : (
                  <Clock size={14} aria-hidden="true" />
                )}
                <span>{t("plant.stillMoist")}</span>
                <ChevronDown size={13} aria-hidden="true" />
              </button>

              {snoozeMenuOpen && (
                <div
                  className="fm-drawer-snooze-menu"
                  role="menu"
                  aria-label={t("plant.stillMoist")}
                >
                  {[1, 2, 3].map((days) => (
                    <button
                      key={days}
                      type="button"
                      role="menuitem"
                      className="fm-drawer-snooze-item"
                      onClick={() => void handleSnoozeOption(days)}
                    >
                      {days === 1
                        ? t("plant.snoozeOneDay")
                        : t("plant.snoozeDays", { days })}
                    </button>
                  ))}
                  {isSnoozed && (
                    <>
                      <div className="fm-drawer-snooze-sep" role="separator" />
                      <button
                        type="button"
                        role="menuitem"
                        className="fm-drawer-snooze-item is-clear"
                        onClick={() => void handleClearSnooze()}
                      >
                        <RotateCcw size={13} aria-hidden="true" />
                        <span>{t("plant.clearSnooze")}</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className="fm-btn-ai fm-drawer-action-ai"
              disabled={askingAi || !aiAvailable}
              title={aiAvailable ? t("plant.askAi") : t("plant.aiUnavailable")}
              onClick={() => void handleAskAi()}
            >
              {askingAi ? (
                <Loader2 size={14} className="fm-spin" aria-hidden="true" />
              ) : (
                <Sparkles size={14} aria-hidden="true" />
              )}
              <span>{askingAi ? t("plant.askingAi") : t("plant.askAi")}</span>
            </button>
          </div>

          {/* 3-Tab Underline Switcher */}
          <div
            className="fm-drawer-tabs"
            role="tablist"
            aria-label={t("plant.tabsAria")}
          >
            <button
              type="button"
              role="tab"
              id="fm-drawer-tab-overview"
              aria-selected={activeTab === "overview"}
              aria-controls="fm-drawer-panel-overview"
              className={`fm-drawer-tab ${activeTab === "overview" ? "fm-drawer-tab-active" : ""}`}
              onClick={() => setActiveTab("overview")}
            >
              {t("plant.tabOverview")}
            </button>
            <button
              type="button"
              role="tab"
              id="fm-drawer-tab-photos"
              aria-selected={activeTab === "photos"}
              aria-controls="fm-drawer-panel-photos"
              className={`fm-drawer-tab ${activeTab === "photos" ? "fm-drawer-tab-active" : ""}`}
              onClick={() => setActiveTab("photos")}
            >
              {t("plant.tabPhotos", { count: flower.photos.length })}
            </button>
            <button
              type="button"
              role="tab"
              id="fm-drawer-tab-setup"
              aria-selected={activeTab === "setup"}
              aria-controls="fm-drawer-panel-setup"
              className={`fm-drawer-tab ${activeTab === "setup" ? "fm-drawer-tab-active" : ""}`}
              onClick={() => setActiveTab("setup")}
            >
              {t("plant.tabSetup")}
            </button>
          </div>
        </header>

        {/* Scrolling Tab Body */}
        <div
          className="fm-drawer-body"
          role="tabpanel"
          id={`fm-drawer-panel-${activeTab}`}
          aria-labelledby={`fm-drawer-tab-${activeTab}`}
        >
          {aiError && (
            <div className="fm-error-bar" role="alert">
              {aiError}
            </div>
          )}

          {showNameSuggestion && lastAiResult?.suggested_name && (
            <button
              type="button"
              className="fm-suggestion-chip"
              onClick={() =>
                void handleApplySuggestedName(lastAiResult.suggested_name!)
              }
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>
                {t("plant.applySuggestedName", {
                  name: lastAiResult.suggested_name,
                })}
              </span>
            </button>
          )}

          {/* TAB 1: OVERVIEW */}
          {activeTab === "overview" && (
            <>
              {/* Sunlight & Microclimate Card */}
              {(floor || hasClimate) && (
                <section
                  className="fm-drawer-section fm-sunlight-card"
                  aria-label={t("plant.sunlightMicroclimateTitle")}
                >
                  <div className="fm-drawer-section-header">
                    <div className="fm-sunlight-title-group">
                      <h3 className="fm-drawer-section-title">
                        {t("plant.sunlightMicroclimateTitle")}
                      </h3>
                      {flower.sunlight_estimate?.light_level && (
                        <span
                          className={`fm-light-level-badge fm-light-level-${flower.sunlight_estimate.light_level}`}
                        >
                          {t(
                            `plant.lightLevel.${flower.sunlight_estimate.light_level}`,
                          )}
                        </span>
                      )}
                    </div>
                    {floor && (
                      <button
                        type="button"
                        className="fm-btn fm-btn-compact"
                        disabled={calculatingSun}
                        onClick={() => void handleCalculateSunlight()}
                      >
                        {calculatingSun ? (
                          <Loader2
                            size={13}
                            className="fm-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Sun size={13} aria-hidden="true" />
                        )}
                        <span>
                          {flower.sunlight_estimate
                            ? t("plant.sunlightRecalculate")
                            : t("plant.sunlightCalculate")}
                        </span>
                      </button>
                    )}
                  </div>

                  {floor &&
                    (flower.sunlight_estimate ? (
                      <>
                        <div className="fm-sunlight-bars-grid">
                          {(
                            [
                              [
                                "plant.sunlightSpring",
                                flower.sunlight_estimate.spring_min,
                                flower.sunlight_estimate.spring_indirect_min,
                              ],
                              [
                                "plant.sunlightSummer",
                                flower.sunlight_estimate.summer_min,
                                flower.sunlight_estimate.summer_indirect_min,
                              ],
                              [
                                "plant.sunlightAutumn",
                                flower.sunlight_estimate.autumn_min,
                                flower.sunlight_estimate.autumn_indirect_min,
                              ],
                              [
                                "plant.sunlightWinter",
                                flower.sunlight_estimate.winter_min,
                                flower.sunlight_estimate.winter_indirect_min,
                              ],
                            ] as const
                          ).map(([labelKey, directMin, indirectMin]) => {
                            const directHours = formatSunlightHours(directMin);
                            const hasIndirect = typeof indirectMin === "number";
                            const indirectHours = hasIndirect
                              ? formatSunlightHours(indirectMin)
                              : null;
                            const { directPct, indirectPct } =
                              computeSunlightBarPercents(
                                directMin,
                                indirectMin,
                              );
                            const tooltip = hasIndirect
                              ? t("plant.sunlightDirectIndirectTooltip", {
                                  direct: directMin,
                                  indirect: indirectMin,
                                })
                              : t("plant.sunlightMinutesTooltip", {
                                  minutes: directMin,
                                });
                            return (
                              <div
                                key={labelKey}
                                className="fm-sunlight-bar-item"
                                title={tooltip}
                              >
                                <div className="fm-sunlight-bar-head">
                                  <span className="fm-sunlight-season">
                                    {t(labelKey)}
                                  </span>
                                  <span className="fm-sunlight-bar-values">
                                    <strong className="fm-sunlight-hours">
                                      {t("plant.sunlightHoursValue", {
                                        hours: directHours,
                                      })}
                                    </strong>
                                    {indirectHours !== null && (
                                      <span className="fm-sunlight-indirect-hours">
                                        +{indirectHours}h
                                      </span>
                                    )}
                                  </span>
                                </div>
                                <div
                                  className="fm-sunlight-bar-track"
                                  aria-hidden="true"
                                >
                                  {directPct > 0 && (
                                    <span
                                      className="fm-sunlight-bar-direct"
                                      style={{ width: `${directPct}%` }}
                                    />
                                  )}
                                  {indirectPct > 0 && (
                                    <span
                                      className="fm-sunlight-bar-indirect"
                                      style={{ width: `${indirectPct}%` }}
                                    />
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {flower.sunlight_estimate.spring_indirect_min !==
                        undefined ? (
                          <div className="fm-sunlight-legend">
                            <span className="fm-sunlight-legend-item">
                              <Sun
                                size={11}
                                className="fm-sunlight-icon-direct"
                                aria-hidden="true"
                              />
                              <span>{t("plant.sunlightDirectShort")}</span>
                            </span>
                            <span className="fm-sunlight-legend-item">
                              <CloudSun
                                size={11}
                                className="fm-sunlight-icon-indirect"
                                aria-hidden="true"
                              />
                              <span>{t("plant.sunlightIndirectShort")}</span>
                            </span>
                          </div>
                        ) : (
                          <p className="fm-sunlight-hint">
                            {t("plant.sunlightRecalcIndirectHint")}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="fm-sunlight-hint">
                        {t("plant.sunlightEmpty")}
                        {location && !location.configured
                          ? ` ${t("plant.sunlightFallbackLocation")}`
                          : ""}
                      </p>
                    ))}

                  {hasClimate && (
                    <div
                      className="fm-drawer-climate-chip"
                      aria-label={t("inspector.climateTitle")}
                    >
                      {activeTemp && (
                        <span className="fm-drawer-climate-item">
                          <Thermometer size={13} aria-hidden="true" />
                          <span>{formatClimateReading(activeTemp)}</span>
                        </span>
                      )}
                      {activeTemp && activeHumidity && (
                        <span aria-hidden="true">·</span>
                      )}
                      {activeHumidity && (
                        <span className="fm-drawer-climate-item">
                          <Droplets size={13} aria-hidden="true" />
                          <span>{formatClimateReading(activeHumidity)}</span>
                        </span>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Care Guide Card */}
              <section
                className="fm-care-card"
                aria-label={t("plant.careCardTitle")}
              >
                <div className="fm-drawer-section-header">
                  <h3 className="fm-drawer-section-title">
                    {t("plant.careCardTitle")}
                  </h3>
                  {flower.care_info && (
                    <span className="fm-dev-badge">
                      {flower.care_info.source === "ai"
                        ? t("plant.careSourceAi")
                        : t("plant.careSourceManual")}
                    </span>
                  )}
                </div>

                {flower.care_info ? (
                  <>
                    <p className="fm-care-summary">
                      {flower.care_info.summary}
                    </p>
                    <div className="fm-care-grid">
                      {flower.care_info.light_needs && (
                        <div className="fm-care-row">
                          <Sun size={15} aria-hidden="true" />
                          <span className="fm-care-row-label">
                            {t("plant.careLight")}
                          </span>
                          <span>{flower.care_info.light_needs}</span>
                        </div>
                      )}
                      {flower.care_info.watering_notes && (
                        <div className="fm-care-row">
                          <Droplets size={15} aria-hidden="true" />
                          <span className="fm-care-row-label">
                            {t("plant.careWatering")}
                          </span>
                          <span>{flower.care_info.watering_notes}</span>
                        </div>
                      )}
                      {flower.care_info.soil_needs && (
                        <div className="fm-care-row">
                          <Sprout size={15} aria-hidden="true" />
                          <span className="fm-care-row-label">
                            {t("plant.careSoil")}
                          </span>
                          <span>{flower.care_info.soil_needs}</span>
                        </div>
                      )}
                    </div>

                    {showIntervalSuggestion && (
                      <button
                        type="button"
                        className="fm-suggestion-chip"
                        onClick={() =>
                          void handleApplySuggestedInterval(suggestedInterval)
                        }
                      >
                        <Sparkles size={14} aria-hidden="true" />
                        <span>
                          {t("plant.careSuggestedInterval")}:{" "}
                          {t("plant.applySuggestedInterval", {
                            days: suggestedInterval,
                          })}
                        </span>
                      </button>
                    )}
                  </>
                ) : (
                  <div className="fm-care-empty">
                    <h4>{t("plant.careEmptyTitle")}</h4>
                    <p>{t("plant.careEmptySubtitle")}</p>
                    <button
                      type="button"
                      className="fm-btn-ai"
                      disabled={askingAi || !aiAvailable}
                      onClick={() => void handleAskAi()}
                    >
                      {askingAi ? (
                        <Loader2
                          size={14}
                          className="fm-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Sparkles size={14} aria-hidden="true" />
                      )}
                      <span>
                        {askingAi ? t("plant.askingAi") : t("plant.careAskCta")}
                      </span>
                    </button>
                  </div>
                )}
              </section>

              {/* Recent Watering Card */}
              <section className="fm-drawer-section">
                <h3 className="fm-drawer-section-title">
                  {t("plant.historyTitle")}
                </h3>

                <div className="fm-water-row">
                  <input
                    type="text"
                    className="fm-input"
                    placeholder={t("plant.waterNotePlaceholder")}
                    value={waterNote}
                    onChange={(e) => setWaterNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleWaterNow(true);
                    }}
                  />
                  <button
                    type="button"
                    className="fm-btn"
                    disabled={watering}
                    onClick={() => void handleWaterNow(true)}
                  >
                    <Droplets size={14} aria-hidden="true" />
                    <span>{t("plant.logWatering")}</span>
                  </button>
                </div>

                {historyNewestFirst.length === 0 ? (
                  <p className="fm-quickmenu-sub">{t("plant.historyEmpty")}</p>
                ) : (
                  <ul className="fm-history-list">
                    {historyNewestFirst.map((ev) => (
                      <li key={ev.id} className="fm-history-item">
                        <div>
                          <span>{formatDateTime(ev.timestamp, language)}</span>
                          {ev.note && (
                            <span className="fm-history-note">{ev.note}</span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="fm-btn fm-btn-compact"
                          onClick={() => void onUnwaterFlower(flower.id, ev.id)}
                        >
                          <RotateCcw size={13} aria-hidden="true" />
                          <span>{t("plant.undoWatering")}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          )}

          {/* TAB 2: PHOTOS (N) */}
          {activeTab === "photos" && (
            <PhotoTimeline
              t={t}
              language={language}
              flowerId={flower.id}
              photos={flower.photos}
              getPhotoUrl={getPhotoUrl}
              onUploadPhoto={onUploadPhoto}
              onUpdatePhoto={onUpdatePhoto}
              onDeletePhoto={onDeletePhoto}
            />
          )}

          {/* TAB 3: SETUP */}
          {activeTab === "setup" && (
            <section className="fm-drawer-section">
              <h3 className="fm-drawer-section-title">
                {t("plant.scheduleTitle")}
              </h3>

              <div className="fm-form-grid">
                <label className="fm-form-field">
                  <span>{t("plant.intervalDays")}</span>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    step={1}
                    className="fm-input"
                    placeholder={t("plant.intervalPlaceholder")}
                    value={intervalDraft}
                    onChange={(e) => setIntervalDraft(e.target.value)}
                  />
                </label>

                <label className="fm-form-field">
                  <span>{t("plant.dueSoonHours")}</span>
                  <input
                    type="number"
                    min={0}
                    max={168}
                    step={1}
                    className="fm-input"
                    value={dueSoonDraft}
                    onChange={(e) => setDueSoonDraft(e.target.value)}
                  />
                </label>

                <label className="fm-form-field fm-form-field-full">
                  <span>{t("plant.moistureSensor")}</span>
                  <select
                    className="fm-select"
                    value={moistureEntityDraft}
                    onChange={(e) => setMoistureEntityDraft(e.target.value)}
                  >
                    <option value="">{t("plant.moistureNone")}</option>
                    {moistureSensors.map((sensor) => (
                      <option key={sensor.entity_id} value={sensor.entity_id}>
                        {sensor.friendly_name} ({sensor.state}
                        {sensor.unit_of_measurement ?? ""})
                      </option>
                    ))}
                  </select>
                </label>

                {moistureEntityDraft && (
                  <label className="fm-form-field fm-form-field-full">
                    <span>
                      {t("plant.moistureThreshold")}
                      {status?.moisture_value !== null &&
                      status?.moisture_value !== undefined
                        ? ` · ${t("summary.moisture")}: ${status.moisture_value}%`
                        : ""}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      className="fm-input"
                      value={moistureThresholdDraft}
                      onChange={(e) =>
                        setMoistureThresholdDraft(e.target.value)
                      }
                    />
                  </label>
                )}
              </div>

              <div className="fm-drawer-setup-divider" />

              <h3 className="fm-drawer-section-title">
                {t("plant.dimensionsTitle")}
              </h3>

              <div className="fm-form-grid">
                <label className="fm-form-field">
                  <span>{t("inspector.flowerDiameter")}</span>
                  <input
                    type="number"
                    min={MIN_DIAMETER_M}
                    max={MAX_DIAMETER_M}
                    step={0.05}
                    className="fm-input"
                    value={diameterDraft}
                    onChange={(e) => setDiameterDraft(e.target.value)}
                  />
                </label>

                <label className="fm-form-field">
                  <span>{t("inspector.flowerHeight")}</span>
                  <input
                    type="number"
                    min={MIN_PLANT_HEIGHT_M}
                    max={MAX_PLANT_HEIGHT_M}
                    step={0.05}
                    className="fm-input"
                    value={heightDraft}
                    onChange={(e) => setHeightDraft(e.target.value)}
                  />
                </label>

                <div className="fm-form-field fm-form-field-full">
                  <label className="fm-form-field">
                    <span>{t("plant.elevationLabel")}</span>
                    <input
                      type="number"
                      min={0}
                      max={2.5}
                      step={0.05}
                      className="fm-input"
                      value={zDraft}
                      onChange={(e) => setZDraft(e.target.value)}
                    />
                  </label>
                  <div className="fm-preset-row">
                    {(
                      [
                        [0, "plant.elevationPresetFloor"],
                        [0.75, "plant.elevationPresetTable"],
                        [0.9, "plant.elevationPresetSill"],
                        [1.5, "plant.elevationPresetShelf"],
                      ] as const
                    ).map(([presetM, labelKey]) => {
                      const isActive =
                        Math.abs((flower.z ?? 0) - presetM) < 0.01;
                      return (
                        <button
                          key={presetM}
                          type="button"
                          className={`fm-preset-chip ${isActive ? "fm-preset-chip-active" : ""}`}
                          onClick={() => {
                            setZDraft(presetM.toFixed(2));
                            void onUpsertFlower(
                              buildUpsertPayload({ z: presetM }),
                            );
                          }}
                        >
                          {t(labelKey)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="fm-drawer-setup-divider" />

              <h3 className="fm-drawer-section-title">
                {t("plant.nfcSectionTitle")}
              </h3>

              <div className="fm-form-grid">
                <div className="fm-form-field fm-form-field-full">
                  <label htmlFor={`fm-nfc-input-${flower.id}`}>
                    {t("plant.nfcTagLabel")}
                  </label>
                  <div className="fm-nfc-input-row">
                    <input
                      id={`fm-nfc-input-${flower.id}`}
                      type="text"
                      maxLength={128}
                      className="fm-input"
                      placeholder={t("plant.nfcTagPlaceholder")}
                      value={nfcTagDraft}
                      onChange={(e) => {
                        setNfcTagDraft(e.target.value);
                        setNfcSaveError(null);
                      }}
                    />
                    {nfcTagDraft && (
                      <button
                        type="button"
                        className="fm-btn fm-btn-compact"
                        onClick={() => {
                          setNfcTagDraft("");
                          setNfcSaveError(null);
                        }}
                      >
                        {t("plant.nfcClear")}
                      </button>
                    )}
                  </div>
                  {(conflictingNfcFlower || nfcSaveError) && (
                    <p className="fm-nfc-error" role="alert">
                      {conflictingNfcFlower
                        ? t("plant.nfcDuplicateError", {
                            name: conflictingNfcFlower.name,
                          })
                        : nfcSaveError}
                    </p>
                  )}
                  <div className="fm-nfc-actions">
                    <button
                      type="button"
                      className={`fm-btn fm-btn-compact ${scanningNfc ? "fm-btn-primary" : ""}`}
                      onClick={handleToggleScanNfc}
                    >
                      <Nfc size={13} aria-hidden="true" />
                      <span>
                        {scanningNfc
                          ? t("plant.nfcScanCancel")
                          : t("plant.nfcScan")}
                      </span>
                    </button>
                    {scanningNfc && onSimulateTagScan && (
                      <button
                        type="button"
                        className="fm-btn fm-btn-compact"
                        onClick={() =>
                          onSimulateTagScan(`nfc-${flower.id.slice(-6)}`)
                        }
                      >
                        {t("plant.nfcSimulateScan")}
                      </button>
                    )}
                    <button
                      type="button"
                      className="fm-btn fm-btn-compact"
                      onClick={() => void handleCopyPlantLink()}
                    >
                      {linkCopied ? (
                        <Check size={13} aria-hidden="true" />
                      ) : (
                        <Link2 size={13} aria-hidden="true" />
                      )}
                      <span>
                        {linkCopied
                          ? t("plant.nfcLinkCopied")
                          : t("plant.nfcCopyLink")}
                      </span>
                    </button>
                  </div>
                  {scanningNfc && (
                    <div className="fm-nfc-listening" role="status">
                      <Loader2
                        size={13}
                        className="fm-spin"
                        aria-hidden="true"
                      />
                      <span>{t("plant.nfcScanningHint")}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="fm-drawer-setup-actions">
                <button
                  type="button"
                  className="fm-btn fm-btn-primary"
                  disabled={savingSetup || Boolean(conflictingNfcFlower)}
                  onClick={() => void handleSaveSetup()}
                >
                  {savingSetup ? (
                    <Loader2 size={14} className="fm-spin" aria-hidden="true" />
                  ) : (
                    <Check size={14} aria-hidden="true" />
                  )}
                  <span>{t("plant.saveSchedule")}</span>
                </button>
              </div>
            </section>
          )}
        </div>
      </aside>

      {heroLightboxOpen && latestPhoto && (
        <PhotoLightbox
          t={t}
          language={language}
          photos={photosNewestFirst}
          activePhotoId={heroLightboxId ?? latestPhoto.id}
          fullImageUrl={heroLightboxUrl || heroUrl}
          thumbUrls={heroThumbUrls}
          onSelectPhoto={setHeroLightboxId}
          onClose={() => setHeroLightboxOpen(false)}
        />
      )}
    </div>
  );
}
