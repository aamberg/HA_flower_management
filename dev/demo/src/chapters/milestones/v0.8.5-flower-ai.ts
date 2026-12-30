import type { DemoChapter } from "../../types.ts";

export const v085FlowerAiChapter: DemoChapter = {
  id: "v0.8.5-flower-ai",
  title: {
    en: "v0.8.5 — Flower AI & Mass Actions",
    de: "v0.8.5 — Flower AI & Massenaktionen",
  },
  subtitle: {
    en: "Care filter pill, batch AI queue & hint re-analysis",
    de: "Pflege-Filter-Pill, Massen-KI-Warteschlange & Hinweis-Analyse",
  },
  trimStartSec: 0.9,
  async run(ctx) {
    const { page, lang } = ctx;

    // 1. Open Care view and introduce the new CareFilterSelector pill
    await ctx.selectTopTab(1);
    await ctx.showCaption(this.title[lang], this.subtitle[lang]);
    await ctx.pause(1300);

    const filterTrigger = page.locator(".fm-care-filter-trigger");
    await filterTrigger.waitFor({ state: "visible", timeout: 10_000 });
    await ctx.showCaption(
      lang === "de" ? "Neuer Filter-Dropdown-Pill" : "New Care Filter Pill",
      lang === "de"
        ? "Status-Filter mit Zählern & direkter Massen-KI-Auswahl"
        : "Compact status dropdown with counts & Mass AI Action",
    );
    await ctx.clickSmooth(filterTrigger, { durationMs: 420, pauseAfterMs: 1400 });

    const massAiOption = page.locator(".fm-care-filter-option.is-mass-ai");
    await massAiOption.waitFor({ state: "visible", timeout: 5_000 });
    await ctx.moveTo(massAiOption, 420);
    await ctx.pause(700);
    await ctx.clickSmooth(massAiOption, { durationMs: 260, pauseAfterMs: 1100 });

    // 2. Select multiple plants in Mass AI Action mode
    await ctx.showCaption(
      lang === "de" ? "Massen-KI-Auswahl" : "Mass AI Action Selection",
      lang === "de"
        ? "Pflanzen einzeln oder pro Raum & Zone auswählen"
        : "Pick plants individually or toggle entire rooms & zones",
    );

    const pickPlant = async (nameRegex: RegExp, pauseAfterMs: number) => {
      const row = page.locator(".fm-mass-ai-row-btn", { hasText: nameRegex }).first();
      if ((await row.count()) > 0 && (await row.isVisible())) {
        await ctx.clickSmooth(row, { durationMs: 380, pauseAfterMs });
      }
    };

    await pickPlant(/monstera/i, 850);
    await pickPlant(/fiddle leaf/i, 850);
    await pickPlant(/boston fern/i, 1250);

    // Fallback if seed names differ
    const askSelectedBtn = page.locator(".fm-mass-ai-bar-submit");
    if (!(await askSelectedBtn.isVisible())) {
      const rows = page.locator(".fm-mass-ai-row-btn");
      const count = Math.min(3, await rows.count());
      for (let i = 0; i < count; i++) {
        await ctx.clickSmooth(rows.nth(i), { durationMs: 350, pauseAfterMs: 700 });
      }
    }

    await askSelectedBtn.waitFor({ state: "visible", timeout: 5_000 });
    await ctx.pause(600);
    await ctx.clickSmooth(askSelectedBtn, { durationMs: 440, pauseAfterMs: 450 });

    // 3. Flower AI Accordion Popover — sequential queue, selective save & Ask again
    const popover = page.locator(".fm-ai-popover");
    await popover.waitFor({ state: "visible", timeout: 10_000 });
    await ctx.showCaption(
      lang === "de" ? "Flower AI Akkordeon-Warteschlange" : "Flower AI Accordion Queue",
      lang === "de"
        ? "Sequenzielle Analyse mit Live-Status & selektivem Speichern"
        : "Sequential analysis with live status pills & selective Save",
    );

    // Wait briefly so viewers see the analyzing spinner & queued items
    await ctx.pause(650);

    // Wait for first item (Monstera) to finish analyzing
    const monsteraSection = page.locator(".fm-ai-item", { hasText: /monstera/i }).first();
    const firstSection = (await monsteraSection.count()) > 0
      ? monsteraSection
      : page.locator(".fm-ai-item").first();

    await firstSection.locator(".fm-ai-status-finished").waitFor({ state: "visible", timeout: 15_000 });
    await ctx.pause(550);

    // Expand Monstera accordion item smoothly (batch items start collapsed)
    const firstHeader = firstSection.locator(".fm-ai-item-header");
    if ((await firstHeader.getAttribute("aria-expanded")) !== "true") {
      await ctx.clickSmooth(firstHeader, { durationMs: 420, pauseAfterMs: 2200 });
    }

    // Highlight selective opt-in override checkbox
    const overrideTiles = firstSection.locator(".fm-ai-override-tile");
    if ((await overrideTiles.count()) > 0) {
      const targetTile = (await overrideTiles.count()) > 1 ? overrideTiles.nth(1) : overrideTiles.first();
      await ctx.clickSmooth(targetTile, { durationMs: 380, pauseAfterMs: 900 });
    }

    // Scroll inside the popover body slightly to reveal notes and action footer
    const askAgainBtn = firstSection.locator(".fm-ai-btn-ask-outline");
    await askAgainBtn.scrollIntoViewIfNeeded();
    await ctx.pause(850);

    // Open layered "Ask again" sub-popover and refine species hint
    await ctx.showCaption(
      lang === "de" ? "Erneut fragen mit Hinweisen" : "Ask Again with Hints",
      lang === "de"
        ? "Name oder Art präzisieren & sofort priorisiert neu analysieren"
        : "Refine name or species & priority-requeue immediately",
    );
    await ctx.clickSmooth(askAgainBtn, { durationMs: 400, pauseAfterMs: 1100 });

    const askAgainDialog = page.locator(".fm-ask-again-dialog");
    await askAgainDialog.waitFor({ state: "visible", timeout: 5_000 });

    const speciesInput = askAgainDialog.locator(".fm-ask-again-input").nth(1);
    await ctx.clickSmooth(speciesInput, { durationMs: 360, pauseAfterMs: 250 });
    await speciesInput.fill("");
    await speciesInput.type("Monstera Thai Constellation", { delay: 32 });
    await ctx.pause(850);

    const submitAskAgain = askAgainDialog.locator(".fm-ai-btn-ask-solid");
    await ctx.clickSmooth(submitAskAgain, { durationMs: 380, pauseAfterMs: 550 });

    // Wait for the priority-requeued Monstera analysis to finish
    await firstSection.locator(".fm-ai-status-finished").waitFor({ state: "visible", timeout: 15_000 });
    await ctx.pause(450);

    // Expand updated Monstera card to show the updated species diff
    if ((await firstHeader.getAttribute("aria-expanded")) !== "true") {
      await ctx.clickSmooth(firstHeader, { durationMs: 380, pauseAfterMs: 1800 });
    }

    // Save Monstera result
    const saveBtn = firstSection.locator(".fm-ai-btn-save");
    await saveBtn.scrollIntoViewIfNeeded();
    await ctx.pause(450);
    await ctx.clickSmooth(saveBtn, { durationMs: 380, pauseAfterMs: 1000 });

    // Briefly expand Fiddle Leaf Fig to showcase smooth accordion transition
    const figSection = page.locator(".fm-ai-item", { hasText: /fiddle leaf/i }).first();
    if ((await figSection.count()) > 0 && (await figSection.isVisible())) {
      const figFinished = figSection.locator(".fm-ai-status-finished");
      await figFinished.waitFor({ state: "visible", timeout: 15_000 });
      const figHeader = figSection.locator(".fm-ai-item-header");
      await ctx.clickSmooth(figHeader, { durationMs: 380, pauseAfterMs: 1400 });
    }

    // Showcase safe dismissal confirmation bar before discarding remaining items
    await ctx.showCaption(
      lang === "de" ? "Sicherer Schließen-Dialog" : "Safe Dismissal Confirmation",
      lang === "de"
        ? "Schützt vor versehentlichem Verlust ungespeicherter Ergebnisse"
        : "Guards against losing pending or unsaved AI results",
    );
    const closePopoverBtn = popover.locator(".fm-ai-close-btn").first();
    await ctx.clickSmooth(closePopoverBtn, { durationMs: 380, pauseAfterMs: 1400 });

    const discardBtn = popover.locator(".fm-ai-btn-danger");
    if (await discardBtn.isVisible()) {
      await ctx.clickSmooth(discardBtn, { durationMs: 380, pauseAfterMs: 600 });
    }

    // 4. Switch filter back and open Fiddle Leaf Fig drawer for single-flower AskAI
    await ctx.showCaption(
      lang === "de" ? "Einzelpflanzen-AskAI im Drawer" : "Single-Flower AskAI",
      lang === "de"
        ? "Drawer & Pflegeleitfaden öffnen dasselbe Flower AI Popover"
        : "Drawer & Care Guide now launch the same Flower AI popover",
    );
    await ctx.clickSmooth(filterTrigger, { durationMs: 380, pauseAfterMs: 550 });
    const firstOption = page.locator(".fm-care-filter-option").first();
    await ctx.clickSmooth(firstOption, { durationMs: 340, pauseAfterMs: 700 });

    const figRow = page.locator(".fm-careview-row-main", { hasText: /fiddle leaf/i }).first();
    const targetRow = (await figRow.count()) > 0
      ? figRow
      : page.locator(".fm-careview-row-main").first();
    await ctx.clickSmooth(targetRow, { durationMs: 420, pauseAfterMs: 950 });

    const drawerAskAi = page.locator(".fm-drawer-action-ai").first();
    await drawerAskAi.waitFor({ state: "visible", timeout: 10_000 });
    await ctx.clickSmooth(drawerAskAi, { durationMs: 400, pauseAfterMs: 450 });

    // Single-flower mode auto-expands when finished
    const singlePopover = page.locator(".fm-ai-popover");
    await singlePopover.locator(".fm-ai-status-finished").waitFor({ state: "visible", timeout: 15_000 });
    await ctx.pause(2100);

    const singleSave = singlePopover.locator(".fm-ai-btn-save").first();
    await ctx.clickSmooth(singleSave, { durationMs: 380, pauseAfterMs: 1400 });

    // Briefly pause on the newly populated drawer care guide before closing
    const drawerClose = page.locator(".fm-drawer-close-btn").first();
    if (await drawerClose.isVisible()) {
      await ctx.clickSmooth(drawerClose, { durationMs: 380, pauseAfterMs: 450 });
    }

    await ctx.hideCaption();
    await ctx.pause(350);
  },
};
