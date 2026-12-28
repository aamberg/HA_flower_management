import type { DemoChapter } from "../types.ts";

export const themesI18nChapter: DemoChapter = {
  id: "05-themes-i18n",
  title: {
    en: "Dark Mode & Bilingual UI",
    de: "Dark Mode & Zweisprachige Oberfläche",
  },
  subtitle: {
    en: "Automatic Home Assistant theme sync & EN / DE support",
    de: "Automatische Home Assistant Theme-Sync & DE / EN",
  },
  trimStartSec: 0.9,
  async run(ctx) {
    const { page, lang } = ctx;
    await ctx.selectTopTab(0);
    await ctx.showCaption(this.title[lang], this.subtitle[lang]);
    await ctx.pause(800);

    // Toggle Dark Mode and gently orbit the 3D scene
    const themeBtn = page.locator(".fm-topbar-right .fm-btn-icon:not(.fm-lang-btn)").first();
    if (await themeBtn.isVisible()) {
      await ctx.clickSmooth(themeBtn, { pauseAfterMs: 900 });
    }

    const canvas = page.locator("canvas").first();
    const box = await canvas.boundingBox();
    if (box) {
      const cx = box.x + box.width * 0.5;
      const cy = box.y + box.height * 0.5;
      await ctx.dragSmooth({ x: cx, y: cy }, { x: cx + 190, y: cy - 20 }, { steps: 45, stepDelayMs: 18 });
      await ctx.pause(650);
    }

    // Showcase instant EN <-> DE language switch
    const langBtn = page.locator(".fm-lang-btn").first();
    if (await langBtn.isVisible()) {
      await ctx.clickSmooth(langBtn, { pauseAfterMs: 1200 });
      await ctx.clickSmooth(langBtn, { pauseAfterMs: 700 });
    }

    // Switch back to Light Mode for a bright closing beat
    if (await themeBtn.isVisible()) {
      await ctx.clickSmooth(themeBtn, { pauseAfterMs: 900 });
    }

    await ctx.hideCaption();
    await ctx.pause(350);
  },
};
