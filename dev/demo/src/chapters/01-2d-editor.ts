import type { DemoChapter } from "../types.ts";

export const editor2dChapter: DemoChapter = {
  id: "01-2d-editor",
  title: {
    en: "2D Floorplan Editor",
    de: "2D-Grundriss-Editor",
  },
  subtitle: {
    en: "Real-world meters, multi-floor support & furniture catalog",
    de: "Echte Metermaße, mehrere Etagen & Möbelkatalog",
  },
  trimStartSec: 0.9,
  async run(ctx) {
    const { page, lang } = ctx;
    await ctx.selectTopTab(2);
    await ctx.showCaption(this.title[lang], this.subtitle[lang]);
    await ctx.pause(1100);

    // Peek at the multi-floor switcher popover
    const floorTrigger = page.locator(".fm-topbar-right button").first();
    if (await floorTrigger.isVisible()) {
      await ctx.clickSmooth(floorTrigger, { pauseAfterMs: 1100 });
      await page.keyboard.press("Escape");
      await ctx.pause(450);
    }

    // Open Furniture tool (index 5 in the left floating rail) to show the Furniture Catalog bar
    const furnitureTool = page.locator(".fm-editor-rail .fm-rail-btn").nth(5);
    if (await furnitureTool.isVisible()) {
      await ctx.clickSmooth(furnitureTool, { pauseAfterMs: 850 });

      const catalogButtons = page.locator(".fm-furniture-catalog button, .fm-editor-subpill button");
      const count = await catalogButtons.count();
      for (let i = 0; i < Math.min(count, 3); i++) {
        const btn = catalogButtons.nth(i);
        if (await btn.isVisible()) {
          await ctx.clickSmooth(btn, { durationMs: 300, pauseAfterMs: 420 });
        }
      }
    }

    // Return to Select tool and inspect an existing element on the floorplan
    const selectTool = page.locator(".fm-editor-rail .fm-rail-btn").nth(0);
    if (await selectTool.isVisible()) {
      await ctx.clickSmooth(selectTool, { pauseAfterMs: 500 });
    }

    // Gently pan across the floorplan canvas so viewers see the crisp 2D layout
    const canvas = page.locator(".fm-editor-canvas, svg").first();
    const box = await canvas.boundingBox();
    if (box) {
      await ctx.moveToPoint(box.x + box.width * 0.48, box.y + box.height * 0.48, 500);
      await ctx.pause(600);
      await page.mouse.wheel(0, -180);
      await ctx.pause(550);
      await page.mouse.wheel(0, 180);
      await ctx.pause(550);
    }

    await ctx.hideCaption();
    await ctx.pause(350);
  },
};
