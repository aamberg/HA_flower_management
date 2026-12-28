import type { DemoChapter } from "../types.ts";

export const scene3dChapter: DemoChapter = {
  id: "02-3d-view",
  title: {
    en: "3D Architectural View",
    de: "3D-Architekturansicht",
  },
  subtitle: {
    en: "Interactive WebGL floorplan, sunlight simulation & Spot Finder",
    de: "Interaktiver WebGL-Grundriss, Sonnenlicht & Standort-Finder",
  },
  trimStartSec: 1.0,
  async run(ctx) {
    const { page, lang } = ctx;
    await ctx.selectTopTab(0);
    await ctx.showCaption(this.title[lang], this.subtitle[lang]);
    await ctx.pause(1100);

    // Smooth orbital camera sweep across the 3D scene
    const canvas = page.locator("canvas").first();
    await canvas.waitFor({ state: "visible", timeout: 10_000 });
    const box = await canvas.boundingBox();
    if (box) {
      const cx = box.x + box.width * 0.52;
      const cy = box.y + box.height * 0.5;
      await ctx.dragSmooth({ x: cx, y: cy }, { x: cx - 220, y: cy - 35 }, { steps: 50, stepDelayMs: 18 });
      await ctx.pause(500);
      await ctx.dragSmooth({ x: cx - 120, y: cy }, { x: cx + 180, y: cy + 25 }, { steps: 50, stepDelayMs: 18 });
      await ctx.pause(450);
    }

    // Switch to Sun lens (index 1) and scrub time of day for live shadows
    const sunLensBtn = page.locator(".fm-3d-lens-switcher .fm-3d-lens-btn").nth(1);
    if (await sunLensBtn.isVisible()) {
      await ctx.showCaption(
        lang === "de" ? "Sonnenlicht-Simulation" : "Sunlight Simulation",
        lang === "de"
          ? "Echter Sonnenstand & dynamische Schatten im Tagesverlauf"
          : "Real solar position & dynamic shadows throughout the day",
      );
      await ctx.clickSmooth(sunLensBtn, { pauseAfterMs: 750 });

      const slider = page.locator('.fm-sun-bar input[type="range"]').first();
      if (await slider.isVisible()) {
        const sBox = await slider.boundingBox();
        if (sBox) {
          const y = sBox.y + sBox.height / 2;
          await ctx.dragSmooth(
            { x: sBox.x + sBox.width * 0.34, y },
            { x: sBox.x + sBox.width * 0.64, y },
            { steps: 45, stepDelayMs: 28 },
          );
          await ctx.pause(800);
        }
      }
    }

    // Switch to Spot Finder lens (index 3) to showcase heatmap + ranked callout pins
    const spotFinderBtn = page.locator(".fm-3d-lens-switcher .fm-3d-lens-btn").nth(3);
    if (await spotFinderBtn.isVisible()) {
      await ctx.showCaption(
        lang === "de" ? "3D Standort-Finder" : "3D Spot Finder",
        lang === "de"
          ? "Heatmap & Top-Standorte nach Licht- und Klimabedarf"
          : "Suitability heatmap & ranked placement pins",
      );
      await ctx.clickSmooth(spotFinderBtn, { pauseAfterMs: 1400 });

      const bestPin = page.locator(".fm-spot-pin.is-best, .fm-spot-pin").first();
      if (await bestPin.isVisible()) {
        await ctx.clickSmooth(bestPin, { pauseAfterMs: 1400 });
      }
    }

    // Return to Overview lens cleanly
    const overviewBtn = page.locator(".fm-3d-lens-switcher .fm-3d-lens-btn").nth(0);
    if (await overviewBtn.isVisible()) {
      await ctx.clickSmooth(overviewBtn, { pauseAfterMs: 550 });
    }

    await ctx.hideCaption();
    await ctx.pause(300);
  },
};
