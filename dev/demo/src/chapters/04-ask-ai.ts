import type { DemoChapter } from "../types.ts";

export const askAiChapter: DemoChapter = {
  id: "04-ask-ai",
  title: {
    en: "AskAI Plant Doctor",
    de: "AskAI Pflanzen-Doktor",
  },
  subtitle: {
    en: "AI health diagnosis, care tips & sensor/NFC setup",
    de: "KI-Gesundheitsanalyse, Pflegetipps & Sensor-/NFC-Setup",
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

      // Trigger AskAI analysis
      const askAiBtn = page.locator(".fm-drawer-action-ai").first();
      if (await askAiBtn.isVisible() && (await askAiBtn.isEnabled())) {
        await ctx.clickSmooth(askAiBtn, { pauseAfterMs: 1800 });

        // Smoothly scroll the drawer body to show the AI result card
        const drawerBody = page.locator(".fm-drawer-body").first();
        if (await drawerBody.isVisible()) {
          const box = await drawerBody.boundingBox();
          if (box) {
            await ctx.moveToPoint(box.x + box.width * 0.5, box.y + box.height * 0.45, 350);
            await page.mouse.wheel(0, 260);
            await ctx.pause(1100);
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
