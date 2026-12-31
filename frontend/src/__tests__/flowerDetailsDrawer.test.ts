import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Flower } from "../api/types";
import { FlowerDetailsDrawer, type DrawerTab } from "../components/plant/FlowerDetailsDrawer";
import { FlowerDrawerHeader } from "../components/plant/FlowerDrawerHeader";
import { FlowerOverviewTab } from "../components/plant/FlowerOverviewTab";
import { createTranslator } from "../i18n";

const tEn = createTranslator("en");
const tDe = createTranslator("de");

function makeFlower(overrides: Partial<Flower> = {}): Flower {
  return {
    id: "flower-1",
    data_version: 1,
    floor_id: "floor-1",
    room_id: "room-1",
    zone_id: null,
    name: "Monstera",
    species: "Monstera deliciosa",
    x: 1,
    y: 2,
    z: 0,
    diameter_m: 0.35,
    height_m: 0.8,
    watering_interval_days: 7,
    due_soon_hours: 24,
    moisture_entity_id: null,
    moisture_low_threshold: null,
    watering_history: [],
    care_history: [],
    photos: [],
    care_info: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T10:00:00Z",
    ...overrides,
  };
}

const noopAsync = async () => undefined;
const noopAsyncNull = async () => null;
const noopAsyncBool = async () => false;

function renderDrawer(
  flower: Flower,
  opts: {
    aiAvailable?: boolean;
    lang?: "en" | "de";
    initialTab?: DrawerTab;
    onOpenFlowerAi?: (flowerId: string) => void;
  } = {},
): string {
  const t = opts.lang === "de" ? tDe : tEn;
  return renderToStaticMarkup(
    createElement(FlowerDetailsDrawer, {
      t,
      language: opts.lang ?? "en",
      flower,
      roomName: "Living Room",
      status: undefined,
      aiAvailable: opts.aiAvailable ?? true,
      moistureSensors: [],
      initialTab: opts.initialTab,
      onClose: () => undefined,
      onUpsertFlower: noopAsyncNull,
      onWaterFlower: noopAsyncBool,
      onUnwaterFlower: noopAsync,
      onLogCareEvent: noopAsyncNull,
      onDeleteCareEvent: noopAsync,
      onSnoozeFlower: noopAsync,
      onUnsnoozeFlower: noopAsync,
      onUploadPhoto: noopAsync,
      onUpdatePhoto: noopAsync,
      onDeletePhoto: noopAsync,
      getPhotoUrl: async () => "",
      onOpenFlowerAi: opts.onOpenFlowerAi ?? (() => undefined),
    }),
  );
}

describe("FlowerDetailsDrawer Flower AI popover integration", () => {
  it("renders enabled AskAI header button and empty CareGuideCard CTA when AI is available", () => {
    const html = renderDrawer(makeFlower({ care_info: null }), { aiAvailable: true });
    expect(html).toContain("fm-drawer-action-ai");
    expect(html).toContain("AskAI");
    expect(html).toContain("Ask AI for Care Guide");
    expect(html).not.toContain("fm-suggestion-chip");
    expect(html).not.toContain("fm-error-bar");
    expect(html).not.toContain("askai-archetype-suggestion");
  });

  it("disables AskAI header button and empty CareGuideCard CTA with unavailable title when AI is unavailable", () => {
    const htmlEn = renderDrawer(makeFlower({ care_info: null }), {
      aiAvailable: false,
      lang: "en",
    });
    expect(htmlEn).toMatch(
      /<button[^>]*class="fm-btn-ai fm-drawer-action-ai"[^>]*disabled=""[^>]*title="AskAI is not configured in Home Assistant\."/,
    );
    expect(htmlEn).toMatch(
      /<button[^>]*class="fm-btn-ai"[^>]*disabled=""[^>]*title="AskAI is not configured in Home Assistant\."/,
    );

    const htmlDe = renderDrawer(makeFlower({ care_info: null }), {
      aiAvailable: false,
      lang: "de",
    });
    expect(htmlDe).toMatch(
      /<button[^>]*class="fm-btn-ai fm-drawer-action-ai"[^>]*disabled=""[^>]*title="AskAI ist in Home Assistant nicht konfiguriert\."/,
    );
    expect(htmlDe).toMatch(
      /<button[^>]*class="fm-btn-ai"[^>]*disabled=""[^>]*title="AskAI ist in Home Assistant nicht konfiguriert\."/,
    );
    expect(htmlDe).toContain("KI nach Pflegehinweisen fragen");
  });

  it("does not render legacy inline interval suggestion chip when saved care_info suggests a different interval", () => {
    const flower = makeFlower({
      watering_interval_days: 7,
      care_info: {
        summary: "Bright indirect light.",
        light_needs: "Indirect",
        watering_notes: "Every 10 days",
        soil_needs: "Well-draining",
        suggested_watering_interval_days: 10,
        source: "ai",
        language: "en",
        updated_at: "2026-01-01T10:00:00Z",
      },
    });
    const html = renderDrawer(flower, { aiAvailable: true });
    expect(html).toContain("Bright indirect light.");
    expect(html).not.toContain("fm-suggestion-chip");
    expect(html).not.toContain("Apply 10 days");
    expect(html).not.toContain("fm-error-bar");
  });

  it("forwards synchronous onAskAi callbacks on header and overview components", () => {
    const headerAsk = vi.fn();
    const headerEl = FlowerDrawerHeader({
      t: tEn,
      flower: makeFlower(),
      latestPhoto: undefined,
      heroUrl: "",
      uploadingHero: false,
      heroFileInputRef: createRef<HTMLInputElement>(),
      onHeroFileChange: noopAsync,
      onOpenHeroLightbox: () => undefined,
      onClose: () => undefined,
      editingName: false,
      nameDraft: "Monstera",
      speciesDraft: "",
      onChangeNameDraft: () => undefined,
      onChangeSpeciesDraft: () => undefined,
      onStartEditingName: () => undefined,
      onSaveName: noopAsync,
      onCancelEditingName: () => undefined,
      stateKey: "ok",
      isSnoozed: false,
      statusPillText: "Healthy",
      locationSubtitle: "Living Room",
      onWaterNow: noopAsyncBool,
      snoozing: false,
      snoozeMenuOpen: false,
      snoozeMenuRef: createRef<HTMLDivElement>(),
      onToggleSnoozeMenu: () => undefined,
      onSnoozeOption: noopAsync,
      onClearSnooze: noopAsync,
      aiAvailable: true,
      onAskAi: headerAsk,
      isQuarantined: false,
      quarantineNote: null,
      onLogTreatment: noopAsyncNull,
      onClearQuarantine: noopAsyncBool,
      hasPlacementIssue: false,
      placementIssueSummary: null,
      hasCriticalPlacementWarning: false,
      activeTab: "overview",
      onChangeTab: () => undefined,
    });
    expect(headerEl).toBeTruthy();

    const overviewHtml = renderToStaticMarkup(
      createElement(FlowerOverviewTab, {
        t: tEn,
        language: "en",
        flower: makeFlower({ care_info: null }),
        status: undefined,
        spotMatchBadgeLabel: null,
        spotSuitabilityBand: "good",
        activeTemp: null,
        activeHumidity: null,
        hasClimate: false,
        calculatingSun: false,
        onCalculateSunlight: noopAsync,
        aiAvailable: true,
        onAskAi: () => undefined,
        careNoteFormOpen: false,
        onCareNoteFormOpenChange: () => undefined,
        watering: false,
        onLogCareEvent: noopAsyncNull,
        onLogWateringWithNote: noopAsyncBool,
        onUnwaterFlower: noopAsync,
        onDeleteCareEvent: noopAsync,
      }),
    );
    expect(overviewHtml).toContain("Ask AI for Care Guide");
    expect(overviewHtml).not.toContain("fm-suggestion-chip");
    expect(headerAsk).not.toHaveBeenCalled();
  });

  it("renders drawer tabs in Overview | Appearance | Photos | Setup order (EN & DE) and separates tab contents", () => {
    const htmlEn = renderDrawer(makeFlower({ z: 0.75 }), { lang: "en", initialTab: "appearance" });
    const overviewIdx = htmlEn.indexOf('id="fm-drawer-tab-overview"');
    const appearanceIdx = htmlEn.indexOf('id="fm-drawer-tab-appearance"');
    const photosIdx = htmlEn.indexOf('id="fm-drawer-tab-photos"');
    const setupIdx = htmlEn.indexOf('id="fm-drawer-tab-setup"');
    expect(overviewIdx).toBeGreaterThan(-1);
    expect(overviewIdx).toBeLessThan(appearanceIdx);
    expect(appearanceIdx).toBeLessThan(photosIdx);
    expect(photosIdx).toBeLessThan(setupIdx);

    expect(htmlEn).toContain("Appearance");
    expect(htmlEn).toContain("Physical Dimensions");
    expect(htmlEn).toContain("Save Appearance");
    expect(htmlEn).toContain('aria-pressed="true" class="fm-preset-chip fm-preset-chip-active"');

    const htmlDe = renderDrawer(makeFlower(), { lang: "de", initialTab: "appearance" });
    expect(htmlDe).toContain("Aussehen");
    expect(htmlDe).toContain("Aussehen speichern");
    expect(htmlDe).toContain("Übersicht");
    expect(htmlDe).toContain("Einrichtung");

    const setupHtml = renderDrawer(makeFlower(), { lang: "en", initialTab: "setup" });
    expect(setupHtml).toContain("Watering &amp; Soil Moisture");
    expect(setupHtml).toContain("Save Settings");
    expect(setupHtml).not.toContain("Physical Dimensions");
    expect(setupHtml).not.toContain("fm-preset-chip");
    expect(setupHtml).not.toContain("fm-appearance-picker");
    expect(setupHtml).not.toContain("Save Appearance");
    expect(setupHtml).not.toContain("Pot style");
  });
});
