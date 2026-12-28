import type { Locator, Page } from "playwright";
import type { DemoChapterContext, DemoLang, DemoTheme, Point } from "../types.ts";

/**
 * Injected into the browser via page.addInitScript() so the app source code
 * never needs any demo-specific DOM elements or styles.
 */
const OVERLAY_INIT_SCRIPT = () => {
  const CURSOR_ID = "__fm_demo_cursor__";
  const CAPTION_ID = "__fm_demo_caption__";
  const STYLE_ID = "__fm_demo_overlay_style__";

  function ensureOverlay() {
    if (!document.head || !document.body) return;

    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = `
        #${CURSOR_ID} {
          position: fixed;
          top: 0;
          left: 0;
          width: 26px;
          height: 26px;
          pointer-events: none;
          z-index: 2147483647;
          transform: translate3d(-100px, -100px, 0);
          filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.35));
          transition: opacity 0.2s ease;
        }
        .__fm_demo_ripple__ {
          position: fixed;
          width: 34px;
          height: 34px;
          margin-left: -17px;
          margin-top: -17px;
          border-radius: 999px;
          border: 2.5px solid #10b981;
          background: rgba(16, 185, 129, 0.22);
          pointer-events: none;
          z-index: 2147483646;
          transform: scale(0.35);
          opacity: 0.95;
          animation: __fmDemoRipple 0.55s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        @keyframes __fmDemoRipple {
          to {
            transform: scale(1.8);
            opacity: 0;
          }
        }
        #${CAPTION_ID} {
          position: fixed;
          top: 66px;
          left: 50%;
          transform: translate3d(-50%, -10px, 0);
          opacity: 0;
          pointer-events: none;
          z-index: 2147483645;
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 10px 18px;
          border-radius: 999px;
          background: rgba(15, 23, 20, 0.84);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border: 1px solid rgba(16, 185, 129, 0.42);
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28);
          color: #f8fafc;
          font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
          transition: opacity 0.32s ease, transform 0.32s cubic-bezier(0.16, 1, 0.3, 1);
          max-width: 780px;
        }
        #${CAPTION_ID}.is-visible {
          opacity: 1;
          transform: translate3d(-50%, 0, 0);
        }
        #${CAPTION_ID} .__fm_cap_dot__ {
          width: 9px;
          height: 9px;
          border-radius: 999px;
          background: #10b981;
          box-shadow: 0 0 10px #10b981;
          flex-shrink: 0;
        }
        #${CAPTION_ID} .__fm_cap_title__ {
          font-size: 14px;
          font-weight: 650;
          letter-spacing: 0.01em;
          white-space: nowrap;
        }
        #${CAPTION_ID} .__fm_cap_sep__ {
          color: rgba(248, 250, 252, 0.38);
          font-size: 14px;
        }
        #${CAPTION_ID} .__fm_cap_sub__ {
          font-size: 13px;
          font-weight: 450;
          color: rgba(248, 250, 252, 0.86);
          white-space: nowrap;
        }
      `;
      document.head.appendChild(style);
    }

    if (!document.getElementById(CURSOR_ID)) {
      const cursor = document.createElement("div");
      cursor.id = CURSOR_ID;
      cursor.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M5.5 3.2L19 12.2L12.6 13.7L15.4 19.6L12.7 20.9L9.9 15L5.5 19.2V3.2Z"
              fill="#ffffff" stroke="#0f172a" stroke-width="1.6" stroke-linejoin="round"/>
      </svg>`;
      document.body.appendChild(cursor);
    }

    if (!document.getElementById(CAPTION_ID)) {
      const caption = document.createElement("div");
      caption.id = CAPTION_ID;
      caption.innerHTML = `<span class="__fm_cap_dot__"></span><span class="__fm_cap_title__"></span><span class="__fm_cap_sep__">·</span><span class="__fm_cap_sub__"></span>`;
      document.body.appendChild(caption);
    }
  }

  document.addEventListener("DOMContentLoaded", ensureOverlay);
  window.addEventListener("load", ensureOverlay);

  document.addEventListener(
    "mousemove",
    (e) => {
      ensureOverlay();
      const cursor = document.getElementById(CURSOR_ID);
      if (cursor) {
        cursor.style.transform = `translate3d(${e.clientX - 4}px, ${e.clientY - 2}px, 0)`;
      }
    },
    { passive: true },
  );

  document.addEventListener(
    "mousedown",
    (e) => {
      ensureOverlay();
      const ripple = document.createElement("div");
      ripple.className = "__fm_demo_ripple__";
      ripple.style.left = `${e.clientX}px`;
      ripple.style.top = `${e.clientY}px`;
      document.body.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 600);
    },
    { passive: true },
  );

  (window as unknown as Record<string, unknown>).__fmDemoCaption = {
    show(title: string, subtitle?: string) {
      ensureOverlay();
      const el = document.getElementById(CAPTION_ID);
      if (!el) return;
      const titleEl = el.querySelector(".__fm_cap_title__");
      const sepEl = el.querySelector(".__fm_cap_sep__") as HTMLElement | null;
      const subEl = el.querySelector(".__fm_cap_sub__") as HTMLElement | null;
      if (titleEl) titleEl.textContent = title;
      if (subEl && sepEl) {
        if (subtitle) {
          subEl.textContent = subtitle;
          subEl.style.display = "inline";
          sepEl.style.display = "inline";
        } else {
          subEl.textContent = "";
          subEl.style.display = "none";
          sepEl.style.display = "none";
        }
      }
      el.classList.add("is-visible");
    },
    hide() {
      const el = document.getElementById(CAPTION_ID);
      if (el) el.classList.remove("is-visible");
    },
  };
};

export async function installDemoOverlay(page: Page): Promise<void> {
  await page.addInitScript(OVERLAY_INIT_SCRIPT);
}

export function createChapterContext(page: Page, lang: DemoLang): DemoChapterContext {
  let cursorPos: Point = { x: 960, y: 540 };

  const pause = async (ms: number): Promise<void> => {
    await page.waitForTimeout(ms);
  };

  const moveToPoint = async (x: number, y: number, durationMs = 420): Promise<void> => {
    const steps = Math.max(8, Math.round(durationMs / 16));
    const start = { ...cursorPos };
    // Subtle quadratic Bezier arc for natural human-like motion
    const ctrlX = (start.x + x) / 2 + (y - start.y) * 0.08;
    const ctrlY = (start.y + y) / 2 - (x - start.x) * 0.06;

    for (let i = 1; i <= steps; i++) {
      const rawT = i / steps;
      // Ease-in-out cubic
      const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - (-2 * rawT + 2) ** 3 / 2;
      const oneMinusT = 1 - t;
      const nextX = oneMinusT * oneMinusT * start.x + 2 * oneMinusT * t * ctrlX + t * t * x;
      const nextY = oneMinusT * oneMinusT * start.y + 2 * oneMinusT * t * ctrlY + t * t * y;
      await page.mouse.move(nextX, nextY);
      await page.waitForTimeout(Math.max(8, Math.round(durationMs / steps)));
    }
    cursorPos = { x, y };
  };

  const moveTo = async (locator: Locator, durationMs = 420): Promise<Point> => {
    await locator.waitFor({ state: "visible", timeout: 10_000 });
    await locator.scrollIntoViewIfNeeded();
    const box = await locator.boundingBox();
    if (!box) {
      throw new Error("Target locator has no bounding box");
    }
    const target = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await moveToPoint(target.x, target.y, durationMs);
    return target;
  };

  const clickSmooth = async (
    locator: Locator,
    options?: { durationMs?: number; pauseAfterMs?: number },
  ): Promise<void> => {
    const target = await moveTo(locator, options?.durationMs ?? 400);
    await pause(90);
    await page.mouse.click(target.x, target.y);
    if (options?.pauseAfterMs) {
      await pause(options.pauseAfterMs);
    }
  };

  const dragSmooth = async (
    from: Point,
    to: Point,
    options?: { steps?: number; stepDelayMs?: number },
  ): Promise<void> => {
    const steps = options?.steps ?? 45;
    const stepDelayMs = options?.stepDelayMs ?? 18;
    await moveToPoint(from.x, from.y, 350);
    await pause(80);
    await page.mouse.down();
    for (let i = 1; i <= steps; i++) {
      const rawT = i / steps;
      const t = rawT < 0.5 ? 2 * rawT * rawT : 1 - (-2 * rawT + 2) ** 2 / 2;
      const nx = from.x + (to.x - from.x) * t;
      const ny = from.y + (to.y - from.y) * t;
      await page.mouse.move(nx, ny);
      await page.waitForTimeout(stepDelayMs);
    }
    await page.mouse.up();
    cursorPos = { ...to };
  };

  const showCaption = async (title: string, subtitle?: string): Promise<void> => {
    await page.evaluate(
      ({ t, s }) => {
        const api = (window as unknown as Record<string, { show: (a: string, b?: string) => void }>)
          .__fmDemoCaption;
        api?.show(t, s);
      },
      { t: title, s: subtitle },
    );
  };

  const hideCaption = async (): Promise<void> => {
    await page.evaluate(() => {
      const api = (window as unknown as Record<string, { hide: () => void }>).__fmDemoCaption;
      api?.hide();
    });
  };

  const ensureLang = async (targetLang: DemoLang): Promise<void> => {
    const langBtn = page.locator(".fm-lang-btn");
    await langBtn.waitFor({ state: "visible", timeout: 10_000 });
    const current = (await langBtn.innerText()).trim().toLowerCase();
    if (current !== targetLang) {
      await langBtn.click();
      await pause(250);
    }
  };

  const ensureTheme = async (targetTheme: DemoTheme): Promise<void> => {
    const isDark = await page.evaluate(() => {
      const root = document.querySelector(".fm-root");
      return root?.getAttribute("data-theme") === "dark" || root?.classList.contains("fm-theme-dark") || false;
    });
    if ((targetTheme === "dark") !== isDark) {
      const themeBtn = page.locator(".fm-topbar-right .fm-btn-icon:not(.fm-lang-btn)").first();
      await themeBtn.click();
      await pause(300);
    }
  };

  const selectTopTab = async (index: 0 | 1 | 2): Promise<void> => {
    const tab = page.locator(".fm-tabs .fm-tab").nth(index);
    await clickSmooth(tab, { durationMs: 380, pauseAfterMs: 450 });
  };

  return {
    page,
    lang,
    pause,
    moveToPoint,
    moveTo,
    clickSmooth,
    dragSmooth,
    showCaption,
    hideCaption,
    ensureLang,
    ensureTheme,
    selectTopTab,
  };
}
