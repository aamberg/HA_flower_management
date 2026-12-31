import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { extractErrorMessage } from "../../api/errors";
import type {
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
  RoomClimateReadings,
  UpdatePhotoInput,
  UpsertFlowerInput,
} from "../../api/types";
import { estimatePlantSeasonalSunlight } from "../../geometry/sunlightEstimate";
import type { Translator } from "../../i18n";
import { getEffectivePlantHeightM, selectArchetype } from "../three/plants/plantSizing";
import { FlowerAppearanceTab } from "./FlowerAppearanceTab";
import { FlowerDrawerHeader } from "./FlowerDrawerHeader";
import { FlowerOverviewTab } from "./FlowerOverviewTab";
import { FlowerSetupTab } from "./FlowerSetupTab";
import { formatDrawerStatusPill, resolveFlowerLocationSubtitle } from "./flowerDetailsHelpers";
import {
  AI_DRAFT_FIELDS,
  APPEARANCE_DRAFT_FIELDS,
  commitSavedDraftFields,
  createFlowerDraftState,
  extractFlowerDraftValues,
  type FlowerDraftField,
  type FlowerDraftValues,
  RENAME_DRAFT_FIELDS,
  resetDraftFieldsFromFlower,
  resolveDrawerEscapeAction,
  SETUP_DRAFT_FIELDS,
  setDraftFieldValue,
  syncFlowerDraftState,
} from "./flowerDrawerState";
import {
  buildAppearanceUpsertPayload,
  buildFlowerUpsertPayload,
  buildRenameUpsertPayload,
  buildSetupUpsertPayload,
  computeAdaptiveIntervalPreview,
  extractActiveClimate,
  isIncomingNfcScan,
} from "./flowerUpsertHelpers";
import { PhotoLightbox } from "./PhotoLightbox";
import { PhotoTimeline } from "./PhotoTimeline";
import {
  evaluateFlowerPlacementHealthWithFallback,
  formatPlacementIssueSummary,
  formatSpotMatchBadgeLabel,
} from "./placementHealthHelpers";
import { buildPlantDeepLink, findConflictingNfcTagFlower } from "./plantDeepLink";
import { useFlowerHeroMedia } from "./useFlowerHeroMedia";

export type DrawerTab = "overview" | "appearance" | "photos" | "setup";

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
  onOpenFlowerAi: (flowerId: string) => void;
  aiRefreshSignal?: { flowerId: string; seq: number } | null;
  onFindBetterSpot?: (flowerId: string) => void;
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
  onLogCareEvent,
  onDeleteCareEvent,
  onSnoozeFlower,
  onUnsnoozeFlower,
  onUploadPhoto,
  onUpdatePhoto,
  onDeletePhoto,
  getPhotoUrl,
  onOpenFlowerAi,
  aiRefreshSignal = null,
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
  const [savingTab, setSavingTab] = useState<"appearance" | "setup" | null>(null);
  const savingTabRef = useRef<{ flowerId: string; tab: "appearance" | "setup" } | null>(null);
  const savingAppearance = savingTab === "appearance";
  const savingSetup = savingTab === "setup";
  const [appearanceSaveError, setAppearanceSaveError] = useState<string | null>(null);
  const [calculatingSun, setCalculatingSun] = useState(false);

  const mountedRef = useRef(true);
  const activeFlowerIdRef = useRef(flower.id);
  activeFlowerIdRef.current = flower.id;
  const flowerRef = useRef(flower);
  flowerRef.current = flower;
  const lastHandledAiRefreshSeqRef = useRef<number | null>(null);

  const latestPhoto =
    flower.photos.length > 0 ? flower.photos[flower.photos.length - 1] : undefined;
  const photosNewestFirst = useMemo(() => [...flower.photos].reverse(), [flower.photos]);

  const heroMedia = useFlowerHeroMedia({
    flower,
    latestPhotoId: latestPhoto?.id ?? null,
    mountedRef,
    activeFlowerIdRef,
    getPhotoUrl,
    onUploadPhoto,
  });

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

  useEffect(() => {
    setDraftState((prev) => syncFlowerDraftState(prev, flower));
  }, [flower]);

  // After FlowerAiPopover closes with saved changes, reset only AI-owned draft fields
  // while preserving any unrelated unsaved Setup edits.
  useEffect(() => {
    if (!aiRefreshSignal || lastHandledAiRefreshSeqRef.current === aiRefreshSignal.seq) return;
    if (aiRefreshSignal.flowerId !== flowerRef.current.id) return;
    lastHandledAiRefreshSeqRef.current = aiRefreshSignal.seq;
    setDraftState((prev) => resetDraftFieldsFromFlower(prev, flowerRef.current, AI_DRAFT_FIELDS));
  }, [aiRefreshSignal]);

  // Reset tab, inline rename, and timers when switching plants
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally reset local drawer state on plant change
  useEffect(() => {
    clearLinkCopiedTimer();
    setActiveTab(initialTab);
    setEditingName(false);
    setSnoozeMenuOpen(false);
    setCareNoteFormOpen(false);
    setWatering(false);
    setScanningNfc(false);
    setSavingTab(savingTabRef.current?.flowerId === flower.id ? savingTabRef.current.tab : null);
    setAppearanceSaveError(null);
    setNfcSaveError(null);
    setLinkCopied(false);
  }, [flower.id, initialTab]);

  // Capture incoming NFC tag scan when actively listening
  // biome-ignore lint/correctness/useExhaustiveDependencies: updateDraft only writes the scanned tag field
  useEffect(() => {
    if (isIncomingNfcScan(scanningNfc, lastScannedTag, scanBaselineRef.current)) {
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
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [snoozeMenuOpen]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const action = resolveDrawerEscapeAction({
        heroLightboxOpen: heroMedia.heroLightboxOpen,
        snoozeMenuOpen,
        careNoteFormOpen,
        editingName,
      });
      if (action === "ignore_lightbox") return;
      if (action === "close_snooze_menu") {
        e.preventDefault();
        setSnoozeMenuOpen(false);
      } else if (action === "close_care_note_form") {
        e.preventDefault();
        setCareNoteFormOpen(false);
      } else if (action === "cancel_rename") {
        e.preventDefault();
        setEditingName(false);
        setDraftState((prev) => resetDraftFieldsFromFlower(prev, flower, RENAME_DRAFT_FIELDS));
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, heroMedia.heroLightboxOpen, snoozeMenuOpen, careNoteFormOpen, editingName, flower]);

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

  const handleSaveName = async () => {
    const payload = buildRenameUpsertPayload(flower, drafts.name, drafts.species);
    if (!payload) return;
    const targetFlowerId = flower.id;
    try {
      const saved = await onUpsertFlower(payload);
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId || !saved) return;
      setDraftState((prev) => commitSavedDraftFields(prev, saved, RENAME_DRAFT_FIELDS));
      setEditingName(false);
    } catch {
      // Keep inline rename open on save failure; store error banner surfaces the message
    }
  };

  const handleSaveAppearance = async () => {
    const targetFlowerId = flower.id;
    if (savingTabRef.current?.flowerId === targetFlowerId) return;
    savingTabRef.current = { flowerId: targetFlowerId, tab: "appearance" };
    setSavingTab("appearance");
    setAppearanceSaveError(null);
    try {
      const saved = await onUpsertFlower(buildAppearanceUpsertPayload(flower, drafts));
      if (!mountedRef.current || activeFlowerIdRef.current !== targetFlowerId) return;
      if (saved) {
        setDraftState((prev) => commitSavedDraftFields(prev, saved, APPEARANCE_DRAFT_FIELDS));
      } else {
        setAppearanceSaveError(t("plant.saveError"));
      }
    } catch (err) {
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        setAppearanceSaveError(extractErrorMessage(err));
      }
    } finally {
      if (
        savingTabRef.current?.flowerId === targetFlowerId &&
        savingTabRef.current.tab === "appearance"
      ) {
        savingTabRef.current = null;
      }
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        setSavingTab(null);
      }
    }
  };

  const handleSaveSetup = async () => {
    const targetFlowerId = flower.id;
    if (savingTabRef.current?.flowerId === targetFlowerId) return;
    if (conflictingNfcFlower) {
      setNfcSaveError(t("plant.nfcDuplicateError", { name: conflictingNfcFlower.name }));
      return;
    }
    savingTabRef.current = { flowerId: targetFlowerId, tab: "setup" };
    setSavingTab("setup");
    setNfcSaveError(null);
    try {
      const saved = await onUpsertFlower(buildSetupUpsertPayload(flower, drafts));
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
      if (
        savingTabRef.current?.flowerId === targetFlowerId &&
        savingTabRef.current.tab === "setup"
      ) {
        savingTabRef.current = null;
      }
      if (mountedRef.current && activeFlowerIdRef.current === targetFlowerId) {
        setSavingTab(null);
      }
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
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(fullUrl);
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

  const handleOpenFlowerAi = () => {
    if (!aiAvailable) return;
    onOpenFlowerAi(flower.id);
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

  const handleClearQuarantine = async (): Promise<boolean> => {
    const targetFlowerId = flower.id;
    try {
      const saved = await onUpsertFlower(
        buildFlowerUpsertPayload(flower, { pest_quarantine: null }),
      );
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
      await onUpsertFlower(buildFlowerUpsertPayload(flower, { sunlight_estimate: estimate }));
    } catch {
      // Store error banner surfaces save failure
    } finally {
      if (mountedRef.current) setCalculatingSun(false);
    }
  };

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
  const { activeTemp, activeHumidity, hasClimate } = extractActiveClimate(climate);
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
  const adaptivePreview = useMemo(
    () =>
      computeAdaptiveIntervalPreview(drafts.interval, drafts.adaptiveWatering, climate, location),
    [drafts.interval, drafts.adaptiveWatering, climate, location],
  );

  return (
    <div
      className="fm-drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="fm-drawer" role="dialog" aria-modal="true" aria-label={flower.name}>
        <FlowerDrawerHeader
          t={t}
          flower={flower}
          latestPhoto={latestPhoto}
          heroUrl={heroMedia.heroUrl}
          uploadingHero={heroMedia.uploadingHero}
          heroFileInputRef={heroMedia.heroFileInputRef}
          onHeroFileChange={heroMedia.handleHeroFileChange}
          onOpenHeroLightbox={heroMedia.handleOpenHeroLightbox}
          onClose={onClose}
          editingName={editingName}
          nameDraft={drafts.name}
          speciesDraft={drafts.species}
          onChangeNameDraft={(val) => updateDraft("name", val)}
          onChangeSpeciesDraft={(val) => updateDraft("species", val)}
          onStartEditingName={() => setEditingName(true)}
          onSaveName={handleSaveName}
          onCancelEditingName={() => {
            setEditingName(false);
            setDraftState((prev) => resetDraftFieldsFromFlower(prev, flower, RENAME_DRAFT_FIELDS));
          }}
          stateKey={status?.state ?? "unknown"}
          isSnoozed={Boolean(status?.is_snoozed)}
          statusPillText={formatDrawerStatusPill(t, status, language)}
          locationSubtitle={resolveFlowerLocationSubtitle(
            flower,
            floor,
            roomName || t("summary.unassigned"),
          )}
          onWaterNow={() => handleWaterNow()}
          snoozing={snoozing}
          snoozeMenuOpen={snoozeMenuOpen}
          snoozeMenuRef={snoozeMenuRef}
          onToggleSnoozeMenu={() => setSnoozeMenuOpen((open) => !open)}
          onSnoozeOption={handleSnoozeOption}
          onClearSnooze={handleClearSnooze}
          aiAvailable={aiAvailable}
          onAskAi={handleOpenFlowerAi}
          isQuarantined={Boolean(flower.pest_quarantine?.active)}
          quarantineNote={status?.quarantine_note ?? flower.pest_quarantine?.note ?? null}
          onLogTreatment={() =>
            onLogCareEvent({ flower_id: flower.id, care_type: "pest_treatment" })
          }
          onClearQuarantine={handleClearQuarantine}
          hasPlacementIssue={placementHealth.suitability.has_issue}
          placementIssueSummary={
            placementHealth.suitability.has_issue
              ? formatPlacementIssueSummary(placementHealth.suitability, t)
              : null
          }
          hasCriticalPlacementWarning={placementHealth.suitability.warnings.some(
            (w) => w.severity === "critical",
          )}
          onFindBetterSpot={onFindBetterSpot}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
        />

        <div
          className="fm-drawer-body"
          role="tabpanel"
          id={`fm-drawer-panel-${activeTab}`}
          aria-labelledby={`fm-drawer-tab-${activeTab}`}
        >
          {activeTab === "overview" && (
            <FlowerOverviewTab
              t={t}
              language={language}
              flower={flower}
              floor={floor}
              location={location}
              status={status}
              spotMatchBadgeLabel={formatSpotMatchBadgeLabel(placementHealth.suitability, t)}
              spotSuitabilityBand={placementHealth.suitability.band}
              activeTemp={activeTemp}
              activeHumidity={activeHumidity}
              hasClimate={hasClimate}
              calculatingSun={calculatingSun}
              onCalculateSunlight={handleCalculateSunlight}
              onFindBetterSpot={onFindBetterSpot}
              aiAvailable={aiAvailable}
              onAskAi={handleOpenFlowerAi}
              careNoteFormOpen={careNoteFormOpen}
              onCareNoteFormOpenChange={setCareNoteFormOpen}
              watering={watering}
              onLogCareEvent={onLogCareEvent}
              onLogWateringWithNote={(note) => handleWaterNow(note)}
              onUnwaterFlower={onUnwaterFlower}
              onDeleteCareEvent={onDeleteCareEvent}
            />
          )}

          {activeTab === "appearance" && (
            <FlowerAppearanceTab
              t={t}
              flower={flower}
              drafts={drafts}
              updateDraft={updateDraft}
              inferredArchetype={inferredArchetype}
              savingAppearance={savingAppearance}
              saveDisabled={savingSetup}
              appearanceSaveError={appearanceSaveError}
              onClearAppearanceSaveError={() => setAppearanceSaveError(null)}
              onSaveAppearance={handleSaveAppearance}
            />
          )}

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

          {activeTab === "setup" && (
            <FlowerSetupTab
              t={t}
              flower={flower}
              drafts={drafts}
              updateDraft={updateDraft}
              status={status}
              moistureSensors={moistureSensors}
              adaptivePreview={adaptivePreview}
              conflictingNfcFlower={conflictingNfcFlower}
              nfcSaveError={nfcSaveError}
              onClearNfcSaveError={() => setNfcSaveError(null)}
              scanningNfc={scanningNfc}
              onToggleScanNfc={handleToggleScanNfc}
              onSimulateTagScan={onSimulateTagScan}
              linkCopied={linkCopied}
              onCopyPlantLink={handleCopyPlantLink}
              savingSetup={savingSetup}
              saveDisabled={savingAppearance}
              onSaveSetup={handleSaveSetup}
            />
          )}
        </div>
      </aside>

      {heroMedia.heroLightboxOpen && latestPhoto && (
        <PhotoLightbox
          t={t}
          language={language}
          photos={photosNewestFirst}
          activePhotoId={heroMedia.heroLightboxId ?? latestPhoto.id}
          fullImageUrl={heroMedia.heroLightboxUrl || heroMedia.heroUrl}
          thumbUrls={heroMedia.heroThumbUrls}
          onSelectPhoto={heroMedia.setHeroLightboxId}
          onClose={() => heroMedia.setHeroLightboxOpen(false)}
        />
      )}
    </div>
  );
}
