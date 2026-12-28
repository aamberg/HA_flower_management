import type { DemoChapter } from "../types.ts";

export const carePhotosChapter: DemoChapter = {
  id: "03-care-photos",
  title: {
    en: "Care Dashboard & Photo Timeline",
    de: "Pflege-Dashboard & Foto-Zeitleiste",
  },
  subtitle: {
    en: "7-day forecast, one-tap watering & growth milestones",
    de: "7-Tage-Vorschau, Gießen per Klick & Wachstums-Meilensteine",
  },
  trimStartSec: 0.9,
  async run(ctx) {
    const { page, lang } = ctx;
    await ctx.selectTopTab(1);
    await ctx.showCaption(this.title[lang], this.subtitle[lang]);
    await ctx.pause(1100);

    // Click through "Overdue" and back to "All Due" (never hitting empty "Snoozed 0")
    const chips = page.locator(".fm-careview-chip");
    if ((await chips.count()) > 1) {
      await ctx.clickSmooth(chips.nth(1), { pauseAfterMs: 850 });
      await ctx.clickSmooth(chips.nth(3), { pauseAfterMs: 850 });
    }

    // Open Monstera (which has seeded status photos & milestones), falling back to the first row
    const monsteraRow = page.locator(".fm-careview-row-main", { hasText: /monstera/i }).first();
    const targetPlant = (await monsteraRow.count()) > 0
      ? monsteraRow
      : page.locator(".fm-careview-row-main").first();

    if (await targetPlant.isVisible()) {
      await ctx.clickSmooth(targetPlant, { pauseAfterMs: 900 });

      // Trigger the animated Water Now button
      const waterBtn = page.locator(".fm-drawer-action-water").first();
      if (await waterBtn.isVisible()) {
        await ctx.clickSmooth(waterBtn, { pauseAfterMs: 1100 });
      }

      // Switch to Photos tab to showcase chronological status photos & milestones
      const photosTab = page.locator("#fm-drawer-tab-photos");
      if (await photosTab.isVisible()) {
        await ctx.showCaption(
          lang === "de" ? "Foto-Zeitleiste & Wachstum" : "Photo Timeline & Growth",
          lang === "de"
            ? "Chronologische Statusfotos & Meilenstein-Vergleich"
            : "Chronological status photos & milestone comparison",
        );
        await ctx.clickSmooth(photosTab, { pauseAfterMs: 2000 });
      }

      // Close drawer cleanly
      const closeBtn = page.locator(".fm-drawer-close-btn").first();
      if (await closeBtn.isVisible()) {
        await ctx.clickSmooth(closeBtn, { pauseAfterMs: 450 });
      }
    }

    await ctx.hideCaption();
    await ctx.pause(300);
  },
};
