import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  Clock,
  CloudSun,
  Compass,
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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AiPlantResult,
  AskAiInput,
  CareEvent,
  ComputedFlowerStatus,
  Floor,
  Flower,
  HomeLocation,
  Language,
  LastScannedTag,
  LogCareEventInput,
  MoistureSensorOption,
  OpeningStateReading,
  PlaceableItem,
  PlantArchetype,
  RoomClimateReadings,
  UpdatePhotoInput,
  UpsertFlowerInput,
} from "../../api/types";
import {
  estimatePlantSeasonalSunlight,
  formatSunlightHours,
} from "../../geometry/sunlightEstimate";
import type { Translator } from "../../i18n";
import { extractErrorMessage } from "../../api/errors";
import { computeAdaptiveInterval, normalizeTemperatureC } from "../../api/status";
import { WaterNowButton } from "./WaterNowButton";
import {
  clampPlantHeight,
  getEffectivePlantHeightM,
  MAX_PLANT_HEIGHT_M,
  MIN_PLANT_HEIGHT_M,
  selectArchetype,
} from "../three/ProceduralPlantBuilder";
import {
  computeSunlightBarPercents,
  formatClimateReading,
  formatDrawerStatusPill,
  resolveFlowerLocationSubtitle,
} from "./flowerDetailsHelpers";
import {
  type AskAiState,
  clearAskAiSuggestedArchetype,
  clearAskAiSuggestedName,
  commitSavedDraftFields,
  createFlowerDraftState,
  createIdleAskAiState,
  extractFlowerDraftValues,
  type FlowerDraftField,
  type FlowerDraftValues,
  getAskAiView,
  RENAME_DRAFT_FIELDS,
  rejectAskAiState,
  resetDraftFieldsFromFlower,
  resolveAskAiState,
  resolveAutoWaterDetectionPayload,
  resolveDrawerEscapeAction,
  SETUP_DRAFT_FIELDS,
  setDraftFieldValue,
  shouldShowArchetypeSuggestion,
  startAskAiState,
  syncFlowerDraftState,
} from "./flowerDrawerState";
import { CareLifecycleCard } from "./CareLifecycleCard";
import { buildPestQuarantinePayload, parseOptionalCareInterval } from "./careLifecycleHelpers";
import { CareLifecycleSetupSection } from "./CareLifecycleSetupSection";
import { CareLogSection } from "./CareLogSection";
import { getArchetypeLabelKey, PlantAppearancePicker } from "./PlantAppearancePicker";
import { PhotoLightbox } from "./PhotoLightbox";
import { PhotoTimeline } from "./PhotoTimeline";
import { QuarantineBanner } from "./QuarantineBanner";
import {
  evaluateFlowerPlacementHealthWithFallback,
  formatPlacementIssueSummary,
  formatSpotMatchBadgeLabel,
} from "./placementHealthHelpers";
import { buildPlantDeepLink, findConflictingNfcTagFlower } from "./plantDeepLink";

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
  onWaterFlower: (flowerId: string, note?: string) => Promise<boolean>;
  onUnwaterFlower: (flowerId: string, eventId: string) => Promise<void>;
  onLogCareEvent: (input: LogCareEventInput) => Promise<CareEvent | null>;
  onDeleteCareEvent: (flowerId: string, eventId: string) => Promise<void>;
  onSnoozeFlower: (flowerId: string, days: number) => Promise<void>;
  onUnsnoozeFlower: (flowerId: string) => Promise<void>;
  onUploadPhoto: (flowerId: string, file: File) => Promise<void>;
  onUpdatePhoto: (input: UpdatePhotoInput) => Promise<void>;
  onDeletePhoto: (photoId: string) => Promise<void>;
  getPhotoUrl: (photoId: string, size?: "full" | "thumb") => Promise<string>;
  onAskAi: (input: AskAiInput) => Promise<AiPlantResult | null>;
  onFindBetterSpot?: (flowerId: string) => void;
}

const MIN_DIAMETER_M = 0.05;
const MAX_DIAMETER_M = 3.0;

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
  onLogCareEvent,
  onDeleteCareEvent,
  onSnoozeFlower,
  onUnsnoozeFlower,
  onUploadPhoto,
  onUpdatePhoto,
  onDeletePhoto,
  getPhotoUrl,
  onAskAi,
  onFindBetterSpot,
}: FlowerDetailsDrawerProps) {
  const [activeTab, setActiveTab] = useState<DrawerTab>(initialTab);
  const [editingName, setEditingName] = useState(false);
  const [draftState, setDraftState] = useState(() => createFlowerDraftState(flower));
  const drafts =
    draftState.flowerId === flower.id ? draftState.values : extractFlowerDraftValues(flower);
  const updateDraft = <K extends FlowerDraftField>(field: K, value: FlowerDraftValues[K]) => {
    setDraftState((prev) => {
      const base = prev.flowerId === flower.id ? prev : createFlowerDraftState(flower);
      return setDraftFieldValue(base, field, value);
    });
  };

  const [scanningNfc, setScanningNfc] = useState(false);
  const scanBaselineRef = useRef<string | null>(null);
  const [nfcSaveError, setNfcSaveError] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const linkCopiedTimerRef = useRef<number | null>(null);
  const [careNoteFormOpen, setCareNoteFormOpen] = useState(false);

  const [watering, setWatering] = useState(false);
  const [snoozing, setSnoozing] = useState(false);
  const [snoozeMenuOpen, setSnoozeMenuOpen] = useState(false);
  const snoozeMenuRef = useRef<HTMLDivElement | null>(null);
  const [savingSetup, setSavingSetup] = useState(false);
  const [calculatingSun, setCalculatingSun] = useState(false);
  const [askAiState, setAskAiState] = useState<AskAiState>(() => createIdleAskAiState(flower.id));
  const askAiRequestIdRef = useRef(0);
  const { askingAi, aiError, lastAiResult } = getAskAiView(askAiState, flower.id);

  // Hero photo + lightbox state
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(true);
  const activeFlowerIdRef = useRef(flower.id);
  activeFlowerIdRef.current = flower.id;
  const requestedHeroThumbIdsRef = useRef<Set<string>>(new Set());
  const [uploadingHero, setUploadingHero] = useState(false);
  const [heroUrl, setHeroUrl] = useState("");
  const [heroLightboxOpen, setHeroLightboxOpen] = useState(false);
  const [heroLightboxId, setHeroLightboxId] = useState<string | null>(null);
  const [heroLightboxUrl, setHeroLightboxUrl] = useState("");
  const [heroThumbUrls, setHeroThumbUrls] = useState<Record<string, string>>({});

  const clearLinkCopiedTimer = useCallback(() => {
    if (linkCopiedTimerRef.current !== null) {
      window.clearTimeout(linkCopiedTimerRef.current);
      linkCopiedTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearLinkCopiedTimer();
    };
  }, [clearLinkCopiedTimer]);

  const latestPhoto =
    flower.photos.length > 0 ? flower.photos[flower.photos.length - 1] : undefined;
  const photosNewestFirst = useMemo(() => [...flower.photos].reverse(), [flower.photos]);

  useEffect(() => {
    setDraftState((prev) => syncFlowerDraftState(prev, flower));
  }, [flower]);

  // Reset tab, AI transient state, inline rename, timers, and hero lightbox when switching plants
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally reset local drawer state on plant change
  useEffect(() => {
    askAiRequestIdRef.current += 1;
    clearLinkCopiedTimer();
    setActiveTab(initialTab);
    setAskAiState(createIdleAskAiState(flower.id));
    setEditingName(false);
    setSnoozeMenuOpen(false);
    setCareNoteFormOpen(false);
    setWatering(false);
    setScanningNfc(false);
    setNfcSaveError(null);
    setLinkCopied(false);
    requestedHeroThumbIdsRef.current.clear();
    setHeroLightboxOpen(false);
    setHeroLightboxId(null);
    setHeroLightboxUrl("");
    setHeroThumbUrls({});
  }, [flower.id, initialTab]);

  // Capture incoming NFC tag scan when actively listening
  // biome-ignore lint/correctness/useExhaustiveDependencies: updateDraft only writes the scanned tag field
  useEffect(() => {
    if (!scanningNfc || !lastScannedTag?.tag_id) return;
    if (lastScannedTag.scanned_at !== scanBaselineRef.current) {
      updateDraft("nfcTag", lastScannedTag.tag_id);
      setNfcSaveError(null);
      setScanningNfc(false);
    }
  }, [scanningNfc, lastScannedTag]);

  const conflictingNfcFlower = useMemo(
    () => findConflictingNfcTagFlower(allFlowers, flower.id, drafts.nfcTag),
    [allFlowers, flower.id, drafts.nfcTag],
  );

  // Close Still Moist popover on outside click (Escape is handled by the unified drawer listener)
  useEffect(() => {
    if (!snoozeMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (snoozeMenuRef.current && target && !snoozeMenuRef.current.contains(target)) {
        setSnoozeMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [snoozeMenuOpen]);

  const handleSnoozeOption = async (days: number) => {
    setSnoozeMenuOpen(false);
    if (snoozing) return;
    setSnoozing(true);
    try {
      await onSnoozeFlower(flower.id, days);
    } finally {
      if (mountedRef.current) setSnoozing(false);
    }
  };

  const handleClearSnooze = async () => {
    setSnoozeMenuOpen(false);
    if (snoozing) return;
    setSnoozing(true);
    try {
      await onUnsnoozeFlower(flower.id);
    } finally {
      if (mountedRef.current) setSnoozing(false);
    }
  };

  // Load latest photo for Sticky Hero Header
  const latestPhotoId = latestPhoto?.id ?? null;
  useEffect(() => {
    let cancelled = false;
    if (!latestPhotoId) {
      setHeroUrl("");
      setHeroLightboxOpen(false);
      return;
    }
    void getPhotoUrl(latestPhotoId, "full")
      .then((url) => {
        if (!cancelled) {
          setHeroUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHeroUrl("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [latestPhotoId, getPhotoUrl]);

  // Load active full image when hero lightbox is open
  useEffect(() => {
    if (!heroLightboxOpen) return;
    let cancelled = false;
    const targetId = heroLightboxId ?? latestPhotoId;
    if (!targetId) {
      setHeroLightboxUrl("");
      return;
    }
    void getPhotoUrl(targetId, "full")
      .then((url) => {
        if (!cancelled) setHeroLightboxUrl(url);
      })
      .catch(() => {
        if (!cancelled) setHeroLightboxUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [heroLightboxOpen, heroLightboxId, latestPhotoId, getPhotoUrl]);

  // Load lightbox thumbnails once per photo (without heroThumbUrls in deps)
  useEffect(() => {
    if (!heroLightboxOpen) return;
    const targetFlowerId = flower.id;
    for (const photo of flower.photos) {
      if (requestedHeroThumbIdsRef.current.has(photo.id)) continue;
      requestedHeroThumbIdsRef.current.add(photo.id);
      void getPhotoUrl(photo.id, "thumb")
        .then((url) => {
          if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !url) return;
          setHeroThumbUrls((prev) =>
            prev[photo.id] === url ? prev : { ...prev, [photo.id]: url },
          );
        })
        .catch(() => {
          if (activeFlowerIdRef.current === targetFlowerId) {
            requestedHeroThumbIdsRef.current.delete(photo.id);
          }
        });
    }
  }, [heroLightboxOpen, flower.id, flower.photos, getPhotoUrl]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const action = resolveDrawerEscapeAction({
        heroLightboxOpen,
        snoozeMenuOpen,
        careNoteFormOpen,
        editingName,
      });
      if (action === "ignore_lightbox") return;
      if (action === "close_snooze_menu") {
        e.preventDefault();
        setSnoozeMenuOpen(false);
        return;
      }
      if (action === "close_care_note_form") {
        e.preventDefault();
        setCareNoteFormOpen(false);
        return;
      }
      if (action === "cancel_rename") {
        e.preventDefault();
        setEditingName(false);
        setDraftState((prev) => resetDraftFieldsFromFlower(prev, flower, RENAME_DRAFT_FIELDS));
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, heroLightboxOpen, snoozeMenuOpen, careNoteFormOpen, editingName, flower]);

  const buildUpsertPayload = (overrides: Partial<UpsertFlowerInput>): UpsertFlowerInput => ({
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
    adaptive_watering_enabled: Boolean(flower.adaptive_watering_enabled),
    auto_water_detection_enabled: Boolean(flower.auto_water_detection_enabled),
    due_soon_hours: flower.due_soon_hours,
    moisture_entity_id: flower.moisture_entity_id,
    moisture_low_threshold: flower.moisture_low_threshold,
    care_info: flower.care_info,
    plant_archetype: flower.plant_archetype ?? null,
    pot_style: flower.pot_style ?? null,
    pot_color: flower.pot_color ?? null,
    fertilize_interval_days: flower.fertilize_interval_days ?? null,
    fertilize_winter_pause: flower.fertilize_winter_pause !== false,
    rotate_interval_days: flower.rotate_interval_days ?? null,
    pest_quarantine: flower.pest_quarantine ?? null,
    ...overrides,
  });

  const handleSaveName = async () => {
    const trimmed = drafts.name.trim();
    if (!trimmed) return;
    const targetFlowerId = flower.id;
    try {
      const saved = await onUpsertFlower(
        buildUpsertPayload({
          name: trimmed,
          species: drafts.species.trim() || null,
        }),
      );
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId) return;
      if (saved) {
        setDraftState((prev) => commitSavedDraftFields(prev, saved, RENAME_DRAFT_FIELDS));
        setEditingName(false);
      }
    } catch {
      // Keep inline rename open on save failure; store error banner surfaces the message
    }
  };

  const handleSaveSetup = async () => {
    if (conflictingNfcFlower) {
      setNfcSaveError(t("plant.nfcDuplicateError", { name: conflictingNfcFlower.name }));
      return;
    }
    const targetFlowerId = flower.id;
    setSavingSetup(true);
    setNfcSaveError(null);
    try {
      const parsedInterval = drafts.interval.trim() ? Number.parseFloat(drafts.interval) : null;
      const parsedDueSoon = Number.parseFloat(drafts.dueSoon);
      const parsedThreshold = drafts.moistureThreshold.trim()
        ? Number.parseFloat(drafts.moistureThreshold)
        : null;
      const parsedDiameter = Number.parseFloat(drafts.diameter);
      const parsedHeight = Number.parseFloat(drafts.height);
      const parsedZ = Number.parseFloat(drafts.z);
      const trimmedNfc = drafts.nfcTag.trim();

      const saved = await onUpsertFlower(
        buildUpsertPayload({
          diameter_m:
            Number.isFinite(parsedDiameter) && parsedDiameter >= MIN_DIAMETER_M
              ? Math.min(MAX_DIAMETER_M, Math.round(parsedDiameter * 1000) / 1000)
              : flower.diameter_m,
          height_m:
            Number.isFinite(parsedHeight) &&
            parsedHeight >= MIN_PLANT_HEIGHT_M &&
            parsedHeight <= MAX_PLANT_HEIGHT_M
              ? clampPlantHeight(parsedHeight)
              : (flower.height_m ?? null),
          z: Number.isFinite(parsedZ) && parsedZ >= 0 ? Math.min(20, parsedZ) : flower.z,
          watering_interval_days:
            parsedInterval !== null && Number.isFinite(parsedInterval) && parsedInterval > 0
              ? parsedInterval
              : null,
          adaptive_watering_enabled: drafts.adaptiveWatering,
          auto_water_detection_enabled: resolveAutoWaterDetectionPayload(
            drafts.moistureEntity,
            drafts.autoWaterDetection,
          ),
          due_soon_hours:
            Number.isFinite(parsedDueSoon) && parsedDueSoon >= 0
              ? parsedDueSoon
              : flower.due_soon_hours,
          moisture_entity_id: drafts.moistureEntity || null,
          moisture_low_threshold:
            parsedThreshold !== null && Number.isFinite(parsedThreshold)
              ? Math.max(0, Math.min(100, parsedThreshold))
              : null,
          nfc_tag_id: trimmedNfc || null,
          plant_archetype: drafts.plantArchetype || null,
          pot_style: drafts.potStyle,
          pot_color: drafts.potColor || null,
          fertilize_interval_days: parseOptionalCareInterval(drafts.fertilizeInterval),
          fertilize_winter_pause: drafts.fertilizeWinterPause,
          rotate_interval_days: parseOptionalCareInterval(drafts.rotateInterval),
          pest_quarantine: buildPestQuarantinePayload(
            drafts.quarantineActive,
            drafts.quarantineNote,
            flower.pest_quarantine?.active ? flower.pest_quarantine.flagged_at : null,
          ),
        }),
      );
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId) return;
      if (saved) {
        setDraftState((prev) => commitSavedDraftFields(prev, saved, SETUP_DRAFT_FIELDS));
      } else {
        setNfcSaveError(t("plant.saveError"));
      }
    } catch (err) {
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        setNfcSaveError(extractErrorMessage(err));
      }
    } finally {
      if (mountedRef.current) setSavingSetup(false);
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
    const targetFlowerId = flower.id;
    const relativePath = buildPlantDeepLink(targetFlowerId);
    const fullUrl =
      typeof window !== "undefined" && window.location?.origin
        ? `${window.location.origin}${relativePath}`
        : relativePath;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
      }
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId) return;
      clearLinkCopiedTimer();
      setLinkCopied(true);
      linkCopiedTimerRef.current = window.setTimeout(() => {
        linkCopiedTimerRef.current = null;
        if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
          setLinkCopied(false);
        }
      }, 2000);
    } catch {
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        clearLinkCopiedTimer();
        setLinkCopied(false);
      }
    }
  };

  const handleAskAi = async () => {
    const targetFlowerId = flower.id;
    const requestId = ++askAiRequestIdRef.current;
    setAskAiState(startAskAiState(targetFlowerId, requestId));
    try {
      const result = await onAskAi({
        flower_id: targetFlowerId,
        language,
        apply_care_info: true,
      });
      if (!mountedRef.current) return;
      setAskAiState((prev) =>
        resolveAskAiState(prev, targetFlowerId, requestId, activeFlowerIdRef.current, result),
      );
    } catch (err) {
      if (!mountedRef.current) return;
      setAskAiState((prev) =>
        rejectAskAiState(
          prev,
          targetFlowerId,
          requestId,
          activeFlowerIdRef.current,
          extractErrorMessage(err),
        ),
      );
    }
  };

  const handleApplySuggestedName = async (suggested: string) => {
    const targetFlowerId = flower.id;
    try {
      const saved = await onUpsertFlower(
        buildUpsertPayload({
          name: suggested,
          species: lastAiResult?.identified_species ?? flower.species ?? null,
        }),
      );
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !saved) return;
      setDraftState((prev) => commitSavedDraftFields(prev, saved, RENAME_DRAFT_FIELDS));
      setAskAiState((prev) => clearAskAiSuggestedName(prev, targetFlowerId));
    } catch {
      // Preserve suggestion chip if save fails
    }
  };

  const handleApplySuggestedArchetype = async (suggested: PlantArchetype) => {
    const targetFlowerId = flower.id;
    try {
      const saved = await onUpsertFlower(
        buildUpsertPayload({
          plant_archetype: suggested,
        }),
      );
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !saved) return;
      setDraftState((prev) => commitSavedDraftFields(prev, saved, ["plantArchetype"]));
      setAskAiState((prev) => clearAskAiSuggestedArchetype(prev, targetFlowerId));
    } catch {
      // Preserve suggestion chip if save fails
    }
  };

  const handleApplySuggestedInterval = async (days: number) => {
    const targetFlowerId = flower.id;
    updateDraft("interval", String(days));
    try {
      const saved = await onUpsertFlower(
        buildUpsertPayload({
          watering_interval_days: days,
        }),
      );
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !saved) return;
      setDraftState((prev) => commitSavedDraftFields(prev, saved, ["interval"]));
    } catch {
      // Keep draft value if save fails
    }
  };

  const handleApplyElevationPreset = async (presetM: number) => {
    const targetFlowerId = flower.id;
    updateDraft("z", presetM.toFixed(2));
    try {
      const saved = await onUpsertFlower(buildUpsertPayload({ z: presetM }));
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !saved) return;
      setDraftState((prev) => commitSavedDraftFields(prev, saved, ["z"]));
    } catch (err) {
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        setNfcSaveError(extractErrorMessage(err));
      }
    }
  };

  const handleWaterNow = async (note?: string): Promise<boolean> => {
    const targetFlowerId = flower.id;
    setWatering(true);
    try {
      return await onWaterFlower(targetFlowerId, note || undefined);
    } catch {
      return false;
    } finally {
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        setWatering(false);
      }
    }
  };

  const handleLogTreatment = async (): Promise<CareEvent | null> => {
    return onLogCareEvent({
      flower_id: flower.id,
      care_type: "pest_treatment",
    });
  };

  const handleClearQuarantine = async (): Promise<boolean> => {
    const targetFlowerId = flower.id;
    try {
      const saved = await onUpsertFlower(buildUpsertPayload({ pest_quarantine: null }));
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !saved) {
        return false;
      }
      setDraftState((prev) =>
        commitSavedDraftFields(prev, saved, ["quarantineActive", "quarantineNote"]),
      );
      return true;
    } catch {
      return false;
    }
  };

  const handleHeroFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingHero(true);
    try {
      await onUploadPhoto(flower.id, file);
    } finally {
      if (mountedRef.current) setUploadingHero(false);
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
      await onUpsertFlower(buildUpsertPayload({ sunlight_estimate: estimate }));
    } catch {
      // Store error banner surfaces save failure
    } finally {
      if (mountedRef.current) setCalculatingSun(false);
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
    lastAiResult?.suggested_name?.trim().toLowerCase() !== flower.name.trim().toLowerCase();

  const showArchetypeSuggestion = shouldShowArchetypeSuggestion(flower, lastAiResult);
  const inferredArchetype = useMemo(
    () =>
      selectArchetype({
        id: flower.id,
        name: flower.name,
        species: flower.species,
        plant_archetype: undefined,
      }),
    [flower.id, flower.name, flower.species],
  );

  const isQuarantined = Boolean(flower.pest_quarantine?.active);
  const quarantineNote = status?.quarantine_note ?? flower.pest_quarantine?.note ?? null;

  const activeTemp =
    climate?.temperature?.available && climate.temperature.value !== null
      ? climate.temperature
      : null;
  const activeHumidity =
    climate?.humidity?.available && climate.humidity.value !== null ? climate.humidity : null;
  const hasClimate = Boolean(activeTemp || activeHumidity);

  const placementHealth = useMemo(
    () =>
      evaluateFlowerPlacementHealthWithFallback(flower, {
        floors: floor ? [floor] : [],
        placeables,
        climate,
        location,
        openingStates,
      }),
    [flower, floor, placeables, climate, location, openingStates],
  );

  const spotMatchBadgeLabel = formatSpotMatchBadgeLabel(placementHealth.suitability, t);
  const hasPlacementIssue = placementHealth.suitability.has_issue;
  const placementIssueSummary = hasPlacementIssue
    ? formatPlacementIssueSummary(placementHealth.suitability, t)
    : null;
  const hasCriticalPlacementWarning = placementHealth.suitability.warnings.some(
    (w) => w.severity === "critical",
  );

  const adaptivePreview = useMemo(() => {
    const parsedBase = drafts.interval.trim() ? Number.parseFloat(drafts.interval) : Number.NaN;
    if (!drafts.adaptiveWatering || !Number.isFinite(parsedBase) || parsedBase <= 0) {
      return null;
    }
    const tempC = activeTemp ? normalizeTemperatureC(activeTemp.value, activeTemp.unit) : null;
    const humPct = activeHumidity ? activeHumidity.value : null;
    return {
      base: parsedBase,
      ...computeAdaptiveInterval(parsedBase, new Date(), {
        latitude: location?.latitude,
        temperatureC: tempC,
        humidityPct: humPct,
      }),
    };
  }, [drafts.adaptiveWatering, drafts.interval, location?.latitude, activeTemp, activeHumidity]);

  return (
    <div
      className="fm-drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="fm-drawer" role="dialog" aria-modal="true" aria-label={flower.name}>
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
                <span>{uploadingHero ? t("plant.uploadingPhoto") : t("plant.addHeroPhoto")}</span>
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
                  value={drafts.name}
                  autoFocus
                  aria-label={t("inspector.flowerName")}
                  onChange={(e) => updateDraft("name", e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleSaveName();
                  }}
                />
                <input
                  type="text"
                  className="fm-input"
                  value={drafts.species}
                  placeholder={t("plant.speciesPlaceholder")}
                  aria-label={t("inspector.flowerSpecies")}
                  onChange={(e) => updateDraft("species", e.target.value)}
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
                      setDraftState((prev) =>
                        resetDraftFieldsFromFlower(prev, flower, RENAME_DRAFT_FIELDS),
                      );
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
                  {flower.species && <span className="fm-drawer-species">· {flower.species}</span>}
                </div>
              </>
            )}
          </div>

          {/* Primary Action Row: Water Now + Still Moist ▾ + AskAI */}
          <div className="fm-drawer-actions">
            <WaterNowButton
              resetKey={flower.id}
              className="fm-btn-primary fm-drawer-action-water"
              iconSize={15}
              label={t("plant.waterNowAction")}
              doneLabel={t("plant.wateredDone")}
              onWater={async () => {
                await handleWaterNow();
              }}
            />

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
                      {days === 1 ? t("plant.snoozeOneDay") : t("plant.snoozeDays", { days })}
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

          {isQuarantined && (
            <QuarantineBanner
              t={t}
              flowerId={flower.id}
              note={quarantineNote}
              onLogTreatment={handleLogTreatment}
              onClearQuarantine={handleClearQuarantine}
            />
          )}

          {hasPlacementIssue && placementIssueSummary && (
            <div
              className={`fm-drawer-placement-banner ${hasCriticalPlacementWarning ? "is-critical" : ""}`}
              role="status"
              data-testid="drawer-placement-warning"
            >
              <AlertTriangle
                size={14}
                className="fm-drawer-placement-banner-icon"
                aria-hidden="true"
              />
              <span className="fm-drawer-placement-banner-text">{placementIssueSummary}</span>
              {onFindBetterSpot && (
                <button
                  type="button"
                  className="fm-drawer-placement-banner-cta"
                  onClick={() => onFindBetterSpot(flower.id)}
                >
                  <span>{t("plant.findBetterSpotShort")}</span>
                  <ArrowRight size={12} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {/* 3-Tab Underline Switcher */}
          <div className="fm-drawer-tabs" role="tablist" aria-label={t("plant.tabsAria")}>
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
              onClick={() => void handleApplySuggestedName(lastAiResult.suggested_name!)}
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>
                {t("plant.applySuggestedName", {
                  name: lastAiResult.suggested_name,
                })}
              </span>
            </button>
          )}

          {showArchetypeSuggestion && lastAiResult?.suggested_archetype && (
            <button
              type="button"
              className="fm-suggestion-chip"
              data-testid="askai-archetype-suggestion"
              onClick={() => void handleApplySuggestedArchetype(lastAiResult.suggested_archetype!)}
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>
                {t("plant.applySuggestedArchetype", {
                  archetype: t(getArchetypeLabelKey(lastAiResult.suggested_archetype)),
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
                      {spotMatchBadgeLabel && (
                        <span
                          className={`fm-spot-match-badge fm-spot-match-${placementHealth.suitability.band}`}
                          data-testid="drawer-spot-match-badge"
                        >
                          {spotMatchBadgeLabel}
                        </span>
                      )}
                      {flower.sunlight_estimate?.light_level && (
                        <span
                          className={`fm-light-level-badge fm-light-level-${flower.sunlight_estimate.light_level}`}
                        >
                          {t(`plant.lightLevel.${flower.sunlight_estimate.light_level}`)}
                        </span>
                      )}
                    </div>
                    {floor && (
                      <div className="fm-sunlight-header-actions">
                        {onFindBetterSpot && (
                          <button
                            type="button"
                            className="fm-btn fm-btn-compact fm-spot-finder-shortcut"
                            onClick={() => onFindBetterSpot(flower.id)}
                            data-testid="drawer-spot-finder-shortcut"
                          >
                            <Compass size={13} aria-hidden="true" />
                            <span>{t("scene3d.lensSpotFinder")}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="fm-btn fm-btn-compact"
                          disabled={calculatingSun}
                          onClick={() => void handleCalculateSunlight()}
                        >
                          {calculatingSun ? (
                            <Loader2 size={13} className="fm-spin" aria-hidden="true" />
                          ) : (
                            <Sun size={13} aria-hidden="true" />
                          )}
                          <span>
                            {flower.sunlight_estimate
                              ? t("plant.sunlightRecalculate")
                              : t("plant.sunlightCalculate")}
                          </span>
                        </button>
                      </div>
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
                            const { directPct, indirectPct } = computeSunlightBarPercents(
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
                              <div key={labelKey} className="fm-sunlight-bar-item" title={tooltip}>
                                <div className="fm-sunlight-bar-head">
                                  <span className="fm-sunlight-season">{t(labelKey)}</span>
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
                                <div className="fm-sunlight-bar-track" aria-hidden="true">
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

                        {flower.sunlight_estimate.spring_indirect_min !== undefined ? (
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
                      {activeTemp && activeHumidity && <span aria-hidden="true">·</span>}
                      {activeHumidity && (
                        <span className="fm-drawer-climate-item">
                          <Droplets size={13} aria-hidden="true" />
                          <span>{formatClimateReading(activeHumidity)}</span>
                        </span>
                      )}
                    </div>
                  )}

                  {flower.adaptive_watering_enabled &&
                    status?.effective_interval_days !== null &&
                    status?.effective_interval_days !== undefined &&
                    status.adaptive_season && (
                      <div className="fm-adaptive-overview-chip">
                        <Droplets size={13} aria-hidden="true" />
                        <span>
                          {t(
                            status.adaptive_climate_applied
                              ? "plant.adaptiveOverviewHintClimate"
                              : "plant.adaptiveOverviewHint",
                            {
                              effective: Number(status.effective_interval_days.toFixed(1)),
                              season: t(`plant.season.${status.adaptive_season}`),
                            },
                          )}
                        </span>
                      </div>
                    )}
                </section>
              )}

              {/* Care Lifecycle Card */}
              <CareLifecycleCard
                t={t}
                language={language}
                flower={flower}
                status={status}
                noteFormOpen={careNoteFormOpen}
                onNoteFormOpenChange={setCareNoteFormOpen}
                onLogCareEvent={onLogCareEvent}
              />

              {/* Care Guide Card */}
              <section className="fm-care-card" aria-label={t("plant.careCardTitle")}>
                <div className="fm-drawer-section-header">
                  <h3 className="fm-drawer-section-title">{t("plant.careCardTitle")}</h3>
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
                    <p className="fm-care-summary">{flower.care_info.summary}</p>
                    <div className="fm-care-grid">
                      {flower.care_info.light_needs && (
                        <div className="fm-care-row">
                          <Sun size={15} aria-hidden="true" />
                          <span className="fm-care-row-label">{t("plant.careLight")}</span>
                          <span>{flower.care_info.light_needs}</span>
                        </div>
                      )}
                      {flower.care_info.watering_notes && (
                        <div className="fm-care-row">
                          <Droplets size={15} aria-hidden="true" />
                          <span className="fm-care-row-label">{t("plant.careWatering")}</span>
                          <span>{flower.care_info.watering_notes}</span>
                        </div>
                      )}
                      {flower.care_info.soil_needs && (
                        <div className="fm-care-row">
                          <Sprout size={15} aria-hidden="true" />
                          <span className="fm-care-row-label">{t("plant.careSoil")}</span>
                          <span>{flower.care_info.soil_needs}</span>
                        </div>
                      )}
                    </div>

                    {showIntervalSuggestion && (
                      <button
                        type="button"
                        className="fm-suggestion-chip"
                        onClick={() => void handleApplySuggestedInterval(suggestedInterval)}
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
                        <Loader2 size={14} className="fm-spin" aria-hidden="true" />
                      ) : (
                        <Sparkles size={14} aria-hidden="true" />
                      )}
                      <span>{askingAi ? t("plant.askingAi") : t("plant.careAskCta")}</span>
                    </button>
                  </div>
                )}
              </section>

              {/* Unified Care Log Card */}
              <CareLogSection
                t={t}
                language={language}
                flowerId={flower.id}
                wateringHistory={flower.watering_history}
                careHistory={flower.care_history}
                watering={watering}
                onLogWateringWithNote={(note) => handleWaterNow(note)}
                onUnwaterFlower={onUnwaterFlower}
                onDeleteCareEvent={onDeleteCareEvent}
              />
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
              <h3 className="fm-drawer-section-title">{t("plant.scheduleTitle")}</h3>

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
                    value={drafts.interval}
                    onChange={(e) => updateDraft("interval", e.target.value)}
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
                    value={drafts.dueSoon}
                    onChange={(e) => updateDraft("dueSoon", e.target.value)}
                  />
                </label>

                <div className="fm-form-field fm-form-field-full fm-adaptive-toggle-card">
                  <label className="fm-adaptive-toggle-row">
                    <input
                      type="checkbox"
                      checked={drafts.adaptiveWatering}
                      onChange={(e) => updateDraft("adaptiveWatering", e.target.checked)}
                    />
                    <span>{t("plant.adaptiveWateringLabel")}</span>
                  </label>
                  <p className="fm-adaptive-toggle-hint">{t("plant.adaptiveWateringHint")}</p>
                  {drafts.adaptiveWatering &&
                    (adaptivePreview ? (
                      <span className="fm-adaptive-preview-pill">
                        <Droplets size={12} aria-hidden="true" />
                        <span>
                          {t(
                            adaptivePreview.climateApplied
                              ? "plant.adaptiveWateringPreviewClimate"
                              : "plant.adaptiveWateringPreview",
                            {
                              effective: Number(adaptivePreview.effectiveIntervalDays.toFixed(1)),
                              base: Number(adaptivePreview.base.toFixed(1)),
                              season: t(`plant.season.${adaptivePreview.season}`),
                            },
                          )}
                        </span>
                      </span>
                    ) : (
                      <p className="fm-adaptive-toggle-hint">
                        {t("plant.adaptiveWateringNeedsInterval")}
                      </p>
                    ))}
                </div>

                <label className="fm-form-field fm-form-field-full">
                  <span>{t("plant.moistureSensor")}</span>
                  <select
                    className="fm-select"
                    value={drafts.moistureEntity}
                    onChange={(e) => updateDraft("moistureEntity", e.target.value)}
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

                {drafts.moistureEntity && (
                  <label className="fm-form-field fm-form-field-full">
                    <span>
                      {t("plant.moistureThreshold")}
                      {status?.moisture_value !== null && status?.moisture_value !== undefined
                        ? ` · ${t("summary.moisture")}: ${status.moisture_value}%`
                        : ""}
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step={1}
                      className="fm-input"
                      value={drafts.moistureThreshold}
                      onChange={(e) => updateDraft("moistureThreshold", e.target.value)}
                    />
                  </label>
                )}

                <div
                  className={`fm-form-field fm-form-field-full fm-adaptive-toggle-card ${!drafts.moistureEntity ? "is-disabled" : ""}`}
                >
                  <label className="fm-adaptive-toggle-row">
                    <input
                      type="checkbox"
                      checked={Boolean(drafts.moistureEntity) && drafts.autoWaterDetection}
                      disabled={!drafts.moistureEntity}
                      onChange={(e) => updateDraft("autoWaterDetection", e.target.checked)}
                    />
                    <span>{t("plant.autoWaterDetectionLabel")}</span>
                  </label>
                  <p className="fm-adaptive-toggle-hint">
                    {drafts.moistureEntity
                      ? t("plant.autoWaterDetectionHint")
                      : t("plant.autoWaterDetectionNeedsSensor")}
                  </p>
                </div>
              </div>

              <CareLifecycleSetupSection
                t={t}
                flowerId={flower.id}
                fertilizeInterval={drafts.fertilizeInterval}
                fertilizeWinterPause={drafts.fertilizeWinterPause}
                rotateInterval={drafts.rotateInterval}
                quarantineActive={drafts.quarantineActive}
                quarantineNote={drafts.quarantineNote}
                onChangeFertilizeInterval={(val) => updateDraft("fertilizeInterval", val)}
                onChangeFertilizeWinterPause={(val) => updateDraft("fertilizeWinterPause", val)}
                onChangeRotateInterval={(val) => updateDraft("rotateInterval", val)}
                onChangeQuarantineActive={(val) => updateDraft("quarantineActive", val)}
                onChangeQuarantineNote={(val) => updateDraft("quarantineNote", val)}
              />

              <div className="fm-drawer-setup-divider" />

              <h3 className="fm-drawer-section-title">{t("plant.appearanceTitle")}</h3>

              <PlantAppearancePicker
                t={t}
                variant="drawer"
                flowerId={flower.id}
                archetype={drafts.plantArchetype}
                inferredArchetype={inferredArchetype}
                potStyle={drafts.potStyle}
                potColor={drafts.potColor}
                onChangeArchetype={(next) => updateDraft("plantArchetype", next ?? "")}
                onChangePotStyle={(next) => updateDraft("potStyle", next)}
                onChangePotColor={(next) => updateDraft("potColor", next ?? "")}
              />

              <div className="fm-drawer-setup-divider" />

              <h3 className="fm-drawer-section-title">{t("plant.dimensionsTitle")}</h3>

              <div className="fm-form-grid">
                <label className="fm-form-field">
                  <span>{t("inspector.flowerDiameter")}</span>
                  <input
                    type="number"
                    min={MIN_DIAMETER_M}
                    max={MAX_DIAMETER_M}
                    step={0.05}
                    className="fm-input"
                    value={drafts.diameter}
                    onChange={(e) => updateDraft("diameter", e.target.value)}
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
                    value={drafts.height}
                    onChange={(e) => updateDraft("height", e.target.value)}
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
                      value={drafts.z}
                      onChange={(e) => updateDraft("z", e.target.value)}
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
                      const isActive = Math.abs((flower.z ?? 0) - presetM) < 0.01;
                      return (
                        <button
                          key={presetM}
                          type="button"
                          className={`fm-preset-chip ${isActive ? "fm-preset-chip-active" : ""}`}
                          onClick={() => void handleApplyElevationPreset(presetM)}
                        >
                          {t(labelKey)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="fm-drawer-setup-divider" />

              <h3 className="fm-drawer-section-title">{t("plant.nfcSectionTitle")}</h3>

              <div className="fm-form-grid">
                <div className="fm-form-field fm-form-field-full">
                  <label htmlFor={`fm-nfc-input-${flower.id}`}>{t("plant.nfcTagLabel")}</label>
                  <div className="fm-nfc-input-row">
                    <input
                      id={`fm-nfc-input-${flower.id}`}
                      type="text"
                      maxLength={128}
                      className="fm-input"
                      placeholder={t("plant.nfcTagPlaceholder")}
                      value={drafts.nfcTag}
                      onChange={(e) => {
                        updateDraft("nfcTag", e.target.value);
                        setNfcSaveError(null);
                      }}
                    />
                    {drafts.nfcTag && (
                      <button
                        type="button"
                        className="fm-btn fm-btn-compact"
                        onClick={() => {
                          updateDraft("nfcTag", "");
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
                      <span>{scanningNfc ? t("plant.nfcScanCancel") : t("plant.nfcScan")}</span>
                    </button>
                    {scanningNfc && onSimulateTagScan && (
                      <button
                        type="button"
                        className="fm-btn fm-btn-compact"
                        onClick={() => onSimulateTagScan(`nfc-${flower.id.slice(-6)}`)}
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
                      <span>{linkCopied ? t("plant.nfcLinkCopied") : t("plant.nfcCopyLink")}</span>
                    </button>
                  </div>
                  {scanningNfc && (
                    <div className="fm-nfc-listening" role="status">
                      <Loader2 size={13} className="fm-spin" aria-hidden="true" />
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
