import type { DemoChapter } from "../types.ts";

export const askAiChapter: DemoChapter = {
  id: "04-ask-ai",
  title: {
    en: "AskAI Plant Doctor",
    de: "AskAI Pflanzen-Doktor",
  },
  subtitle: {
    en: "Flower AI popover, selective Save & sensor/NFC setup",
    de: "Flower AI Popover, selektives Speichern & Sensor-/NFC-Setup",
  },
  trimStartSec: 0.9,
  async run(ctx) {
    const { page, lang } = ctx;
    await ctx.selectTopTab(1);
    await ctx.showCaption(this.title[lang], this.subtitle[lang]);
    await ctx.pause(700);

    // Open first plant row
    const firstPlant = page.locator(".fm-careview-row-main").first();
    if (await firstPlant.isVisible()) {
      await ctx.clickSmooth(firstPlant, { pauseAfterMs: 750 });

      // Trigger AskAI → opens the unified FlowerAiPopover in single-flower mode
      const askAiBtn = page.locator(".fm-drawer-action-ai").first();
      if ((await askAiBtn.isVisible()) && (await askAiBtn.isEnabled())) {
        await ctx.clickSmooth(askAiBtn, { pauseAfterMs: 450 });

        const popover = page.locator(".fm-ai-popover");
        if (await popover.isVisible({ timeout: 5_000 }).catch(() => false)) {
          await popover
            .locator(".fm-ai-status-finished")
            .waitFor({ state: "visible", timeout: 15_000 })
            .catch(() => {});
          await ctx.pause(1800);

          const saveBtn = popover.locator(".fm-ai-btn-save").first();
          if (await saveBtn.isVisible()) {
            await ctx.clickSmooth(saveBtn, { pauseAfterMs: 1100 });
          } else {
            const closePopover = popover.locator(".fm-ai-close-btn").first();
            if (await closePopover.isVisible()) {
              await ctx.clickSmooth(closePopover, { pauseAfterMs: 400 });
            }
          }
        }
      }

      // Peek at the Setup tab (sensors, adaptive watering, NFC tag binding)
      const setupTab = page.locator("#fm-drawer-tab-setup");
      if (await setupTab.isVisible()) {
        await ctx.showCaption(
          lang === "de" ? "Sensoren & NFC-Tags" : "Sensors & NFC Tags",
          lang === "de"
            ? "Bodenfeuchte, Klima-Sensoren & NFC-Schnellzugriff"
            : "Soil moisture, climate sensors & NFC tap-to-water",
        );
        await ctx.clickSmooth(setupTab, { pauseAfterMs: 1800 });
      }

      const closeBtn = page.locator(".fm-drawer-close-btn").first();
      if (await closeBtn.isVisible()) {
        await ctx.clickSmooth(closeBtn, { pauseAfterMs: 450 });
      }
    }

    await ctx.hideCaption();
    await ctx.pause(300);
  },
};
