import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  ChevronDown,
  Clock,
  Loader2,
  Maximize2,
  Pencil,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import type { ChangeEvent, RefObject } from "react";
import type { CareEvent, Flower } from "../../api/types";
import type { Translator } from "../../i18n";
import type { DrawerTab } from "./FlowerDetailsDrawer";
import { QuarantineBanner } from "./QuarantineBanner";
import { WaterNowButton } from "./WaterNowButton";

export interface FlowerDrawerHeaderProps {
  t: Translator;
  flower: Flower;
  latestPhoto: Flower["photos"][number] | undefined;
  heroUrl: string;
  uploadingHero: boolean;
  heroFileInputRef: RefObject<HTMLInputElement | null>;
  onHeroFileChange: (e: ChangeEvent<HTMLInputElement>) => Promise<void>;
  onOpenHeroLightbox: () => void;
  onClose: () => void;
  editingName: boolean;
  nameDraft: string;
  speciesDraft: string;
  onChangeNameDraft: (value: string) => void;
  onChangeSpeciesDraft: (value: string) => void;
  onStartEditingName: () => void;
  onSaveName: () => Promise<void>;
  onCancelEditingName: () => void;
  stateKey: string;
  isSnoozed: boolean;
  statusPillText: string;
  locationSubtitle: string;
  onWaterNow: () => Promise<boolean>;
  snoozing: boolean;
  snoozeMenuOpen: boolean;
  snoozeMenuRef: RefObject<HTMLDivElement | null>;
  onToggleSnoozeMenu: () => void;
  onSnoozeOption: (days: number) => Promise<void>;
  onClearSnooze: () => Promise<void>;
  aiAvailable: boolean;
  onAskAi: () => void;
  isQuarantined: boolean;
  quarantineNote: string | null;
  onLogTreatment: () => Promise<CareEvent | null>;
  onClearQuarantine: () => Promise<boolean>;
  hasPlacementIssue: boolean;
  placementIssueSummary: string | null;
  hasCriticalPlacementWarning: boolean;
  onFindBetterSpot?: (flowerId: string) => void;
  activeTab: DrawerTab;
  onChangeTab: (tab: DrawerTab) => void;
}

interface HeroPhotoBannerProps {
  t: Translator;
  flowerName: string;
  hasHeroPhoto: boolean;
  heroUrl: string;
  uploadingHero: boolean;
  heroFileInputRef: RefObject<HTMLInputElement | null>;
  onHeroFileChange: (e: ChangeEvent<HTMLInputElement>) => Promise<void>;
  onOpenHeroLightbox: () => void;
  onClose: () => void;
}

function HeroPhotoBanner({
  t,
  flowerName,
  hasHeroPhoto,
  heroUrl,
  uploadingHero,
  heroFileInputRef,
  onHeroFileChange,
  onOpenHeroLightbox,
  onClose,
}: HeroPhotoBannerProps) {
  return (
    <div className="fm-drawer-hero">
      {hasHeroPhoto ? (
        <>
          <button
            type="button"
            className="fm-drawer-hero-photo-btn"
            title={t("plant.photoOpenFullscreen")}
            aria-label={t("plant.photoOpenFullscreen")}
            onClick={onOpenHeroLightbox}
          >
            <img src={heroUrl} alt={flowerName} />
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
        className={`fm-drawer-close-btn ${hasHeroPhoto ? "is-over-photo" : ""}`}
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
        onChange={(e) => void onHeroFileChange(e)}
      />
    </div>
  );
}

export function FlowerDrawerHeader({
  t,
  flower,
  latestPhoto,
  heroUrl,
  uploadingHero,
  heroFileInputRef,
  onHeroFileChange,
  onOpenHeroLightbox,
  onClose,
  editingName,
  nameDraft,
  speciesDraft,
  onChangeNameDraft,
  onChangeSpeciesDraft,
  onStartEditingName,
  onSaveName,
  onCancelEditingName,
  stateKey,
  isSnoozed,
  statusPillText,
  locationSubtitle,
  onWaterNow,
  snoozing,
  snoozeMenuOpen,
  snoozeMenuRef,
  onToggleSnoozeMenu,
  onSnoozeOption,
  onClearSnooze,
  aiAvailable,
  onAskAi,
  isQuarantined,
  quarantineNote,
  onLogTreatment,
  onClearQuarantine,
  hasPlacementIssue,
  placementIssueSummary,
  hasCriticalPlacementWarning,
  onFindBetterSpot,
  activeTab,
  onChangeTab,
}: FlowerDrawerHeaderProps) {
  const hasHeroPhoto = Boolean(latestPhoto && heroUrl);

  return (
    <header className="fm-drawer-sticky-header">
      {/* Decorative grab-bar pill (visible on mobile < 768px only) */}
      <div className="fm-drawer-sheet-handle" aria-hidden="true" />

      <HeroPhotoBanner
        t={t}
        flowerName={flower.name}
        hasHeroPhoto={hasHeroPhoto}
        heroUrl={heroUrl}
        uploadingHero={uploadingHero}
        heroFileInputRef={heroFileInputRef}
        onHeroFileChange={onHeroFileChange}
        onOpenHeroLightbox={onOpenHeroLightbox}
        onClose={onClose}
      />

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
              onChange={(e) => onChangeNameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void onSaveName();
              }}
            />
            <input
              type="text"
              className="fm-input"
              value={speciesDraft}
              placeholder={t("plant.speciesPlaceholder")}
              aria-label={t("inspector.flowerSpecies")}
              onChange={(e) => onChangeSpeciesDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void onSaveName();
              }}
            />
            <div className="fm-quickmenu-rename-actions">
              <button
                type="button"
                className="fm-btn fm-btn-primary"
                onClick={() => void onSaveName()}
              >
                <Check size={14} aria-hidden="true" />
                <span>{t("floors.saveName")}</span>
              </button>
              <button type="button" className="fm-btn" onClick={onCancelEditingName}>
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
                  onClick={onStartEditingName}
                >
                  <Pencil size={13} />
                </button>
              </div>
              <span className={`fm-pill ${isSnoozed ? "fm-pill-snoozed" : `fm-pill-${stateKey}`}`}>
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
            await onWaterNow();
          }}
        />

        <div className="fm-drawer-snooze-wrap" ref={snoozeMenuRef}>
          <button
            type="button"
            className={`fm-btn fm-btn-secondary fm-drawer-action-snooze ${isSnoozed ? "is-snoozed" : ""}`}
            disabled={snoozing}
            aria-haspopup="menu"
            aria-expanded={snoozeMenuOpen}
            onClick={onToggleSnoozeMenu}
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
            <div className="fm-drawer-snooze-menu" role="menu" aria-label={t("plant.stillMoist")}>
              {[1, 2, 3].map((days) => (
                <button
                  key={days}
                  type="button"
                  role="menuitem"
                  className="fm-drawer-snooze-item"
                  onClick={() => void onSnoozeOption(days)}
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
                    onClick={() => void onClearSnooze()}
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
          disabled={!aiAvailable}
          title={aiAvailable ? t("plant.askAi") : t("plant.aiUnavailable")}
          onClick={onAskAi}
        >
          <Sparkles size={14} aria-hidden="true" />
          <span>{t("plant.askAi")}</span>
        </button>
      </div>

      {isQuarantined && (
        <QuarantineBanner
          t={t}
          flowerId={flower.id}
          note={quarantineNote}
          onLogTreatment={onLogTreatment}
          onClearQuarantine={onClearQuarantine}
        />
      )}

      {hasPlacementIssue && placementIssueSummary && (
        <div
          className={`fm-drawer-placement-banner ${hasCriticalPlacementWarning ? "is-critical" : ""}`}
          role="status"
          data-testid="drawer-placement-warning"
        >
          <AlertTriangle size={14} className="fm-drawer-placement-banner-icon" aria-hidden="true" />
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

      {/* Segmented Tab Switcher */}
      <div className="fm-drawer-tabs" role="tablist" aria-label={t("plant.tabsAria")}>
        <button
          type="button"
          role="tab"
          id="fm-drawer-tab-overview"
          aria-selected={activeTab === "overview"}
          aria-controls="fm-drawer-panel-overview"
          className={`fm-drawer-tab ${activeTab === "overview" ? "fm-drawer-tab-active" : ""}`}
          onClick={() => onChangeTab("overview")}
        >
          {t("plant.tabOverview")}
        </button>
        <button
          type="button"
          role="tab"
          id="fm-drawer-tab-appearance"
          aria-selected={activeTab === "appearance"}
          aria-controls="fm-drawer-panel-appearance"
          className={`fm-drawer-tab ${activeTab === "appearance" ? "fm-drawer-tab-active" : ""}`}
          onClick={() => onChangeTab("appearance")}
        >
          {t("plant.tabAppearance")}
        </button>
        <button
          type="button"
          role="tab"
          id="fm-drawer-tab-photos"
          aria-selected={activeTab === "photos"}
          aria-controls="fm-drawer-panel-photos"
          className={`fm-drawer-tab ${activeTab === "photos" ? "fm-drawer-tab-active" : ""}`}
          onClick={() => onChangeTab("photos")}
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
          onClick={() => onChangeTab("setup")}
        >
          {t("plant.tabSetup")}
        </button>
      </div>
    </header>
  );
}
